// Ashen Banner — battle engine: movement, combat maths, phases, enemy AI.
// Pure logic, no DOM. render.js draws what this file decides.

import { COLS, ROWS, TERRAIN, CLASSES, WARBAND, MAPS } from './data.js';

let nextId = 1;

export function makeUnit(spec, side, x, y, bonus = 0) {
  const c = CLASSES[spec.cls];
  return {
    id: nextId++, cls: spec.cls, name: spec.name, epithet: spec.epithet || CLASSES[spec.cls].label,
    side, x, y,
    // The company is outnumbered on every map; a little extra staying power
    // keeps a careful player in the fight without blunting the raiders.
    hp: c.hp + bonus + (side === 'player' ? 4 : 0),
    maxHp: c.hp + bonus + (side === 'player' ? 4 : 0),
    atk: c.atk + (side === 'enemy' ? Math.floor(bonus / 2) : 0),
    def: c.def, move: c.move, range: c.range, spd: c.spd, hit: c.hit,
    acted: false, moved: false, guarding: false, rooted: false, charged: false, alive: true,
  };
}

export function newBattle(mapIndex, carryHp = null) {
  const map = MAPS[mapIndex];
  const units = [];
  WARBAND.forEach((w, i) => {
    const [x, y] = map.player[i];
    const u = makeUnit(w, 'player', x, y);
    if (carryHp && carryHp[w.name] != null) u.hp = Math.max(1, Math.min(u.maxHp, carryHp[w.name] + 8));
    units.push(u);
  });
  for (const e of map.enemy) units.push(makeUnit(e, 'enemy', e.x, e.y, map.bonus));
  return {
    mapIndex, map, units, round: 1, phase: 'player', // player | enemy | won | lost
    log: [`${map.name} — ${map.brief}`], bannerHeldRounds: 0, over: false,
  };
}

export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const terrainAt = (b, x, y) => TERRAIN[b.map.grid[y][x]];
export const unitAt = (b, x, y) => b.units.find(u => u.alive && u.x === x && u.y === y) || null;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const alive = (b, side) => b.units.filter(u => u.alive && u.side === side);

// Dijkstra over terrain costs. Allies can be passed through, foes block.
// Returns a Map keyed "x,y" -> {x, y, cost, prev} including the start tile.
export function reachable(b, unit) {
  const budget = unit.rooted ? 0 : unit.move;
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  best.set(unit.x + ',' + unit.y, start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, c) => a.cost - c.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBounds(x, y)) continue;
      const t = terrainAt(b, x, y);
      if (t.move >= 99) continue;
      const occ = unitAt(b, x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.move;
      if (cost > budget) continue;
      const key = x + ',' + y;
      if (!best.has(key) || best.get(key).cost > cost) {
        const node = { x, y, cost, prev: cur };
        best.set(key, node);
        queue.push(node);
      }
    }
  }
  // Cannot end on an occupied tile (other than own start).
  for (const [key, node] of [...best]) {
    const occ = unitAt(b, node.x, node.y);
    if (occ && occ.id !== unit.id) best.delete(key);
  }
  return best;
}

export function pathTo(reach, x, y) {
  const node = reach.get(x + ',' + y);
  if (!node) return null;
  const path = [];
  for (let n = node; n; n = n.prev) path.unshift({ x: n.x, y: n.y });
  return path;
}

// Tiles a unit could attack from a given position (its weapon range ring).
export function rangeTiles(unit, from = unit) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(x - from.x) + Math.abs(y - from.y);
    if (d >= unit.range[0] && d <= unit.range[1]) tiles.push({ x, y });
  }
  return tiles;
}

export function targetsFrom(b, unit, from = unit) {
  return b.units.filter(u => u.alive && u.side !== unit.side &&
    Math.abs(u.x - from.x) + Math.abs(u.y - from.y) >= unit.range[0] &&
    Math.abs(u.x - from.x) + Math.abs(u.y - from.y) <= unit.range[1]);
}

// Combat forecast shown before committing: damage, hit chance, counter.
export function forecast(b, attacker, defender, skill = false) {
  const tDef = terrainAt(b, defender.x, defender.y);
  const tAtk = terrainAt(b, attacker.x, attacker.y);
  let dmg = Math.max(0, attacker.atk - defender.def - tDef.def);
  if (defender.guarding) dmg = Math.floor(dmg / 2);
  const hit = clamp(attacker.hit - tDef.avoid + (tAtk === TERRAIN.H ? 10 : 0), 5, 100);
  const d = dist(attacker, defender);
  const canCounter = defender.alive && d >= defender.range[0] && d <= defender.range[1];
  let counterDmg = 0, counterHit = 0;
  if (canCounter) {
    counterDmg = Math.max(0, defender.atk - attacker.def - tAtk.def);
    if (attacker.guarding) counterDmg = Math.floor(counterDmg / 2);
    counterHit = clamp(defender.hit - tAtk.avoid, 5, 100);
  }
  return { dmg, hit, canCounter, counterDmg, counterHit, lethal: dmg >= defender.hp, skill };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Resolve one attack. rng is injectable for tests. Returns event objects the
// renderer animates: {type:'hit'|'miss'|'death'|'heal'|'root', unit, amount}.
export function resolveAttack(b, attacker, defender, { skill = false, rng = Math.random } = {}) {
  const events = [];
  const f = forecast(b, attacker, defender, skill);
  const strike = (src, dst, dmg, hitChance, label) => {
    if (rng() * 100 < hitChance) {
      dst.hp -= dmg;
      events.push({ type: 'hit', unit: dst, amount: dmg, label });
      b.log.push(`${src.name} ${label} ${dst.name} for ${dmg}${dst.hp <= 0 ? ' — down!' : ` (${Math.max(0, dst.hp)} HP left)`}.`);
      if (dst.hp <= 0 && dst.alive) { dst.alive = false; dst.hp = 0; events.push({ type: 'death', unit: dst }); }
      return true;
    }
    events.push({ type: 'miss', unit: dst, amount: 0, label });
    const why = terrainAt(b, dst.x, dst.y).avoid > 0 ? `the ${terrainAt(b, dst.x, dst.y).name.toLowerCase()} hid them` : 'it went wide';
    b.log.push(`${src.name} ${label} ${dst.name} — missed, ${why}.`);
    return false;
  };

  const landed = strike(attacker, defender, f.dmg, f.hit, skill && CLASSES[attacker.cls].skill.id === 'nova' ? 'blasts' : 'hits');
  if (landed && skill) {
    const id = CLASSES[attacker.cls].skill.id;
    if (id === 'volley' && defender.alive) {
      defender.rooted = true;
      events.push({ type: 'root', unit: defender });
      b.log.push(`${defender.name} is pinned in place and cannot move next turn.`);
    }
    if (id === 'nova') {
      for (const foe of b.units.filter(u => u.alive && u.side !== attacker.side && u.id !== defender.id && dist(u, defender) === 1)) {
        strike(attacker, foe, Math.max(1, Math.floor(f.dmg / 2)), 100, 'splashes');
      }
    }
  }
  if (defender.alive && f.canCounter) {
    strike(defender, attacker, f.counterDmg, f.counterHit, 'counters');
  }
  checkEnd(b);
  return events;
}

export function resolveHeal(b, healer, ally) {
  const amount = Math.min(12, ally.maxHp - ally.hp);
  ally.hp += amount;
  b.log.push(`${healer.name} mends ${ally.name} for ${amount} HP.`);
  return [{ type: 'heal', unit: ally, amount }];
}

export function checkEnd(b) {
  if (b.over) return;
  if (alive(b, 'enemy').length === 0) { b.phase = 'won'; b.over = true; b.log.push('The field is yours. The banner stands.'); }
  else if (alive(b, 'player').length === 0) { b.phase = 'lost'; b.over = true; b.log.push('The warband has fallen. The ash settles.'); }
}

// Start-of-phase upkeep: shrine healing, guard expiry, fresh actions.
export function beginPhase(b, side) {
  b.phase = side;
  for (const u of alive(b, side)) {
    u.acted = false; u.moved = false; u.charged = false;
    if (side === 'player') u.guarding = false;
    const t = terrainAt(b, u.x, u.y);
    if (t.heal && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + t.heal);
      b.log.push(`${u.name} rests at the shrine (+${t.heal} HP).`);
    }
  }
  if (side === 'player') {
    for (const u of alive(b, 'enemy')) u.guarding = false;
    b.log.push(`— Round ${b.round}: your move. —`);
  }
}

// After the enemy phase: rooted clears, banner-hold victory is checked.
export function endRound(b) {
  for (const u of b.units) u.rooted = false;
  const holder = b.units.find(u => u.alive && u.side === 'player' && b.map.grid[u.y][u.x] === 'B');
  if (holder && !b.over) {
    b.phase = 'won'; b.over = true;
    b.log.push(`${holder.name} holds the banner shrine through the round. Victory!`);
    return;
  }
  b.round += 1;
  beginPhase(b, 'player');
}

// Turn-order ribbon: everyone alive, fastest first, acted units dimmed.
export function turnOrder(b) {
  return b.units.filter(u => u.alive).slice().sort((a, c) => c.spd - a.spd || a.id - c.id);
}

// ---- Enemy AI ------------------------------------------------------------
// Each foe: pick the reachable tile + target with the best trade (damage dealt
// weighted up, counter damage and exposure weighted down, kills prized,
// shrine and cover valued). Healers mend the most wounded ally instead.
export function planEnemyTurn(b, unit) {
  const reach = reachable(b, unit);
  let best = null;
  const consider = (score, plan) => { if (!best || score > best.score) best = { score, ...plan }; };

  if (CLASSES[unit.cls].skill.id === 'mend') {
    for (const node of reach.values()) {
      for (const ally of alive(b, unit.side)) {
        if (ally.hp >= ally.maxHp) continue;
        const d = Math.abs(ally.x - node.x) + Math.abs(ally.y - node.y);
        if (d >= unit.range[0] && d <= unit.range[1] || (ally.id === unit.id && node.x === unit.x && node.y === unit.y)) {
          consider(50 + (ally.maxHp - ally.hp), { moveTo: node, healTarget: ally });
        }
      }
    }
    if (best) return best;
  }

  for (const node of reach.values()) {
    const from = { x: node.x, y: node.y };
    const ghost = { ...unit, x: node.x, y: node.y };
    const cover = terrainAt(b, node.x, node.y).def * 2 + terrainAt(b, node.x, node.y).avoid / 10;
    const targets = targetsFrom(b, ghost, from);
    if (!targets.length) {
      // Advance toward the nearest foe; prefer cover on the way.
      const foes = alive(b, unit.side === 'enemy' ? 'player' : 'enemy');
      const nearest = Math.min(...foes.map(f => Math.abs(f.x - node.x) + Math.abs(f.y - node.y)));
      consider(-nearest * 3 + cover - node.cost * 0.1, { moveTo: node, target: null });
      continue;
    }
    for (const target of targets) {
      const f = forecast(b, ghost, target);
      let score = f.dmg * (f.hit / 100) * 4 - f.counterDmg * (f.counterHit / 100) * 2.5 + cover;
      if (f.lethal) score += 40;
      if (target.cls === 'cleric' || target.cls === 'mage') score += 6; // hunt the soft back line
      if (b.map.grid[node.y][node.x] === 'B') score += 8;
      consider(score, { moveTo: node, target, skill: CLASSES[unit.cls].skill.id === 'nova' });
    }
  }
  return best || { moveTo: { x: unit.x, y: unit.y, cost: 0 }, target: null };
}

// Ashen Banner — a turn-based tactics game in one canvas.
// Five of the Ashen Company against the raiders of the vale, over three maps:
// move on a grid, mind terrain and weapon ranges, trade blows with counters,
// spend each class's skill well, and rout the foe or hold the banner shrine.
// Mouse and keyboard both play the whole game. No assets, no network.

import { COLS, ROWS, TERRAIN, CLASSES, MAPS } from './data.js';
import {
  newBattle, reachable, pathTo, rangeTiles, targetsFrom, forecast,
  resolveAttack, resolveHeal, beginPhase, endRound, turnOrder, planEnemyTurn,
  terrainAt, unitAt, alive, checkEnd,
} from './engine.js';
import { sfx } from './audio.js';

const W = 1280, H = 720;
const TILE = 56, BX = 28, BY = 96;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const S = {
  screen: 'title', // title | battle | clear | victory | defeat
  battle: null, mapIndex: 0, carryHp: null,
  selected: null, reach: null, hover: { x: 0, y: 0 }, cursor: { x: 1, y: 4 },
  skillMode: false, busy: false, floats: [], shake: 0, time: 0,
  message: '', confirmEnd: false,
};

function startCampaign() {
  S.mapIndex = 0; S.carryHp = null;
  startMap(0);
}
function startMap(i) {
  S.mapIndex = i;
  S.battle = newBattle(i, S.carryHp);
  S.screen = 'battle';
  S.selected = null; S.reach = null; S.skillMode = false; S.busy = false;
  S.message = MAPS[i].brief;
  const first = alive(S.battle, 'player')[0];
  S.cursor = { x: first.x, y: first.y };
  select(first);
}
function nextMap() {
  S.carryHp = {};
  for (const u of S.battle.units.filter(u => u.side === 'player')) S.carryHp[u.name] = u.alive ? u.hp : 1;
  if (S.mapIndex + 1 >= MAPS.length) { S.screen = 'victory'; sfx.win(); }
  else startMap(S.mapIndex + 1);
}

// ---- selection & actions -------------------------------------------------
function select(unit) {
  S.selected = unit;
  S.skillMode = false;
  S.reach = unit && !unit.acted ? reachable(S.battle, unit) : null;
  if (unit) S.cursor = { x: unit.x, y: unit.y };
}
function deselect() { S.selected = null; S.reach = null; S.skillMode = false; }

function finishUnit(unit) {
  unit.acted = true;
  deselect();
  const next = alive(S.battle, 'player').find(u => !u.acted);
  if (next) select(next);
  else if (!S.battle.over) setTimeout(enemyPhase, 450);
}

function applyEvents(events) {
  for (const e of events) {
    const label = e.type === 'miss' ? 'MISS' : e.type === 'heal' ? `+${e.amount}` :
      e.type === 'root' ? 'PINNED' : e.type === 'death' ? 'DOWN' : `-${e.amount}`;
    S.floats.push({ x: e.unit.x, y: e.unit.y, text: label, t: 0,
      color: e.type === 'heal' ? '#7ee787' : e.type === 'miss' ? '#c9d1d9' : '#ff7b72' });
    if (e.type === 'hit' || e.type === 'death') { S.shake = Math.max(S.shake, 5); sfx.hit(); }
    if (e.type === 'miss') sfx.miss();
    if (e.type === 'heal') sfx.heal();
    if (e.type === 'death') sfx.death();
  }
}

function doAttack(attacker, defender, skill) {
  sfx.swing();
  const events = resolveAttack(S.battle, attacker, defender, { skill });
  applyEvents(events);
  afterAction(attacker);
}
function doHeal(healer, ally) {
  applyEvents(resolveHeal(S.battle, healer, ally));
  afterAction(healer);
}
function afterAction(unit) {
  checkEnd(S.battle);
  if (S.battle.over) { onBattleEnd(); return; }
  // Rider / stalker charge: one extra move after attacking.
  if (unit.side === 'player' && CLASSES[unit.cls].skill.id === 'charge' && !unit.charged && unit.alive) {
    unit.charged = true; unit.moved = false;
    S.message = `${unit.name} rides on — move again, then the turn ends.`;
    select(unit);
    S.reach = reachable(S.battle, unit);
    unit.acted = false;
    S.chargeMoveOnly = true;
    return;
  }
  S.chargeMoveOnly = false;
  if (unit.side === 'player') finishUnit(unit);
}
function onBattleEnd() {
  deselect();
  if (S.battle.phase === 'won') { S.screen = 'clear'; sfx.win(); }
  else { S.screen = 'defeat'; sfx.lose(); }
}

function guard(unit) {
  unit.guarding = true;
  S.battle.log.push(`${unit.name} takes a guard stance (half damage).`);
  sfx.guard();
  finishUnit(unit);
}
function wait(unit) {
  S.battle.log.push(`${unit.name} waits.`);
  finishUnit(unit);
}

async function enemyPhase() {
  if (S.battle.over || S.busy) return;
  S.busy = true; deselect();
  beginPhase(S.battle, 'enemy');
  S.message = 'Enemy phase — the raiders move.';
  sfx.enemyTurn();
  await sleep(650);
  for (const unit of turnOrder(S.battle).filter(u => u.side === 'enemy')) {
    if (S.battle.over) break;
    if (!unit.alive) continue;
    const plan = planEnemyTurn(S.battle, unit);
    if (plan.moveTo && (plan.moveTo.x !== unit.x || plan.moveTo.y !== unit.y)) {
      await slide(unit, plan.moveTo.x, plan.moveTo.y);
    }
    if (plan.healTarget && plan.healTarget.alive) {
      applyEvents(resolveHeal(S.battle, unit, plan.healTarget));
      await sleep(500);
    } else if (plan.target && plan.target.alive) {
      sfx.swing();
      applyEvents(resolveAttack(S.battle, unit, plan.target, { skill: !!plan.skill }));
      await sleep(620);
    } else if (!plan.target) {
      unit.guarding = Math.random() < 0.4;
      await sleep(220);
    }
    unit.acted = true;
    checkEnd(S.battle);
    if (S.battle.over) break;
  }
  S.busy = false;
  if (S.battle.over) { onBattleEnd(); return; }
  endRound(S.battle);
  if (S.battle.over) { onBattleEnd(); return; }
  S.message = `Round ${S.battle.round} — your move. Click a unit, then a blue tile.`;
  sfx.turn();
  const first = alive(S.battle, 'player').find(u => !u.acted);
  if (first) select(first);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function slide(unit, tx, ty) {
  const reach = reachable(S.battle, unit);
  const path = pathTo(reach, tx, ty) || [{ x: unit.x, y: unit.y }, { x: tx, y: ty }];
  sfx.move();
  for (const step of path.slice(1)) {
    const sx = unit.x, sy = unit.y;
    for (let i = 1; i <= 6; i++) {
      unit.px = sx + (step.x - sx) * i / 6;
      unit.py = sy + (step.y - sy) * i / 6;
      await sleep(26);
    }
    unit.x = step.x; unit.y = step.y; unit.px = unit.x; unit.py = unit.y;
    sfx.step();
  }
  unit.moved = true;
}

// ---- input ---------------------------------------------------------------
function tileFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * W / r.width;
  const my = (e.clientY - r.top) * H / r.height;
  const x = Math.floor((mx - BX) / TILE), y = Math.floor((my - BY) / TILE);
  return { mx, my, x, y, onBoard: x >= 0 && y >= 0 && x < COLS && y < ROWS };
}

const buttons = [];
function button(id, x, y, w, h, label, enabled = true) {
  buttons.push({ id, x, y, w, h, label, enabled });
}

canvas.addEventListener('mousemove', e => {
  const t = tileFromEvent(e);
  if (t.onBoard) { S.hover = { x: t.x, y: t.y }; S.cursor = { x: t.x, y: t.y }; }
});
canvas.addEventListener('click', async e => {
  const t = tileFromEvent(e);
  const hit = buttons.find(b => b.enabled && t.mx >= b.x && t.mx <= b.x + b.w && t.my >= b.y && t.my <= b.y + b.h);
  if (hit) { onButton(hit.id); return; }
  if (S.screen !== 'battle' || S.busy || S.battle.phase !== 'player' || !t.onBoard) return;
  await clickTile(t.x, t.y);
});

async function clickTile(x, y) {
  const b = S.battle;
  const clicked = unitAt(b, x, y);
  const sel = S.selected;

  if (sel && !sel.acted && !S.chargeMoveOnly) {
    // Heal an ally (cleric skill mode, or clicking a hurt ally in range).
    if (clicked && clicked.side === 'player' && CLASSES[sel.cls].skill.id === 'mend' &&
        (S.skillMode || clicked.hp < clicked.maxHp)) {
      const d = Math.abs(clicked.x - sel.x) + Math.abs(clicked.y - sel.y);
      if (d >= sel.range[0] && d <= sel.range[1] || clicked.id === sel.id) { doHeal(sel, clicked); return; }
    }
    // Attack a foe in range from where the unit stands.
    if (clicked && clicked.side === 'enemy' && targetsFrom(b, sel).includes(clicked)) {
      doAttack(sel, clicked, S.skillMode);
      return;
    }
  }
  if (clicked && clicked.side === 'player' && !clicked.acted) {
    select(clicked); sfx.select(); return;
  }
  if (sel && !sel.acted && S.reach && S.reach.has(x + ',' + y) && (x !== sel.x || y !== sel.y)) {
    S.busy = true;
    await slide(sel, x, y);
    S.busy = false;
    if (S.chargeMoveOnly) { S.chargeMoveOnly = false; finishUnit(sel); return; }
    S.reach = reachable(b, sel); // now mostly the standing tile; targets light up
    const foes = targetsFrom(b, sel);
    S.message = foes.length
      ? `${sel.name} can strike: click a red-ringed foe, or Guard / Wait.`
      : `${sel.name} moved. No foe in range — Guard (G) or Wait (Space).`;
    return;
  }
  if (clicked) { S.inspect = clicked; sfx.select(); }
}

function onButton(id) {
  const sel = S.selected;
  if (id === 'start') startCampaign();
  else if (id === 'next') nextMap();
  else if (id === 'retry') { S.carryHp = S.mapIndex === 0 ? null : S.carryHp; startMap(S.mapIndex); }
  else if (id === 'again') startCampaign();
  else if (id === 'endturn' && S.screen === 'battle' && !S.busy && S.battle.phase === 'player') {
    if (!S.confirmEnd && alive(S.battle, 'player').some(u => !u.acted)) {
      S.confirmEnd = true;
      S.message = 'Some units have not acted. Click End Turn again to confirm.';
      setTimeout(() => S.confirmEnd = false, 3000);
    } else { S.confirmEnd = false; enemyPhase(); }
  }
  else if (!sel || sel.acted || S.busy) return;
  else if (id === 'guard') guard(sel);
  else if (id === 'wait') wait(sel);
  else if (id === 'skill') {
    const sk = CLASSES[sel.cls].skill;
    if (sk.id === 'guard') guard(sel);
    else if (sk.id === 'charge') S.message = 'Ashen Charge is automatic: attack, then move again.';
    else { S.skillMode = !S.skillMode; S.message = S.skillMode ? `${sk.name}: ${sk.desc} Now click a target.` : 'Skill cancelled.'; sfx.select(); }
  }
}

window.addEventListener('keydown', async e => {
  const k = e.key.toLowerCase();
  if (k === 'm') { S.message = sfx.toggleMute() ? 'Sound off.' : 'Sound on.'; return; }
  if (S.screen === 'title' && (k === 'enter' || k === ' ')) { startCampaign(); return; }
  if (S.screen === 'clear' && k === 'enter') { nextMap(); return; }
  if ((S.screen === 'victory' || S.screen === 'defeat') && k === 'enter') { startCampaign(); return; }
  if (S.screen !== 'battle') return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: null, arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (k === 'arrowdown') { S.cursor.y = Math.min(ROWS - 1, S.cursor.y + 1); e.preventDefault(); return; }
  if (moves[k]) {
    S.cursor.x = Math.max(0, Math.min(COLS - 1, S.cursor.x + moves[k][0]));
    S.cursor.y = Math.max(0, Math.min(ROWS - 1, S.cursor.y + moves[k][1]));
    S.hover = { ...S.cursor };
    e.preventDefault(); return;
  }
  if (S.busy || S.battle.phase !== 'player') return;
  if (k === 'enter') await clickTile(S.cursor.x, S.cursor.y);
  else if (k === 'escape') deselect();
  else if (k === 'tab') {
    e.preventDefault();
    const ready = alive(S.battle, 'player').filter(u => !u.acted);
    if (ready.length) select(ready[(ready.indexOf(S.selected) + 1) % ready.length]);
  }
  else if (k === 'e') onButton('endturn');
  else if (k === 'g' && S.selected && !S.selected.acted) guard(S.selected);
  else if (k === ' ' && S.selected && !S.selected.acted) { e.preventDefault(); wait(S.selected); }
  else if (k === 's') onButton('skill');
  else if (k === 'r') startMap(S.mapIndex);
});

// ---- drawing -------------------------------------------------------------
const COLORS = {
  ink: '#e8e3d5', dim: '#a49e8d', gold: '#e3b341', player: '#2ea6a0', playerDark: '#14524e',
  enemy: '#c94f4f', enemyDark: '#6e2626', panel: '#1c1a17', panelEdge: '#4a4234',
};

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(str, x, y, { size = 16, color = COLORS.ink, bold = false, align = 'left', font = 'Georgia, serif' } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${bold ? 'bold ' : ''}${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, lh, opts = {}) {
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) { text(line, x, yy, opts); line = ''; yy += lh; }
    line += word + ' ';
  }
  if (line) text(line.trim(), x, yy, opts);
  return yy;
}

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#171512'); g.addColorStop(0.6, '#211d18'); g.addColorStop(1, '#141210');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // drifting ash motes
  ctx.fillStyle = 'rgba(232,227,213,0.25)';
  for (let i = 0; i < 40; i++) {
    const x = (i * 173 + S.time * (6 + i % 5)) % W;
    const y = (i * 97 + Math.sin(S.time / 900 + i) * 14 + H) % H;
    ctx.beginPath(); ctx.arc(x, y, i % 3 === 0 ? 2 : 1.2, 0, 7); ctx.fill();
  }
}

function drawTile(x, y) {
  const px = BX + x * TILE, py = BY + y * TILE;
  const ch = S.battle.map.grid[y][x];
  const checker = (x + y) % 2 === 0;
  const base = { '.': checker ? '#3d4a2f' : '#36442a', F: '#2c3d26', H: '#5a5138', '~': '#274b5e',
    '=': '#6b5a43', R: '#57503c', B: '#4d4630', '#': '#3a3733' }[ch];
  ctx.fillStyle = base;
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);

  ctx.save();
  ctx.translate(px + TILE / 2, py + TILE / 2);
  if (ch === 'F') { // pine trees
    for (const [ox, oy, s] of [[-12, 6, 1], [10, 8, 0.8], [0, -8, 1.1]]) {
      ctx.fillStyle = '#1e3320';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 18 * s); ctx.lineTo(ox - 10 * s, oy + 8 * s); ctx.lineTo(ox + 10 * s, oy + 8 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4a3520'; ctx.fillRect(ox - 2, oy + 8 * s, 4, 6);
    }
  } else if (ch === 'H') {
    ctx.fillStyle = '#6e6247';
    ctx.beginPath(); ctx.moveTo(-20, 14); ctx.lineTo(0, -16); ctx.lineTo(20, 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a7c5c';
    ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(0, -16); ctx.lineTo(7, -4); ctx.closePath(); ctx.fill();
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(150,200,225,0.55)'; ctx.lineWidth = 2;
    for (const oy of [-12, 0, 12]) {
      ctx.beginPath();
      for (let i = -20; i <= 20; i += 4) ctx.lineTo(i, oy + Math.sin(i / 6 + S.time / 500 + x) * 2.5);
      ctx.stroke();
    }
  } else if (ch === '=') {
    ctx.fillStyle = '#7d6a4f';
    for (let i = -2; i <= 2; i++) ctx.fillRect(-26, i * 11 - 4, 52, 8);
    ctx.fillStyle = '#5d4e38'; ctx.fillRect(-26, -26, 5, 52); ctx.fillRect(21, -26, 5, 52);
  } else if (ch === 'R') {
    ctx.fillStyle = 'rgba(210,195,155,0.35)';
    for (const [ox, oy] of [[-14, -8], [6, 4], [-4, 14], [16, -14]]) { ctx.beginPath(); ctx.arc(ox, oy, 3, 0, 7); ctx.fill(); }
  } else if (ch === 'B') {
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 2, 20, 0, 7); ctx.stroke();
    ctx.fillStyle = '#3a332a'; ctx.fillRect(-2, -24, 4, 42);
    const wave = Math.sin(S.time / 300) * 3;
    ctx.fillStyle = '#b23a2e';
    ctx.beginPath(); ctx.moveTo(2, -24); ctx.quadraticCurveTo(14, -20 + wave, 24, -16 + wave);
    ctx.quadraticCurveTo(13, -11, 2, -8); ctx.closePath(); ctx.fill();
    text('⚑', 0, 20, { size: 13, color: COLORS.gold, align: 'center' });
  } else if (ch === '#') {
    ctx.fillStyle = '#4c4842';
    ctx.fillRect(-24, -18, 48, 36);
    ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 2;
    for (const oy of [-6, 6]) { ctx.beginPath(); ctx.moveTo(-24, oy); ctx.lineTo(24, oy); ctx.stroke(); }
    for (const ox of [-12, 4]) { ctx.beginPath(); ctx.moveTo(ox, -18); ctx.lineTo(ox, 18); ctx.stroke(); }
  }
  ctx.restore();
}

function drawUnit(u) {
  const px = BX + (u.px ?? u.x) * TILE + TILE / 2;
  const py = BY + (u.py ?? u.y) * TILE + TILE / 2;
  const isPlayer = u.side === 'player';
  const dimmed = u.acted && isPlayer;
  ctx.save();
  ctx.translate(px, py);
  if (dimmed) ctx.globalAlpha = 0.55;
  // shadow + token
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 18, 18, 6, 0, 0, 7); ctx.fill();
  const grad = ctx.createRadialGradient(-6, -8, 4, 0, 0, 24);
  grad.addColorStop(0, isPlayer ? '#3ec9c0' : '#e07070');
  grad.addColorStop(1, isPlayer ? COLORS.playerDark : COLORS.enemyDark);
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(0, 0, 21, 0, 7); ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = S.selected === u ? COLORS.gold : isPlayer ? '#bfe8e2' : '#f0c0c0';
  ctx.stroke();
  // class silhouette glyph
  text(CLASSES[u.cls].glyph, 0, -3, { size: 24, color: '#fff8e7', align: 'center', bold: true });
  text(u.name.slice(0, 4), 0, 13, { size: 10, color: '#fff8e7', align: 'center', bold: true, font: 'Verdana, sans-serif' });
  // status pips
  if (u.guarding) text('⛨', 16, -16, { size: 14, color: '#9fd8ff', align: 'center' });
  if (u.rooted) text('⚓', -16, -16, { size: 13, color: '#ffd479', align: 'center' });
  ctx.restore();
  // HP bar
  const bw = 44, frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(px - bw / 2, py + 23, bw, 6);
  ctx.fillStyle = frac > 0.5 ? '#7ee787' : frac > 0.25 ? '#e3b341' : '#ff7b72';
  ctx.fillRect(px - bw / 2 + 1, py + 24, (bw - 2) * frac, 4);
  text(`${u.hp}`, px + bw / 2 + 8, py + 26, { size: 11, color: '#fff', bold: true, font: 'Verdana, sans-serif' });
}

function drawBoard() {
  const b = S.battle;
  // frame
  ctx.fillStyle = '#26221c';
  rr(BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 20, 10); ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge; ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(x, y);

  const sel = S.selected;
  if (sel && !sel.acted && b.phase === 'player') {
    // movement reach (blue) — never hides terrain: translucent + dotted edge
    if (S.reach) for (const node of S.reach.values()) {
      ctx.fillStyle = 'rgba(80,165,255,0.40)';
      ctx.fillRect(BX + node.x * TILE + 2, BY + node.y * TILE + 2, TILE - 4, TILE - 4);
    }
    // weapon range from current tile (red wash) + strikeable foes ringed
    if (!S.chargeMoveOnly) {
      for (const t of rangeTiles(sel)) {
        ctx.fillStyle = 'rgba(255,80,60,0.24)';
        ctx.fillRect(BX + t.x * TILE + 2, BY + t.y * TILE + 2, TILE - 4, TILE - 4);
      }
      for (const foe of targetsFrom(b, sel)) {
        ctx.strokeStyle = '#ff5040'; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(BX + foe.x * TILE + TILE / 2, BY + foe.y * TILE + TILE / 2, 25, 0, 7);
        ctx.stroke();
      }
      if (CLASSES[sel.cls].skill.id === 'mend') {
        for (const ally of alive(b, 'player')) {
          const d = Math.abs(ally.x - sel.x) + Math.abs(ally.y - sel.y);
          if (ally.hp < ally.maxHp && d >= sel.range[0] && d <= sel.range[1]) {
            ctx.strokeStyle = '#7ee787'; ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(BX + ally.x * TILE + TILE / 2, BY + ally.y * TILE + TILE / 2, 25, 0, 7);
            ctx.stroke();
          }
        }
      }
    }
    // path preview to hovered reachable tile
    if (S.reach && S.reach.has(S.hover.x + ',' + S.hover.y)) {
      const path = pathTo(S.reach, S.hover.x, S.hover.y);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const p of path.slice(1)) {
        ctx.beginPath();
        ctx.arc(BX + p.x * TILE + TILE / 2, BY + p.y * TILE + TILE / 2, 4, 0, 7);
        ctx.fill();
      }
    }
  }
  // hover / keyboard cursor
  ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2.5;
  ctx.strokeRect(BX + S.cursor.x * TILE + 1.5, BY + S.cursor.y * TILE + 1.5, TILE - 3, TILE - 3);

  for (const u of b.units.filter(u => u.alive)) drawUnit(u);

  // floating combat text
  for (const f of S.floats) {
    text(f.text, BX + f.x * TILE + TILE / 2, BY + f.y * TILE - 6 - f.t * 34,
      { size: 19, color: f.color, bold: true, align: 'center', font: 'Verdana, sans-serif' });
  }
}

function drawTopBar() {
  const b = S.battle;
  text('ASHEN BANNER', 28, 30, { size: 26, bold: true, color: COLORS.gold });
  text(`${b.map.name}   ·   Round ${b.round}   ·   ${b.phase === 'player' ? 'Your phase' : b.phase === 'enemy' ? 'Enemy phase' : ''}`,
    28, 60, { size: 16, color: COLORS.dim });
  // turn-order ribbon, fastest first
  text('TURN ORDER →', 470, 22, { size: 11, color: COLORS.dim, font: 'Verdana, sans-serif', bold: true });
  turnOrder(b).forEach((u, i) => {
    const x = 478 + i * 39, y = 52;
    ctx.save();
    if (u.acted) ctx.globalAlpha = 0.35;
    ctx.fillStyle = u.side === 'player' ? COLORS.playerDark : COLORS.enemyDark;
    ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.fill();
    ctx.strokeStyle = S.selected === u ? COLORS.gold : u.side === 'player' ? COLORS.player : COLORS.enemy;
    ctx.lineWidth = 2; ctx.stroke();
    text(CLASSES[u.cls].glyph, x, y - 4, { size: 16, color: '#fff8e7', align: 'center' });
    text(`${u.spd}`, x, y + 9, { size: 9, color: COLORS.dim, align: 'center', font: 'Verdana, sans-serif' });
    ctx.restore();
    if (i < turnOrder(b).length - 1) text('›', x + 19.5, y, { size: 13, color: COLORS.dim, align: 'center' });
  });
  text(`Foes left: ${alive(b, 'enemy').length}   ·   Company: ${alive(b, 'player').length}/5`,
    1252, 30, { size: 15, color: COLORS.ink, align: 'right' });
  text('Rout every foe — or hold the ⚑ shrine for a full round.', 1252, 56,
    { size: 13, color: COLORS.dim, align: 'right' });
}

function drawPanel() {
  const b = S.battle;
  const x = 724, w = 528;
  ctx.fillStyle = COLORS.panel;
  rr(x, BY - 10, w, ROWS * TILE + 20, 10); ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge; ctx.stroke();
  let y = BY + 16;

  const hoverUnit = unitAt(b, S.hover.x, S.hover.y);
  const focus = hoverUnit || S.selected || S.inspect;
  if (focus) {
    const c = CLASSES[focus.cls];
    text(`${c.glyph} ${focus.name}`, x + 20, y, { size: 23, bold: true,
      color: focus.side === 'player' ? '#7fe0d8' : '#ff9d94' });
    text(`${c.label} · ${focus.epithet}`, x + w - 20, y, { size: 14, color: COLORS.dim, align: 'right' });
    y += 30;
    text(`HP ${focus.hp}/${focus.maxHp}    ATK ${focus.atk}    DEF ${focus.def}    MOVE ${focus.move}    RANGE ${focus.range[0]}–${focus.range[1]}    SPD ${focus.spd}`,
      x + 20, y, { size: 15, font: 'Verdana, sans-serif' });
    y += 26;
    text(`Skill — ${c.skill.name}: ${c.skill.desc}`, x + 20, y, { size: 14, color: COLORS.gold });
    y += 24;
    const t = terrainAt(b, focus.x, focus.y);
    text(`Standing on ${t.name}${t.def ? ` (+${t.def} DEF)` : ''}${t.avoid ? ` (${t.avoid}% avoid)` : ''}${t.heal ? ` (heals ${t.heal}/round)` : ''}${focus.guarding ? ' · GUARDING' : ''}${focus.rooted ? ' · PINNED' : ''}`,
      x + 20, y, { size: 14, color: COLORS.dim });
    y += 16;
  }
  // forecast when hovering a strikeable foe
  const sel = S.selected;
  if (sel && hoverUnit && hoverUnit.side === 'enemy' && targetsFrom(b, sel).includes(hoverUnit) && !sel.acted) {
    const f = forecast(b, sel, hoverUnit, S.skillMode);
    y += 14;
    ctx.fillStyle = '#2c2118'; rr(x + 16, y - 16, w - 32, 74, 8); ctx.fill();
    ctx.strokeStyle = COLORS.gold; ctx.stroke();
    text(`⚔ ${sel.name} → ${hoverUnit.name}${S.skillMode ? ' (' + CLASSES[sel.cls].skill.name + ')' : ''}`,
      x + 30, y + 2, { size: 17, bold: true, color: COLORS.gold });
    text(`Damage ${f.dmg}${f.lethal ? ' — LETHAL' : ''} · Hit ${f.hit}%` +
      (f.canCounter ? `   ·   Counter ${f.counterDmg} dmg · ${f.counterHit}%` : '   ·   No counter (out of their range)'),
      x + 30, y + 28, { size: 15, font: 'Verdana, sans-serif' });
    y += 72;
  }
  y += 18;
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.beginPath(); ctx.moveTo(x + 16, y); ctx.lineTo(x + w - 16, y); ctx.stroke();
  y += 24;
  text('BATTLE LOG', x + 20, y, { size: 12, color: COLORS.dim, bold: true, font: 'Verdana, sans-serif' });
  y += 22;
  for (const line of b.log.slice(-7)) {
    y = wrap(line, x + 20, y, w - 40, 19, { size: 14, color: '#cfc8b4' }) + 20;
  }

  text('■ blue = can move there    ■ red = weapon range    ◎ ring = can strike now',
    x + 20, BY + ROWS * TILE - 76, { size: 13, color: COLORS.dim, font: 'Verdana, sans-serif' });
  // action buttons
  const by = BY + ROWS * TILE - 58;
  const ready = sel && !sel.acted && b.phase === 'player' && !S.busy;
  const defs = [
    ['skill', ready ? `Skill: ${CLASSES[sel.cls].skill.name} (S)` : 'Skill (S)', ready],
    ['guard', 'Guard (G)', ready],
    ['wait', 'Wait (Space)', ready],
    ['endturn', S.confirmEnd ? 'End turn — sure?' : 'End Turn (E)', b.phase === 'player' && !S.busy],
  ];
  defs.forEach(([id, label, enabled], i) => {
    const bx = x + 16 + i * 128, bw = 120, bh = 44;
    button(id, bx, by, bw, bh, label, enabled);
    ctx.fillStyle = enabled ? (id === 'endturn' ? '#5a3a1e' : '#33302a') : '#232019';
    rr(bx, by, bw, bh, 8); ctx.fill();
    ctx.strokeStyle = enabled ? COLORS.gold : COLORS.panelEdge; ctx.stroke();
    // shrink long skill names to fit
    let size = 14;
    ctx.font = `bold ${size}px Verdana, sans-serif`;
    while (ctx.measureText(label).width > bw - 12 && size > 9) { size--; ctx.font = `bold ${size}px Verdana, sans-serif`; }
    text(label, bx + bw / 2, by + bh / 2, { size, align: 'center', bold: true,
      color: enabled ? COLORS.ink : COLORS.dim, font: 'Verdana, sans-serif' });
  });
}

function drawBottom() {
  text(S.message, 28, H - 52, { size: 16, color: COLORS.gold });
  text('Mouse: click unit → blue tile to move → red-ringed foe to strike.  Keys: arrows/WAD cursor · Enter confirm · Tab next unit · S skill · G guard · Space wait · E end turn · R restart map · M mute',
    28, H - 24, { size: 13, color: COLORS.dim, font: 'Verdana, sans-serif' });
  const t = terrainAt(S.battle, S.cursor.x, S.cursor.y);
  text(`Tile: ${t.name}${t.move >= 99 ? ' (impassable)' : ` · move cost ${t.move}`}${t.def ? ` · +${t.def} DEF` : ''}${t.avoid ? ` · ${t.avoid}% avoid` : ''}`,
    1252, H - 52, { size: 14, color: COLORS.dim, align: 'right' });
}

function bigButton(id, label, cy) {
  const bw = 340, bh = 58, bx = W / 2 - bw / 2;
  button(id, bx, cy, bw, bh, label, true);
  ctx.fillStyle = '#5a3a1e'; rr(bx, cy, bw, bh, 10); ctx.fill();
  ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2; ctx.stroke();
  text(label, W / 2, cy + bh / 2, { size: 21, bold: true, align: 'center' });
}

function drawTitle() {
  // a dimmed live board behind the title, so the cover shows the game itself
  if (!S.battle) { S.battle = newBattle(0); select(alive(S.battle, 'player')[2]); }
  drawTopBar(); drawBoard(); drawPanel();
  ctx.fillStyle = 'rgba(10,9,8,0.72)'; ctx.fillRect(0, 0, W, H);
  text('⚑', W / 2, 128, { size: 54, color: '#b23a2e', align: 'center' });
  text('ASHEN BANNER', W / 2, 196, { size: 72, bold: true, color: COLORS.gold, align: 'center' });
  text('A turn-based tactics game of the Ashen Company', W / 2, 242, { size: 21, color: COLORS.ink, align: 'center' });
  const lines = [
    'Five companions. Three maps. Raiders on every road.',
    'Move on the grid, mind pinewood, high ground and the river,',
    'check the forecast before you strike — counters bite back.',
    'Rout every foe, or hold the banner shrine for a full round.',
  ];
  lines.forEach((l, i) => text(l, W / 2, 292 + i * 28, { size: 17, color: '#cfc8b4', align: 'center' }));
  bigButton('start', 'Begin the campaign  (Enter)', 436);
  text('Knight guards · Rider charges on · Archer pins · Mage blasts · Cleric mends',
    W / 2, 536, { size: 15, color: COLORS.dim, align: 'center' });
  text('Mouse + keyboard · sound on (M to mute) · progress carries between maps, the fallen return at 1 HP',
    W / 2, 564, { size: 14, color: COLORS.dim, align: 'center' });
}

function drawEndScreen() {
  drawTopBar(); drawBoard(); drawPanel();
  ctx.fillStyle = 'rgba(10,9,8,0.68)'; ctx.fillRect(0, 0, W, H);
  if (S.screen === 'clear') {
    const last = S.mapIndex + 1 >= MAPS.length;
    text(last ? 'THE VALE IS FREE' : 'MAP WON', W / 2, 240, { size: 56, bold: true, color: COLORS.gold, align: 'center' });
    text(last ? 'The banner flies over the shrine again. The company rests.' :
      `${MAPS[S.mapIndex].name} is yours. Wounds bind (+8 HP); the road goes on.`,
      W / 2, 296, { size: 19, align: 'center' });
    const survivors = alive(S.battle, 'player').map(u => `${u.name} ${u.hp} HP`).join('   ·   ');
    text(survivors, W / 2, 336, { size: 16, color: '#7fe0d8', align: 'center' });
    bigButton('next', last ? 'Claim victory  (Enter)' : `March on: ${MAPS[S.mapIndex + 1].name}  (Enter)`, 392);
  } else if (S.screen === 'victory') {
    text('⚑  VICTORY  ⚑', W / 2, 252, { size: 64, bold: true, color: COLORS.gold, align: 'center' });
    text(`The Ashen Company held the vale in ${S.battle.round} rounds on the final map.`,
      W / 2, 316, { size: 20, align: 'center' });
    bigButton('again', 'Play again  (Enter)', 380);
  } else {
    text('THE BANNER FALLS', W / 2, 252, { size: 56, bold: true, color: '#ff9d94', align: 'center' });
    text('The company is scattered in the ash. Regroup and try the map again —',
      W / 2, 312, { size: 19, align: 'center' });
    text('use the pinewood, guard your wounded, and never trade into a counter you cannot afford.',
      W / 2, 342, { size: 17, color: COLORS.dim, align: 'center' });
    bigButton('retry', 'Retry this map  (Enter)', 396);
    bigButton('again', 'Restart campaign', 470);
  }
}

function frame(ts) {
  S.time = ts;
  buttons.length = 0;
  ctx.save();
  if (S.shake > 0) {
    ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    S.shake *= 0.82;
    if (S.shake < 0.3) S.shake = 0;
  }
  drawBackground();
  if (S.screen === 'title') drawTitle();
  else if (S.screen === 'battle') { drawTopBar(); drawBoard(); drawPanel(); drawBottom(); }
  else drawEndScreen();
  ctx.restore();
  S.floats = S.floats.filter(f => (f.t += 0.016) < 1.15);
  requestAnimationFrame(frame);
}

// Screenshot states (?shot=...): real renders of real game states.
if (shot === 'play') {
  startCampaign();
  const archer = S.battle.units.find(u => u.name === 'Wren');
  archer.x = 6; archer.y = 4; // on the bridge, foes in bow range
  const knight = S.battle.units.find(u => u.name === 'Serra');
  knight.x = 7; knight.y = 4;
  S.battle.log.push('Wren takes the bridge. The raiders are in bow range.');
  select(archer);
  S.hover = { x: 9, y: 4 }; S.cursor = { x: 9, y: 4 };
  S.message = 'Wren can strike Ghor — check the forecast, then click the red-ringed foe.';
} else if (shot === 'battle') {
  startMap(1);
  const moves = { Serra: [8, 3], Pell: [6, 4], Wren: [4, 3], Cindrel: [4, 5], Moss: [3, 4] };
  for (const u of S.battle.units) if (moves[u.name]) { u.x = moves[u.name][0]; u.y = moves[u.name][1]; }
  const ghor = S.battle.units.find(u => u.name.startsWith('Ghor'));
  ghor.hp = 14;
  S.battle.round = 3;
  S.battle.log.push('Serra hits Marl for 5 (21 HP left).', 'Wren pins Vex — rooted!', 'Ondine blasts Cindrel for 8 (8 HP left).');
  S.floats.push({ x: 8, y: 4, text: '-6', t: 0.25, color: '#ff7b72' },
    { x: 4, y: 5, text: '-8', t: 0.45, color: '#ff7b72' },
    { x: 3, y: 4, text: '+12', t: 0.35, color: '#7ee787' });
  select(S.battle.units.find(u => u.name === 'Serra'));
  S.hover = { x: 9, y: 3 }; S.cursor = { x: 9, y: 3 };
  S.message = 'Round 3 — Serra can strike Marl. Mind the counter.';
} else if (shot === 'end') {
  startMap(2);
  for (const u of S.battle.units.filter(u => u.side === 'enemy')) { u.alive = false; u.hp = 0; }
  const serra = S.battle.units.find(u => u.name === 'Serra');
  serra.x = 6; serra.y = 2;
  S.battle.round = 6;
  checkEnd(S.battle);
  S.screen = 'clear';
}

requestAnimationFrame(frame);

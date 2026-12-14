// Ashen Banner — static data: terrain, unit classes, and the three campaign maps.
// Everything here is invented for this game: names, places, and numbers.

export const COLS = 12;
export const ROWS = 9;

// Terrain: move = movement points to enter (99 = impassable), def = damage
// soaked by a unit standing there, avoid = hit-chance penalty for attackers,
// heal = HP restored at the start of the owner's phase.
export const TERRAIN = {
  '.': { name: 'Meadow', move: 1, def: 0, avoid: 0, heal: 0, glyph: '' },
  'F': { name: 'Pinewood', move: 2, def: 1, avoid: 20, heal: 0, glyph: '♣' },
  'H': { name: 'High ground', move: 2, def: 1, avoid: 10, heal: 0, glyph: '▲' },
  '~': { name: 'River', move: 99, def: 0, avoid: 0, heal: 0, glyph: '≈' },
  '=': { name: 'Stone bridge', move: 1, def: 0, avoid: 0, heal: 0, glyph: '═' },
  'R': { name: 'Old road', move: 1, def: 0, avoid: 0, heal: 0, glyph: '·' },
  'B': { name: 'Banner shrine', move: 1, def: 2, avoid: 10, heal: 4, glyph: '⚑' },
  '#': { name: 'Ruined wall', move: 99, def: 0, avoid: 0, heal: 0, glyph: '▦' },
};

// Unit classes. range is [min, max] in Manhattan tiles. skill is the special
// action each class carries; spd decides the turn order ribbon.
export const CLASSES = {
  knight: { label: 'Knight', glyph: '♞', hp: 26, atk: 9, def: 4, move: 4, range: [1, 1], spd: 5, hit: 90,
    skill: { id: 'guard', name: 'Guard Stance', desc: 'Take half damage until your next turn.' } },
  rider: { label: 'Rider', glyph: '♜', hp: 22, atk: 8, def: 2, move: 6, range: [1, 1], spd: 8, hit: 88,
    skill: { id: 'charge', name: 'Ashen Charge', desc: 'Move again after attacking, once.' } },
  archer: { label: 'Archer', glyph: '➶', hp: 18, atk: 8, def: 1, move: 4, range: [2, 3], spd: 7, hit: 92,
    skill: { id: 'volley', name: 'Pinning Volley', desc: 'Shot also roots the target: no move next turn.' } },
  mage: { label: 'Ember Mage', glyph: '✦', hp: 16, atk: 11, def: 0, move: 4, range: [1, 2], spd: 6, hit: 85,
    skill: { id: 'nova', name: 'Cinder Nova', desc: 'Blast hits the target and every foe beside it.' } },
  cleric: { label: 'Cleric', glyph: '✚', hp: 18, atk: 5, def: 1, move: 4, range: [1, 2], spd: 6, hit: 90,
    skill: { id: 'mend', name: 'Mend', desc: 'Heal an ally in range for 12 HP instead of attacking.' } },
  brute: { label: 'Brute', glyph: '♟', hp: 30, atk: 10, def: 3, move: 3, range: [1, 1], spd: 3, hit: 82,
    skill: { id: 'guard', name: 'Guard Stance', desc: 'Take half damage until your next turn.' } },
  hexer: { label: 'Hexer', glyph: '☾', hp: 17, atk: 10, def: 0, move: 4, range: [1, 2], spd: 6, hit: 84,
    skill: { id: 'nova', name: 'Cinder Nova', desc: 'Blast hits the target and every foe beside it.' } },
  stalker: { label: 'Stalker', glyph: '♝', hp: 19, atk: 9, def: 1, move: 5, range: [1, 1], spd: 9, hit: 90,
    skill: { id: 'charge', name: 'Ashen Charge', desc: 'Move again after attacking, once.' } },
};

// The player's warband. Names and epithets are original to this game.
export const WARBAND = [
  { cls: 'knight', name: 'Serra', epithet: 'the Ashen Knight' },
  { cls: 'rider', name: 'Pell', epithet: 'banner-rider' },
  { cls: 'archer', name: 'Wren', epithet: 'of the pinewood' },
  { cls: 'mage', name: 'Cindrel', epithet: 'ember mage' },
  { cls: 'cleric', name: 'Moss', epithet: 'shrine keeper' },
];

// Three maps, fought in order. Win by routing every foe, or by holding the
// banner shrine (⚑) with any unit at the end of a full round. Lose if the
// whole warband falls. Enemy stats grow a little each map.
export const MAPS = [
  {
    name: 'I. The Ford at Dusk',
    brief: 'Raiders hold the far bank. Cross the bridge, use the pinewood, rout them or raise the banner.',
    grid: [
      '....FF...F..',
      '.FF....HH...',
      '....~~...F..',
      '.R..~~..#...',
      '.RRR==RRR.B.',
      '....~~......',
      '..F.~~..FF..',
      '....~~...H..',
      '.FF....FF...',
    ],
    player: [[1, 3], [1, 5], [0, 4], [1, 4], [0, 6]],
    enemy: [
      { cls: 'brute', name: 'Ghor', x: 9, y: 4 },
      { cls: 'stalker', name: 'Vex', x: 8, y: 2 },
      { cls: 'archer', name: 'Sable', x: 10, y: 3 },
      { cls: 'knight', name: 'Marl', x: 8, y: 6 },
      { cls: 'hexer', name: 'Ondine', x: 10, y: 6 },
    ],
    bonus: 0,
  },
  {
    name: 'II. Ruins of the Tollhouse',
    brief: 'The tollhouse ruins choke the road. Walls block arrows of thought, not of bow — range still counts.',
    grid: [
      '.FF..##..FF.',
      '....#..#....',
      '..H.#.B.#.H.',
      '....#..#....',
      '.RRRRRRRRRR.',
      '....#..#....',
      '..F.#..#.F..',
      '....#..#....',
      '.FF..##..FF.',
    ],
    player: [[0, 3], [0, 5], [1, 4], [0, 4], [1, 6]],
    enemy: [
      { cls: 'brute', name: 'Ghor the Younger', x: 10, y: 4 },
      { cls: 'knight', name: 'Marl', x: 9, y: 3 },
      { cls: 'knight', name: 'Tovin', x: 9, y: 5 },
      { cls: 'archer', name: 'Sable', x: 11, y: 2 },
      { cls: 'hexer', name: 'Ondine', x: 11, y: 6 },
      { cls: 'stalker', name: 'Vex', x: 8, y: 4 },
    ],
    bonus: 1,
  },
  {
    name: 'III. The Banner Shrine',
    brief: 'The last shrine, ringed by high ground. Take it and hold, or break the guard around it.',
    grid: [
      'F...HHHH...F',
      '....H..H....',
      '..F.H.BH.F..',
      '....H..H....',
      '.RRR....RRR.',
      '....FF.F....',
      '..H..FF..H..',
      '....~~~~....',
      '.FF..==..FF.',
    ],
    player: [[1, 7], [5, 8], [0, 6], [2, 7], [6, 8]],
    enemy: [
      { cls: 'brute', name: 'Warlord Ghor', x: 6, y: 2 },
      { cls: 'knight', name: 'Marl', x: 5, y: 1 },
      { cls: 'knight', name: 'Tovin', x: 7, y: 3 },
      { cls: 'archer', name: 'Sable', x: 4, y: 0 },
      { cls: 'archer', name: 'Ilex', x: 8, y: 0 },
      { cls: 'hexer', name: 'Ondine', x: 6, y: 0 },
      { cls: 'stalker', name: 'Vex', x: 3, y: 4 },
    ],
    bonus: 2,
  },
];

// Lantern Deep content tables: twelve depths, five hunters, nine kinds of
// loot, traps, shrine perks and achievements. The systems read these tables;
// adding a depth or a monster is a data change, not a code change.

export const TILE = 40;
export const SIDEBAR = 308;

export const DEPTHS = [
  { name: 'The Sunken Steps', algo: 'backtracker', w: 21, h: 15, braid: 0.10, darkness: 0.25,
    palette: { floor: '#3d4a3a', floorAlt: '#35422f', wall: '#5c6b52', wallTop: '#7d8f6d', accent: '#ffd97a', water: '#2e5f5a' },
    foes: { patroller: 1 }, keys: 1, traps: 2, loot: 10, lore: 'Rain finds its way down here. So did you.' },
  { name: 'Mossmarket Ruins', algo: 'kruskal', w: 25, h: 17, braid: 0.16, darkness: 0.35,
    palette: { floor: '#44403a', floorAlt: '#3a362f', wall: '#6b5f4c', wallTop: '#8f7f63', accent: '#ffb35c', water: '#31565e' },
    foes: { patroller: 2, spider: 1 }, keys: 1, traps: 3, loot: 12, lore: 'Stalls still stand. The merchants are statues now.' },
  { name: 'The Drowned Library', algo: 'prim', w: 27, h: 19, braid: 0.12, darkness: 0.45,
    palette: { floor: '#33414f', floorAlt: '#2b3844', wall: '#4c5f73', wallTop: '#6d87a3', accent: '#8fd8ff', water: '#1f4d66' },
    foes: { patroller: 1, stalker: 1, spider: 1 }, keys: 2, traps: 4, loot: 13, lore: 'Every book is open to the same page: a map of this room.' },
  { name: 'Emberworks', algo: 'backtracker', w: 29, h: 19, braid: 0.20, darkness: 0.40,
    palette: { floor: '#4a3630', floorAlt: '#3f2d28', wall: '#6e4a3a', wallTop: '#96644c', accent: '#ff9a3c', water: '#8a3b12' },
    foes: { stalker: 1, patroller: 2, brute: 1 }, keys: 2, traps: 6, loot: 14, lore: 'The forges cooled a century ago. The floor remembers.' },
  { name: 'The Gloaming Galleries', algo: 'kruskal', w: 31, h: 21, braid: 0.14, darkness: 0.55,
    palette: { floor: '#3c3550', floorAlt: '#332c44', wall: '#584e78', wallTop: '#7a6ea3', accent: '#c9a7ff', water: '#3a2d66' },
    foes: { stalker: 2, wisp: 1, spider: 2 }, keys: 2, traps: 6, loot: 15, lore: 'Portraits face the wall. Turn one around and it faces you.' },
  { name: 'Salt and Cinder', algo: 'prim', w: 31, h: 21, braid: 0.22, darkness: 0.50,
    palette: { floor: '#4f4638', floorAlt: '#443b2f', wall: '#77664c', wallTop: '#a38a63', accent: '#ffe9a8', water: '#5e4a1f' },
    foes: { patroller: 2, brute: 1, spider: 2 }, keys: 2, traps: 8, loot: 16, lore: 'Salt keeps the dead polite. Mostly.' },
  { name: 'The Verdigris Vaults', algo: 'backtracker', w: 33, h: 23, braid: 0.16, darkness: 0.60,
    palette: { floor: '#2f4a42', floorAlt: '#283f38', wall: '#47705f', wallTop: '#63967f', accent: '#7dffc4', water: '#1f5e4d' },
    foes: { stalker: 2, wisp: 1, patroller: 2 }, keys: 2, traps: 8, loot: 17, lore: 'Copper doors, green with age, still locked from the inside.' },
  { name: 'The Howling Shafts', algo: 'kruskal', w: 35, h: 23, braid: 0.26, darkness: 0.65,
    palette: { floor: '#3a4048', floorAlt: '#31363e', wall: '#59636f', wallTop: '#7e8b99', accent: '#bfe3ff', water: '#274b5e' },
    foes: { stalker: 2, spider: 3, wisp: 1 }, keys: 2, traps: 10, loot: 18, lore: 'Wind comes up the shaft carrying names. Do not answer.' },
  { name: 'The Amber Catacombs', algo: 'prim', w: 35, h: 25, braid: 0.18, darkness: 0.70,
    palette: { floor: '#4d3d28', floorAlt: '#423322', wall: '#735a38', wallTop: '#9c7c4c', accent: '#ffc46b', water: '#66401a' },
    foes: { brute: 2, stalker: 2, patroller: 2 }, keys: 2, traps: 10, loot: 19, lore: 'Things sleep in the amber. Their eyes are open.' },
  { name: 'The Mirror Deep', algo: 'backtracker', w: 37, h: 25, braid: 0.30, darkness: 0.75,
    palette: { floor: '#2c3a4a', floorAlt: '#25313f', wall: '#43586e', wallTop: '#5f7d99', accent: '#a8f0ff', water: '#1c4a63' },
    foes: { wisp: 2, stalker: 2, spider: 3 }, keys: 2, traps: 12, loot: 20, lore: 'Your reflection walks a half-step behind. Keep it that way.' },
  { name: 'The Starless Court', algo: 'kruskal', w: 39, h: 27, braid: 0.20, darkness: 0.82,
    palette: { floor: '#332e42', floorAlt: '#2b2738', wall: '#4e4566', wallTop: '#6d5f8f', accent: '#e6c8ff', water: '#352a5e' },
    foes: { brute: 2, wisp: 2, stalker: 2, patroller: 2 }, keys: 2, traps: 12, loot: 21, lore: 'A throne, a crown of keys, and nobody left to kneel.' },
  { name: 'The Heart of the Maze', algo: 'prim', w: 41, h: 29, braid: 0.24, darkness: 0.88,
    palette: { floor: '#452c34', floorAlt: '#3a252c', wall: '#6b404c', wallTop: '#8f5a68', accent: '#ffb3c2', water: '#5e1f30' },
    foes: { brute: 2, stalker: 3, wisp: 2, spider: 3 }, keys: 2, traps: 14, loot: 24, lore: 'It beats. Every corridor is a vein. The way out is the wound.' },
];

export const FOES = {
  patroller: { label: 'Lantern Warden', speed: 1.55, damage: 12, sight: 5.5, radius: 0.32, color: '#e8b34b', score: 150,
    blurb: 'Walks its round forever; breaks off to chase a light it sees.' },
  stalker: { label: 'Hollow Stalker', speed: 2.05, damage: 16, sight: 7.5, radius: 0.30, color: '#b48cff', score: 250,
    blurb: 'Pathfinds through the maze toward you once it has your scent.' },
  spider: { label: 'Cinder Spider', speed: 2.7, damage: 8, sight: 6.0, radius: 0.26, color: '#ff7a59', score: 120,
    blurb: 'Fast and fragile; flinches away from flares and bright light.' },
  wisp: { label: 'Oil Wisp', speed: 1.8, damage: 6, sight: 8.5, radius: 0.28, color: '#7dd8ff', score: 200,
    blurb: 'Blinks closer through walls and drinks your lantern oil.' },
  brute: { label: 'Gate Brute', speed: 1.25, damage: 26, sight: 6.5, radius: 0.42, color: '#ff5c7a', score: 400,
    blurb: 'Slow, huge, guards keys and doors; charges in a straight line.' },
};

export const LOOT = {
  gem:    { label: 'Star Gem', score: 100, color: '#7dffc4', glyph: '◆' },
  coin:   { label: 'Old Coin', score: 40, color: '#ffd97a', glyph: '●' },
  oil:    { label: 'Lantern Oil', score: 25, color: '#ffb35c', glyph: '◍' },
  flare:  { label: 'Sun Flare', score: 25, color: '#fff3b0', glyph: '✦' },
  potion: { label: 'Red Draught', score: 25, color: '#ff6b81', glyph: '♥' },
  scroll: { label: 'Survey Scroll', score: 60, color: '#cfe8ff', glyph: '▤' },
  bomb:   { label: 'Powder Bomb', score: 25, color: '#c9ced6', glyph: '✸' },
  chest:  { label: 'Reliquary Chest', score: 500, color: '#ffc46b', glyph: '▣' },
  relic:  { label: 'Depth Relic', score: 750, color: '#e6c8ff', glyph: '♛' },
};

export const PERKS = [
  { id: 'bright', name: 'Brighter Wick', text: '+35% lantern radius, oil drains slower.' },
  { id: 'swift', name: 'Cartographer’s Boots', text: '+14% move speed, sprint costs half stamina.' },
  { id: 'sturdy', name: 'Ironwood Coat', text: '+30 max health and heal 40 now.' },
  { id: 'greedy', name: 'Gem Sense', text: 'Gems and chests glow through walls; +50% loot score.' },
  { id: 'ward', name: 'Warding Chalk', text: 'Hunters notice you 30% later and stun twice as long.' },
  { id: 'pack', name: 'Deep Pockets', text: '+2 flares, +2 bombs, +1 draught, full oil.' },
  { id: 'echo', name: 'Echo Steps', text: 'Your map reveals a wider ring as you walk.' },
  { id: 'luck', name: 'Lucky Compass', text: 'The compass also points to the nearest key.' },
];

export const ACHIEVEMENTS = [
  { id: 'first-door', name: 'Key Turner', text: 'Open your first locked door.' },
  { id: 'cartographer', name: 'Cartographer', text: 'Explore 90% of a depth.' },
  { id: 'untouched', name: 'Untouched', text: 'Clear a depth without taking damage.' },
  { id: 'swift', name: 'Against the Candle', text: 'Clear a depth in under 90 seconds.' },
  { id: 'rich', name: 'Relic Hunter', text: 'Carry a Depth Relic out.' },
  { id: 'deep', name: 'Halfway Down', text: 'Reach depth 6.' },
  { id: 'heart', name: 'Heartbreaker', text: 'Clear the Heart of the Maze.' },
  { id: 'daily', name: 'Daily Descent', text: 'Finish a daily-seed depth.' },
];

export const DIFFICULTIES = {
  story:  { label: 'Story', foeSpeed: 0.8, foeDamage: 0.6, oilDrain: 0.6, scoreMul: 0.8 },
  normal: { label: 'Normal', foeSpeed: 1.0, foeDamage: 1.0, oilDrain: 1.0, scoreMul: 1.0 },
  deep:   { label: 'Deep Dark', foeSpeed: 1.18, foeDamage: 1.35, oilDrain: 1.4, scoreMul: 1.5 },
};

// rng.js — deterministic randomness for Starfall Cartographer.
// Every world, planet texture and name comes from a seed, so a given seed
// always charts the same Shattered Reach (and the same screenshots).

/** mulberry32: a tiny, fast, seedable PRNG with a 32-bit state. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable 32-bit hash of a string, for deriving per-object seeds. */
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Inclusive integer in [min, max] from an rng stream. */
export function intIn(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Float in [min, max) from an rng stream. */
export function floatIn(rng, min, max) {
  return min + rng() * (max - min);
}

/** One element of a non-empty array, chosen by the rng stream. */
export function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

/** Weighted choice: entries are [value, weight] pairs. */
export function pickWeighted(rng, entries) {
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let roll = rng() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

const NAME_ONSETS = [
  'Vel', 'Kor', 'Tha', 'Mir', 'Sol', 'Astra', 'Nyx', 'Orin', 'Cal', 'Zev',
  'Ilya', 'Ren', 'Tav', 'Uma', 'Xan', 'Yara', 'Osric', 'Fen', 'Luma', 'Havel',
  'Sorin', 'Vega', 'Alta', 'Cygn', 'Dra', 'Eri', 'Forn', 'Gem', 'Hydr', 'Lyra',
];
const NAME_CORES = [
  'a', 'e', 'i', 'o', 'ara', 'en', 'il', 'or', 'una', 'is',
  'ea', 'on', 'ur', 'ia', 'os', 'ae', 'ir', 'ul', 'an', 'ek',
];
const NAME_ENDINGS = [
  ' Prime', ' Minor', ' Major', ' Reach', ' Deep', ' Fall', ' Gate', ' Drift',
  'spire', 'haven', 'gard', 'mere', 'thos', 'une', 'ara', 'ion', 'ex', 'is', '',
];

/** An original star-system name built from syllable parts, e.g. "Velara Reach". */
export function systemName(rng) {
  return pick(rng, NAME_ONSETS) + pick(rng, NAME_CORES) + pick(rng, NAME_ENDINGS);
}

const PLANET_SUFFIXES = ['I', 'II', 'III', 'IV', 'V', 'VI'];

/** A planet name under its system, e.g. "Koruna III". */
export function planetName(rng, system) {
  const root = system.split(' ')[0];
  return `${root} ${pick(rng, PLANET_SUFFIXES)}`;
}

const DERELICT_NAMES = [
  'SSV Hollow Psalm', 'MSV Tern of Ash', 'ISV Quiet Ledger', 'SSV Bramble',
  'MSV Cartographer’s Regret', 'ISV Low Chorus', 'SSV Pale Meridian',
  'MSV Anvil Saint', 'ISV Winter Post', 'SSV Gloaming',
];

/** A wrecked ship's name for the derelict sites. */
export function derelictName(rng) {
  return pick(rng, DERELICT_NAMES);
}

const STATION_NAMES = [
  'Lantern Dock', 'Wayfarer’s Rest', 'Cinder Anchorage', 'The Long Table',
  'Pilgrim Station', 'Salt & Signal', 'Ember Yard', 'Halfway House',
];

/** A friendly dock's name for the refuel stations. */
export function stationName(rng) {
  return pick(rng, STATION_NAMES);
}

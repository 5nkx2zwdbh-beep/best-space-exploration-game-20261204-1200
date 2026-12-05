// world.js — procedural generation of the Shattered Reach.
// One seed builds the whole sector: star systems with planets worth
// surveying, docks to refuel at, asteroid fields to mine, derelicts to
// salvage, ion storms to avoid, and the Core Beacon that ends the run.

import { makeRng, hashString, intIn, floatIn, pick, pickWeighted, systemName, planetName, derelictName, stationName } from './rng.js';

export const WORLD = { width: 4200, height: 3000 };

/**
 * Planet kinds. Each carries the palette the renderer paints with, what a
 * survey yields, and the flavour line the discovery log records.
 */
export const PLANET_KINDS = {
  lush: {
    label: 'Lush world',
    sky: ['#7fd4ff', '#2e7fd9'],
    land: ['#3fae6a', '#1f7a4d', '#8fd45e'],
    accent: '#eaffea',
    yields: { data: [14, 26], helium: [2, 6], alloys: [0, 2] },
    finding: 'Breathable air and green seas. The cartographers will fight over this one.',
  },
  ocean: {
    label: 'Ocean world',
    sky: ['#9fe8ff', '#1b5fb8'],
    land: ['#2b8fd4', '#1668a8', '#5fc4e8'],
    accent: '#ffffff',
    yields: { data: [12, 22], helium: [4, 9], alloys: [0, 1] },
    finding: 'One endless ocean under silver cloud. Something large moves below.',
  },
  desert: {
    label: 'Desert world',
    sky: ['#ffd9a0', '#e08a3c'],
    land: ['#e0aa5e', '#b97a34', '#f2cd8a'],
    accent: '#fff3d6',
    yields: { data: [8, 16], helium: [0, 3], alloys: [3, 7] },
    finding: 'Glass dunes and buried ribs of something older than the Reach.',
  },
  ice: {
    label: 'Ice world',
    sky: ['#dff6ff', '#7fb8d9'],
    land: ['#eaf7ff', '#b8dcef', '#8fc3e0'],
    accent: '#ffffff',
    yields: { data: [10, 18], helium: [5, 10], alloys: [1, 3] },
    finding: 'Helium-3 frost in every shadow. The tanks will sing.',
  },
  volcanic: {
    label: 'Volcanic world',
    sky: ['#ffb37a', '#8c2f1b'],
    land: ['#5a2a22', '#7a3626', '#2e1a16'],
    accent: '#ffcf5e',
    yields: { data: [10, 20], helium: [0, 2], alloys: [5, 10] },
    finding: 'Rivers of light on black stone. Rich, and it knows it.',
  },
  crystal: {
    label: 'Crystal world',
    sky: ['#e6c8ff', '#7a4fd0'],
    land: ['#b18cff', '#7a4fd0', '#d9c2ff'],
    accent: '#ffffff',
    yields: { data: [18, 32], helium: [1, 4], alloys: [2, 5] },
    finding: 'Crystal forests chiming in the solar wind. Data like music.',
  },
  barren: {
    label: 'Barren world',
    sky: ['#cfd6e4', '#6b768c'],
    land: ['#9aa3b5', '#6e7789', '#c3cad8'],
    accent: '#f2f5fa',
    yields: { data: [6, 12], helium: [0, 2], alloys: [2, 5] },
    finding: 'Cratered silence. Even silence is worth charting.',
  },
  gas: {
    label: 'Gas giant',
    sky: ['#ffe3b3', '#d98a4f'],
    land: ['#f2c184', '#d98a4f', '#b96a35'],
    accent: '#fff6e0',
    yields: { data: [12, 24], helium: [8, 14], alloys: [0, 0] },
    finding: 'Storm bands wider than continents. Skimmed the upper helium.',
  },
};

const KIND_WEIGHTS = [
  ['lush', 3], ['ocean', 3], ['desert', 3], ['ice', 3],
  ['volcanic', 2], ['crystal', 2], ['barren', 4], ['gas', 2],
];

/** Distance between two points. */
export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function farFromAll(x, y, placed, minGap) {
  for (const p of placed) {
    if (dist(x, y, p.x, p.y) < minGap) return false;
  }
  return true;
}

function scatter(rng, placed, minGap, margin = 260) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const x = floatIn(rng, margin, WORLD.width - margin);
    const y = floatIn(rng, margin, WORLD.height - margin);
    if (farFromAll(x, y, placed, minGap)) return { x, y };
  }
  return { x: floatIn(rng, margin, WORLD.width - margin), y: floatIn(rng, margin, WORLD.height - margin) };
}

/**
 * Build the sector for a seed.
 * Returns { seed, systems, planets, stations, fields, derelicts, storms,
 * beacon, start } where planets/stations/derelicts/beacon are the sites the
 * ship can visit, and systems group them for the star chart.
 */
export function generateWorld(seed) {
  const rng = makeRng(seed);
  const placed = [];
  const systems = [];
  const planets = [];
  const stations = [];
  const fields = [];
  const derelicts = [];
  const storms = [];

  // The ship starts at Lantern Dock in the south-west; the Core Beacon
  // waits in the far north-east, so a run crosses the whole Reach.
  const start = { x: 420, y: WORLD.height - 420 };
  const beacon = {
    id: 'beacon',
    kind: 'beacon',
    name: 'The Core Beacon',
    x: WORLD.width - 430,
    y: 430,
    radius: 46,
    surveyed: false,
    finding: 'The Beacon answers. The Reach is charted; the way home is open.',
  };
  placed.push(start, beacon);

  // Star systems: a named anchor star with one or two planets nearby.
  const systemCount = 14;
  const usedNames = new Set();
  for (let i = 0; i < systemCount; i++) {
    const anchor = scatter(rng, placed, 520);
    placed.push(anchor);
    let name = systemName(rng);
    while (usedNames.has(name)) name = systemName(rng);
    usedNames.add(name);
    const system = {
      id: `sys-${i}`,
      name,
      x: anchor.x,
      y: anchor.y,
      starHue: pick(rng, [210, 190, 45, 18, 265, 160]),
      starRadius: floatIn(rng, 16, 30),
      planetIds: [],
      charted: false,
    };
    const planetCount = intIn(rng, 1, 2);
    for (let j = 0; j < planetCount; j++) {
      const angle = rng() * Math.PI * 2;
      const orbit = floatIn(rng, 190, 330);
      const px = Math.min(WORLD.width - 150, Math.max(150, anchor.x + Math.cos(angle) * orbit));
      const py = Math.min(WORLD.height - 150, Math.max(150, anchor.y + Math.sin(angle) * orbit));
      const kind = pickWeighted(rng, KIND_WEIGHTS);
      const planet = {
        id: `planet-${planets.length}`,
        kind: 'planet',
        planetKind: kind,
        name: planetName(rng, name),
        systemId: system.id,
        x: px,
        y: py,
        radius: kind === 'gas' ? floatIn(rng, 74, 96) : floatIn(rng, 44, 68),
        ringed: rng() < 0.28,
        seed: hashString(`${seed}:${name}:${j}`),
        surveyed: false,
        finding: PLANET_KINDS[kind].finding,
      };
      planets.push(planet);
      system.planetIds.push(planet.id);
      placed.push(planet);
    }
    systems.push(system);
  }

  // Docks: the start dock plus three more spread across the Reach.
  stations.push({
    id: 'station-0', kind: 'station', name: 'Lantern Dock',
    x: start.x + 150, y: start.y - 60, radius: 40, surveyed: true,
    finding: 'Home dock. Fuel, repairs and a hot meal.',
  });
  placed.push(stations[0]);
  for (let i = 1; i < 4; i++) {
    const spot = scatter(rng, placed, 700);
    const station = {
      id: `station-${i}`, kind: 'station', name: stationName(rng),
      x: spot.x, y: spot.y, radius: 40, surveyed: false,
      finding: 'A dock that still answers hails. Rare, out here.',
    };
    stations.push(station);
    placed.push(station);
  }

  // Asteroid fields: mineable alloy, hazardous to fly through fast.
  for (let i = 0; i < 6; i++) {
    const spot = scatter(rng, placed, 420);
    const rocks = [];
    const rockCount = intIn(rng, 26, 40);
    for (let r = 0; r < rockCount; r++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * 210;
      rocks.push({
        x: spot.x + Math.cos(a) * d,
        y: spot.y + Math.sin(a) * d * 0.72,
        radius: floatIn(rng, 7, 22),
        spin: floatIn(rng, -0.4, 0.4),
        seed: hashString(`${seed}:rock:${i}:${r}`),
      });
    }
    fields.push({
      id: `field-${i}`, kind: 'field', name: `Asteroid field ${i + 1}`,
      x: spot.x, y: spot.y, radius: 220, rocks, surveyed: false,
      finding: 'Alloy-rich rubble, tumbling slow and bright.',
    });
    placed.push(fields[i]);
  }

  // Derelicts: one-off salvage, rich in data and credits.
  for (let i = 0; i < 3; i++) {
    const spot = scatter(rng, placed, 560);
    const derelict = {
      id: `derelict-${i}`, kind: 'derelict', name: derelictName(rng),
      x: spot.x, y: spot.y, radius: 34, angle: rng() * Math.PI * 2,
      surveyed: false,
      finding: 'Her log ends mid-sentence. We finished the chart she started.',
    };
    derelicts.push(derelict);
    placed.push(derelict);
  }

  // Ion storms: drifting hazards that chew hull and scramble the scanner.
  for (let i = 0; i < 4; i++) {
    const spot = scatter(rng, placed, 480);
    storms.push({
      id: `storm-${i}`, kind: 'storm', name: 'Ion storm',
      x: spot.x, y: spot.y, radius: floatIn(rng, 170, 250),
      vx: floatIn(rng, -6, 6), vy: floatIn(rng, -5, 5),
      seed: hashString(`${seed}:storm:${i}`),
    });
  }

  return { seed, systems, planets, stations, fields, derelicts, storms, beacon, start };
}

/** Every visitable site in one list, for proximity checks and the chart. */
export function allSites(world) {
  return [...world.planets, ...world.stations, ...world.fields, ...world.derelicts, world.beacon];
}

/** Sites that count toward the charting objective when surveyed. */
export function chartableSites(world) {
  return [...world.planets, ...world.derelicts];
}

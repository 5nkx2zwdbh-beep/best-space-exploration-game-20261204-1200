// state.js — the run's state: ship, resources, discovery log, objective.
// Rendering reads this; ship.js mutates it; nothing here draws.

import { generateWorld, chartableSites } from './world.js';

export const OBJECTIVE_CHARTED = 12;

/** Upgrade tracks sold at docks. Each level raises a cap or a rate. */
export const UPGRADES = [
  { id: 'tank', name: 'Helium tank', key: '1', baseCost: 90, blurb: '+40 max fuel' },
  { id: 'hull', name: 'Hull plating', key: '2', baseCost: 90, blurb: '+40 max hull' },
  { id: 'scanner', name: 'Deep scanner', key: '3', baseCost: 110, blurb: 'Surveys pay +50% data' },
  { id: 'engine', name: 'Ion engine', key: '4', baseCost: 110, blurb: '+25% thrust, thriftier burn' },
];

/** A fresh run on a seed. */
export function newGame(seed) {
  const world = generateWorld(seed);
  const state = {
    seed,
    world,
    screen: 'title', // title | flight | chart | help | docked | over | won
    previousScreen: 'flight',
    time: 0, // seconds of flight this run
    ship: {
      x: world.start.x,
      y: world.start.y,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 4,
      radius: 16,
    },
    resources: {
      fuel: 100,
      maxFuel: 100,
      hull: 100,
      maxHull: 100,
      helium: 6,
      alloys: 4,
      data: 0,
      credits: 140,
    },
    upgrades: { tank: 0, hull: 0, scanner: 0, engine: 0 },
    charted: 0,
    log: [],
    selectedId: null,
    nearId: null,
    dockedId: null,
    survey: null, // { siteId, progress } while a survey scan runs
    message: null, // { text, until } transient centre-screen note
    stats: { surveys: 0, mined: 0, dockings: 0, distance: 0, stormsBraved: 0 },
    outcome: null, // 'won' | 'destroyed' | 'stranded'
    muted: false,
  };
  addLog(state, 'chart', 'Undocked from Lantern Dock. The Reach is uncharted; make it otherwise.');
  addLog(state, 'objective', `Objective: chart ${OBJECTIVE_CHARTED} sites, then reach the Core Beacon.`);
  return state;
}

/** Append a discovery-log entry, stamped with mission time. */
export function addLog(state, kind, text) {
  const totalSeconds = Math.floor(state.time);
  const stamp = `T+${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
  state.log.push({ kind, text, stamp });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

/** Show a transient note in the middle of the screen. */
export function showMessage(state, text, seconds = 2.6) {
  state.message = { text, until: state.time + seconds };
}

/** Sites charted so far, and how many the objective wants. */
export function objectiveProgress(state) {
  return { charted: state.charted, needed: OBJECTIVE_CHARTED, total: chartableSites(state.world).length };
}

/** True once enough sites are charted that the Beacon will answer. */
export function beaconReady(state) {
  return state.charted >= OBJECTIVE_CHARTED;
}

/** Cost of the next level of an upgrade track. */
export function upgradeCost(state, upgrade) {
  return upgrade.baseCost + state.upgrades[upgrade.id] * 70;
}

/** Apply a bought upgrade level to the ship's caps and rates. */
export function applyUpgrade(state, upgradeId) {
  state.upgrades[upgradeId] += 1;
  const r = state.resources;
  if (upgradeId === 'tank') {
    r.maxFuel += 40;
    r.fuel = Math.min(r.maxFuel, r.fuel + 40);
  } else if (upgradeId === 'hull') {
    r.maxHull += 40;
    r.hull = Math.min(r.maxHull, r.hull + 40);
  }
}

/** Final score for the end screens: charting first, thrift second. */
export function finalScore(state) {
  const r = state.resources;
  const base = state.charted * 250 + r.data * 4 + r.credits + r.helium * 12 + r.alloys * 9;
  const timeBonus = state.outcome === 'won' ? Math.max(0, 900 - Math.floor(state.time)) : 0;
  return base + timeBonus;
}

/** Rank title for the end screens, by score. */
export function rankTitle(score) {
  if (score >= 5200) return 'Master Cartographer of the Reach';
  if (score >= 4200) return 'Senior Surveyor';
  if (score >= 3200) return 'Chartmaker First Class';
  if (score >= 2200) return 'Surveyor';
  if (score >= 1200) return 'Apprentice Chartmaker';
  return 'Drifter';
}

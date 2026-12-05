// ship.js — flight physics and everything the ship can do at a site:
// survey planets and derelicts, mine asteroid fields, dock to refuel,
// repair, sell the chart and buy upgrades.

import { dist, PLANET_KINDS, WORLD } from './world.js';
import { addLog, showMessage, beaconReady, upgradeCost, applyUpgrade, UPGRADES } from './state.js';
import { makeRng, intIn } from './rng.js';

const BASE_THRUST = 190; // px/s^2
const DRAG = 0.55; // velocity kept per second is exp(-DRAG*dt)
const FUEL_PER_SECOND = 1.55;
const SURVEY_SECONDS = 2.4;
const MINE_SECONDS = 1.8;

/** How close the ship must be to work a site, by site kind. */
export function interactRange(site) {
  if (site.kind === 'planet') return site.radius + 130;
  if (site.kind === 'field') return site.radius * 0.72;
  if (site.kind === 'station') return site.radius + 95;
  if (site.kind === 'beacon') return site.radius + 120;
  return site.radius + 85;
}

/** The nearest site the ship could interact with right now, or null. */
export function nearestSite(state) {
  const { ship, world } = state;
  let best = null;
  let bestDistance = Infinity;
  const sites = [...world.planets, ...world.stations, ...world.fields, ...world.derelicts, world.beacon];
  for (const site of sites) {
    const d = dist(ship.x, ship.y, site.x, site.y);
    if (d < interactRange(site) && d < bestDistance) {
      best = site;
      bestDistance = d;
    }
  }
  return best;
}

/** The verb the interact key performs at a site, for the prompt line. */
export function interactVerb(state, site) {
  if (!site) return null;
  if (site.kind === 'station') return `Dock at ${site.name}`;
  if (site.kind === 'field') return 'Mine the field';
  if (site.kind === 'beacon') return beaconReady(state) ? 'Answer the Core Beacon' : 'Hail the Core Beacon';
  if (site.surveyed) return `${site.name} — already charted`;
  return site.kind === 'derelict' ? `Salvage ${site.name}` : `Survey ${site.name}`;
}

/**
 * Advance flight by dt seconds. `input` carries thrust axes (-1..1),
 * boost, and whether the interact key is held. Returns event names the
 * caller turns into sound: 'survey-done', 'mined', 'hurt', 'docked', ...
 */
export function stepShip(state, input, dt) {
  const events = [];
  const { ship, resources: r } = state;
  state.time += dt;

  // --- thrust -------------------------------------------------------------
  const engineLevel = state.upgrades.engine;
  const thrustPower = BASE_THRUST * (1 + engineLevel * 0.25) * (input.boost ? 1.7 : 1);
  const ax = input.thrustX * thrustPower;
  const ay = input.thrustY * thrustPower;
  const thrusting = (ax !== 0 || ay !== 0) && r.fuel > 0;
  if (thrusting) {
    ship.vx += ax * dt;
    ship.vy += ay * dt;
    const burn = FUEL_PER_SECOND * (input.boost ? 2.1 : 1) * (1 - engineLevel * 0.12);
    r.fuel = Math.max(0, r.fuel - burn * dt);
    ship.angle = Math.atan2(ay, ax);
  }
  const keep = Math.exp(-DRAG * dt);
  ship.vx *= keep;
  ship.vy *= keep;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  state.stats.distance += Math.hypot(ship.vx, ship.vy) * dt;

  // Soft world edge: push back rather than letting the ship leave the Reach.
  const margin = 60;
  if (ship.x < margin) { ship.x = margin; ship.vx = Math.abs(ship.vx) * 0.4; }
  if (ship.y < margin) { ship.y = margin; ship.vy = Math.abs(ship.vy) * 0.4; }
  if (ship.x > WORLD.width - margin) { ship.x = WORLD.width - margin; ship.vx = -Math.abs(ship.vx) * 0.4; }
  if (ship.y > WORLD.height - margin) { ship.y = WORLD.height - margin; ship.vy = -Math.abs(ship.vy) * 0.4; }

  // --- hazards ------------------------------------------------------------
  const speed = Math.hypot(ship.vx, ship.vy);
  for (const field of state.world.fields) {
    if (dist(ship.x, ship.y, field.x, field.y) < field.radius && speed > 150) {
      r.hull = Math.max(0, r.hull - (speed - 150) * 0.02 * dt * 10);
      if (!field.warnedAt || state.time - field.warnedAt > 4) {
        field.warnedAt = state.time;
        addLog(state, 'hazard', 'Hull scraping through the asteroid field. Slow down to mine safely.');
        events.push('hurt');
      }
    }
  }
  for (const storm of state.world.storms) {
    storm.x += storm.vx * dt;
    storm.y += storm.vy * dt;
    if (storm.x < 200 || storm.x > WORLD.width - 200) storm.vx *= -1;
    if (storm.y < 200 || storm.y > WORLD.height - 200) storm.vy *= -1;
    if (dist(ship.x, ship.y, storm.x, storm.y) < storm.radius) {
      r.hull = Math.max(0, r.hull - 3.2 * dt);
      if (!storm.warnedAt || state.time - storm.warnedAt > 5) {
        storm.warnedAt = state.time;
        state.stats.stormsBraved += 1;
        addLog(state, 'hazard', 'Ion storm chewing the hull. Get clear of the violet cloud.');
        events.push('hurt');
      }
    }
  }

  // --- interaction --------------------------------------------------------
  const near = nearestSite(state);
  state.nearId = near ? near.id : null;
  if (near && !state.selectedId) state.selectedId = near.id;

  if (state.survey) {
    const site = findSite(state, state.survey.siteId);
    if (!site || dist(ship.x, ship.y, site.x, site.y) > interactRange(site) + 40 || !input.interact) {
      state.survey = null;
      showMessage(state, 'Survey interrupted — hold position and keep E held.');
    } else {
      state.survey.progress += dt / (site.kind === 'field' ? MINE_SECONDS : SURVEY_SECONDS);
      if (state.survey.progress >= 1) {
        state.survey = null;
        events.push(completeSiteWork(state, site));
      }
    }
  } else if (input.interactPressed && near) {
    events.push(beginSiteWork(state, near));
  }

  // --- endings ------------------------------------------------------------
  if (r.hull <= 0 && !state.outcome) {
    state.outcome = 'destroyed';
    state.screen = 'over';
    addLog(state, 'hazard', 'Hull integrity lost. The Meridian breaks up over an uncharted world.');
    events.push('destroyed');
  } else if (r.fuel <= 0 && speed < 6 && !state.outcome) {
    const dock = state.world.stations.some((s) => dist(ship.x, ship.y, s.x, s.y) < interactRange(s) + 30);
    if (!dock) {
      state.outcome = 'stranded';
      state.screen = 'over';
      addLog(state, 'hazard', 'Tanks dry, no dock in reach. The Meridian drifts, a new derelict for someone else to chart.');
      events.push('stranded');
    }
  }
  return events;
}

/** Look a site up by id across every site list. */
export function findSite(state, id) {
  const w = state.world;
  return [...w.planets, ...w.stations, ...w.fields, ...w.derelicts, w.beacon].find((s) => s.id === id) || null;
}

function beginSiteWork(state, site) {
  if (site.kind === 'station') {
    state.screen = 'docked';
    state.dockedId = site.id;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.stats.dockings += 1;
    if (!site.surveyed) {
      site.surveyed = true;
      addLog(state, 'dock', `Docked at ${site.name}. ${site.finding}`);
    } else {
      addLog(state, 'dock', `Docked at ${site.name}.`);
    }
    return 'docked';
  }
  if (site.kind === 'beacon') {
    if (beaconReady(state)) {
      state.outcome = 'won';
      state.screen = 'won';
      site.surveyed = true;
      addLog(state, 'objective', site.finding);
      return 'won';
    }
    showMessage(state, `The Beacon is silent. Chart ${12 - state.charted} more sites first.`, 3.2);
    addLog(state, 'objective', `Hailed the Core Beacon too early: ${state.charted}/12 sites charted.`);
    return 'denied';
  }
  if (site.kind !== 'field' && site.surveyed) {
    showMessage(state, `${site.name} is already on the chart.`);
    return 'denied';
  }
  state.survey = { siteId: site.id, progress: 0 };
  return site.kind === 'field' ? 'mining' : 'surveying';
}

function completeSiteWork(state, site) {
  const r = state.resources;
  const rng = makeRng((state.seed ^ (site.seed || site.id.length * 7919) ^ state.stats.surveys * 131) >>> 0);
  if (site.kind === 'field') {
    const alloys = intIn(rng, 3, 7);
    r.alloys += alloys;
    state.stats.mined += 1;
    addLog(state, 'mine', `Mined ${alloys} alloys from the field. Cargo clamps full of bright rubble.`);
    showMessage(state, `+${alloys} alloys`);
    return 'mined';
  }
  site.surveyed = true;
  state.charted += 1;
  state.stats.surveys += 1;
  const system = state.world.systems.find((s) => s.id === site.systemId);
  if (system && system.planetIds.every((id) => findSite(state, id)?.surveyed)) system.charted = true;

  let dataGain;
  let heliumGain;
  let alloyGain;
  if (site.kind === 'derelict') {
    dataGain = intIn(rng, 22, 38);
    heliumGain = intIn(rng, 2, 6);
    alloyGain = intIn(rng, 4, 9);
    const credits = intIn(rng, 40, 90);
    r.credits += credits;
    addLog(state, 'find', `Salvaged ${site.name}: +${dataGain} data, +${credits} credits from her strongbox.`);
  } else {
    const yields = PLANET_KINDS[site.planetKind].yields;
    dataGain = intIn(rng, yields.data[0], yields.data[1]);
    heliumGain = intIn(rng, yields.helium[0], yields.helium[1]);
    alloyGain = intIn(rng, yields.alloys[0], yields.alloys[1]);
    addLog(state, 'find', `Charted ${site.name} (${PLANET_KINDS[site.planetKind].label.toLowerCase()}): +${dataGain} data.`);
  }
  if (state.upgrades.scanner > 0) dataGain = Math.round(dataGain * (1 + state.upgrades.scanner * 0.5));
  r.data += dataGain;
  r.helium += heliumGain;
  r.alloys += alloyGain;
  addLog(state, 'log', site.finding);
  showMessage(state, `${site.name} charted — ${state.charted}/12 sites`);
  if (beaconReady(state)) {
    addLog(state, 'objective', 'Twelve sites charted. The Core Beacon will answer now — fly north-east.');
    showMessage(state, 'Objective complete: reach the Core Beacon', 4);
  }
  return 'survey-done';
}

/**
 * Dock services, driven by number keys while docked.
 * Returns an event name for sound, or null when nothing happened.
 */
export function dockAction(state, actionId) {
  const r = state.resources;
  if (actionId === 'refuel') {
    const missing = Math.ceil(r.maxFuel - r.fuel);
    const cost = Math.min(r.credits, missing);
    if (missing <= 0) { showMessage(state, 'Tanks already full.'); return 'denied'; }
    if (cost <= 0) { showMessage(state, 'No credits for fuel. Sell data or helium first.'); return 'denied'; }
    r.credits -= cost;
    r.fuel += cost;
    addLog(state, 'dock', `Took on ${cost} fuel for ${cost} credits.`);
    return 'bought';
  }
  if (actionId === 'repair') {
    const missing = Math.ceil(r.maxHull - r.hull);
    const cost = Math.min(r.credits, missing * 2);
    if (missing <= 0) { showMessage(state, 'Hull already sound.'); return 'denied'; }
    if (cost <= 0) { showMessage(state, 'No credits for repairs.'); return 'denied'; }
    const repaired = Math.floor(cost / 2);
    r.credits -= repaired * 2;
    r.hull += repaired;
    addLog(state, 'dock', `Patched ${repaired} hull for ${repaired * 2} credits.`);
    return 'bought';
  }
  if (actionId === 'sell') {
    const value = r.data * 3 + r.helium * 14 + r.alloys * 11;
    if (value <= 0) { showMessage(state, 'Nothing in the hold to sell.'); return 'denied'; }
    addLog(state, 'dock', `Sold the chart and cargo for ${value} credits.`);
    r.credits += value;
    r.data = 0;
    r.helium = 0;
    r.alloys = 0;
    return 'sold';
  }
  const upgrade = UPGRADES.find((u) => u.id === actionId);
  if (upgrade) {
    const cost = upgradeCost(state, upgrade);
    if (r.credits < cost) {
      showMessage(state, `${upgrade.name} costs ${cost} credits — the hold is short.`);
      return 'denied';
    }
    r.credits -= cost;
    applyUpgrade(state, upgrade.id);
    addLog(state, 'dock', `Fitted ${upgrade.name} (level ${state.upgrades[upgrade.id]}). ${upgrade.blurb}.`);
    return 'bought';
  }
  return null;
}

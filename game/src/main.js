// main.js — boot, the frame loop, screen routing and screenshot staging.
// Starfall Cartographer: chart twelve sites in the Shattered Reach, then
// answer the Core Beacon. WASD thrust, E to survey/dock, M for the chart.

import { newGame, addLog, showMessage } from './state.js';
import { stepShip, dockAction, findSite, interactRange } from './ship.js';
import { allSites, chartableSites } from './world.js';
import {
  cameraFor, drawBackdrop, drawPlanet, drawStation, drawDerelict, drawField,
  drawStorm, drawBeacon, drawShip, drawSurveyScan, drawSelection, resetRenderCaches,
} from './render.js';
import {
  drawResourceBar, drawObjective, drawLog, drawSiteCard, drawInteractPrompt,
  drawMessage, drawMinimap, drawControlsHint,
} from './hud.js';
import { drawTitle, drawChart, drawHelp, drawDocked, drawEnd } from './screens.js';
import { Input } from './input.js';
import { ShipAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = new Input(canvas);
const audio = new ShipAudio();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot'); // cover | flight | survey | chart
const seedParam = Number(params.get('seed'));
let seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : Math.floor(Math.random() * 1_000_000) + 1;

let state = newGame(seed);
let viewW = 1280;
let viewH = 800;
let paused = false;
let restartArmedUntil = 0;
const SHOT_TIME = 14.25; // frozen animation clock for staged screenshots

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function startRun(newSeed) {
  seed = newSeed;
  resetRenderCaches();
  state = newGame(seed);
  state.screen = 'flight';
  paused = false;
  audio.play('launch');
  announce('Launched. Chart twelve sites, then reach the Core Beacon.');
}

function announce(text) {
  statusLine.textContent = text;
}

/** Click-to-select: nearest site within reach of the cursor, else clear. */
function handleClick(cam) {
  const wx = input.mouse.x + cam.x;
  const wy = input.mouse.y + cam.y;
  let best = null;
  let bestDistance = 110;
  for (const site of allSites(state.world)) {
    const d = Math.hypot(site.x - wx, site.y - wy);
    if (d < bestDistance + site.radius * 0.5) {
      best = site;
      bestDistance = d;
    }
  }
  state.selectedId = best ? best.id : null;
  if (best) announce(`Selected ${best.name}.`);
}

function update(dt) {
  const screen = state.screen;
  if (input.wasPressed('enter') || (screen === 'title' && input.mouse.clicked)) {
    if (screen === 'title') startRun(seed);
    else if (screen === 'over' || screen === 'won') startRun(Math.floor(Math.random() * 1_000_000) + 1);
  }
  if (input.wasPressed('m', 'tab')) {
    if (screen === 'flight') state.screen = 'chart';
    else if (screen === 'chart') state.screen = 'flight';
  }
  if (input.wasPressed('h')) {
    if (screen === 'flight' || screen === 'chart') {
      state.previousScreen = screen;
      state.screen = 'help';
    } else if (screen === 'help') {
      state.screen = state.previousScreen;
    }
  }
  if (input.wasPressed('escape')) {
    if (screen === 'chart' || screen === 'help') state.screen = 'flight';
    else if (screen === 'docked') undock();
  }
  if (input.wasPressed('p') && screen === 'flight') paused = !paused;
  if (input.wasPressed('r') && screen === 'flight') {
    if (state.time < restartArmedUntil) startRun(Math.floor(Math.random() * 1_000_000) + 1);
    else {
      restartArmedUntil = state.time + 3;
      showMessage(state, 'Press R again to abandon this run', 3);
    }
  }

  if (state.screen === 'docked') {
    updateDocked();
    return;
  }
  if (state.screen !== 'flight' || paused) {
    audio.setThrust(0);
    return;
  }

  const axes = input.thrustAxes();
  const boost = input.held('shift');
  const events = stepShip(state, {
    thrustX: axes.x,
    thrustY: axes.y,
    boost,
    interact: input.held('e'),
    interactPressed: input.wasPressed('e'),
  }, dt);
  for (const event of events) {
    audio.play(event);
    const last = state.log[state.log.length - 1];
    if (last) announce(last.text);
  }
  const thrusting = (axes.x !== 0 || axes.y !== 0) && state.resources.fuel > 0;
  audio.setThrust(thrusting ? (boost ? 1 : 0.55) : 0);
  state.thrusting = thrusting;

  const cam = cameraFor(state, viewW, viewH);
  if (input.mouse.clicked) handleClick(cam);
}

function updateDocked() {
  const actions = { f: 'refuel', g: 'repair', v: 'sell', 1: 'tank', 2: 'hull', 3: 'scanner', 4: 'engine' };
  for (const [key, action] of Object.entries(actions)) {
    if (input.wasPressed(key)) {
      const event = dockAction(state, action);
      if (event) audio.play(event);
    }
  }
  if (input.wasPressed('e')) undock();
}

function undock() {
  state.screen = 'flight';
  state.dockedId = null;
  const station = state.world.stations[0];
  void station;
  addLog(state, 'dock', 'Undocked. The Reach does not wait.');
  audio.play('launch');
}

/** Draw the flight view: world, then HUD. */
function drawFlight(t) {
  const cam = cameraFor(state, viewW, viewH);
  drawBackdrop(ctx, state, cam, viewW, viewH, t);
  const world = state.world;
  const onScreen = (x, y, pad = 260) =>
    x - cam.x > -pad && y - cam.y > -pad && x - cam.x < viewW + pad && y - cam.y < viewH + pad;

  // System anchor stars, soft and distant.
  for (const system of world.systems) {
    if (!onScreen(system.x, system.y, 120)) continue;
    const sx = system.x - cam.x;
    const sy = system.y - cam.y;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, system.starRadius * 3.2);
    glow.addColorStop(0, `hsla(${system.starHue}, 95%, 82%, 0.9)`);
    glow.addColorStop(0.25, `hsla(${system.starHue}, 90%, 65%, 0.35)`);
    glow.addColorStop(1, `hsla(${system.starHue}, 90%, 60%, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, system.starRadius * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, system.starRadius * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const field of world.fields) {
    if (onScreen(field.x, field.y, 320)) drawField(ctx, field, cam, t);
  }
  for (const storm of world.storms) {
    if (onScreen(storm.x, storm.y, 420)) drawStorm(ctx, storm, storm.x - cam.x, storm.y - cam.y, t);
  }
  for (const planet of world.planets) {
    if (onScreen(planet.x, planet.y, 340)) {
      drawPlanet(ctx, planet, planet.x - cam.x, planet.y - cam.y, t);
    }
  }
  for (const derelict of world.derelicts) {
    if (onScreen(derelict.x, derelict.y)) drawDerelict(ctx, derelict, derelict.x - cam.x, derelict.y - cam.y, t);
  }
  for (const station of world.stations) {
    if (onScreen(station.x, station.y)) drawStation(ctx, station, station.x - cam.x, station.y - cam.y, t);
  }
  if (onScreen(world.beacon.x, world.beacon.y, 420)) {
    drawBeacon(ctx, world.beacon, world.beacon.x - cam.x, world.beacon.y - cam.y, t, state.charted >= 12);
  }

  // Selection brackets + a faint course line from ship to selected site.
  const selected = state.selectedId ? findSite(state, state.selectedId) : null;
  if (selected) {
    ctx.strokeStyle = 'rgba(255,210,122,0.35)';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(state.ship.x - cam.x, state.ship.y - cam.y);
    ctx.lineTo(selected.x - cam.x, selected.y - cam.y);
    ctx.stroke();
    ctx.setLineDash([]);
    drawSelection(ctx, selected.x - cam.x, selected.y - cam.y, selected.radius, t);
  }

  if (state.survey) {
    const site = findSite(state, state.survey.siteId);
    if (site) {
      drawSurveyScan(ctx, site.x - cam.x, site.y - cam.y, site.radius, state.survey.progress, t);
    }
  }

  drawShip(ctx, state, state.ship.x - cam.x, state.ship.y - cam.y, t, Boolean(state.thrusting));

  drawResourceBar(ctx, state, viewW);
  drawObjective(ctx, state);
  drawLog(ctx, state, viewW, viewH);
  drawSiteCard(ctx, state, viewH);
  drawInteractPrompt(ctx, state, viewW, viewH);
  drawMessage(ctx, state, viewW, viewH);
  drawMinimap(ctx, state, viewW, viewH);
  drawControlsHint(ctx, viewW, viewH);
  if (paused) {
    ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8f1ff';
    ctx.fillText('PAUSED', viewW / 2, viewH / 2);
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#9fb4d8';
    ctx.fillText('P to resume', viewW / 2, viewH / 2 + 34);
  }
}

function draw(t) {
  switch (state.screen) {
    case 'title':
      drawTitle(ctx, state, viewW, viewH, t);
      break;
    case 'chart':
      drawChart(ctx, state, viewW, viewH, t);
      break;
    case 'help':
      drawHelp(ctx, state, viewW, viewH, t);
      break;
    case 'docked':
      drawFlight(t);
      drawDocked(ctx, state, viewW, viewH, t);
      break;
    case 'over':
    case 'won':
      drawEnd(ctx, state, viewW, viewH, t);
      break;
    default:
      drawFlight(t);
      break;
  }
}

/**
 * Screenshot staging (?shot=flight&seed=7): a real mid-run state of the
 * game's own code — resources earned, log written, sites charted — frozen
 * so the maker's screenshots are stable renders, never composites.
 */
function stageShot(mode) {
  const world = state.world;
  const r = state.resources;
  const chartSome = (count) => {
    const sites = chartableSites(world);
    for (let i = 0; i < Math.min(count, sites.length); i++) sites[i].surveyed = true;
    state.charted = count;
    state.stats.surveys = count;
    for (const system of world.systems) {
      system.charted = system.planetIds.every((id) => findSite(state, id)?.surveyed);
    }
  };
  const fillLog = () => {
    state.log = [];
    const entries = [
      [12, 'chart', 'Undocked from Lantern Dock. The Reach is uncharted; make it otherwise.'],
      [148, 'find', 'Charted Velara II (lush world): +21 data.'],
      [151, 'log', 'Breathable air and green seas. The cartographers will fight over this one.'],
      [286, 'mine', 'Mined 6 alloys from the field. Cargo clamps full of bright rubble.'],
      [419, 'find', 'Salvaged SSV Hollow Psalm: +31 data, +64 credits from her strongbox.'],
      [540, 'dock', 'Docked at Wayfarer’s Rest. Sold the chart and cargo for 412 credits.'],
      [688, 'find', 'Charted Koruna III (crystal world): +27 data.'],
      [692, 'log', 'Crystal forests chiming in the solar wind. Data like music.'],
    ];
    for (const [at, kind, text] of entries) {
      state.time = at;
      addLog(state, kind, text);
    }
    state.time = 754;
  };
  const fillResources = () => {
    r.fuel = 73;
    r.hull = 88;
    r.helium = 24;
    r.alloys = 17;
    r.data = 132;
    r.credits = 486;
  };

  if (mode === 'cover') {
    state.screen = 'title';
    return;
  }
  if (mode === 'flight') {
    // Pick the hero planet first so charting never claims it, then chart
    // seven other sites for the objective tracker and log to agree with.
    const hero = world.planets.find((p) => p.ringed && ['lush', 'ocean', 'crystal', 'gas'].includes(p.planetKind))
      || world.planets.find((p) => p.ringed)
      || world.planets[10];
    const others = chartableSites(world).filter((s) => s !== hero);
    for (let i = 0; i < 7 && i < others.length; i++) others[i].surveyed = true;
    state.charted = 7;
    state.stats.surveys = 7;
    for (const system of world.systems) {
      system.charted = system.planetIds.every((id) => findSite(state, id)?.surveyed);
    }
    fillLog();
    fillResources();
    // Ship south-east of the planet, so the planet sits centre-left in frame,
    // clear of the log panel, with the course line crossing the view.
    state.ship.x = hero.x + 345;
    state.ship.y = hero.y + 150;
    state.ship.angle = Math.atan2(hero.y - state.ship.y, hero.x - state.ship.x);
    state.ship.vx = -96;
    state.ship.vy = -54;
    state.thrusting = true;
    state.selectedId = hero.id;
    state.nearId = null;
    state.screen = 'flight';
    return;
  }
  if (mode === 'survey') {
    chartSome(8);
    fillLog();
    fillResources();
    const target = world.planets.find((p) => (p.planetKind === 'lush' || p.planetKind === 'crystal') && !p.surveyed)
      || world.planets.find((p) => !p.surveyed)
      || world.planets[3];
    const range = interactRange(target) - 46;
    state.ship.x = target.x - range * 0.82;
    state.ship.y = target.y + range * 0.57;
    state.ship.angle = Math.atan2(target.y - state.ship.y, target.x - state.ship.x);
    state.thrusting = false;
    state.selectedId = target.id;
    state.nearId = target.id;
    state.survey = { siteId: target.id, progress: 0.58 };
    addLog(state, 'chart', `Surveying ${target.name} — holding position in the scan ring.`);
    state.screen = 'flight';
    return;
  }
  if (mode === 'chart') {
    chartSome(9);
    fillLog();
    fillResources();
    state.ship.x = 2100;
    state.ship.y = 1500;
    state.ship.angle = -0.6;
    state.screen = 'chart';
  }
}

if (shotMode) stageShot(shotMode);

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (shotMode) {
    draw(SHOT_TIME);
  } else {
    update(dt);
    draw(state.time + performance.now() / 1000 % 1000);
    input.endFrame();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Sound wakes on the first gesture, per browser policy.
window.addEventListener('keydown', () => audio.wake(), { once: false });
canvas.addEventListener('mousedown', () => audio.wake());

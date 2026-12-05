// hud.js — the flight HUD: resource figures across the top, the discovery
// log down the right side, the selected site's card, the interact prompt,
// the objective tracker and the minimap. Big numbers, readable at a glance.

import { roundRect, hexToRgba } from './render.js';
import { PLANET_KINDS, WORLD } from './world.js';
import { objectiveProgress, beaconReady } from './state.js';
import { interactVerb, findSite } from './ship.js';

const PANEL = 'rgba(8,14,32,0.78)';
const PANEL_EDGE = 'rgba(120,170,235,0.45)';
const INK = '#e8f1ff';
const DIM = '#9fb4d8';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

/** One resource readout: label, big figure, and a bar when it has a cap. */
function resourceReadout(ctx, x, y, label, value, colour, fraction = null) {
  ctx.textAlign = 'left';
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText(label, x, y);
  ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = colour;
  ctx.fillText(String(value), x, y + 26);
  if (fraction !== null) {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(ctx, x, y + 34, 86, 6, 3);
    ctx.fill();
    ctx.fillStyle = colour;
    roundRect(ctx, x, y + 34, Math.max(4, 86 * Math.min(1, fraction)), 6, 3);
    ctx.fill();
  }
}

/** The top bar: fuel, hull and cargo figures, plus mission clock. */
export function drawResourceBar(ctx, state, viewW) {
  const r = state.resources;
  panel(ctx, 14, 12, 716, 64);
  const fuelColour = r.fuel < 22 ? '#ff7a6b' : '#ffd27a';
  const hullColour = r.hull < 30 ? '#ff7a6b' : '#8fe3b0';
  resourceReadout(ctx, 30, 32, 'FUEL', Math.ceil(r.fuel), fuelColour, r.fuel / r.maxFuel);
  resourceReadout(ctx, 142, 32, 'HULL', Math.ceil(r.hull), hullColour, r.hull / r.maxHull);
  resourceReadout(ctx, 254, 32, 'HELIUM-3', r.helium, '#8cf0ff');
  resourceReadout(ctx, 356, 32, 'ALLOYS', r.alloys, '#ffb37a');
  resourceReadout(ctx, 448, 32, 'DATA', r.data, '#c9a6ff');
  resourceReadout(ctx, 530, 32, 'CREDITS', r.credits, '#ffe98a');
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  ctx.textAlign = 'right';
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('MISSION TIME', 714, 32);
  ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`, 714, 58);
  void viewW;
}

/** Objective tracker under the resource bar. */
export function drawObjective(ctx, state) {
  const { charted, needed } = objectiveProgress(state);
  const ready = beaconReady(state);
  panel(ctx, 14, 86, 430, 44);
  ctx.textAlign = 'left';
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('OBJECTIVE', 30, 104);
  ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = ready ? '#8cf0ff' : INK;
  ctx.fillText(
    ready ? 'Reach the Core Beacon (north-east)' : `Chart sites: ${charted} / ${needed}`,
    30,
    124,
  );
  // Progress pips.
  for (let i = 0; i < needed; i++) {
    ctx.fillStyle = i < charted ? '#7df0c8' : 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.arc(322 + i * 10, 117, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

const LOG_COLOURS = {
  chart: '#8cf0ff',
  objective: '#ffe98a',
  find: '#8fe3b0',
  log: '#c9d8f2',
  mine: '#ffb37a',
  dock: '#ffd27a',
  hazard: '#ff8a7a',
};

/** The discovery log: the last entries, newest at the bottom. */
export function drawLog(ctx, state, viewW, viewH) {
  const w = 348;
  const x = viewW - w - 14;
  const entries = state.log.slice(-7);
  const lineH = 30;
  const h = 40 + entries.length * lineH;
  const y = 86;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('DISCOVERY LOG', x + 16, y + 24);
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'right';
  ctx.fillText(`${state.charted} sites charted`, x + w - 16, y + 24);
  ctx.textAlign = 'left';
  entries.forEach((entry, i) => {
    const ey = y + 48 + i * lineH;
    ctx.fillStyle = LOG_COLOURS[entry.kind] || INK;
    ctx.beginPath();
    ctx.arc(x + 20, ey - 4, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText(entry.stamp, x + 30, ey);
    ctx.font = '500 12.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#dbe7fa';
    wrapText(ctx, entry.text, x + 74, ey, w - 90, 15, 2);
  });
  void viewH;
}

/** Word-wrap into at most maxLines lines, ellipsising only if words remain. */
export function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  let consumed = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = trial;
    }
    consumed++;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (consumed < words.length && lines.length === maxLines) {
    let last = lines[maxLines - 1].replace(/[.…]+$/, '');
    while (ctx.measureText(`${last}…`).width > maxWidth && last.length > 4) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight));
  return lines.length;
}

/** Card for the selected site: what it is, how far, what it yields. */
export function drawSiteCard(ctx, state, viewH) {
  const site = state.selectedId ? findSite(state, state.selectedId) : null;
  if (!site) return;
  const x = 14;
  const h = 118;
  const y = viewH - h - 14;
  panel(ctx, x, y, 372, h);
  const distance = Math.round(Math.hypot(site.x - state.ship.x, site.y - state.ship.y) / 10);
  ctx.textAlign = 'left';
  ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(site.name, x + 16, y + 30);
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  const kindLabel = site.kind === 'planet'
    ? PLANET_KINDS[site.planetKind].label
    : { station: 'Dock — fuel, repairs, trade', field: 'Asteroid field — mine alloys', derelict: 'Derelict — salvage', beacon: 'The way home' }[site.kind];
  ctx.fillText(`${kindLabel} · ${distance} km`, x + 16, y + 50);
  ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#dbe7fa';
  const blurb = site.surveyed && site.kind !== 'station'
    ? 'Charted. The log holds what we found here.'
    : site.finding;
  wrapText(ctx, blurb, x + 16, y + 72, 340, 17, 2);
  if (site.kind === 'planet' && !site.surveyed) {
    const yields = PLANET_KINDS[site.planetKind].yields;
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7df0c8';
    ctx.fillText(
      `Survey yields ~${yields.data[0]}–${yields.data[1]} data · ${yields.helium[0]}–${yields.helium[1]} He-3 · ${yields.alloys[0]}–${yields.alloys[1]} alloys`,
      x + 16,
      y + h - 12,
    );
  }
}

/** The "hold E" prompt when a site is in range. */
export function drawInteractPrompt(ctx, state, viewW, viewH) {
  const near = state.nearId ? findSite(state, state.nearId) : null;
  if (!near || state.survey) return;
  const verb = interactVerb(state, near);
  if (!verb) return;
  ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
  const text = `Hold E — ${verb}`;
  const w = ctx.measureText(text).width + 44;
  const x = viewW / 2 - w / 2;
  const y = viewH - 74;
  panel(ctx, x, y, w, 40);
  ctx.fillStyle = '#ffd27a';
  roundRect(ctx, x + 10, y + 8, 24, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#231803';
  ctx.textAlign = 'center';
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('E', x + 22, y + 25);
  ctx.textAlign = 'left';
  ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(verb, x + 44, y + 26);
}

/** Transient centre-screen message. */
export function drawMessage(ctx, state, viewW, viewH) {
  if (!state.message || state.time > state.message.until) return;
  ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
  const w = ctx.measureText(state.message.text).width + 56;
  const x = viewW / 2 - w / 2;
  const y = viewH * 0.2;
  ctx.fillStyle = 'rgba(8,14,32,0.82)';
  roundRect(ctx, x, y, w, 52, 14);
  ctx.fill();
  ctx.strokeStyle = hexToRgba('#7df0c8', 0.6);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eafff4';
  ctx.fillText(state.message.text, viewW / 2, y + 35);
}

/** Minimap: the whole Reach in miniature, ship as a bright wedge. */
export function drawMinimap(ctx, state, viewW, viewH) {
  const w = 252;
  const h = Math.round(w * (WORLD.height / WORLD.width));
  const x = viewW - w - 14;
  const y = viewH - h - 14;
  // Near-opaque backing: the map must read over planets and nebula alike.
  ctx.fillStyle = 'rgba(6,10,24,0.94)';
  roundRect(ctx, x, y, w, h + 26, 12);
  ctx.fill();
  panel(ctx, x, y, w, h + 26);
  ctx.textAlign = 'left';
  ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('SHATTERED REACH', x + 12, y + 17);
  const mx = (wx) => x + 8 + (wx / WORLD.width) * (w - 16);
  const my = (wy) => y + 24 + (wy / WORLD.height) * (h - 6);
  for (const storm of state.world.storms) {
    ctx.fillStyle = 'rgba(160,90,255,0.35)';
    ctx.beginPath();
    ctx.arc(mx(storm.x), my(storm.y), 9, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const planet of state.world.planets) {
    ctx.fillStyle = planet.surveyed ? '#7df0c8' : 'rgba(190,215,255,0.75)';
    ctx.beginPath();
    ctx.arc(mx(planet.x), my(planet.y), planet.surveyed ? 3 : 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const station of state.world.stations) {
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(mx(station.x) - 3, my(station.y) - 3, 6, 6);
  }
  const beacon = state.world.beacon;
  ctx.fillStyle = beaconReady(state) ? '#8cf0ff' : '#5d7196';
  ctx.beginPath();
  ctx.arc(mx(beacon.x), my(beacon.y), 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,240,255,0.7)';
  ctx.beginPath();
  ctx.arc(mx(beacon.x), my(beacon.y), 8, 0, Math.PI * 2);
  ctx.stroke();
  // Ship wedge.
  ctx.save();
  ctx.translate(mx(state.ship.x), my(state.ship.y));
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, -4.4);
  ctx.lineTo(-5, 4.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Controls reminder, bottom centre, small. */
export function drawControlsHint(ctx, viewW, viewH) {
  ctx.font = '600 12.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(200,218,248,0.75)';
  ctx.fillText('WASD / arrows thrust · Shift boost · E survey / dock · click a site to select · M star chart · H help', viewW / 2, viewH - 16);
}

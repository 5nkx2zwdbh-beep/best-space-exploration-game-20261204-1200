// screens.js — full-screen views: the title cover, the star chart, help,
// the dock services board, and the end-of-run report.

import { drawBackdrop, drawPlanet, drawShip, roundRect } from './render.js';
import { WORLD } from './world.js';
import { UPGRADES, upgradeCost, finalScore, rankTitle, objectiveProgress } from './state.js';
import { wrapText } from './hud.js';

const INK = '#e8f1ff';
const DIM = '#9fb4d8';

/** The cover: title, pitch, the Meridian over a ringed world, how to play. */
export function drawTitle(ctx, state, viewW, viewH, t) {
  const cam = { x: state.world.start.x - viewW / 2 + Math.sin(t * 0.07) * 60, y: state.world.start.y - viewH / 2 };
  drawBackdrop(ctx, state, cam, viewW, viewH, t);

  // A hero planet, low and to the right, with the ship crossing its limb.
  // Prefer a colourful ringed world; the cover is the game's first impression.
  const hero = state.world.planets.find((p) => p.ringed && ['lush', 'ocean', 'crystal', 'gas'].includes(p.planetKind))
    || state.world.planets.find((p) => ['lush', 'crystal', 'ocean'].includes(p.planetKind))
    || state.world.planets[0];
  const heroView = { ...hero, radius: 210, ringed: true };
  drawPlanet(ctx, heroView, viewW * 0.78, viewH * 0.72, t, { label: false });
  const shipState = {
    ...state,
    ship: { ...state.ship, x: 0, y: 0, angle: -0.42 },
  };
  ctx.save();
  ctx.translate(viewW * 0.6, viewH * 0.52);
  ctx.scale(2.6, 2.6);
  ctx.translate(-viewW * 0.6, -viewH * 0.52);
  drawShip(ctx, shipState, viewW * 0.6, viewH * 0.52, t, true);
  ctx.restore();

  // Title block, left.
  ctx.textAlign = 'left';
  ctx.font = '800 21px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#8cf0ff';
  ctx.fillText('THE SHATTERED REACH AWAITS', 72, viewH * 0.2);
  ctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
  const titleGrad = ctx.createLinearGradient(72, viewH * 0.2, 72, viewH * 0.42);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(1, '#8fc3ff');
  ctx.fillStyle = titleGrad;
  ctx.fillText('STARFALL', 68, viewH * 0.2 + 82);
  ctx.fillText('CARTOGRAPHER', 68, viewH * 0.2 + 166);
  ctx.font = '500 21px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#dbe7fa';
  wrapText(
    ctx,
    'Pilot the survey ship Meridian. Chart twelve unmapped sites, mind your fuel and hull, and answer the Core Beacon.',
    72,
    viewH * 0.2 + 212,
    560,
    29,
    3,
  );

  const features = [
    'Procedural planets — lush, crystal, volcanic, ringed',
    'Survey, mine, salvage: data, helium-3 and alloys fill the hold',
    'Docks to refuel, repair, sell the chart and upgrade the ship',
    'Ion storms and asteroid fields punish the careless',
  ];
  ctx.font = '600 16.5px "Segoe UI", system-ui, sans-serif';
  features.forEach((line, i) => {
    const y = viewH * 0.2 + 316 + i * 30;
    ctx.fillStyle = '#7df0c8';
    ctx.beginPath();
    ctx.arc(82, y - 5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c9d8f2';
    ctx.fillText(line, 98, y);
  });

  // Launch prompt, pulsing.
  const pulse = 0.72 + 0.28 * Math.sin(t * 2.6);
  ctx.globalAlpha = pulse;
  ctx.font = '800 25px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffd27a';
  ctx.fillText('Press ENTER or click to launch', 72, viewH - 92);
  ctx.globalAlpha = 1;
  ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('WASD / arrows thrust · Shift boost · E survey & dock · M star chart · H help', 72, viewH - 58);
}

/** The star chart: every system, charted or not, with a legend. */
export function drawChart(ctx, state, viewW, viewH, t) {
  drawBackdrop(ctx, state, { x: 0, y: 0 }, viewW, viewH, t);
  ctx.fillStyle = 'rgba(4,8,20,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);

  const mapX = 70;
  const mapY = 114;
  const mapW = viewW - 420;
  const mapH = viewH - 208;
  const mx = (wx) => mapX + (wx / WORLD.width) * mapW;
  const my = (wy) => mapY + (wy / WORLD.height) * mapH;

  ctx.textAlign = 'left';
  ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('STAR CHART — THE SHATTERED REACH', 70, 62);
  const { charted, needed, total } = objectiveProgress(state);
  ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#7df0c8';
  ctx.fillText(`${charted} of ${needed} objective sites charted · ${total} chartable in the Reach`, 72, 88);

  // Chart frame and grid.
  ctx.strokeStyle = 'rgba(120,170,235,0.5)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, mapX - 14, mapY - 14, mapW + 28, mapH + 28, 16);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,170,235,0.13)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(mapX + (mapW / 8) * i, mapY);
    ctx.lineTo(mapX + (mapW / 8) * i, mapY + mapH);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mapX, mapY + (mapH / 6) * i);
    ctx.lineTo(mapX + mapW, mapY + (mapH / 6) * i);
    ctx.stroke();
  }

  // Lanes: each system to its two nearest neighbours.
  ctx.strokeStyle = 'rgba(140,190,255,0.28)';
  ctx.lineWidth = 1.2;
  for (const system of state.world.systems) {
    const neighbours = [...state.world.systems]
      .filter((s) => s !== system)
      .sort((a, b) => Math.hypot(a.x - system.x, a.y - system.y) - Math.hypot(b.x - system.x, b.y - system.y))
      .slice(0, 2);
    for (const other of neighbours) {
      ctx.beginPath();
      ctx.moveTo(mx(system.x), my(system.y));
      ctx.lineTo(mx(other.x), my(other.y));
      ctx.stroke();
    }
  }

  // Storms as violet smudges.
  for (const storm of state.world.storms) {
    const grad = ctx.createRadialGradient(mx(storm.x), my(storm.y), 0, mx(storm.x), my(storm.y), 34);
    grad.addColorStop(0, 'rgba(160,90,255,0.4)');
    grad.addColorStop(1, 'rgba(160,90,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(mx(storm.x), my(storm.y), 34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Systems with their planets.
  for (const system of state.world.systems) {
    const sx = mx(system.x);
    const sy = my(system.y);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 26);
    glow.addColorStop(0, `hsla(${system.starHue}, 90%, 78%, 0.85)`);
    glow.addColorStop(1, `hsla(${system.starHue}, 90%, 60%, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
    ctx.fill();
    for (const planetId of system.planetIds) {
      const planet = state.world.planets.find((p) => p.id === planetId);
      ctx.fillStyle = planet.surveyed ? '#7df0c8' : 'rgba(190,215,255,0.85)';
      ctx.beginPath();
      ctx.arc(mx(planet.x), my(planet.y), planet.surveyed ? 4.6 : 3.6, 0, Math.PI * 2);
      ctx.fill();
      if (planet.surveyed) {
        ctx.strokeStyle = 'rgba(125,240,200,0.65)';
        ctx.beginPath();
        ctx.arc(mx(planet.x), my(planet.y), 8.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.font = '600 12.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = system.charted ? '#8fe3b0' : '#c9d8f2';
    // Keep edge labels inside the chart frame.
    if (sx < mapX + 56) {
      ctx.textAlign = 'left';
      ctx.fillText(system.name, mapX + 2, sy - 16);
    } else if (sx > mapX + mapW - 56) {
      ctx.textAlign = 'right';
      ctx.fillText(system.name, mapX + mapW - 2, sy - 16);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(system.name, sx, sy - 16);
    }
  }

  // Stations, derelicts, beacon, ship.
  for (const station of state.world.stations) {
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(mx(station.x) - 4.5, my(station.y) - 4.5, 9, 9);
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd27a';
    ctx.fillText(station.name, mx(station.x), my(station.y) - 12);
  }
  for (const derelict of state.world.derelicts) {
    ctx.fillStyle = derelict.surveyed ? '#8fe3b0' : '#ff8a7a';
    ctx.save();
    ctx.translate(mx(derelict.x), my(derelict.y));
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }
  const beacon = state.world.beacon;
  ctx.fillStyle = '#8cf0ff';
  ctx.beginPath();
  ctx.arc(mx(beacon.x), my(beacon.y), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,240,255,0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(mx(beacon.x), my(beacon.y), 13 + Math.sin(t * 2.4) * 2.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8cf0ff';
  ctx.fillText('CORE BEACON', mx(beacon.x), my(beacon.y) - 22);

  ctx.save();
  ctx.translate(mx(state.ship.x), my(state.ship.y));
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-8, -6.5);
  ctx.lineTo(-8, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = '700 12.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('MERIDIAN', mx(state.ship.x), my(state.ship.y) + 24);

  // Legend + log tail on the right rail.
  const railX = viewW - 318;
  ctx.textAlign = 'left';
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('LEGEND', railX, 128);
  const legend = [
    ['#7df0c8', 'Charted planet'],
    ['rgba(190,215,255,0.9)', 'Uncharted planet'],
    ['#ffd27a', 'Dock — fuel & trade'],
    ['#ff8a7a', 'Derelict — salvage'],
    ['#8cf0ff', 'Core Beacon'],
    ['rgba(160,90,255,0.8)', 'Ion storm'],
  ];
  legend.forEach(([colour, label], i) => {
    const y = 156 + i * 27;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(railX + 8, y - 4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 14.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#dbe7fa';
    ctx.fillText(label, railX + 24, y);
  });
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('LATEST FINDINGS', railX, 356);
  ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
  state.log.slice(-5).forEach((entry, i) => {
    ctx.fillStyle = '#c9d8f2';
    wrapText(ctx, `• ${entry.text}`, railX, 384 + i * 52, 286, 17, 3);
  });
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('M or ESC — back to the helm', 70, viewH - 34);
}

/** Help overlay: controls and the shape of a run. */
export function drawHelp(ctx, state, viewW, viewH, t) {
  drawBackdrop(ctx, state, { x: 0, y: 0 }, viewW, viewH, t);
  ctx.fillStyle = 'rgba(4,8,20,0.72)';
  ctx.fillRect(0, 0, viewW, viewH);
  const w = 760;
  const h = 560;
  const x = viewW / 2 - w / 2;
  const y = viewH / 2 - h / 2;
  ctx.fillStyle = 'rgba(8,14,32,0.94)';
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,170,235,0.5)';
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = '900 34px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('HOW TO CHART THE REACH', x + 44, y + 62);
  const rows = [
    ['WASD / Arrow keys', 'Thrust. The Meridian drifts — feather the burn.'],
    ['Shift', 'Boost: faster, thirstier.'],
    ['Hold E', 'Survey a planet, salvage a derelict, mine a field, dock.'],
    ['Mouse click', 'Select a site to inspect it. Click empty space to clear.'],
    ['M / Tab', 'Star chart of the whole Reach.'],
    ['P', 'Pause.  H — this help.  R — new run (new seed).'],
    ['At a dock', '1–4 buy upgrades · F refuel · G repair · V sell cargo · E undock.'],
  ];
  rows.forEach(([keys, what], i) => {
    const ry = y + 116 + i * 44;
    ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffd27a';
    ctx.fillText(keys, x + 44, ry);
    ctx.font = '500 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#dbe7fa';
    ctx.fillText(what, x + 250, ry);
  });
  ctx.font = '500 16.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#c9d8f2';
  wrapText(
    ctx,
    'Chart 12 sites, then fly north-east and answer the Core Beacon. Surveys pay in data, helium-3 and alloys; docks turn cargo into credits, fuel, repairs and upgrades. Asteroid fields bite at speed, ion storms chew the hull, and an empty tank far from a dock ends the run.',
    x + 44,
    y + h - 104,
    w - 88,
    24,
    4,
  );
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('H or ESC — back', x + 44, y + h - 30);
}

/** Dock services board: refuel, repair, sell, upgrades. */
export function drawDocked(ctx, state, viewW, viewH, t) {
  const station = state.world.stations.find((s) => s.id === state.dockedId);
  ctx.fillStyle = 'rgba(4,8,20,0.62)';
  ctx.fillRect(0, 0, viewW, viewH);
  const w = 680;
  const h = 520;
  const x = viewW / 2 - w / 2;
  const y = viewH / 2 - h / 2;
  ctx.fillStyle = 'rgba(8,14,32,0.95)';
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,122,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = '900 32px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffd27a';
  ctx.fillText(station ? station.name.toUpperCase() : 'DOCK', x + 40, y + 56);
  const r = state.resources;
  ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(
    `Fuel ${Math.ceil(r.fuel)}/${r.maxFuel} · Hull ${Math.ceil(r.hull)}/${r.maxHull} · Credits ${r.credits} · Data ${r.data} · He-3 ${r.helium} · Alloys ${r.alloys}`,
    x + 40,
    y + 88,
  );
  const services = [
    ['F', 'Refuel', '1 credit per fuel'],
    ['G', 'Repair hull', '2 credits per hull'],
    ['V', 'Sell data + cargo', `worth ${r.data * 3 + r.helium * 14 + r.alloys * 11} credits`],
  ];
  services.forEach(([key, name, note], i) => {
    const ry = y + 138 + i * 46;
    keyCap(ctx, x + 40, ry - 22, key);
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = INK;
    ctx.fillText(name, x + 88, ry);
    ctx.font = '500 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText(note, x + 330, ry);
  });
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('UPGRADES', x + 40, y + 300);
  UPGRADES.forEach((upgrade, i) => {
    const ry = y + 340 + i * 42;
    const cost = upgradeCost(state, upgrade);
    keyCap(ctx, x + 40, ry - 22, upgrade.key);
    ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = r.credits >= cost ? INK : '#7e90b5';
    ctx.fillText(`${upgrade.name}  Lv ${state.upgrades[upgrade.id]}`, x + 88, ry);
    ctx.font = '500 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText(upgrade.blurb, x + 330, ry);
    ctx.textAlign = 'right';
    ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = r.credits >= cost ? '#ffe98a' : '#7e90b5';
    ctx.fillText(`${cost} cr`, x + w - 40, ry);
    ctx.textAlign = 'left';
  });
  ctx.font = '700 15.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#7df0c8';
  ctx.fillText('E — undock and fly', x + 40, y + h - 28);
  void t;
}

function keyCap(ctx, x, y, label) {
  ctx.fillStyle = '#ffd27a';
  roundRect(ctx, x, y, 30, 30, 7);
  ctx.fill();
  ctx.fillStyle = '#231803';
  ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + 15, y + 21);
  ctx.textAlign = 'left';
}

/** End-of-run report: outcome, score, rank and the run in numbers. */
export function drawEnd(ctx, state, viewW, viewH, t) {
  drawBackdrop(ctx, state, { x: state.ship.x - viewW / 2, y: state.ship.y - viewH / 2 }, viewW, viewH, t);
  ctx.fillStyle = 'rgba(4,8,20,0.66)';
  ctx.fillRect(0, 0, viewW, viewH);
  const won = state.outcome === 'won';
  ctx.textAlign = 'center';
  ctx.font = '900 58px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = won ? '#8cf0ff' : '#ff8a7a';
  ctx.fillText(won ? 'THE REACH IS CHARTED' : state.outcome === 'destroyed' ? 'THE MERIDIAN IS LOST' : 'ADRIFT IN THE REACH', viewW / 2, viewH * 0.24);
  ctx.font = '500 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#dbe7fa';
  const line = won
    ? 'The Beacon answers, and the way home stands open. Your chart will guide every ship that follows.'
    : state.outcome === 'destroyed'
      ? 'Her chart survives in the log buoy. Someone will finish it.'
      : 'No fuel, no dock in reach. The Meridian becomes a derelict on someone else’s chart.';
  wrapText(ctx, line, viewW / 2 - 380, viewH * 0.24 + 44, 760, 28, 2);

  const score = finalScore(state);
  ctx.font = '800 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('FINAL SCORE', viewW / 2, viewH * 0.42);
  ctx.font = '900 72px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffe98a';
  ctx.fillText(String(score), viewW / 2, viewH * 0.42 + 74);
  ctx.font = '700 21px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#7df0c8';
  ctx.fillText(rankTitle(score), viewW / 2, viewH * 0.42 + 112);

  const r = state.resources;
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  const stats = [
    ['Sites charted', `${state.charted} / 12`],
    ['Surveys & salvage', String(state.stats.surveys)],
    ['Fields mined', String(state.stats.mined)],
    ['Dockings', String(state.stats.dockings)],
    ['Distance flown', `${Math.round(state.stats.distance / 10)} km`],
    ['Mission time', `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`],
    ['Credits held', String(r.credits)],
    ['Data held', String(r.data)],
  ];
  const colW = 300;
  stats.forEach(([label, value], i) => {
    const cx = viewW / 2 + (i % 2 === 0 ? -colW : 40);
    const cy = viewH * 0.62 + Math.floor(i / 2) * 40;
    ctx.textAlign = 'left';
    ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText(label, cx, cy);
    ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = INK;
    ctx.fillText(value, cx + 190, cy);
  });
  const pulse = 0.72 + 0.28 * Math.sin(t * 2.6);
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.font = '800 23px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffd27a';
  ctx.fillText('Press ENTER to chart a new Reach', viewW / 2, viewH - 64);
  ctx.globalAlpha = 1;
}

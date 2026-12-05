// render.js — painting the Shattered Reach on canvas 2D.
// Everything is procedural: a pre-rendered nebula, parallax starfields,
// cached planet textures with terminator shading, and a hand-drawn ship.
// No image files, no network — the whole sky is code.

import { makeRng, hashString } from './rng.js';
import { PLANET_KINDS, WORLD } from './world.js';

const planetTextures = new Map();
let nebulaCanvas = null;
let starLayers = null;
const trail = [];

/** Camera centred on the ship, clamped so the view stays in the Reach. */
export function cameraFor(state, viewW, viewH) {
  const x = Math.min(Math.max(state.ship.x - viewW / 2, 0), Math.max(0, WORLD.width - viewW));
  const y = Math.min(Math.max(state.ship.y - viewH / 2, 0), Math.max(0, WORLD.height - viewH));
  return { x, y };
}

function buildBackdrop(seed) {
  const rng = makeRng(seed ^ 0x5eed);
  nebulaCanvas = document.createElement('canvas');
  nebulaCanvas.width = 1024;
  nebulaCanvas.height = 640;
  const ctx = nebulaCanvas.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 0, 640);
  base.addColorStop(0, '#070b1e');
  base.addColorStop(0.55, '#05070f');
  base.addColorStop(1, '#0a0a24');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 640);
  const hues = [
    [64, 200, 220], [122, 79, 208], [220, 90, 140], [52, 120, 220], [240, 160, 80],
  ];
  for (let i = 0; i < 46; i++) {
    const [r, g, b] = hues[i % hues.length];
    const x = rng() * 1024;
    const y = rng() * 640;
    const radius = 90 + rng() * 300;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `rgba(${r},${g},${b},${0.10 + rng() * 0.13})`);
    glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  starLayers = [0.25, 0.5, 0.8].map((parallax, layer) => {
    const stars = [];
    const count = [260, 190, 130][layer];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rng() * WORLD.width,
        y: rng() * WORLD.height,
        radius: 0.6 + rng() * (layer + 1) * 0.8,
        twinkle: rng() * Math.PI * 2,
        warm: rng() < 0.22,
      });
    }
    return { parallax, stars };
  });
}

/** Paint the backdrop: nebula wash plus three parallax star layers. */
export function drawBackdrop(ctx, state, cam, viewW, viewH, t) {
  if (!nebulaCanvas) buildBackdrop(state.seed);
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 0, viewW, viewH);
  // Mirror-tile the nebula so no seam ever shows where tiles meet.
  const tileW = 1024;
  const tileH = 640;
  const nx = -((cam.x * 0.08) % (tileW * 2));
  const ny = -((cam.y * 0.08) % (tileH * 2));
  for (let x = nx - tileW * 2; x < viewW; x += tileW) {
    for (let y = ny - tileH * 2; y < viewH; y += tileH) {
      const flipX = Math.round(x / tileW) % 2 !== 0;
      const flipY = Math.round(y / tileH) % 2 !== 0;
      ctx.save();
      ctx.translate(x + (flipX ? tileW : 0), y + (flipY ? tileH : 0));
      ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      ctx.drawImage(nebulaCanvas, 0, 0);
      ctx.restore();
    }
  }
  for (const layer of starLayers) {
    for (const star of layer.stars) {
      const sx = star.x - cam.x * layer.parallax;
      const sy = star.y - cam.y * layer.parallax;
      if (sx < -4 || sy < -4 || sx > viewW + 4 || sy > viewH + 4) continue;
      const alpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.7 + star.twinkle));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = star.warm ? '#ffe3b3' : '#dfe9ff';
      ctx.beginPath();
      ctx.arc(sx, sy, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/** A planet's cached surface texture, painted once from its seed. */
function planetTexture(planet) {
  const cached = planetTextures.get(planet.id);
  if (cached) return cached;
  const size = Math.ceil(planet.radius * 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const kind = PLANET_KINDS[planet.planetKind];
  const rng = makeRng(planet.seed);
  const c = size / 2;
  const r = planet.radius;

  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.clip();

  const ocean = ctx.createRadialGradient(c - r * 0.4, c - r * 0.4, r * 0.1, c, c, r * 1.15);
  ocean.addColorStop(0, kind.sky[0]);
  ocean.addColorStop(1, kind.sky[1]);
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, size, size);

  if (planet.planetKind === 'gas') {
    // Banded storm stripes with a great oval.
    let y = 0;
    let band = 0;
    while (y < size) {
      const h = size * (0.05 + rng() * 0.09);
      ctx.fillStyle = kind.land[band % kind.land.length];
      ctx.globalAlpha = 0.55 + rng() * 0.4;
      ctx.fillRect(0, y, size, h);
      y += h;
      band++;
    }
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#e8734a';
    ctx.beginPath();
    ctx.ellipse(c + r * 0.25, c + r * 0.28, r * 0.34, r * 0.18, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f7b267';
    ctx.beginPath();
    ctx.ellipse(c + r * 0.25, c + r * 0.28, r * 0.2, r * 0.1, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Continents: many overlapping blobs of land colour, clustered so the
    // surface reads as landmasses rather than polka dots.
    for (let i = 0; i < 64; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * r * 0.85;
      const bx = c + Math.cos(a) * d;
      const by = c + Math.sin(a) * d;
      const br = r * (0.05 + rng() * 0.17);
      ctx.fillStyle = kind.land[i % kind.land.length];
      ctx.globalAlpha = 0.55 + rng() * 0.4;
      ctx.beginPath();
      ctx.ellipse(bx, by, br, br * (0.5 + rng() * 0.55), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Craters on the dry worlds, sparkle ice on the cold ones.
    if (planet.planetKind === 'barren' || planet.planetKind === 'desert') {
      for (let i = 0; i < 18; i++) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * r * 0.85;
        const cx = c + Math.cos(a) * d;
        const cy = c + Math.sin(a) * d;
        const cr = 2 + rng() * r * 0.09;
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = '#2c3038';
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = kind.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, cr, Math.PI * 0.9, Math.PI * 1.7);
        ctx.stroke();
      }
    }
    // Cloud wisps: thin, translucent streaks, never solid blobs.
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * r * 0.8;
      ctx.beginPath();
      ctx.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, r * (0.2 + rng() * 0.34), r * 0.032, rng() * 0.8 - 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Polar caps on the worlds that keep them.
    if (['lush', 'ocean', 'ice', 'barren'].includes(planet.planetKind)) {
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#f4faff';
      ctx.beginPath();
      ctx.ellipse(c, c - r * 0.94, r * 0.42, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(c, c + r * 0.96, r * 0.36, r * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Terminator: night falls on the lower-right limb.
  const shade = ctx.createRadialGradient(c - r * 0.55, c - r * 0.55, r * 0.35, c, c, r * 1.25);
  shade.addColorStop(0, 'rgba(0,0,10,0)');
  shade.addColorStop(0.62, 'rgba(0,0,16,0.08)');
  shade.addColorStop(1, 'rgba(0,0,18,0.78)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  planetTextures.set(planet.id, canvas);
  return canvas;
}

/** One planet with atmosphere glow, optional rings, and its name label. */
export function drawPlanet(ctx, planet, sx, sy, t, options = {}) {
  const kind = PLANET_KINDS[planet.planetKind];
  const r = planet.radius;
  // Atmosphere halo.
  const halo = ctx.createRadialGradient(sx, sy, r * 0.9, sx, sy, r * 1.45);
  halo.addColorStop(0, hexToRgba(kind.sky[0], 0.35));
  halo.addColorStop(1, hexToRgba(kind.sky[0], 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  if (planet.ringed) drawRing(ctx, sx, sy, r, true);
  ctx.drawImage(planetTexture(planet), sx - r, sy - r);
  if (planet.ringed) drawRing(ctx, sx, sy, r, false);

  if (options.label !== false) {
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(4,8,20,0.55)';
    const label = planet.surveyed ? `${planet.name} ✓` : planet.name;
    const w = ctx.measureText(label).width + 14;
    roundRect(ctx, sx - w / 2, sy + r + 10, w, 20, 10);
    ctx.fill();
    ctx.fillStyle = planet.surveyed ? '#8fe3b0' : '#e8f1ff';
    ctx.fillText(label, sx, sy + r + 24);
  }
}

function drawRing(ctx, sx, sy, r, behind) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-0.32);
  ctx.beginPath();
  if (behind) ctx.ellipse(0, 0, r * 1.75, r * 0.42, 0, Math.PI, Math.PI * 2);
  else ctx.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, Math.PI);
  ctx.strokeStyle = 'rgba(232,214,178,0.75)';
  ctx.lineWidth = r * 0.16;
  ctx.stroke();
  ctx.beginPath();
  if (behind) ctx.ellipse(0, 0, r * 1.98, r * 0.48, 0, Math.PI, Math.PI * 2);
  else ctx.ellipse(0, 0, r * 1.98, r * 0.48, 0, 0, Math.PI);
  ctx.strokeStyle = 'rgba(200,180,150,0.4)';
  ctx.lineWidth = r * 0.07;
  ctx.stroke();
  ctx.restore();
}

/** A dock: hub, docking ring, spokes, blinking guide lights. */
export function drawStation(ctx, station, sx, sy, t) {
  ctx.save();
  ctx.translate(sx, sy);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 90);
  glow.addColorStop(0, 'rgba(255,196,110,0.4)');
  glow.addColorStop(1, 'rgba(255,196,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 90, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(t * 0.05);
  ctx.strokeStyle = '#c8d4e8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#7e90b5';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
    ctx.lineTo(Math.cos(a) * 38, Math.sin(a) * 38);
    ctx.stroke();
  }
  ctx.rotate(-t * 0.05);
  const hub = ctx.createRadialGradient(-4, -4, 2, 0, 0, 16);
  hub.addColorStop(0, '#ffffff');
  hub.addColorStop(1, '#8fa5c8');
  ctx.fillStyle = hub;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 0.05;
    const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 3 + i * 1.3));
    ctx.globalAlpha = blink;
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 38, Math.sin(a) * 38, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  siteLabel(ctx, station, sx, sy + 58, '#ffd27a');
}

/** A wrecked ship, dark hull, one emergency light still blinking. */
export function drawDerelict(ctx, derelict, sx, sy, t) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(derelict.angle);
  ctx.fillStyle = '#3a4152';
  ctx.beginPath();
  ctx.moveTo(38, 0);
  ctx.lineTo(8, -11);
  ctx.lineTo(-30, -8);
  ctx.lineTo(-38, 6);
  ctx.lineTo(-6, 12);
  ctx.lineTo(20, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#232936';
  ctx.fillRect(-16, -16, 20, 7);
  ctx.fillRect(-34, 4, 14, 12);
  ctx.strokeStyle = 'rgba(160,175,205,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(38, 0);
  ctx.lineTo(8, -11);
  ctx.stroke();
  const blink = Math.sin(t * 2.2) > 0.55 ? 1 : 0.12;
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#ff5e5e';
  ctx.beginPath();
  ctx.arc(-24, -4, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
  siteLabel(ctx, derelict, sx, sy + 40, derelict.surveyed ? '#8fe3b0' : '#ffb3b3');
}

/** Tumbling rocks of an asteroid field. */
export function drawField(ctx, field, cam, t) {
  for (const rock of field.rocks) {
    const sx = rock.x - cam.x;
    const sy = rock.y - cam.y;
    if (sx < -40 || sy < -40 || sx > 1400 || sy > 1000) continue;
    const rng = makeRng(rock.seed);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(t * rock.spin + rock.seed % 6);
    ctx.beginPath();
    const points = 7;
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2;
      const rr = rock.radius * (0.72 + rng() * 0.45);
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const grad = ctx.createRadialGradient(-rock.radius * 0.3, -rock.radius * 0.3, 1, 0, 0, rock.radius * 1.2);
    grad.addColorStop(0, '#a89a86');
    grad.addColorStop(1, '#4c4438');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,170,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
}

/** A violet ion storm: layered translucent blobs and arc lightning. */
export function drawStorm(ctx, storm, sx, sy, t) {
  const rng = makeRng(storm.seed);
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * storm.radius * 0.62;
    const bx = sx + Math.cos(a) * d + Math.sin(t * 0.4 + i) * 8;
    const by = sy + Math.sin(a) * d * 0.8;
    const br = storm.radius * (0.34 + rng() * 0.3);
    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    grad.addColorStop(0, 'rgba(160,90,255,0.20)');
    grad.addColorStop(0.7, 'rgba(110,60,220,0.10)');
    grad.addColorStop(1, 'rgba(90,40,200,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lightning: a jagged polyline that re-rolls a few times a second.
  const boltRng = makeRng(storm.seed ^ Math.floor(t * 3));
  if (boltRng() < 0.55) {
    let x = sx + (boltRng() - 0.5) * storm.radius;
    let y = sy - storm.radius * 0.5;
    ctx.strokeStyle = 'rgba(220,190,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 6; i++) {
      x += (boltRng() - 0.5) * 46;
      y += storm.radius * 0.17;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  siteLabel(ctx, storm, sx, sy + storm.radius * 0.72, '#c9a6ff');
}

/** The Core Beacon: a lit spire with pulsing rings and a sky beam. */
export function drawBeacon(ctx, beacon, sx, sy, t, ready) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 2);
  const beam = ctx.createLinearGradient(sx, sy - 340, sx, sy);
  beam.addColorStop(0, 'rgba(140,240,255,0)');
  beam.addColorStop(1, `rgba(140,240,255,${ready ? 0.5 : 0.22})`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(sx - 7, sy);
  ctx.lineTo(sx + 7, sy);
  ctx.lineTo(sx + 26, sy - 340);
  ctx.lineTo(sx - 26, sy - 340);
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.35 + i / 3) % 1;
    ctx.globalAlpha = (1 - phase) * (ready ? 0.65 : 0.3);
    ctx.strokeStyle = '#8cf0ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 16, 30 + phase * 130, (30 + phase * 130) * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(sx, sy);
  const body = ctx.createLinearGradient(-14, 0, 14, 0);
  body.addColorStop(0, '#5d7196');
  body.addColorStop(0.5, '#dfe9fa');
  body.addColorStop(1, '#46587a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.lineTo(13, 26);
  ctx.lineTo(26, 40);
  ctx.lineTo(-26, 40);
  ctx.lineTo(-13, 26);
  ctx.closePath();
  ctx.fill();
  const orb = ctx.createRadialGradient(-3, -52, 1, 0, -48, 15);
  orb.addColorStop(0, '#ffffff');
  orb.addColorStop(0.45, ready ? '#8cf0ff' : '#7e93b8');
  orb.addColorStop(1, 'rgba(80,180,230,0)');
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(0, -48, 15 + pulse * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  siteLabel(ctx, beacon, sx, sy + 66, ready ? '#8cf0ff' : '#9fb4d8');
}

/** The survey ship Meridian, with engine flame and a fading ion trail. */
export function drawShip(ctx, state, sx, sy, t, thrusting) {
  const ship = state.ship;
  // Trail particles spawn at the stern while thrusting, then drift and fade.
  if (thrusting) {
    trail.push({
      x: sx - Math.cos(ship.angle) * 18,
      y: sy - Math.sin(ship.angle) * 18,
      vx: -Math.cos(ship.angle) * 60 + (Math.random() - 0.5) * 22,
      vy: -Math.sin(ship.angle) * 60 + (Math.random() - 0.5) * 22,
      life: 0.75,
      maxLife: 0.75,
    });
  }
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    p.life -= 1 / 60;
    if (p.life <= 0) {
      trail.splice(i, 1);
      continue;
    }
    p.x += p.vx / 60;
    p.y += p.vy / 60;
    const fade = p.life / p.maxLife;
    ctx.globalAlpha = fade * 0.55;
    ctx.fillStyle = fade > 0.6 ? '#bffcff' : '#4fc3e8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2 + (1 - fade) * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);
  if (thrusting) {
    const flicker = 0.8 + Math.random() * 0.45;
    const flame = ctx.createLinearGradient(-14, 0, -14 - 34 * flicker, 0);
    flame.addColorStop(0, 'rgba(255,255,255,0.95)');
    flame.addColorStop(0.35, 'rgba(120,225,255,0.8)');
    flame.addColorStop(1, 'rgba(60,140,255,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.lineTo(-14 - 36 * flicker, 0);
    ctx.lineTo(-13, 5);
    ctx.closePath();
    ctx.fill();
  }
  // Wings.
  ctx.fillStyle = '#2e7fa8';
  ctx.beginPath();
  ctx.moveTo(-2, -4);
  ctx.lineTo(-16, -19);
  ctx.lineTo(-19, -7);
  ctx.lineTo(-8, -2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-2, 4);
  ctx.lineTo(-16, 19);
  ctx.lineTo(-19, 7);
  ctx.lineTo(-8, 2);
  ctx.closePath();
  ctx.fill();
  // Hull.
  const hull = ctx.createLinearGradient(0, -10, 0, 10);
  hull.addColorStop(0, '#ffffff');
  hull.addColorStop(0.5, '#cfe3f5');
  hull.addColorStop(1, '#7e9cc0');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.lineTo(8, -8);
  ctx.lineTo(-14, -6);
  ctx.lineTo(-18, 0);
  ctx.lineTo(-14, 6);
  ctx.lineTo(8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,60,100,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Stripe and cockpit.
  ctx.fillStyle = '#ff9d5c';
  ctx.fillRect(-12, -2.2, 24, 4.4);
  const glass = ctx.createRadialGradient(11, -2, 1, 10, 0, 7);
  glass.addColorStop(0, '#eaffff');
  glass.addColorStop(1, '#2b7fb8');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(10, 0, 7.5, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Expanding scan rings + progress arc while a survey runs. */
export function drawSurveyScan(ctx, sx, sy, radius, progress, t) {
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.8 + i / 3) % 1;
    ctx.globalAlpha = (1 - phase) * 0.7;
    ctx.strokeStyle = '#7df0c8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, radius * (0.4 + phase * 0.85), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(125,240,200,0.25)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(sx, sy, radius + 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#7df0c8';
  ctx.beginPath();
  ctx.arc(sx, sy, radius + 16, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
  ctx.stroke();
}

/** Corner brackets marking the selected site. */
export function drawSelection(ctx, sx, sy, radius, t) {
  const r = radius + 14 + Math.sin(t * 3) * 2;
  const arm = 16;
  ctx.strokeStyle = 'rgba(255,210,122,0.95)';
  ctx.lineWidth = 2.5;
  for (const [cx, cy, dx, dy] of [[-1, -1, 1, 1], [1, -1, -1, 1], [-1, 1, 1, -1], [1, 1, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(sx + cx * r, sy + cy * r + dy * arm);
    ctx.lineTo(sx + cx * r, sy + cy * r);
    ctx.lineTo(sx + cx * r + dx * arm, sy + cy * r);
    ctx.stroke();
  }
}

/** A small pill label under a site. */
export function siteLabel(ctx, site, sx, sy, colour) {
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = site.surveyed && site.kind !== 'station' ? `${site.name} ✓` : site.name;
  const w = ctx.measureText(label).width + 14;
  ctx.fillStyle = 'rgba(4,8,20,0.55)';
  roundRect(ctx, sx - w / 2, sy - 10, w, 20, 10);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.fillText(label, sx, sy + 4);
}

/** Rounded rectangle path (ctx.roundRect is not in every Chrome). */
export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

/** #rrggbb plus alpha -> rgba() string. */
export function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Forget cached textures (a new seed charts a new sky). */
export function resetRenderCaches() {
  planetTextures.clear();
  nebulaCanvas = null;
  starLayers = null;
  trail.length = 0;
}

export { hashString };

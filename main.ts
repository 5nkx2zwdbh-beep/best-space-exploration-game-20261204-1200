// main.ts — hands Starfall Cartographer in to the make.fun grader.
// The game is the game/ folder beside this file: plain static files a
// desktop browser loads offline (game/index.html and its ES modules, no
// library, no network request). This program copies game/ and screenshots/
// to /output and writes /output/dossier.json — the summary the judge reads —
// with the vendored make.fun library in vendor/makefun-game.ts.
//
// Run it the way the grader does, with MAKEFUN_OUTPUT_DIR standing in for
// /output outside the grader's container:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play the game locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

/** Fail early, in plain words, when the entry layout is wrong. */
function requireLayout(): void {
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new Error('game/index.html is missing: the game is static files under game/, index.html at its root');
  }
  if (!existsSync(shotsDir)) {
    throw new Error('screenshots/ is missing: it holds 3 or 4 PNG/JPEG screenshots, the first by name the cover');
  }
  const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`screenshots/ holds ${shots.length} files: the entry needs 3 or 4 screenshots`);
  }
  for (const name of shots) {
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > 262144) {
      throw new Error(`screenshots/${name} is ${bytes} bytes: each screenshot is at most 256 KiB`);
    }
    if (!/\.(png|jpe?g)$/i.test(name)) {
      throw new Error(`screenshots/${name} is not a PNG or JPEG screenshot`);
    }
  }
}

requireLayout();
mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

// The scorer's caps: only text_max_bytes shapes the dossier's bytes; the
// others refuse an entry the scorer would refuse (more than 4 screenshots
// or one over 256 KiB; more than 993 entries in game/ or 48 MiB of game
// files; a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes): game/ and screenshots/ handed in from ${here}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

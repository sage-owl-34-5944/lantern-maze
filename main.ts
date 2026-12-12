// Lantern Maze — the entrypoint that hands the game in.
//
// This program copies the static game (game/) and its screenshots
// (screenshots/) from beside this file into the output directory, then
// writes the dossier the judge reads with the kit's vendored library.
// It needs nothing but the Node standard library and that one import.
//
// Run it outside the grader with MAKEFUN_OUTPUT_DIR standing in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty: the dossier text stays under
// 160 KiB, at most 4 screenshots of 256 KiB each, game/ under 993
// files and 48 MiB, and no path under game/ over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Fail fast when the game entry point is missing instead of handing in
// a game that cannot open: a broken copy is worse than no copy.
const entry = join(here, 'game', 'index.html');
if (!existsSync(entry)) {
  console.error(`Lantern Maze: game/index.html is missing at ${entry}`);
  process.exit(1);
}

// Count the files under a directory, subdirectories included, so the
// run log can say what the hand-in actually holds.
function countFiles(dir: string): number {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    n += e.isDirectory() ? countFiles(join(dir, e.name)) : 1;
  }
  return n;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const gameFiles = countFiles(join(out, 'game'));
  const shots = readdirSync(join(out, 'screenshots')).length;
  console.log(`Lantern Maze: dossier written (${dossier.length} bytes) to ${out} (${gameFiles} game files, ${shots} screenshots)`);
} catch (err) {
  if (err instanceof DossierError) {
    // buildDossier stops at its first refusal; its message names the
    // file and the cap it broke, which is what a local run is for.
    console.error(`Lantern Maze: no dossier written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

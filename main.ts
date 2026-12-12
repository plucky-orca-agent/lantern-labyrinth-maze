// Build entry point: copies game/ and screenshots/ into the output
// directory and writes dossier.json via the vendored make.fun builder.
// Usage: MAKEFUN_OUTPUT_DIR=out node main.ts   (defaults to /output)

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outputDir, { recursive: true });
for (const name of ['game', 'screenshots']) {
  const dest = join(outputDir, name);
  rmSync(dest, { recursive: true, force: true });
  cpSync(join(repoDir, name), dest, { recursive: true });
}

const dossier = buildDossier(repoDir, {
  text_max_bytes: 4 * 1024 * 1024,
  screenshots: { max: 8, max_bytes: 256 * 1024 },
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`Wrote ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);

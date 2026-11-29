/**
 * Writes the exit-gate no-build polygons (G6) into `blocked` of every src/data/maps/*.json.
 * Idempotent: existing gate polygons are replaced; every other key (lanes, roundPressure ...)
 * is left exactly as it was. Run: `node tools/gen-exit-blocked.ts && npx prettier --write src/data/maps/*.json`
 * then re-run the gen-*-bg tools.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GATE_LAYOUT, gateBlocked, root, splitGate, type MapJson } from './gen-common-bg.ts';

for (const id of Object.keys(GATE_LAYOUT)) {
  const file = resolve(root, `src/data/maps/${id}.json`);
  const raw = JSON.parse(readFileSync(file, 'utf8')) as MapJson & Record<string, unknown>;
  const { rest } = splitGate(id, raw.size, raw.lanes, raw.blocked);
  const gate = gateBlocked(id, raw.size, raw.lanes);
  raw.blocked = [...rest, ...gate];
  writeFileSync(file, JSON.stringify(raw, null, 2) + '\n');
  console.log(`${id}: ${gate.length} gate polygons`);
}

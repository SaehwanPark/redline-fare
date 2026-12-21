import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { skimCases, clearedJoint } from './rail-contact';
const stress = process.argv.includes('--stress');
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/art/pavement';
mkdirSync(dir, { recursive: true });
const rows = await skimCases(stress);
const prior = process.env.REDLINE_COMPARE_DIR;
const different = prior
  ? JSON.parse(gunzipSync(readFileSync(join(prior, 'skims.json.gz'))).toString())
  : await skimCases(stress);
assert.deepEqual(rows, different);
writeFileSync(join(dir, 'skims.json.gz'), gzipSync(JSON.stringify(rows)));
for (const id of ['gp', 'north', 'south']) {
  const group = rows.filter((r) => r.id === id);
  const failed = group.filter((r) => !clearedJoint(r));
  console.log(id, group.length, failed.length, {
    minClearance: Math.min(...group.map((r) => r.closest - r.halfWidth)),
    alignment: Math.max(...group.map((r) => r.alongNormal)),
    ratio: Math.min(...group.map((r) => r.minSpeed / r.speed)),
    hit: Math.max(...group.map((r) => r.hit?.t ?? 0)),
  });
  if (failed.length) console.log(JSON.stringify(failed[0]));
  if (failed.length) process.exitCode = 1;
}
assert.equal(rows.length, stress ? 3456 : 192);

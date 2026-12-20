import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'assets-manifest.json');
const OUTPUT_PATH = path.join(ROOT, 'ASSETS_LICENSE.md');

const REQUIRED_FIELDS = ['path', 'purpose', 'sourceUrl', 'author', 'license', 'modified', 'lazy'];

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateManifest(raw) {
  if (!isRecord(raw) || raw.schemaVersion !== 1 || !Array.isArray(raw.assets)) {
    throw new Error('assets-manifest.json must have schemaVersion: 1 and an assets array');
  }
  const seen = new Set();
  for (let i = 0; i < raw.assets.length; i += 1) {
    const entry = raw.assets[i];
    if (!isRecord(entry)) {
      throw new Error(`assets[${i}] must be an object`);
    }
    for (const field of REQUIRED_FIELDS) {
      if (!(field in entry)) {
        throw new Error(`assets[${i}] is missing required field "${field}"`);
      }
    }
    if (typeof entry.path !== 'string' || entry.path.trim().length === 0) {
      throw new Error(`assets[${i}].path must be a non-empty string`);
    }
    if (seen.has(entry.path)) {
      throw new Error(`Duplicate asset path "${entry.path}" in assets-manifest.json`);
    }
    seen.add(entry.path);
    if (typeof entry.modified !== 'boolean' || typeof entry.lazy !== 'boolean') {
      throw new Error(`assets[${i}] modified and lazy fields must be booleans`);
    }
  }
  return raw;
}

const rawJson = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const manifest = validateManifest(rawJson);

const lines = [
  '# Assets & Data License Attribution',
  '',
  'This file is auto-generated from [`assets-manifest.json`](assets-manifest.json) via `npm run licenses:generate`.',
  'Source code is licensed separately under the MIT License in [`LICENSE`](LICENSE).',
  '',
  '| Path | Purpose | Author | License | Modified | Lazy | Source |',
  '| --- | --- | --- | --- | --- | --- | --- |',
];

for (const asset of manifest.assets) {
  lines.push(
    `| \`${asset.path}\` | ${asset.purpose} | ${asset.author} | ${asset.license} | ${asset.modified ? 'Yes' : 'No'} | ${asset.lazy ? 'Yes' : 'No'} | ${asset.sourceUrl} |`,
  );
}

lines.push('');
const attribution = lines.join('\n');
if (process.argv.includes('--dist')) {
  if (fs.readFileSync(OUTPUT_PATH, 'utf8').replaceAll('\r\n', '\n') !== attribution) {
    throw new Error('ASSETS_LICENSE.md is stale. Run npm run licenses:generate.');
  }
  const dist = path.join(ROOT, 'dist');
  function stage(source, destination) {
    const file = path.join(dist, destination);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(ROOT, source), file);
  }
  stage('LICENSE', 'LICENSE');
  stage('assets-manifest.json', 'assets-manifest.json');
  stage('src/data/generated/philly-pack.json', 'licenses/philly-pack.json');
  for (const file of [
    '@dimforge/rapier3d-compat/LICENSE',
    'three/LICENSE',
    'preact/LICENSE',
    'vite/LICENSE.md',
  ]) {
    stage('node_modules/' + file, 'licenses/' + file);
  }
  const note =
    '\nThe [Philadelphia map data](licenses/philly-pack.json) is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).\n';
  fs.writeFileSync(path.join(dist, 'ASSETS_LICENSE.md'), attribution + note, 'utf8');
  console.log('Staged code and data licenses and the Philadelphia map in dist/.');
} else {
  fs.writeFileSync(OUTPUT_PATH, attribution, 'utf8');
  console.log(`Generated ASSETS_LICENSE.md (${manifest.assets.length} entries).`);
}

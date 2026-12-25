import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'assets-manifest.json');
const OUTPUT_PATH = path.join(ROOT, 'ASSETS_LICENSE.md');

const REQUIRED_FIELDS = ['path', 'purpose', 'sourceUrl', 'author', 'license'];

function checkFile(file) {
  if (
    typeof file !== 'string' ||
    !/^[a-zA-Z0-9@_./-]+$/.test(file) ||
    path.posix.isAbsolute(file) ||
    file.split('/').some((part) => !part || part === '.' || part === '..') ||
    !fs.statSync(path.join(ROOT, file)).isFile()
  )
    throw Error('Missing or invalid credit file: ' + file);
}

function checkSource(url) {
  if (typeof url !== 'string' || new URL(url).protocol !== 'https:') {
    throw Error('Expected an HTTPS source in credits: ' + url);
  }
}

// Derive the set of shipped software from the pinned dependencies. Vite adds
// its module-preload helper even though the rest of the build tool stays out.
function softwareNotices(software) {
  const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const pending = new Set([project.name, ...Object.keys(project.dependencies), 'vite']);
  const notices = new Map();
  for (const entry of software) {
    const id = entry.package;
    if (!pending.delete(id) || !entry.name?.trim()) throw Error('Invalid software credit: ' + id);
    const folder = id === project.name ? '' : 'node_modules/' + id + '/';
    const metadata = JSON.parse(fs.readFileSync(path.join(ROOT, folder + 'package.json'), 'utf8'));
    const file = path.posix.basename(entry.notice);
    const destination = id === project.name ? file : 'licenses/' + id + '/' + file;
    if (
      metadata.license !== entry.license ||
      destination !== entry.notice ||
      !/^LICENSE(\.md)?$/.test(file)
    ) {
      throw Error('License mismatch for ' + id);
    }
    checkSource(entry.sourceUrl);
    checkFile(folder + file);
    notices.set(destination, folder + file);
  }
  if (pending.size) throw Error('Missing software credit for ' + [...pending].join(', '));
  return notices;
}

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
      if (typeof entry[field] !== 'string' || !entry[field].trim()) {
        throw new Error(`assets[${i}] is missing required field "${field}"`);
      }
    }
    checkFile(entry.path);
    checkSource(entry.sourceUrl);
    if (entry.licenseUrl) checkSource(entry.licenseUrl);
    if (entry.notice) checkFile('public/' + entry.notice);
    if (
      !entry.license.startsWith('MIT (first-party ') &&
      (!entry.name || !(entry.notice || entry.licenseUrl))
    )
      throw Error('Missing attribution or license link for ' + entry.path);
    if (entry.download && entry.download !== 'licenses/' + path.posix.basename(entry.path))
      throw Error('Invalid data download for ' + entry.path);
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
const notices = softwareNotices(manifest.software);

const lines = [
  '# Assets & Data License Attribution',
  '',
  'This file is auto-generated from [`assets-manifest.json`](assets-manifest.json) via `pnpm run licenses:generate`.',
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
    throw new Error('ASSETS_LICENSE.md is stale. Run pnpm run licenses:generate.');
  }
  const dist = path.join(ROOT, 'dist');
  function stage(source, destination) {
    const file = path.join(dist, destination);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(ROOT, source), file);
  }
  stage('assets-manifest.json', 'assets-manifest.json');
  for (const [destination, source] of notices) stage(source, destination);
  let note = '\n';
  for (const entry of manifest.assets) {
    if (entry.download) {
      stage(entry.path, entry.download);
      note += `[${entry.name}](${entry.download}) · [${entry.license}](${entry.licenseUrl})\n\n`;
    }
    if (entry.notice) note += `${entry.name} · [${entry.license}](${entry.notice})\n\n`;
  }
  note +=
    'Software notices are provided separately.\n\n' +
    manifest.software
      .map((entry) => `- [${entry.name} · ${entry.license}](${entry.notice})\n`)
      .join('');
  fs.writeFileSync(path.join(dist, 'ASSETS_LICENSE.md'), attribution + note, 'utf8');
  console.log('Staged code and data licenses and the Philadelphia map in dist/.');
} else {
  fs.writeFileSync(OUTPUT_PATH, attribution, 'utf8');
  console.log(`Generated ASSETS_LICENSE.md (${manifest.assets.length} entries).`);
}

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const unpacked = process.argv.find((arg) => arg.startsWith('--dist='))?.slice(7);
const DIST_DIR = unpacked ? path.resolve(ROOT, unpacked) : path.join(ROOT, 'dist');

const INITIAL_BUNDLE_BUDGET_BYTES = 20 * 1024 * 1024;
const ISOLATED_MODULES = new Set([
  'physics',
  'traffic',
  'navigation',
  'dispatch',
  'audio',
  'renderer',
  'hud',
]);
const CORE_FORBIDDEN_IMPORTS = new Set(['renderer', 'audio', 'hud', 'input', 'debug']);
const DEV_ONLY_PACKAGES = ['@modelcontextprotocol/sdk', 'playwright', 'zod', 'vitest', 'tsx'];
const COOP_COEP_APIS = ['SharedArrayBuffer', 'Atomics.'];
const DIST_FORBIDDEN_MARKERS = [
  '@modelcontextprotocol',
  'McpServer',
  'StdioServerTransport',
  'capture_replay',
  'list_scenarios',
  'spawn_call',
  'trigger_trouble',
  'Physics Tuning (T)',
  'lil-gui-root',
  'KeyT',
  'dev/browser',
  'readDriveBudget',
  'readStreetView',
  'capturePace',
  'measureStreetAudio',
  'replayKeys',
  'playwright-core',
  'dev/headless',
  'dev/circuit',
  'dev/legends',
  'legendProbe',
  'circuitProbe',
  'circuitFootage',
  'dev/mcp',
];

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function extractImportSpecifiers(code) {
  const specs = [];
  const staticRe = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicRe = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match = staticRe.exec(code);
  while (match !== null) {
    specs.push(match[1]);
    match = staticRe.exec(code);
  }
  match = dynamicRe.exec(code);
  while (match !== null) {
    specs.push(match[1]);
    match = dynamicRe.exec(code);
  }
  return specs;
}

function moduleOf(absFile) {
  const rel = path.relative(SRC_DIR, absFile).replaceAll(path.sep, '/');
  if (rel.startsWith('..')) return null;
  const parts = rel.split('/');
  return parts.length >= 2 ? parts[0] : 'root';
}

function checkSourceBoundaries(errors) {
  const srcFiles = walkFiles(SRC_DIR).filter((file) => /\.(ts|tsx|js|mjs)$/.test(file));
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const relFile = path.relative(ROOT, file).replaceAll(path.sep, '/');
    const owner = moduleOf(file);

    for (const forbidden of COOP_COEP_APIS) {
      if (content.includes(forbidden)) {
        errors.push(`${relFile}: contains COOP/COEP-sensitive API "${forbidden}"`);
      }
    }

    const specs = extractImportSpecifiers(content);
    for (const spec of specs) {
      if (spec.startsWith('node:')) {
        errors.push(`${relFile}: src module must not import Node builtin "${spec}"`);
      }
      if (DEV_ONLY_PACKAGES.some((pkg) => spec === pkg || spec.startsWith(`${pkg}/`))) {
        errors.push(`${relFile}: src module must not import dev-only package "${spec}"`);
      }
      if (spec.startsWith('.')) {
        const resolved = path.resolve(path.dirname(file), spec);
        const relToRoot = path.relative(ROOT, resolved).replaceAll(path.sep, '/');
        if (relToRoot === 'dev' || relToRoot.startsWith('dev/')) {
          errors.push(`${relFile}: src module must not import from dev/ ("${spec}")`);
        }
        const target = moduleOf(resolved);
        if (target === null || owner === null) continue;

        if (ISOLATED_MODULES.has(owner) && ISOLATED_MODULES.has(target) && owner !== target) {
          errors.push(
            `${relFile}: forbidden cross-module import ${owner} -> ${target} ("${spec}")`,
          );
        }
        if (owner === 'core' && CORE_FORBIDDEN_IMPORTS.has(target)) {
          errors.push(`${relFile}: headless core must not import ${target} ("${spec}")`);
        }
        if (owner === 'shared' && target !== 'shared') {
          errors.push(`${relFile}: shared contracts must not import ${target} ("${spec}")`);
        }
        if (owner === 'data' && target !== 'data' && target !== 'shared') {
          errors.push(`${relFile}: data pack must not import ${target} ("${spec}")`);
        }
        if (
          owner === 'physics' &&
          target !== 'physics' &&
          target !== 'shared' &&
          target !== 'data'
        ) {
          errors.push(`${relFile}: physics must not import ${target} ("${spec}")`);
        }
      }
    }
  }
}

function checkDistBundle(errors) {
  if (unpacked && !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    errors.push('Missing index.html in the unpacked build');
    return;
  }
  if (!fs.existsSync(DIST_DIR)) {
    return;
  }
  const files = walkFiles(DIST_DIR);
  let totalBytes = 0;
  for (const file of files) {
    const stat = fs.statSync(file);
    totalBytes += stat.size;
    if (/\.(js|mjs|html|css)$/.test(file)) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file).replaceAll(path.sep, '/');
      for (const marker of DIST_FORBIDDEN_MARKERS) {
        if (content.includes(marker)) {
          errors.push(`${rel}: production bundle contains dev/MCP marker "${marker}"`);
        }
      }
      for (const api of COOP_COEP_APIS) {
        if (content.includes(api)) {
          errors.push(`${rel}: production bundle references COOP/COEP API "${api}"`);
        }
      }
    }
  }
  const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
  console.log(`Bundle size: ${totalMb} MiB (budget: 20.00 MiB)`);
  if (totalBytes > INITIAL_BUNDLE_BUDGET_BYTES) {
    errors.push(`dist/ size (${totalMb} MiB) exceeds initial loading budget (20.00 MiB)`);
  }
}

const errors = [];
checkSourceBoundaries(errors);
checkDistBundle(errors);

if (errors.length > 0) {
  console.error('Boundary audit failed:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('Boundary audit passed: 0 violations.');

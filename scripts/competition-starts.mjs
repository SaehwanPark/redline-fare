import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { argv } from 'node:process';
import { file as digest, read, sha } from './art-camera-views.mjs';
import { backends, chrome, directory, evidence, served } from './competition-proof.mjs';
import { controls } from './competition-evidence.mjs';

function rgb(dir, name) {
  const pixels = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-threads',
      '1',
      '-i',
      join(dir, 'controls', name),
      '-frames:v',
      '1',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    { maxBuffer: 2_000_000 },
  );
  assert.equal(pixels.length, 800 * 500 * 3);
  return pixels;
}

function collect(dir) {
  const old = argv[3];
  const before = read(old, 'candidate.json');
  assert.equal(digest(old, 'sample.zip'), before.zip);
  directory(join(old, 'site'), before);
  const sets = [];
  for (const backend of backends) {
    const name = backend + '-grid.json';
    const a = read(old, 'controls', name);
    const b = read(dir, 'controls', name);
    const samples = [];
    for (const row of b.rows) {
      // Drawn places vary on purpose. Never compare two different cameras.
      if (row.position === 'draw') continue;
      const file = [backend, row.language, row.device, 'grid-start.png'].join('-');
      const first = rgb(old, file),
        second = rgb(dir, file);
      const diff = [];
      for (let i = 0; i < first.length; i += 3) {
        const p = first.readUIntBE(i, 3),
          q = second.readUIntBE(i, 3);
        if (p !== q) diff.push([i / 3, p, q]);
      }
      console.log(file, diff.length, 'changed pixels');
      samples.push({ file, a: sha(first), b: sha(second), diff });
    }
    sets.push({ a, b, samples });
  }
  return { before, sets };
}

function check({ before, sets }, manifest) {
  assert.equal(
    sha(JSON.stringify(before)),
    'a2078f34a2dc6320bc24b14ad2572611ecfcf4ab9016774c9c9feba8bbe747ee',
  );
  assert.equal(sets.length, 2);
  for (const [i, { a, b, samples }] of sets.entries()) {
    const backend = backends[i];
    for (const r of [a, b]) {
      controls(r.rows);
      assert.equal(r.backend, backend);
      assert.equal(r.chrome, chrome);
      for (const t of r.rows) served(t.candidate, r === a ? before : manifest);
    }
    assert.equal(samples.length, 5);
    const fixed = (rows) =>
      rows.filter((r) => r.position !== 'draw').map((r) => ({ ...r, candidate: undefined }));
    assert.deepEqual(fixed(a.rows), fixed(b.rows));
    let pixels = 0;
    for (const [j, r] of fixed(b.rows).entries()) {
      const pair = samples[j];
      assert.equal(pair.file, [backend, r.language, r.device, 'grid-start.png'].join('-'));
      assert.equal(pair.a === pair.b, pair.diff.length === 0);
      let last = -1;
      for (const [index, p, q] of pair.diff) {
        assert(Number.isInteger(index) && index > last && index < 400000 && p !== q);
        assert([p, q].every((v) => Number.isInteger(v) && v >= 0 && v < 16777216));
        last = index;
      }
      pixels += pair.diff.length;
    }
    console.log(backend, pixels, 'of', samples.length * 400000);
  }
}

evidence('starts', collect, check);

import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { endianness } from 'node:os';
import { gzipSync, gunzipSync } from 'node:zlib';
import { sha } from './art-camera-views.mjs';
import { contestStats } from '../dev/competition/release-stats.ts';

// Store every Float64 bit. Transpose by byte position for compression so
// identical exponents and slowly changing counters occupy adjacent bytes.
export function packSamples(name, row) {
  assert.equal(endianness(), 'LE');
  const raw = gunzipSync(readFileSync(name + '.f64.gz'));
  const n = row.summary.frames;
  assert.equal(raw.byteLength, n * row.result.columns.length * 8);
  const stride = raw.byteLength / n;
  const transposed = Buffer.alloc(raw.byteLength);
  for (let j = 0; j < stride; j++)
    for (let i = 0; i < n; i++) transposed[j * n + i] = raw[i * stride + j];
  return {
    hash: sha(raw),
    columns: gzipSync(transposed, { level: 9 }).toString('base64'),
  };
}

export function unpackSamples(row) {
  assert.equal(endianness(), 'LE');
  const { hash, columns } = row.samples;
  const transposed = gunzipSync(Buffer.from(columns, 'base64'));
  const n = row.summary.frames;
  assert.equal(transposed.byteLength, n * row.result.columns.length * 8);
  const stride = transposed.byteLength / n;
  const data = new Float64Array(n * row.result.columns.length);
  const raw = new Uint8Array(data.buffer);
  for (let j = 0; j < stride; j++)
    for (let i = 0; i < n; i++) raw[i * stride + j] = transposed[j * n + i];
  assert.equal(sha(raw), hash);
  assert.deepEqual(contestStats(row.tape, row.result, data), row.summary);
  return data;
}

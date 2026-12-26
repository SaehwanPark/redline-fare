import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const files = {
  shell: 'coupe.glb',
  grain: 'grain.ktx2',
  finish: 'finish.ktx2',
  induction: 'intake.ogg',
};

// Separate the external, replaceable maps before GLB compression. The
// packer drops the now-unreferenced binary views. Never touch the source.
export function detachMaps(input, temp) {
  const bytes = readFileSync(input);
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8', 20, end));
  const pbr = doc.materials.find((m) => m.name === 'Ground')?.pbrMetallicRoughness;
  for (const [slot, expected] of [
    ['baseColorTexture', 'grain'],
    ['metallicRoughnessTexture', 'finish'],
  ]) {
    if (doc.images[doc.textures[pbr[slot].index].source].name !== expected)
      throw Error('Wrong material slot');
    delete pbr[slot];
  }
  delete doc.textures;
  delete doc.images;
  delete doc.samplers;
  const json = Buffer.from(JSON.stringify(doc));
  const length = (json.length + 3) & ~3;
  const result = Buffer.concat([
    bytes.subarray(0, 20),
    json,
    Buffer.alloc(length - json.length, 32),
    bytes.subarray(end),
  ]);
  result.writeUInt32LE(result.length, 8);
  result.writeUInt32LE(length, 12);
  const path = join(temp, 'external.glb');
  writeFileSync(path, result);
  return path;
}

// A short, original damped pressure impulse. Convolution follows the
// running engine. No looping source or music is started by this asset.
export function intake(path) {
  const frames = 7680;
  const pcm = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i++) {
    const t = i / 48000;
    const wave =
      0.48 * Math.sin(2 * Math.PI * 302 * t) * Math.exp(-85 * t) +
      0.26 * Math.sin(2 * Math.PI * 615 * t) * Math.exp(-103 * t) +
      0.21 * Math.sin(2 * Math.PI * 1084 * t) * Math.exp(-122 * t);
    pcm.writeFloatLE(wave, 4 * i);
  }
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      '48000',
      '-ac',
      '1',
      '-i',
      'pipe:0',
      '-map_metadata',
      '-1',
      '-fflags',
      '+bitexact',
      '-flags:a',
      '+bitexact',
      '-c:a',
      'libopus',
      '-b:a',
      '128k',
      '-vbr',
      'off',
      path,
    ],
    { input: pcm },
  );
}

export function inventory(root, stage, check) {
  function info(path) {
    const bytes = readFileSync(join(root, stage, path));
    return {
      path,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  }
  function register(name, entries) {
    const registry = join(root, 'src/shared', name + '.json');
    const data = JSON.stringify(entries, null, 2) + '\n';
    if (check) {
      if (data !== readFileSync(registry, 'utf8'))
        throw Error('Vehicle asset hash mismatch ' + name);
    } else writeFileSync(registry, data);
  }
  const samples = {};
  for (const [key, name] of Object.entries(files)) samples[key] = info('av/pilot/' + name);
  register('pilot-media', samples);
  const shells = {};
  for (const name of readdirSync(join(root, stage, 'av/cars')).sort()) {
    if (/^[a-z0-9_]+\.glb$/.test(name)) shells[name.slice(0, -4)] = info('av/cars/' + name);
  }
  register('car-models', shells);
}

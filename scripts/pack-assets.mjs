import { detachMaps, intake, inventory } from './vehicle-assets.mjs';
// Authoring inputs follow the public/ layout under assets/normalized/.
// Named nodes (wheel pivots) and materials (paint, lights) survive packing.
import {
  read,
  KHR_DF_MODEL_ETC1S,
  KHR_DF_TRANSFER_LINEAR,
  KHR_DF_TRANSFER_SRGB,
  KHR_SUPERCOMPRESSION_BASISLZ,
} from 'three/addons/libs/ktx-parse.module.js';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { extname, dirname, join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const check = process.argv.includes('--check');
const manifest = JSON.parse(readFileSync(join(root, 'assets-manifest.json'), 'utf8'));
const entries = new Map(manifest.assets.map((asset) => [asset.path, asset]));
const stage = check ? 'dist' : 'public';
const folder = join(root, stage);
const counts = { models: 0, textures: 0, opus: 0 };

function validate(file, kind, asset) {
  const bytes = readFileSync(file);
  if (kind === '.glb') {
    const header = bytes.toString('ascii', 0, 4);
    if (header !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)
      throw Error('Invalid binary glTF: ' + file);
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
    if (!gltf.bufferViews?.some((view) => view.extensions?.EXT_meshopt_compression))
      throw Error('Expected meshopt-compressed geometry: ' + file);
    counts.models++;
  } else if (kind === '.ktx2') {
    const image = read(bytes);
    if (
      image.supercompressionScheme !== KHR_SUPERCOMPRESSION_BASISLZ ||
      image.dataFormatDescriptor[0]?.colorModel !== KHR_DF_MODEL_ETC1S ||
      image.dataFormatDescriptor[0]?.transferFunction !==
        (asset.colorSpace === 'linear' ? KHR_DF_TRANSFER_LINEAR : KHR_DF_TRANSFER_SRGB) ||
      image.levels.length < 2
    )
      throw Error('Expected KTX2 BasisLZ with mipmaps: ' + file);
    counts.textures++;
  } else if (kind === '.ogg') {
    if (bytes.toString('ascii', 0, 4) !== 'OggS' || bytes.toString('ascii', 28, 36) !== 'OpusHead')
      throw Error('Expected Ogg Opus: ' + file);
    counts.opus++;
  }
}

if (!check) {
  for (const asset of entries.values()) {
    const kind = extname(asset.path);
    if (asset.path === 'public/av/pilot/intake.ogg') {
      mkdirSync(dirname(join(root, asset.path)), { recursive: true });
      intake(join(root, asset.path));
    }
    if (!['.glb', '.ktx2'].includes(kind)) continue;
    const file = resolve(root, asset.path);
    if (!file.startsWith(folder + sep)) throw Error('Expected a path under public/: ' + asset.path);
    const input = join(
      root,
      'assets',
      'normalized',
      relative(folder, file).replace(/\.ktx2$/, '.png'),
    );
    mkdirSync(dirname(file), { recursive: true });
    const temp = mkdtempSync(join(dirname(file), '.pack-'));
    try {
      const output = join(temp, 'packed' + kind);
      if (kind === '.glb')
        execFileSync(
          'gltfpack',
          [
            '-i',
            asset.path === 'public/av/pilot/coupe.glb' ? detachMaps(input, temp) : input,
            '-o',
            output,
            '-cc',
            '-kn',
            '-km',
            '-ke',
            '-noq',
          ],
          {
            stdio: 'inherit',
          },
        );
      else {
        if (!['linear', 'srgb'].includes(asset.colorSpace))
          throw Error('Set colorSpace on ' + asset.path);
        const flags = asset.colorSpace === 'linear' ? ['-linear'] : [];
        execFileSync(
          'basisu-' + process.platform + '-' + process.arch,
          ['-ktx2', '-mipmap', '-q', '180', ...flags, '-file', input, '-output_file', output],
          { stdio: 'inherit' },
        );
      }
      validate(output, kind, asset);
      renameSync(output, file);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
}
for (const asset of entries.values()) {
  if (!asset.path.startsWith('public/')) continue;
  const file = join(folder, asset.path.slice('public/'.length));
  const kind = extname(file);
  if (check || !['.glb', '.ktx2'].includes(kind)) validate(file, kind, asset);
}
inventory(root, stage, check);
for (const name of readdirSync(folder, { recursive: true })) {
  const path = 'public/' + name.split(sep).join('/');
  if (
    /\.(gltf|glb|ktx2|png|jpe?g|webp|ogg|wav|m4a|webm|svg|woff2)$/i.test(name) &&
    !entries.has(path)
  )
    throw Error('Asset missing from assets-manifest.json: ' + path);
}
console.log(check ? 'Distribution media' : 'Packed media', counts);

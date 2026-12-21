import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { DRIVING_MODE_ORDER, VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { parseTrack } from '../../src/shared/circuit/track';
import { sourceRevision } from '../headless/revision';
import { calibration, holdout } from './exercises';
import { devices } from './devices';
import { yawReference } from './metrics';
import { exercise, type Tape } from './exercise-run';

const args = process.argv.slice(2);
const opt = (key: string) => args.find((a) => a.startsWith('--' + key + '='))?.split('=')[1];
const matches = (key: string, value: string) => !opt(key) || opt(key)!.split(',').includes(value);
const unseen = args.includes('--holdout');
const seed = Number(opt('seed') ?? (unseen ? 8039 : 71));
const folder = opt('out') ?? 'artifacts/circuits/' + (unseen ? 'holdout' : 'exercises');
const fixed = opt('fixed');
const record = args.includes('--record');
assert(Number.isSafeInteger(seed) && seed >= 0 && seed <= 4294967295);
assert(!fixed || fixed !== folder);
const tests = unseen ? holdout : calibration;
const revision = sourceRevision();
const runs = [];
mkdirSync(folder, { recursive: true });
const tracks = new Map(
  tests.map(({ track: id }) => {
    const track = parseTrack(
      JSON.parse(readFileSync('public/circuits/' + id + '.json', 'utf8')),
      id,
    );
    return [id, { track, curve: yawReference(track) }];
  }),
);
for (const episode of tests) {
  if (!matches('case', episode.kind)) continue;
  const { track, curve } = tracks.get(episode.track)!;
  for (const car of VEHICLE_PRESET_ORDER)
    for (const mode of DRIVING_MODE_ORDER)
      for (const tuned of [false, true])
        for (const device of devices) {
          if (
            !matches('car', car) ||
            !matches('mode', mode) ||
            !matches('device', device) ||
            !matches('tuned', String(Number(tuned)))
          )
            continue;
          const condition = { car, mode, tuned, device, episode, seed };
          const key = [episode.kind, episode.track, seed, car, mode, Number(tuned), device].join(
            '-',
          );
          let saved: Tape | undefined;
          if (fixed) {
            const row = JSON.parse(readFileSync(join(fixed, key + '.json'), 'utf8'));
            const bytes = readFileSync(join(fixed, key + '.f64'));
            assert.equal(bytes.length, row.ticks * 4 * 8);
            assert.deepEqual(row.episode, episode);
            assert.equal(row.pack, track.version);
            saved = {
              eventTick: row.eventTick,
              inputs: new Float64Array(
                bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
              ),
            };
          }
          const { result, tape } = await exercise(track, curve, condition, saved);
          runs.push({ key, ...result });
          if (record || result.status !== 'pass') {
            writeFileSync(join(folder, key + '.json'), JSON.stringify({ revision, ...result }));
            writeFileSync(join(folder, key + '.f64'), tape.inputs);
            const replay = await exercise(track, curve, condition, tape);
            assert.deepEqual(replay.result, result, key + ' replay');
          }
          if (args.includes('--repeat')) {
            const repeated = await exercise(track, curve, condition, saved);
            assert.deepEqual(repeated.result, result, key + ' repeat');
            assert.deepEqual(repeated.tape.inputs, tape.inputs, key + ' input repeat');
          }
          if (result.status !== 'pass')
            console.log('FAIL', key, result.status, result.end, result.kerbTicks);
        }
  console.log(episode.kind, runs.length, 'runs');
}
const failed = runs.filter((r) => r.status !== 'pass').length;
const report = {
  revision,
  driver: 2,
  seed,
  assists: 'default',
  unseen,
  repeat: args.includes('--repeat'),
  fixed: fixed ?? null,
  record,
  failed,
  runs,
};
writeFileSync(join(folder, 'results.json'), JSON.stringify(report));
console.log(runs.length - failed, '/', runs.length, 'in', folder);
assert(runs.length && failed === 0, failed + ' failed manoeuvres');

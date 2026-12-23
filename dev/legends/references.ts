import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import { courses } from '../../src/shared/circuit/setup';
import { referenceId } from '../../src/shared/circuit/challenge';
import { decodeGhost, encodeGhost } from '../../src/shared/circuit/ghost';
import { drive, readTrack } from './run';

const checking = process.argv.includes('--check');
const folder = 'public/circuits/ghosts/';
const output = 'src/data/generated/legend-references.json';
type Report = Awaited<ReturnType<typeof drive>>['report'];
const entries: Record<string, { file: string; time: number; sha256: string; seed: number }> = {};
function emit(path: string, bytes: Uint8Array | string) {
  if (checking) assert(readFileSync(path).equals(Buffer.from(bytes)), 'Outdated ' + path);
  else writeFileSync(path, bytes);
}
if (!checking) mkdirSync(folder, { recursive: true });
for (const car of legends) {
  const runs: Report[] = JSON.parse(
    readFileSync('docs/data/legends/' + car + '/runs.json', 'utf8'),
  );
  for (const { id } of courses) {
    // Use the actual median validation lap in the north and the verified
    // regular analog lap elsewhere. No adjustment to historical target times.
    const selected = runs
      .filter(
        (r) =>
          r.id === id &&
          r.device === 'analog' &&
          (id === 'north' ? r.seed !== 731 : r.seed === 731),
      )
      .sort((a, b) => a.results[0]!.time - b.results[0]!.time);
    assert.equal(selected.length, id === 'north' ? 3 : 1);
    const r = selected[Math.floor(selected.length / 2)]!;
    const track = readTrack(id),
      spec = legendPreset(car);
    const trial = { spec, track, device: r.device, seed: r.seed, pace: r.pace, laps: 1 };
    const { report, tape } = await drive(trial);
    assert.deepEqual(report, r);
    const { report: repeated, ghost } = await drive(trial, tape);
    assert.deepEqual(repeated, r);
    assert(
      r.valid === 1 &&
        !r.results[0]!.fault &&
        !r.collisions &&
        !r.revisions &&
        !r.speed &&
        !r.angular &&
        !r.vertical,
    );
    const time = r.results[0]!.time;
    const decoded = decodeGhost(ghost, time);
    assert(decoded);
    assert.deepEqual(encodeGhost(decoded), ghost);
    const key = referenceId(id, track.version, car),
      file = id + '-' + car + '.bin';
    const sha256 = createHash('sha256').update(ghost).digest('hex');
    assert.equal(sha256, r.ghost);
    entries[key] = { file, time, sha256, seed: r.seed };
    emit(folder + file, ghost);
    console.log(key, time, r.seed, ghost.length);
  }
}
emit(output, JSON.stringify(entries, null, 2) + '\n');

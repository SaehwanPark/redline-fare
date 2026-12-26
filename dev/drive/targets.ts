import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CornerGuide } from '../../src/shared/circuit/guide';
import { TrackPosition, reverseRoute } from '../../src/shared/circuit/track';
import { VEHICLE_PRESETS } from '../../src/shared/presets';
import { STOCK_ASSISTS } from '../../src/shared/driver-settings';
import { guideProfile } from '../../src/data/guide-profile';
import { readTrack } from '../legends/run';

const profile = guideProfile(VEHICLE_PRESETS.ff_compact, 'Sport', STOCK_ASSISTS);
const down = readTrack('haruna');
const rows = [];
for (const track of [
  readTrack('gp'),
  readTrack('north'),
  readTrack('south'),
  down,
  reverseRoute(down),
]) {
  const advice = new CornerGuide(track, true, profile, track.closed ? 'sport' : 'safe');
  const loc = new TrackPosition(track, 0);
  const stream = createHash('sha256');
  const record = new Int32Array(5);
  let ticks = 0,
    braking = 0,
    turns = 0;
  while (loc.s < track.length) {
    const speed = 27 + 13 * Math.sin(ticks / 460) + 5 * Math.sin(ticks / 115);
    while (loc.index + 1 < track.points.length && track.points[loc.index + 1]!.s <= loc.s)
      loc.index++;
    advice.update(loc, speed);
    record[0] = ticks;
    record[1] = advice.direction;
    record[2] = advice.distance;
    record[3] = advice.targetKmh;
    record[4] = Number(advice.brake);
    stream.update(record);
    braking += Number(advice.brake);
    turns += Number(!!advice.direction);
    loc.s += speed / 120;
    ticks++;
  }
  assert(braking && turns > braking);
  rows.push({
    id: track.id,
    direction: track.direction,
    ticks,
    turns,
    braking,
    sha256: stream.digest('hex'),
  });
}
if (process.argv.includes('--check'))
  assert.deepEqual(rows, JSON.parse(readFileSync('docs/data/drive/53b/targets.json', 'utf8')));
console.log(JSON.stringify(rows, null, 2));

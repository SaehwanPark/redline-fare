import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { measure } from './cabin-tests';

const dir = process.argv[2] ?? 'docs/data/drive/60a';
const load = (name: string, d = dir) =>
  JSON.parse(gunzipSync(readFileSync(d + '/' + name + '.json.gz')).toString());
type Sample = Awaited<ReturnType<typeof measure>> & {
  en: boolean;
  state: {
    route: string;
    event: string;
    speed: number;
    tick: number;
    steer: number;
    hit: number;
    grade: number;
  };
};
const rows: Sample[] = load('views');
const lookup = new Map(rows.map((s) => [s.stem, s]));
const events = ['run', 'brake', 'turn', 'impact', 'reset'];
const count = 5 * 2 * 3 * 2 * (events.length + 2);
assert.equal(rows.length, count);
assert.equal(lookup.size, count);
let peak = 0,
  steer = 0,
  impact = Infinity;
for (const route of ['city', 'gp', 'mountain'])
  for (const car of route === 'city' ? ['ff_compact'] : ['ff_compact', 'gc8'])
    for (const event of events) {
      let state: Sample['state'] | undefined;
      for (const gl of [false, true])
        for (const width of [800, 1440, 1920])
          for (const night of [false, true])
            for (const mode of event === 'run' ? ['chase', 'hood', 'cockpit'] : ['cockpit']) {
              const stem = [
                route,
                car,
                event,
                gl ? 'gl' : 'gpu',
                width,
                night ? 'night' : 'day',
                mode,
              ].join('-');
              const s = lookup.get(stem);
              assert(s, stem);
              assert.equal(s.backend, gl ? 'WebGPU→WebGL2' : 'WebGPU');
              assert.equal(s.en, (car === 'gc8') !== gl);
              assert.equal(s.width, width);
              assert.equal(s.height, width === 800 ? 500 : width === 1440 ? 900 : 1080);
              assert.equal(s.view, mode);
              assert.deepEqual(s.state, state ?? s.state);
              state = s.state;
              assert.equal(state.tick, s.tick);
              assert.equal(state.steer, s.reading.steer);
              if (event === 'run' && route === 'mountain') assert(Math.abs(state.grade) >= 0.024);
              if (event === 'impact') impact = Math.min(impact, state.hit);
              if (event === 'turn') steer = Math.max(steer, Math.abs(state.steer));
              if (event === 'reset') assert(Math.abs(state.speed) < 1);
              assert(s.calls > 0 && s.calls <= 100);
              peak = Math.max(peak, s.calls);
              assert(s.occlusion.slice(0, 3).every((m) => m && !(m.player || m.ai)));
              if (mode !== 'cockpit') continue;
              const a = s.reading,
                cabin = a.cabin!;
              assert.equal(a.fov, event === 'brake' ? 54 : event === 'turn' ? 78 : 64);
              assert.equal(a.near, 0.075);
              assert.equal(s.center.player, 0);
              assert(cabin && !cabin.exterior && s.total.player > width * a.roadHeight * 0.18);
              const { x, y, z, ratio } = cabin.layout;
              assert.equal(x > 0, car === 'gc8');
              for (const [i, t] of [x, y, z].entries())
                assert(Math.abs(cabin.local[i]! - t) < 1e-5);
              assert.equal(cabin.wheel, state.steer * ratio);
              assert.equal(cabin.speed, Math.round(Math.abs(state.speed)));
              assert.equal(cabin.rpm, a.rpm);
              assert.equal(cabin.gear, a.gear < 0 ? 10 : !a.gear ? 11 : a.gear);
              assert.equal(cabin.light > 0.9, night);
            }
    }
assert(impact > 220 && steer > 0.048);
const actions: {
  suffix: string;
  speeds: number[];
  lap: number;
  view: { mode: string; fov: number };
}[] = load('controls');
assert.equal(actions.length, 2);
for (const side of ['gpu', 'gl']) {
  const entry = actions.find((r) => r.suffix === side);
  assert(entry && entry.speeds.length === 30 && entry.speeds.at(-1)! > entry.speeds[0]! + 8);
  assert.equal(entry.lap, load('hood', 'docs/data/drive/60a').record.time);
  assert.deepEqual(entry.view, { mode: 'cockpit', fov: 65 });
  const file = 'earn-' + side + '-quick';
  const current = load(file);
  assert.equal(current.saved.items.length, 15);
  assert.deepEqual(current.rows, load(file, 'docs/data/drive/59a').rows);
}
console.log(count, 'frames, both positions, dials, 60 switches and 30 finishes OK', {
  peak,
  impact,
  steer,
});

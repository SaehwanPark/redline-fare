import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fleet, isSport, type CarId } from '../../src/shared/fleet';
import { cameraViews } from '../../src/shared/drive-view';
import type { capture } from './lab';
import type { measure } from './cabin-tests';
import { intersect } from './regions';
type Sample = Awaited<ReturnType<typeof capture>>;
type Frame = Awaited<ReturnType<typeof measure>>;

const dir = process.argv[2] ?? 'docs/data/drive/60b';
function load<T>(name: string): T {
  return JSON.parse(gunzipSync(readFileSync(dir + '/' + name + '.json.gz')).toString());
}
const controls =
  load<{ suffix: string; speeds: number[]; lap: number; view: object; glances: string[] }[]>(
    'controls',
  );
assert.deepEqual(controls.map((row) => row.suffix).sort(), ['gl', 'gpu']);
for (const { glances, speeds, view, lap } of controls) {
  assert.deepEqual(glances, ['city', 'mountain', 'circuit']);
  assert.equal(speeds.length, 30);
  assert(speeds.at(-1)! > speeds[0]! + 8);
  assert.deepEqual(view, { mode: 'cockpit', fov: 65 });
  assert.equal(lap, 221.7741957479079);
}
const samples = load<
  (Frame & {
    state: { tick: number; speed: number; gear: number; rpm: number; motor?: number };
    car: CarId;
    night: boolean;
    en: boolean;
  })[]
>('fleet');
const poses = new Map<CarId, unknown>();
const styles = new Set<string>();
const seats = new Set<string>();
assert.equal(samples.length, 216);
for (const car of fleet) {
  const seen = new Set<string>();
  for (const s of samples.filter((s) => s.car === car)) {
    const { state, reading: r } = s;
    assert.equal(s.tick, 2020);
    if (poses.has(car)) assert.deepEqual(poses.get(car), state);
    poses.set(car, state);
    const c = r.cabin!;
    const { layout: l } = c;
    assert.equal(l.id, car);
    assert.equal(l.x > 0, isSport(car) || car === 'evo');
    assert.equal(l.electric, car === 'idr');
    assert.equal(c.rpm, Math.round(car === 'idr' ? state.motor! : state.rpm));
    assert.equal(c.gear, car === 'idr' ? 12 : state.gear);
    assert.equal(c.speed, Math.round(state.speed));
    assert.equal(c.wheel, r.steer * l.ratio);
    assert.equal(s.center.player, 0);
    assert(s.calls > 0 && s.calls <= 100);
    assert(s.occlusion.slice(0, 3).every((n) => n && !(n.player || n.ai)));
    assert.equal(c.light > 0.9, s.night);
    seen.add(s.stem);
    styles.add(l.style);
    seats.add([l.x, l.y, l.z].join('/'));
  }
  for (const backend of ['gl', 'gpu'])
    for (const w of [800, 1440, 1920])
      for (const time of ['day', 'night']) assert(seen.has([car, backend, w, time].join('-')));
}
assert.equal(poses.size, 18);
assert.equal(styles.size, 5);
assert.equal(seats.size, 18);
const limits = load<typeof samples>('limits');
assert.equal(limits.length, 72);
for (const car of fleet)
  for (const night of [false, true])
    for (const backend of ['WebGPU', 'WebGPU→WebGL2']) {
      const s = limits.find((v) => v.car === car && v.night === night && v.backend === backend)!;
      assert.deepEqual(s.state, poses.get(car));
      assert.equal(s.reading.fov, night ? 78 : 54);
      assert.equal(s.width, 1920);
      assert.equal(s.center.player, 0);
      assert(s.total.player > 0 && s.calls > 0 && s.calls <= 100);
    }

const glances = load<
  (Sample & {
    stem: string;
    visible: { ai: number; player: number };
    state: { tick: number; depth: number; lateral: number };
    location: { x: number; y: number; road: number; depth: number; side: number; ndc: number };
  })[]
>('rear');
assert.equal(glances.length, 72);
for (const route of ['race', 'pass'])
  for (const backend of ['gpu', 'gl'])
    for (const w of [800, 1440, 1920])
      for (const time of ['day', 'night'])
        for (const view of cameraViews) {
          const name = [route, backend, w, time, view].join('-');
          const s = glances.find((r) => r.stem === name)!;
          assert(s && s.visible.ai > 50 && !s.visible.player && s.calls <= 100, name);
          const { x, y, road, depth, side, ndc } = s.location;
          assert(s.view === view && s.tick === s.state.tick && s.width === w);
          assert(ndc > 0 && ndc < 1 && x > 0 && x < w && y > 0 && y < road);
          assert(
            depth > 7 &&
              depth < 34 &&
              Math.abs(depth - s.state.depth) < 0.55 &&
              Math.abs(side - s.state.lateral) < 0.55,
          );
        }

const memory = load<
  {
    gl: boolean;
    garage: boolean;
    cars: CarId[];
    samples: {
      cycle: number;
      disposed: number;
      objects: number;
      geometries: number;
      textures: number;
      attributesSize: number;
      texturesSize: number;
    }[];
  }[]
>('memory');
let changes = 0;
for (const gl of [false, true])
  for (const garage of [false, true]) {
    const m = memory.find((s) => s.gl === gl && s.garage === garage)!;
    assert.deepEqual(m.cars, garage ? fleet.slice(0, 8) : fleet);
    assert.equal(m.samples.length, 5);
    for (const [i, r] of m.samples.entries()) {
      assert.equal(i, r.cycle);
      assert.equal(r.disposed, 6 * m.cars.length);
      changes += m.cars.length;
      if (i > 1) assert.deepEqual({ ...r, cycle: 1 }, m.samples[1]);
    }
  }
assert.equal(changes, 260);
const views = load<Frame[]>('views');
assert.equal(views.length, 420);
assert.equal(views.filter((v) => v.view === 'cockpit').length, 300);
assert(views.every((v) => v.calls <= 100 && (v.view !== 'cockpit' || v.center.player === 0)));

const toggles = load<
  {
    city: boolean;
    meter: boolean;
    guide: boolean;
    sample: Sample;
    stem: string;
    check: { saved: boolean; height: number; pin: NonNullable<Sample['boxes'][number]> | null };
    hidden: number;
  }[]
>('toggles');
assert.equal(toggles.length, 72);
for (const city of [false, true])
  for (const meter of [false, true])
    for (const guide of city ? [true] : [false, true]) {
      const filtered = toggles.filter(
        (s) => s.city === city && s.meter === meter && s.guide === guide,
      );
      assert.equal(filtered.length, 12);
      for (const engine of ['gpu', 'gl'])
        for (const width of [800, 1440, 1920])
          for (const time of ['day', 'night']) {
            const row = filtered.find((v) => v.stem.includes(`-${engine}-${width}-${time}-`))!;
            assert.equal(row.sample.backend, engine === 'gpu' ? 'WebGPU' : 'WebGPU→WebGL2');
            assert.equal(row.sample.width, width);
          }
      for (const { sample: s, check, hidden } of filtered) {
        assert.equal(s.view, 'cockpit');
        assert.equal(!!check.pin, city);
        assert.equal(check.saved, !meter);
        assert.equal(s.boxes[0]!.right > s.boxes[0]!.left, meter);
        assert.equal(!!s.boxes[1], guide);
        assert.equal(hidden, 0);
        assert(meter ? check.height < s.height : Math.abs(check.height - s.height) < 1);
        const pin = check.pin;
        if (pin) {
          assert(
            pin.left >= 0 && pin.right <= s.width && pin.top >= 0 && pin.bottom <= check.height,
          );
          for (const b of s.boxes) if (b && b.right > b.left) assert(!intersect(pin, b));
        }
        assert(s.calls <= 100);
      }
    }
// Match the capture configuration before auditing the timing series with audit.ts.
for (const rear of [false, true])
  for (const route of rear
    ? ['city', 'race', 'mountain']
    : ['city', 'practice', 'mix-south-8', 'duel-down'])
    for (const engine of ['gpu', 'gl']) {
      const { summary: s } = load<{ summary: Record<string, unknown> }>(
        (rear ? 'rear-time/' : '') + route + '-' + engine + '-60',
      );
      assert.equal(s.route, route);
      assert.equal(s.backend, engine === 'gpu' ? 'WebGPU' : 'WebGPU→WebGL2');
      assert.deepEqual(
        [s.cockpit, s.map, s.drive, s.rear, s.meter, s.mirror],
        [true, true, true, rear, rear, false],
      );
    }
// The rejected extra pass is deliberately outside the shipping budget.
// Recompute its cost from native draw calls. Use audit.ts on shipped views.
const mirror = [];
for (const route of ['city', 'race', 'mountain'])
  for (const backend of ['gpu', 'gl']) {
    const { summary, samples } = load<{
      summary: {
        ticks: number;
        elapsed: number;
        frames: number;
        mirror: boolean;
        peak: number;
        p95: number;
        p99: number;
      };
      samples: number[];
    }>('mirror/' + route + '-' + backend + '-60');
    assert(
      summary.mirror &&
        summary.ticks >= 7200 &&
        summary.elapsed >= 60000 &&
        samples.length === summary.frames * 3,
    );
    const frames = samples.filter((_, i) => i % 3 === 0).sort((a, b) => a - b);
    const calls = samples.filter((_, i) => i % 3 === 2);
    const at = (p: number) => +frames[Math.ceil(frames.length * p) - 1]!.toFixed(3);
    assert.deepEqual(
      [at(0.95), at(0.99), Math.max(...calls)],
      [summary.p95, summary.p99, summary.peak],
    );
    mirror.push({ route, backend, peak: summary.peak, over: calls.filter((n) => n > 100).length });
  }
assert(mirror.some((m) => m.peak > 100));
console.log(
  '5 styles, 18 seats, 216 interiors, 72 FOV extremes, 420 dynamic views, 72 HUD states, 72 rear and',
  changes,
  'changes OK',
  mirror,
);

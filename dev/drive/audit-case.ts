import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fleet } from '../../src/shared/fleet';
import { trophyRoutes } from '../../src/shared/trophies';
import type { capture } from './lab';
import { intersect } from './regions';

const dir = process.argv[2] ?? 'docs/data/drive/59a';
const load = (name: string) =>
  JSON.parse(gunzipSync(readFileSync(dir + '/' + name + '.json.gz')).toString());
const links: {
  gl: boolean;
  route: string;
  car: string;
  full: boolean;
  returned: boolean;
  active: number;
}[] = load('links');
const controls: {
  gl: boolean;
  en: boolean;
  kind: string;
  count: number;
  title: string;
  dim: { visible: boolean; scroll: number; height: number; scrollX: number; width: number };
}[] = load('controls');
const events = load('events');
const prior = load('../58b/events');
const { runs, views } = load('status');
const titles = load('title');
const tabs = load('sync');
assert.equal(tabs.length, 2);
for (const row of tabs) {
  assert(row.reads >= 90 && row.reads < 90 * 90);
  const backend = row.gl ? 'gl' : 'gpu';
  const { rows, saved } = load('earn-' + backend + '-quick');
  assert.equal(saved.items.length, 15);
  const previous = load('../58b/earn-' + backend).rows;
  assert.deepEqual(
    rows.map((r: { route: string; car: string; ticks: number; time: number }) => {
      const original = previous.find(
        (t: { route: string; car: string }) => t.route === r.route && t.car === r.car,
      );
      assert.equal(original.time, r.time);
      assert.equal(original.ticks, r.ticks);
      return r.car;
    }),
    trophyRoutes.flatMap(() => ['ff_compact', 'evo', 'gc8']),
  );
}
assert.equal(links.length, 180);
assert.equal(controls.length, 48);
assert.equal(events.length, 8);
assert.equal(load('entries').length, 18);
assert.equal(load('retry').length, 12);
assert.equal(runs.length, 2);
assert.deepEqual(runs[0], runs[1]);
assert.deepEqual(runs[0].loss, {
  steerAt: 884,
  tick: 1151,
  failedAt: 1151,
  end: 1391,
  active: true,
  first: 'wall',
  reason: 'wall',
});
assert.deepEqual(
  runs[0].finishes.map((r: { arrivals: number; tick: number; clean: number }) => [
    r.arrivals,
    r.tick,
    r.clean,
  ]),
  [
    [1, 27497, 1],
    [1, 54003, 2],
  ],
);
for (const gl of [false, true]) {
  for (const [index, route] of trophyRoutes.entries()) {
    const rows = links.filter((r) => r.gl === gl && r.route === route);
    assert.deepEqual(
      rows.map((r) => r.car),
      fleet,
    );
    for (const row of rows)
      assert(row.full && row.returned && row.active === (index < 3 ? index : index - 3));
  }
  for (const en of [false, true])
    for (const kind of ['keyboard', 'mouse', 'pad']) {
      const rows = controls.filter((r) => r.gl === gl && r.en === en && r.kind === kind);
      assert.deepEqual(
        rows.map((r) => r.count),
        [0, 1, 89, 90],
      );
      for (const { count, title, dim } of rows)
        assert(
          title === count + '/90' &&
            dim.visible &&
            dim.scroll <= dim.height + 1 &&
            dim.scrollX <= dim.width,
        );
    }
}
for (const [i, row] of events.entries()) {
  assert.equal(row.route, prior[i].route);
  assert.deepEqual(row.times, prior[i].times);
  assert.equal(row.reports.length, row.times.length);
  for (const [j, report] of row.reports.entries()) {
    assert(report.inside && (!report.footer || report.footer <= 501));
    assert.equal(
      /트로피 첫 획득|New trophy/.test(report.label),
      row.route !== 'mix-gp-8' || j === 0 || j === 4,
    );
  }
}
type View = Awaited<ReturnType<typeof capture>> & {
  stem: string;
  overlap?: number;
  obscured?: { player: number; ai: number };
};
for (const list of [views, titles] as View[][]) {
  assert.equal(list.length, 48);
  assert.equal(new Set(list.map((r) => r.stem)).size, 48);
  for (const { boxes, obscured, overlap, calls } of list) {
    assert(calls <= 100);
    const badge = boxes.find((b) => b?.query === (obscured ? '.clean-status' : '.title-trophies'));
    assert(badge);
    for (const b of boxes) if (b && b !== badge) assert(!intersect(badge, b));
    if (obscured) assert.deepEqual(obscured, { player: 0, ai: 0 });
    else assert.equal(overlap, 0);
  }
}
console.log(
  '59A · 180 menu returns, 30 full drives, 2 tabs, 48 collection states, 96 views, 8 races / trips, 2 repeat laps',
);

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { packed, save } from './art-water-strikes.mjs';
import { backends, read, file } from './art-camera-views.mjs';
import { guideFrames, compareGuides } from './art-guide-views.mjs';

const path = 'docs/metrics/1.35.0-track-stability.json.gz';
const [before, after] = process.argv.slice(2);
const failed = {
  version: '1.35.0',
  revision: '812195c2cc972df510a783176ec9192b38faf712',
  zip: '7004a879ab04e6ab9af62e8a32b29ab5f5bc6b45dbfb4d5aa4da45c579b5552a',
};
const build = packed('docs/metrics/1.35.0-art.json.gz').build;
const reference = packed('docs/metrics/1.32.0-streets.json.gz').reference.guides;
const { grid } = packed('docs/metrics/1.35.0-track-views.json.gz');
const keys = grid.records.flatMap(({ id }) =>
  backends.flatMap((g) => ['in', 'out'].map((dir) => id + '-verge-' + dir + '-' + g)),
);

function collect() {
  const switches = keys.map((key) => {
    const row = read(after, key + '.json');
    for (const [i, frame] of row.rows.entries()) {
      assert.equal(frame.image, file(after, key + '-' + i + '.png'));
      if (frame.control) {
        assert.equal(frame.control.before, file(after, key + '-previous.png'));
        assert.equal(frame.control.repeat, file(after, key + '-repeat.png'));
      }
    }
    return row;
  });
  return {
    switches,
    control: guideFrames(join(after, 'arrows', 'old')),
    current: guideFrames(join(after, 'arrows', 'now')),
    close: backends.map((g) => [before, after].map((p) => read(p, 'hold-' + g + '.json'))),
  };
}

function inspect(records) {
  assert.equal(records.length, 12);
  for (const [i, { revision, start, rows }] of records.entries()) {
    const key = keys[i];
    assert.equal(revision, build.revision);
    const track = grid.records.find(({ id }) => key.startsWith(id + '-'));
    const { scan } = track.verge;
    const top = scan.rows[0];
    assert.equal(scan.passed, scan.rows.filter((r) => r.instances > 0).length);
    assert.equal(top.instances, Math.max(...scan.rows.map((r) => r.instances)));
    assert.equal(start.marker.s, top.s);
    assert.equal(start.marker.axis, top.axis);
    assert.equal(start.marker.span, 64);
    assert.equal(rows.length, 7);
    const peer = records[i % 4 >= 2 ? i - 2 : i + 2];
    assert.deepEqual(start, peer.start);
    let switched = 0;
    for (const [j, r] of rows.entries()) {
      assert.equal(r.state.tick, j + 1);
      assert.equal(r.state.collisions, 0);
      assert.deepEqual(r.state, peer.rows[j].state);
      assert(
        r.calls > 0 && r.calls <= 100 && key.endsWith(r.backend.toLowerCase().split('→').at(-1)),
      );
      if (r.state.from === r.state.to) {
        assert.equal(r.control, null);
        continue;
      }
      switched++;
      const { switchedGroups, seam, same } = r.control;
      assert.deepEqual(switchedGroups, { groups: top.meshes, instances: top.instances });
      for (const d of [seam, same]) assert(d.delta <= 1 && d.changed <= 128);
    }
    assert.equal(switched, 1);
  }
}
function fixed(pairs) {
  assert.equal(pairs.length, 2);
  for (const [i, pair] of pairs.entries()) {
    const gpu = backends[i];
    const [old, current] = pair;
    assert.deepEqual(old.build, failed);
    assert.deepEqual(current.build, build);
    assert.equal(old.chrome, current.chrome);
    assert.deepEqual(old.pose.start, current.pose.start);
    assert.deepEqual(
      old.pose.ticks.map((r) => r.state),
      current.pose.ticks.map((r) => r.state),
    );
    for (const record of pair) {
      assert.equal(record.pose.start.marker.s, 639.79);
      assert.equal(record.pose.ticks.length, 4);
      assert(record.pose.ticks.every((t) => t.backend.toLowerCase().endsWith(gpu)));
      assert.deepEqual(
        record.runs.map((r) => r.mode),
        ['all', 'hidden', 'switch', 'recovered'],
      );
      for (const r of record.runs) {
        assert(r.w === 1280 && r.height === 720 && r.visible > 0);
        assert.equal(r.rows.length, 240);
        assert.equal(r.changedGroups, r.mode === 'switch' ? 480 : 0);
        for (const { count, delta, peak, visibleChange, worst } of r.rows) {
          assert(peak >= 0 && peak <= delta && visibleChange <= count);
          assert.equal(!!worst, delta > 0);
          if (worst) {
            const [x, y, ...rgb] = worst;
            assert(x >= 0 && x < 1280 && y >= 0 && y < 720);
            assert.equal(delta, Math.max(...[0, 1, 2].map((j) => Math.abs(rgb[j] - rgb[j + 3]))));
          }
          if (record === current) assert.equal(visibleChange, 0, gpu + ' ' + r.mode + ' ' + worst);
        }
      }
      const rows = record.runs.flatMap((r) => r.rows);
      console.log(
        gpu,
        record.build.revision.slice(0, 7),
        rows.filter((r) => r.visibleChange > 0).length,
        'frames; peak luma',
        Math.max(...rows.map((r) => r.peak)),
        'peak RGB',
        Math.max(...rows.map((r) => r.delta)),
      );
    }
  }
}

assert.equal(Boolean(before), Boolean(after));
const data = before ? collect() : packed(path);
compareGuides(reference, data.current, build, data.control);
inspect(data.switches);
fixed(data.close);
if (before) save(path, data);

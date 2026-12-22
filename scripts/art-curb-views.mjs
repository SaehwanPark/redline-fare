// Pair all stationary views with the actual stops visited in the 44-route
// regression. There is no driver, routing or fare judgement in these views.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { file, read } from './art-camera-views.mjs';
import { checkPin } from './art-pin-views.mjs';
import { contactSheet } from './art-sheets.mjs';

const backends = ['WebGPU', 'WebGL2'];
const stages = ['midday', 'late_night'];
const name = ({ backend, target }) => [target.pickup, target.stage, backend].join('-');
const folder = (version) => join('docs/images/art', version);
const sheet = (stage) => 'curbs-' + stage + '.jpg';

export function captureCurbs(dir, anchors, version) {
  const out = folder(version);
  const source = join(dir, 'curbs');
  const rows = [];
  for (const backend of backends)
    for (const stage of stages) {
      const pictures = [];
      for (const { pickupAnchorId: pickup } of anchors) {
        const key = name({ backend, target: { pickup, stage } });
        const row = read(source, key + '.json');
        assert.equal(name(row), key);
        assert.equal(row.image, file(source, key + '.png'));
        assert.equal(row.marker.sha, file(source, key + '-icon.png'));
        pictures.push(join(source, key + '.png'));
        rows.push(row);
      }
      if (backend === 'WebGPU') {
        mkdirSync(out, { recursive: true });
        contactSheet(out, sheet(stage), pictures, 4, 240, 144, 'crop=240:144:580:250');
      }
    }
  return { rows, sheets: stages.map((stage) => file(out, sheet(stage))) };
}

export function verifyCurbs({ rows, sheets }, anchors, build, chrome, response) {
  const ids = anchors.map((a) => a.pickupAnchorId);
  assert.equal(new Set(ids).size, 44);
  assert.equal(rows.length, 176);
  assert.equal(new Set(rows.map(name)).size, 176);
  assert.deepEqual(
    sheets,
    stages.map((stage) => file(folder(build.version), sheet(stage))),
  );
  let characters = 0;
  const poses = new Map();
  for (const row of rows) {
    const { target, backend, receipt, check, marker, human } = row;
    const { pickup, drop, stage, approach } = target;
    const i = ids.indexOf(pickup);
    assert(i >= 0 && backends.includes(backend) && stages.includes(stage));
    assert.equal(approach, 18);
    assert.equal(drop, ids[(i + 17) % 44]);
    assert.equal(row.chrome, chrome);
    assert.deepEqual(row.errors, []);
    response({ ...build, ...receipt });
    assert.equal(check.backendName, backend === 'WebGPU' ? backend : 'WebGPU→WebGL2');
    assert.equal(check.phase, 'to_pickup');
    assert.equal(check.stage, stage);
    assert.equal(check.tick, 46);
    assert.equal(check.hits, 0);
    assert(
      check.drawCalls > 0 && check.drawCalls <= 100 && check.triangles > 0 && check.drsScale === 1,
    );
    checkPin(marker, check.pin);
    const pose = {
      position: check.position,
      pin: check.pin,
      human: human ? [human.x, human.z, human.cx, human.cy] : null,
    };
    if (poses.has(pickup)) assert.deepEqual(pose, poses.get(pickup), name(row));
    else poses.set(pickup, pose);
    if (pickup.startsWith('anc_hw_')) assert.equal(human, null);
    else {
      assert(
        human && human.changed >= 150 && human.upper > 0 && human.upper <= human.changed,
        name(row),
      );
      assert(human.repeat === 0, name(row));
      characters++;
    }
  }
  assert.equal(characters, 144);
  console.log(
    rows.length,
    'pickup markers,',
    characters,
    'passengers, peak',
    Math.max(...rows.map((r) => r.check.drawCalls)),
  );
}

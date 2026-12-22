import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { capturePins, verifyPins } from './art-pin-views.mjs';

const [version, ...locations] = process.argv.slice(2);
assert(/^\d+\.\d+\.\d+$/.test(version));
const metric = (topic) => 'docs/metrics/' + version + '-' + topic + '.json.gz';
const load = (topic) => JSON.parse(gunzipSync(readFileSync(metric(topic))));
const camera = load('camera');
const { live, fixed } = load('integrated');
const topic = 'pickup-pins';

const recorded = locations.length ? locations.map(capturePins) : load(topic);
assert.equal(recorded.length, 2);
verifyPins(recorded, [
  { view: fixed, expected: camera.axes[0], label: 'fixed' },
  { view: live, expected: camera.axes[1], label: 'live' },
]);
if (locations.length)
  writeFileSync(metric(topic), gzipSync(JSON.stringify(recorded), { level: 9 }));

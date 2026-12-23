import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VEHICLE_PRESET_ORDER } from '../../src/shared/presets';
import { courses } from '../../src/shared/circuit/setup';
import { releaseSite } from './release-site';

const release = releaseSite();
const args = process.argv.slice(2);
const allowed = (key: string, v: string) => {
  const option = args.find((s) => s.startsWith('--' + key + '='));
  return !option || option.split('=')[1]!.split(',').includes(v);
};
let count = 0;
for (const { id } of courses)
  for (const car of VEHICLE_PRESET_ORDER)
    for (const device of ['pad', 'keyboard', 'mouse'])
      for (const backend of ['webgpu', 'webgl2']) {
        const options = { id, car, device, backend };
        if (Object.entries(options).some(([k, v]) => !allowed(k, v))) continue;
        const name = Object.values(options).join('-');
        const dir = join(release.root, 'legacy-laps', name);
        const flag = backend === 'webgpu' ? 'gpu' : 'gl';
        const file = join(dir, flag + '.json');
        if (!args.includes('--resume') || !existsSync(file)) {
          console.log('Start', name);
          execFileSync(
            process.execPath,
            [
              '--import',
              'tsx',
              'dev/circuit/production.ts',
              '--track=' + id,
              '--car=' + car,
              '--device=' + device,
              '--poses',
              '--' + flag,
              '--out=' + dir,
            ],
            { stdio: 'inherit' },
          );
        }
        const report = JSON.parse(readFileSync(file, 'utf8'));
        for (const [k, v] of Object.entries(options)) assert.equal(report[k], v);
        assert.equal(report.candidate.zip, release.manifest.zip);
        assert.equal(report.candidate.revision, release.manifest.revision);
        assert.equal(report.best, report.laps[0]);
        assert.equal(report.observed.poses, report.expectedPoses);
        assert.equal(report.observed.errors, 0);
        assert(report.calls > 0 && report.calls <= 100 && report.ghostBytes > 0);
        assert.deepEqual(report.errors, []);
        console.log('Pass', name, report.best, report.calls);
        count++;
      }
assert(count);

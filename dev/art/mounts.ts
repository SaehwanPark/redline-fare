import type { HeadlessSimulation } from '../../src/core/simulation';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import type { CourseId } from '../../src/shared/circuit/setup';
import type { VehicleSnapshot } from '../../src/shared/types';
import { makeInput } from '../headless/scenarios';

declare global {
  interface Window {
    wheelRun: HeadlessSimulation;
  }
}

const views = [
  ['gp', 'brake', [18, 47, 114]],
  ['gp', 'kerb', [49, 80, 151]],
  ['north', 'bank', [10, 62, 120]],
  ['south', 'crest', [22, 70, 101]],
] as const;

type Report = {
  summary: { incident: string; car: string; index: number; speed: number };
  frames: {
    wheels: VehicleSnapshot['wheels'];
    position: VehicleSnapshot['position'];
  }[];
};

// Different JS engines can round transcendental functions one ULP apart.
// Keep the two Chrome versions of the game bit-identical below.
function compareEngines(a: unknown, b: unknown, field: string): number {
  if (typeof a === 'number' && typeof b === 'number') {
    const diff = Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b));
    assert(diff < 1e-12, field + ' ' + a + ' vs ' + b);
    return diff;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
    let peak = 0;
    for (const [key, value] of Object.entries(a))
      peak = Math.max(
        peak,
        compareEngines(value, (b as Record<string, unknown>)[key], field + '.' + key),
      );
    return peak;
  }
  assert.equal(a, b, field);
  return 0;
}

// Render actual 120 Hz manoeuvres from a fixed three-quarter inspection
// angle. The close-up is separate from the two normal player cameras.
export async function wheelStudy(page: Page, out: string, track: CourseId, backend: string) {
  const path = process.env.REDLINE_WHEEL_RUN ?? 'artifacts/art/wheels/wheels.json.gz';
  const reports: Report[] = JSON.parse(gunzipSync(readFileSync(path)).toString());
  await page.addStyleTag({ content: '#hud-root{visibility:hidden!important}' });
  for (const [id, event, ticks] of views) {
    if (id !== track) continue;
    const report = reports.find(
      (r) => r.summary.car === 'ff_compact' && r.summary.incident === event,
    )!;
    await page.evaluate(
      async ({ index, speed, incident, front }) => {
        const { sim: session, renderer } = window.circuitHooks;
        // Match the headless fixture's initial tile and collider activation order.
        const p = session.layout.circuit!.points[index]!;
        const launcher = session.constructor as typeof HeadlessSimulation;
        const sim = await launcher.create({
          seed: 71,
          layout: { ...session.layout, spawnPos: p, spawnYawRad: Math.atan2(-p.rz, p.rx) },
        });
        window.wheelRun = sim;
        sim.reset(71, 'ff_compact', 'Comfort');
        sim.recoverCircuit(index);

        const body = sim['rig']['chassisBody'],
          pos = body.translation();
        const r = incident === 'kerb' ? p.right - sim.getPreset().halfTrackM - 0.085 : 0;
        const side = incident === 'kerb' ? 2.12 : 0;
        body.setTranslation(
          { x: pos.x + p.rx * r, y: pos.y + p.bank * r, z: pos.z + p.rz * r },
          true,
        );
        body.setLinvel(
          { x: p.rz * speed + p.rx * side, y: speed * p.grade, z: -p.rx * speed + p.rz * side },
          true,
        );
        renderer.guide = null;
        const rig = renderer['cameraRig'];
        rig.update = (_v, centre, q) => {
          const c = rig.camera;
          if (front) c.position.set(3.85, 0.15, -5.05);
          else c.position.set(4.9, -0.13, 1.68);
          c.position.applyQuaternion(q).add(centre);
          c.up.set(0, 1, 0).applyQuaternion(q);
          c.up.y += 0.4;
          c.up.normalize();
          c.lookAt(c.position.clone().set(0, -0.38, 0).applyQuaternion(q).add(centre));
          c.fov = 33;
          c.updateProjectionMatrix();
        };
      },
      { ...report.summary, front: process.argv.includes('--front') },
    );
    let cursor = 0;
    for (const tick of ticks) {
      const inputs = Array.from({ length: tick - cursor }, (_, i) =>
        makeInput(
          0,
          event === 'brake' && i + cursor >= 25 ? 1 : 0,
          event === 'bank' ? 0.16 : 0,
          0,
          false,
        ),
      );
      cursor = tick;
      const result = await page.evaluate((inputs) => {
        const { renderer } = window.circuitHooks;
        const sim = window.wheelRun;
        for (const input of inputs) sim.step(input);
        const v = sim.getSnapshot(),
          empty = new Float32Array(0);
        renderer.resetVisuals(v);
        const stats = renderer.renderFrame(v, 1, 1 / 60, 1000 / 60, 0, empty, empty, 0);
        const vehicle = renderer['built'].vehicle;
        const camera = renderer['cameraRig'].camera;
        return {
          position: v.position,
          wheels: v.wheels,
          stats,
          brake: v.brakingLightsOn,
          camera: [camera.fov, ...camera.matrixWorld.elements],
          wheelCentres: vehicle.wheelPivots.map((p) => p.position.toArray()),
        };
      }, inputs);
      const record = report.frames[tick - 1]!;
      assert.deepEqual(result.position, record.position);
      const error = compareEngines(result.wheels, record.wheels, 'wheels');
      assert(
        result.stats.drawCalls <= 100 && result.stats.backendName.toLowerCase().endsWith(backend),
      );
      const name = event + '-' + tick + '-' + backend;
      await page.waitForTimeout(120);
      await page.screenshot({ path: join(out, name + '.png') });
      const prior = process.env.REDLINE_COMPARE_DIR;
      if (prior) {
        const old = JSON.parse(readFileSync(join(prior, name + '.json'), 'utf8'));
        assert.deepEqual(old.camera, result.camera);
        assert.deepEqual(old.wheels, JSON.parse(JSON.stringify(result.wheels)));
        assert.deepEqual(old.position, JSON.parse(JSON.stringify(result.position)));
      }
      writeFileSync(join(out, name + '.json'), JSON.stringify({ ...result, error }));
      console.log(name, result.wheels.map((w) => (w.grounded ? w.surface : 'air')).join('/'));
    }
    await page.evaluate(() => window.wheelRun.dispose());
  }
}

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { HeadlessSimulation } from '../../src/core';
import { raceGrid } from '../../src/core/competition/grid';
import { CircuitField } from '../../src/core/competition/field';
import { parseSetup } from '../../src/shared/circuit/setup';
import { circuitLayout } from '../../src/shared/circuit/track';
import { models, raceChoice, type Model } from '../../src/shared/circuit/grid';
import { createOpponent, type RivalView } from '../../src/renderer/circuit-opponent';
import { OpponentWheels } from '../../src/renderer/opponent-wheels';
import { OpponentShadows } from '../../src/renderer/opponent-shadows';
import { trafficWheel } from '../../src/renderer/traffic-coachwork';
import { buildWheel, tyreRadius } from '../../src/renderer/alloy-wheel';
import { readTrack } from '../legends/run';
import { sourceRevision } from '../headless/revision';

// Reconstruct the pre-batch transform independently, including the different
// height offsets of road cars and prototypes and the left rim's half turn.
function matrix({ spec, state: v }: RivalView, i: number, alpha: number) {
  const position = new THREE.Vector3().copy(v.prevPosition).lerp(v.position, alpha);
  const q = new THREE.Quaternion()
    .copy(v.prevRotation)
    .slerp(new THREE.Quaternion().copy(v.rotation), alpha);
  const w = v.wheels[i]!,
    front = i < 2,
    left = i % 2 === 0;
  const radius = spec.wheelRadiusM / tyreRadius;
  const offset = spec.track?.model
    ? 0.28 + (front ? spec.track.frontDropM : spec.track.rearDropM)
    : 0.08;
  const part = new THREE.Object3D();
  part.position.set(
    (left ? -1 : 1) * spec.halfTrackM,
    -spec.halfHeightM + offset - (w.grounded ? w.suspensionLength : spec.suspension.restLengthM),
    front ? -spec.frontAxleZM : spec.rearAxleZM,
  );
  part.rotation.set(-w.spinAngleRad, w.steerAngleRad, 0, 'YXZ');
  if (left) part.rotateY(Math.PI);
  part.scale.set(1, radius, radius);
  part.updateMatrix();
  return new THREE.Matrix4()
    .makeRotationFromQuaternion(q)
    .setPosition(position)
    .multiply(part.matrix);
}

const seed = 71;
const track = readTrack('south');
async function check(opponents: readonly Model[]) {
  const grid = raceGrid(track, parseSetup({ id: 'south' }), {
    ...raceChoice('south'),
    count: 8,
    format: 'open',
    opponents,
  });
  const sim = await HeadlessSimulation.create({
    layout: circuitLayout(track, grid[0]!.start),
    seed,
    drivingMode: 'Sport',
  });
  try {
    const field = new CircuitField(sim, track, grid, seed);
    const scene = new THREE.Scene();
    // No canvas or shadow texture is needed for the wheel-only measurement.
    const shadows: OpponentShadows = Object.create(OpponentShadows.prototype);
    shadows.add = () => {};
    const rivals = await Promise.all(
      field.cars.slice(1).map((car, i) => createOpponent(scene, car, i)),
    );
    const batch = new OpponentWheels(scene, rivals);
    const wheels = scene.children.filter((c) => c instanceof THREE.SkinnedMesh);
    assert.equal(wheels.length, 1);
    const mesh = wheels[0]!;
    const index = mesh.geometry.index!;
    const actual = new THREE.Vector3(),
      expected = new THREE.Vector3();
    const near = rivals.map((r) => buildWheel(r.car.spec.id));
    const far = trafficWheel().scale(tyreRadius, tyreRadius, tyreRadius);
    const levels = [2, 2, 1, 1, 2, 0, 1, 2];
    const distances = [12, 84, 96, 84, 70, 510, 210, 10];
    let drift = 0,
      vertices = 0;
    for (const [frame, distance] of distances.entries()) {
      for (let t = 0; t < 180; t++) field.step(field.cars[0]!.driver.drive(field.cars, 0));
      const alpha = (frame % 3) / 2;
      for (const [j, r] of rivals.entries()) {
        const { prevPosition, position } = r.car.state;
        const eye = new THREE.Vector3().copy(prevPosition).lerp(position, alpha);
        eye.x += frame === 7 && j % 3 === 1 ? 150 : frame === 7 && j % 3 === 2 ? 550 : distance;
        r.update(eye, alpha, shadows);
        assert.equal(r.wheelDetail, frame === 7 ? 2 - (j % 3) : levels[frame]);
      }
      batch.update();
      const version = index.version;
      batch.update();
      assert.equal(index.version, version);
      scene.updateMatrixWorld(true);
      let cursor = 0;
      for (const [j, r] of rivals.entries()) {
        if (!r.wheelDetail) continue;
        const shape = r.wheelDetail === 2 ? near[j]! : far;
        const pos = shape.getAttribute('position');
        const colors = shape.getAttribute('color');
        const tint = mesh.geometry.getAttribute('color');
        for (let i = 0; i < 4; i++) {
          const world = matrix(r.car, i, alpha);
          for (let v = 0; v < pos.count; v++) {
            const k = index.getX(cursor++);
            mesh.getVertexPosition(k, actual);
            expected.fromBufferAttribute(pos, v).applyMatrix4(world);
            drift = Math.max(drift, expected.distanceTo(actual));
            assert(
              colors.getX(v) === tint.getX(k) &&
                colors.getY(v) === tint.getY(k) &&
                colors.getZ(v) === tint.getZ(k),
            );
            vertices++;
          }
        }
      }
      assert.equal(mesh.visible, cursor > 0);
      assert.equal(mesh.geometry.drawRange.count, cursor);
      assert(drift < 1e-6, String(drift));
    }
    batch.dispose();
    for (const rival of rivals) rival.dispose();
    for (const shape of near) shape.dispose();
    far.dispose();
    assert.equal(scene.children.length, 0);
    return { opponents, vertices, drift, distances };
  } finally {
    sim.dispose();
  }
}
const rows = [await check(models.slice(0, 7)), await check(models.slice(-7))];
const dir = process.env.REDLINE_VIEWS_DIR ?? 'artifacts/competition/33/wheels';
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/wheels.json', JSON.stringify({ revision: sourceRevision(), seed, rows }));
console.log(rows);

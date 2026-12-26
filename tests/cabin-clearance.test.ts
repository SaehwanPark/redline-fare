import { expect, it } from 'vitest';
import { Box3, Triangle, Vector3 } from 'three';
import { fleet, isSport } from '../src/shared/fleet';
import { mountainPreset } from '../src/shared/mountain-cars';
import { cockpitFov } from '../src/shared/drive-view';
import { cabinLayout } from '../src/renderer/cabin-layout';
import { cabinShell } from '../src/renderer/cabin-shell';
import { steeringWheel } from '../src/renderer/cabin-wheel';

it.each(fleet)('keeps the eye and near plane inside the %s cabin through free look', (id) => {
  const preset = mountainPreset(id),
    seat = cabinLayout(preset);
  const shell = cabinShell(seat),
    wheel = steeringWheel(seat);
  try {
    // Yaw and pitch may vary independently. Even with the meter reserved,
    // the widest supported canvas fits in this local 2.1:1 envelope.
    const near = 0.075,
      h = near * Math.tan((Math.PI * cockpitFov.max) / 360);
    const y = Math.hypot(near, h),
      radius = Math.hypot(y, 2.1 * h);
    const box = new Box3(new Vector3(-radius, -y, -radius), new Vector3(radius, y, radius));
    const triangle = new Triangle(),
      origin = new Vector3(),
      closest = new Vector3();
    const points = shell.getAttribute('position');
    let min = Infinity,
      intersections = 0;
    for (let i = 0; i < points.count; i += 3) {
      triangle.a.fromBufferAttribute(points, i);
      triangle.b.fromBufferAttribute(points, i + 1);
      triangle.c.fromBufferAttribute(points, i + 2);
      if (box.intersectsTriangle(triangle)) intersections++;
      min = Math.min(min, triangle.closestPointToPoint(origin, closest).length());
    }
    expect(intersections).toBe(0);
    expect(min).toBeGreaterThan(0.14);
    expect(seat.y + 0.14).toBeLessThan(seat.roof);
    expect(Math.abs(seat.x) + 0.14).toBeLessThan(0.8 * preset.halfWidthM);
    expect(seat.x > 0).toBe(isSport(id) || id === 'evo');
    expect(seat.electric).toBe(id === 'idr');
    if (seat.style === 'prototype') expect(Math.abs(seat.x) + 0.14).toBeLessThan(0.28);
    // This bound holds for every rotation about the hub, even at full lock.
    wheel.computeBoundingSphere();
    const bounds = wheel.boundingSphere!;
    expect(Math.hypot(seat.drop, 0.405) - bounds.center.length() - bounds.radius).toBeGreaterThan(
      radius,
    );
  } finally {
    shell.dispose();
    wheel.dispose();
  }
});

import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { TrafficModels } from '../src/renderer/traffic-models';
import { createNpcRenderBuffer } from '../src/shared/phase2-types';

it('keeps each wheel on the road through traffic buffer compaction and aligns the brake repeaters', () => {
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({
        putImageData() {},
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) }),
      }),
    }),
  });
  const group = new THREE.Group();
  const traffic = new TrafficModels(group);
  try {
    const b = createNpcRenderBuffer(3);
    b.count = 3;
    b.id.set([11, 22, 33]);
    b.archetypeCode.set([0, 1, 4]);
    b.widthM.set([1.85, 2.45, 1.8]);
    b.heightM.set([1.48, 2.85, 1.54]);
    b.colorHex.set([0xff0000, 0x00ff00, 0x0000ff]);
    b.lengthM.set([4.3, 8.6, 4]);
    b.brakeOn.set([1, 0, 1]);
    b.blinkerCode.set([0, 1, 3]);
    b.rollOffsetRad.set([0.035, -0.016, 0]);
    for (let i = 0; i < b.count; i++) b.posY[i] = b.heightM[i]! / 2;
    traffic.update(b, true, 0);
    expect(traffic.bodyCount).toBe(3);
    expect(traffic['wheels'].count).toBe(12);
    expect(traffic['signals'].count).toBe(3);
    expect(traffic['stop'].count).toBe(2);
    expect(traffic['brakes'].count).toBe(4);
    const tint = traffic['cars'].tint;
    expect(Array.from(tint.array.slice(0, 3))).toEqual([1, 0, 0]);
    expect(traffic['cars'].paint.geometry.getAttribute('carTint')).toBe(tint);
    const matrix = new THREE.Matrix4(),
      point = new THREE.Vector3(),
      size = new THREE.Vector3();
    for (let j = 0; j < 12; j++) {
      traffic['wheels'].getMatrixAt(j, matrix);
      point.setFromMatrixPosition(matrix);
      size.setFromMatrixScale(matrix);
      expect(point.y - size.y).toBeCloseTo(0, 6);
      expect(Math.abs(point.x) + size.x * 0.327).toBeLessThanOrEqual(b.widthM[j >> 2]! / 2);
    }
    b.count = 1;
    b.id[0] = 33;
    b.colorHex[0] = b.colorHex[2]!;
    b.heightM[0] = b.heightM[2]!;
    b.posY[0] = b.posY[2]!;
    b.archetypeCode[0] = 4;
    b.posZ[0] = -0.1;
    traffic.update(b, false, 1);
    expect(traffic['hatches'].tint.array[2]).toBe(1);
    expect(traffic['spin'][33]).toBeCloseTo(0.1 / (1.54 * 0.217), 5);
    expect(traffic['signals'].count).toBe(0);
    expect(traffic['wheels'].count).toBe(4);
    b.posZ[0] = 100;
    traffic.update(b, true, 1);
    expect(traffic['spin'][33]).toBe(0);
  } finally {
    traffic.dispose();
    vi.unstubAllGlobals();
  }
});

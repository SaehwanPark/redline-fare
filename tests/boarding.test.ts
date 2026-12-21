import { it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { PHILLY_GRAPH as graph, PHILLY_WORLD_LAYOUT as layout } from '../src/data/philly-city';
import { waitingPlaces } from '../src/renderer/boarding';
import { WaitingPassenger } from '../src/renderer/waiting-passenger';
import { sidewalk, streets, inRoad } from '../src/shared/street-border';
import { rearIntensity } from '../src/renderer/vehicle-rig';

vi.mock('../src/renderer/textures', () => ({ createBlobShadowTexture: () => new THREE.Texture() }));

it('keeps every waiting passenger on a clear sidewalk slab and off the expressway shoulders', () => {
  const sites = waitingPlaces(graph, layout);
  const roads = streets(graph);
  expect(sites.map((s) => s.anchor.id)).toEqual(
    graph.curbAnchors.filter((a) => a.district !== 'highway').map((a) => a.id),
  );
  expect(sites).toHaveLength(36);
  for (const { x, z } of sites) {
    expect(inRoad(roads, x, z, 0.792)).toBe(false);
    expect(
      layout.street!.borders.props.some((p) => {
        const dx = x - p.center[0],
          dz = z - p.center[2];
        if (p.size[1] !== sidewalk.height) return false;
        const local = new THREE.Vector3(dx, 0, dz).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          -p.yaw,
        );
        return (
          Math.abs(local.x) + 0.792 <= p.size[0] / 2 && Math.abs(local.z) + 0.792 <= p.size[2] / 2
        );
      }),
    ).toBe(true);
    expect(
      layout.walls.some((p) => {
        const dx = x - p.centerX,
          dz = z - p.centerZ;
        const r = Math.max(
          Math.abs(dx * Math.cos(p.yawRad) - dz * Math.sin(p.yawRad)) - p.halfWidthX,
          Math.abs(dx * Math.sin(p.yawRad) + dz * Math.cos(p.yawRad)) - p.halfLengthZ,
        );
        return r < 0.792;
      }),
    ).toBe(false);
  }
});

it('keeps a planted stance through the wave and clears it as the door opens or the car encroaches', () => {
  const group = new THREE.Group(),
    places = waitingPlaces(graph, layout),
    actor = new WaitingPassenger(group, places);
  const mesh = group.getObjectByName('Waiting passenger') as THREE.SkinnedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  const point = new THREE.Vector3();
  try {
    for (const place of places.slice(0, 3)) {
      const a = place.anchor;
      const zone = {
        active: true,
        purpose: 'pickup' as const,
        x: a.pos.x,
        z: a.pos.z,
        yawRad: a.yawRad,
        widthM: a.widthM,
        lengthM: a.lengthM,
        boarding: 0,
      };
      let radius = 0,
        maxHeight = 0;
      for (let i = 0; i < 18; i++) {
        actor.update(zone, zone.x - i * a.dirX, zone.z - i * a.dirZ, i * 0.75, 1);
        expect(mesh.visible).toBe(true);
        group.updateMatrixWorld(true);
        mesh.skeleton.update();
        let sole = Infinity;
        for (let j = 0; j < mesh.geometry.getAttribute('position').count; j++) {
          mesh.getVertexPosition(j, point);
          radius = Math.max(radius, Math.hypot(point.x, point.z));
          maxHeight = Math.max(maxHeight, point.y);
          sole = Math.min(sole, point.y);
        }
        expect(mesh.position.y + sole).toBeCloseTo(sidewalk.height, 5);
      }
      expect(radius).toBeLessThan(0.792);
      expect(maxHeight).toBeGreaterThan(1.74);
      expect(maxHeight).toBeLessThan(2.04);
      actor.update(zone, place.x, place.z, 11, 1);
      expect(mesh.visible).toBe(false);
      zone.boarding = 0.75;
      actor.update(zone, zone.x, zone.z, 12, 1);
      expect(mesh.visible).toBe(true);
      expect(mesh.material.opacity).toBeLessThan(0.5);
      zone.boarding = 1;
      actor.update(zone, zone.x, zone.z, 13, 1);
      expect(mesh.visible).toBe(false);
      actor.update({ ...zone, boarding: 0, purpose: 'dropoff' }, zone.x, zone.z, 14, 1);
      expect(mesh.visible).toBe(false);
    }
  } finally {
    actor.dispose();
  }
});

it('lifts night running lights without reducing the brake signal or changing daylight', () => {
  expect(rearIntensity(false, 0)).toBe(0.15);
  expect(rearIntensity(false, 1)).toBeGreaterThan(2 * rearIntensity(false, 0));
  expect(rearIntensity(true, 1)).toBe(rearIntensity(true, 0));
  expect(rearIntensity(true, 1)).toBeGreaterThan(6 * rearIntensity(false, 1));
});

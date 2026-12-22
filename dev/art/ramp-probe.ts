import type { InstancedMesh, Mesh } from 'three';

// An extra still on the C2 input. The first image is the actual game view.
// Move only the selected instances out of the frustum, then restore their
// original float32 matrices. Traffic and the camera never take another step.
export function adjacentCar({
  id,
  reference,
  shapeOnly,
}: {
  id: number;
  reference?: number[] | undefined;
  shapeOnly?: boolean;
}) {
  const city = window.zipReplay.ramp(),
    renderer = window.zipRenderer!;
  const scene = renderer['built'].scene,
    camera = renderer['cameraRig'].camera;
  const traffic = renderer['cityOverlays']!['traffic'];
  const rd = renderer['renderer'];
  const stats = renderer.stats;
  const all = city.npcRenderBuffer;
  let slot = -1;
  for (let i = 0; i < all.count; i++) if (all.id[i] === id) slot = i;
  if (slot < 0) throw Error('Lost the selected vehicle');
  const other = {
    id,
    x: all.posX[slot]!,
    z: all.posZ[slot]!,
    yaw: all.yawRad[slot]!,
    speed: all.speedMs[slot]!,
    width: all.widthM[slot]!,
    length: all.lengthM[slot]!,
    braking: all.brakeOn[slot]!,
    kind: all.archetypeCode[slot]!,
  };
  const car = city.getVehicleSnapshot(),
    preset = city.sim.getPreset(),
    q = car.rotation;
  const player = {
    x: car.position.x,
    z: car.position.z,
    speed: car.speedKmh,
    width: 2 * preset.halfWidthM,
    length: 2 * preset.halfLengthM,
    yaw: Math.atan2(2 * (q.w * q.y + q.z * q.x), 1 - 2 * (q.y * q.y + q.x * q.x)),
  };
  const saved: { mesh: InstancedMesh; at: number; value: number; lamp: boolean }[] = [];
  for (const mesh of traffic['meshes']) {
    const values = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i++) {
      const at = i * 16 + 13,
        dx = values[at - 1]! - other.x,
        dz = values[at + 1]! - other.z;
      const c = Math.cos(other.yaw),
        s = Math.sin(other.yaw);
      if (
        Math.abs(dx * c - dz * s) > other.width / 2 + 0.04 ||
        Math.abs(dx * s + dz * c) > other.length / 2 + 0.08
      )
        continue;
      const lamp = mesh === traffic['brakes'] || mesh === traffic['stop'];
      saved.push({ mesh, at, value: values[at]!, lamp });
    }
  }
  // Project every visible body and wheel vertex onto the ground. Retain
  // the convex perimeter as a conservative clearance test, excluding blobs.
  type Point = [number, number];
  const rig = renderer['built'].vehicle;
  const vertex = camera.position.clone();
  const a: Point[] = [],
    b: Point[] = [];
  const cos = Math.cos(other.yaw),
    sin = Math.sin(other.yaw);
  const { collect } = {
    collect(points: Point[], mesh: Mesh, world = mesh.matrixWorld) {
      const positions = mesh.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(world);
        points.push([vertex.x, vertex.z]);
        (points === own ? a : b).push([
          (vertex.x - other.x) * cos - (vertex.z - other.z) * sin,
          vertex.y,
        ]);
      }
    },
  };
  const own: Point[] = [],
    near: Point[] = [];
  for (const part of [rig.bodyTiltGroup, ...rig.wheelSpinners]) {
    part.traverseVisible((o) => {
      const m = o as Mesh;
      if (m.isMesh) collect(own, m);
    });
  }
  const local = camera.matrix.clone();
  for (const { mesh, at } of saved) {
    if (mesh === traffic['shadows']) continue;
    mesh.getMatrixAt((at - 13) / 16, local);
    local.premultiply(mesh.matrixWorld);
    collect(near, mesh, local);
  }
  const polygon = {
    half(parts: Point[]) {
      const edge: Point[] = [];
      for (const p of parts) {
        while (edge.length >= 2) {
          const a = edge.at(-2)!,
            b = edge.at(-1)!;
          if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
          edge.pop();
        }
        edge.push(p);
      }
      return edge.slice(0, -1);
    },
    hull(points: Point[]): Point[] {
      points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return [...polygon.half(points), ...polygon.half(points.reverse())];
    },
  };
  const walls = city.sim.layout.walls.filter(
    (w) =>
      (w.fixture === 'rail' ||
        w.fixture === 'quay' ||
        w.fixture === 'masonry' ||
        w.id.startsWith('rail_')) &&
      Math.min(
        Math.hypot(w.centerX - player.x, w.centerZ - player.z),
        Math.hypot(w.centerX - other.x, w.centerZ - other.z),
      ) <
        Math.hypot(w.halfWidthX, w.halfLengthZ) + 25,
  );
  const geometry = {
    player: polygon.hull(own),
    other: polygon.hull(near),
    upright: [polygon.hull(a), polygon.hull(b)],
    walls,
    vertices: [own.length, near.length],
  };
  const captured = {
    geometry,
    tick: car.tick,
    impacts: car.totalCollisions,
    player,
    other,
    backend: stats.backendName,
    scale: stats.drsScale,
    calls: stats.drawCalls,
    instances: saved.length,
    brakes: saved.filter((s) => s.lamp).length,
    camera: [camera.fov, ...camera.matrixWorld.toArray()],
  };
  if (shapeOnly) return { ...captured, png: null, projection: captured.camera };
  const eye = camera.clone();
  if (reference) {
    eye.fov = reference[0]!;
    eye.matrix.fromArray(reference, 1).decompose(eye.position, eye.quaternion, eye.scale);
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld(true);
  }
  const canvas = document.createElement('canvas');
  canvas.width = rd.domElement.width;
  canvas.height = rd.domElement.height;
  if (canvas.width !== 1280 || canvas.height !== 720) throw Error('Wrong ramp resolution');
  const ctx = canvas.getContext('2d')!;
  const layer = {
    show(mode: 'full' | 'hidden' | 'unlit') {
      for (const { mesh, at, value, lamp } of saved) {
        mesh.instanceMatrix.array[at] =
          mode === 'hidden' || (mode === 'unlit' && lamp) ? -4096 : value;
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    shot(mode: 'full' | 'hidden' | 'unlit') {
      layer.show(mode);
      rd.render(scene, eye);
      ctx.drawImage(rd.domElement, 0, 0);
      return canvas.toDataURL().split(',')[1]!;
    },
  };
  try {
    const png = {
      full: layer.shot('full'),
      hidden: layer.shot('hidden'),
      unlit: layer.shot('unlit'),
      again: layer.shot('full'),
    };
    if (city.getVehicleSnapshot().tick !== captured.tick)
      throw Error('Extra tick in still capture');
    return { ...captured, projection: [eye.fov, ...eye.matrixWorld.toArray()], png };
  } finally {
    layer.show('full');
  }
}

import type {} from './take-audio';

// After each pair of actual physics ticks collect the independent physical
// and rendered positions. Keep the game's own chase camera and DOM instruments.
export function exposeFrame({ frame, from }: { frame: number; from: number }) {
  const replay = window.zipReplay;
  const city = replay.street();
  const tick = from + frame * 2;
  const hooks = window.zipSession;
  const sim = city?.sim ?? hooks!.sim;
  const renderer = city ? window.zipRenderer! : hooks!.renderer;
  const v = sim.getSnapshot();
  const model = renderer['built'].vehicle;
  window.buses.at(frame);
  if (city) {
    window.replayKeys(['']);
  } else {
    replay.advanceCircuit(tick);
    const blank = new Float32Array(0);
    renderer.renderFrame(v, 1, 1 / 60, 1000 / 60, 0, blank, blank, 0);
    if (frame % 3 === 0) hooks!.draw(false);
  }
  if (v.tick !== tick) throw Error('Unexpected integration tick ' + v.tick + ' at ' + tick);
  const levels = window.buses.drive();
  const camera = renderer['cameraRig'].camera;
  const { x, y, z } = model.root.position;
  const radius = sim.getPreset().wheelRadiusM;
  let contact = 0;
  const shadows = model.tyreShadows?.geometry;
  const coords = shadows?.getAttribute('position');
  const wheels = v.wheels.map((w, i) => {
    const p = model.wheelPivots[i]!.position;
    const screen = p.clone().project(camera);
    const g = w.worldPos;
    const n = w.contactNormal;
    // The wheel ray reports its normal and a centre offset by the
    // vertical radius. Reconstruct the tangent point independently.
    const gap = w.grounded
      ? (p.x - g.x) * n.x + (p.y - g.y + radius) * n.y + (p.z - g.z) * n.z - radius
      : null;
    let shade: number | null = null;
    if (w.grounded && coords) {
      let dx = 0,
        dy = 0,
        dz = 0;
      for (let j = 0; j < 4; j++) {
        const k = 4 * contact + j;
        dx += coords.getX(k) / 4;
        dy += coords.getY(k) / 4;
        dz += coords.getZ(k) / 4;
      }
      shade = Math.hypot(
        dx - p.x + (radius - 0.009) * n.x,
        dy - p.y + (radius - 0.009) * n.y,
        dz - p.z + (radius - 0.009) * n.z,
      );
      contact++;
    }
    return {
      p: p.toArray(),
      uv: [(1 + screen.x) * 640, (1 - screen.y) * 360],
      ground: w.grounded,
      tag: w.surface,
      gap,
      shade,
      spin: w.spinAngleRad,
      load: w.normalLoadN,
      slip: w.slipRatio,
      angle: w.slipAngleRad,
    };
  });
  const sun = renderer['built'].sunLight;
  const light = sun.position.clone().sub(sun.target.position);
  const side = light.clone().set(light.z, 0, -light.x).normalize();
  if (!side.lengthSq()) side.set(1, 0, 0);
  const up = light.clone().cross(side).normalize();
  const ortho = sun.shadow.camera;
  const texel = (ortho.right - ortho.left) / sun.shadow.mapSize.width;
  const uv = [sun.target.position.dot(side) / texel, sun.target.position.dot(up) / texel];
  const stats = renderer.stats;
  const scene = renderer['built'].scene;
  const passenger = city ? scene.getObjectByName('Waiting passenger') : null;
  return {
    tick,
    speed: v.speedKmh,
    rpm: v.engineRpm,
    brake: v.brakingLightsOn,
    gear: v.gear,
    position: [x, y, z],
    body: model.root.quaternion.toArray(),
    camera: camera.position.toArray(),
    q: camera.quaternion.toArray(),
    fov: camera.fov,
    shadow: model.blobShadow.position.toArray(),
    sun: uv,
    texel,
    cast: sun.castShadow,
    patches: shadows ? shadows.drawRange.count / 6 : null,
    wheels,
    contacts: v.totalCollisions,
    tyre: v.tireCue,
    grip: v.maxGripUtilization,
    tag: v.dominantSurface,
    levels,
    backend: stats.backendName,
    calls: stats.drawCalls,
    triangles: stats.triangles,
    scale: stats.drsScale,
    ...(city
      ? {
          phase: city.dispatch.getPhase(),
          passenger: passenger?.visible ?? false,
          traffic: city.npcRenderBuffer.count,
        }
      : {}),
  };
}

export type Frame = ReturnType<typeof exposeFrame>;

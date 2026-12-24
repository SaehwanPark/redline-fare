import { wheelRadius, wheelHalfTrack } from '../../src/shared/presets';
import { Vector3 } from 'three';
import type { SessionHooks } from '../../src/center-session';
import type { mountainRun } from '../../src/mountain-run';

export function inspectCar(run: Awaited<ReturnType<typeof mountainRun>>, hooks: SessionHooks) {
  const { sim, renderer } = hooks;
  const rig = renderer['built'].vehicle;
  const p = sim.getPreset(),
    v = sim.getSnapshot();
  function sample() {
    const guide = renderer.guide;
    const mounts = rig.wheelPivots.map((pivot, i) => {
      const w = v.wheels[i]!,
        radius = wheelRadius(p, i);
      const delta = pivot.position.clone().sub(w.worldPos);
      delta.y += radius;
      const ground = delta.dot(new Vector3().copy(w.contactNormal).normalize()) - radius;
      const loc = pivot.position
        .clone()
        .sub(rig.root.position)
        .applyQuaternion(rig.root.quaternion.clone().invert());
      return {
        ground,
        x: loc.x - (i % 2 === 0 ? -1 : 1) * wheelHalfTrack(p, i),
        z: loc.z - (i < 2 ? -p.frontAxleZM : p.rearAxleZM),
      };
    });
    return {
      id: v.mountain?.id,
      body: rig.bodyTiltGroup.children.length,
      wheels: v.groundedWheels,
      s: run.clock.loc.s,
      speed: v.speedKmh,
      gear: v.gear,
      rpm: v.engineRpm,
      load: v.engineLoad,
      tick: v.tick,
      guide: guide?.targetKmh,
      calls: renderer.stats.drawCalls,
      mounts,
    };
  }
  window.carView = sample;
  return hooks;
}
declare global {
  interface Window {
    carView: () => {
      id: string | undefined;
      body: number;
      wheels: number;
      s: number;
      speed: number;
      gear: number;
      rpm: number;
      load: number;
      tick: number;
      guide: number | undefined;
      calls: number;
      mounts: { ground: number; x: number; z: number }[];
    };
  }
}

import type { ChaseCameraRig } from '../../../src/renderer/camera-rig';
import type { Track } from '../../../src/shared/circuit/track';

export type Height = (track: Track, j: number, grade: number, base: number) => number;
export function raise(
  rig: ChaseCameraRig,
  track: Track,
  location: () => number,
  controller: Height,
) {
  const lens = rig['framing']!;
  const apply = lens.update.bind(lens);
  lens.update = (t, aspect, grade, reduced) => {
    apply(t, aspect, grade, reduced);
    const j = location();
    const height = controller(track, j, grade, lens.height);
    if (height <= lens.height) return;
    const gap = lens.distance - lens['preset'].halfLengthM;
    const pitch =
      Math.atan2(height + 0.92 - gap * grade, gap) -
      Math.atan(0.92 * Math.tan((lens.fov * Math.PI) / 360));
    lens.height = height;
    lens.aim = height - (lens.distance + lens.focus) * (Math.tan(pitch) + grade);
  };
}

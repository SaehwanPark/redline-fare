import {
  attribute,
  dot,
  fract,
  fwidth,
  mix,
  normalView,
  output,
  positionGeometry,
  positionViewDirection,
  reflectVector,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl';
import type { CitySky } from './city-sky';

// Cars can travel outside the street probes around the player. Sample
// the shared sky strip in reflected world space, leaving the road and
// the lower body to the filtered environment. No per-car light list.
export function trafficFinish(sky: CitySky, bus: boolean) {
  const masks = attribute('finishMask', 'vec3');
  const glass = masks.y;
  const grazing = dot(normalView, positionViewDirection).abs().clamp(0, 1).oneMinus().pow(2);
  const skyVisible = smoothstep(-0.082, 0.1, reflectVector.y);
  const film = sky.reflectedLight();
  const paint = mix(output.rgb, film.mul(0.68), grazing.mul(0.31).add(0.058).mul(skyVisible));
  const air = mix(output.rgb, film.mul(0.428), grazing.mul(0.28).add(0.51).mul(skyVisible));
  let window = air;
  if (!bus) {
    // Horizontal demister wires sit on the rear window only. Suppress
    // them as their pitch falls below two screen pixels.
    const p = positionGeometry;
    const pitch = p.y.mul(31);
    const wire = fract(pitch).sub(0.5).abs();
    const width = fwidth(pitch);
    const inside = smoothstep(0.11, 0.13, p.y)
      .mul(smoothstep(0.36, 0.4, p.y).oneMinus())
      .mul(smoothstep(0.29, 0.32, p.x.abs()).oneMinus())
      .mul(smoothstep(0.13, 0.16, p.z));
    const line = smoothstep(0.018, width.max(0.02).add(0.05), wire)
      .oneMinus()
      .mul(smoothstep(0.26, 0.5, width).oneMinus())
      .mul(inside);
    window = mix(air, vec3(0.21, 0.113, 0.066), line.mul(0.103));
  }
  return vec4(mix(mix(output.rgb, paint, masks.x), window, glass), output.a);
}

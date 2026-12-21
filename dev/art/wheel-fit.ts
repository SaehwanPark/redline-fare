import { buildWheel, tyreRadius } from '../../src/renderer/alloy-wheel';
import { archSegments, rolledLip, wheelOpening } from '../../src/renderer/vehicle-arches';
import type { VehiclePreset } from '../../src/shared/presets';

// A sphere around the mesh covers every steering angle. The minimum radius
// of a faceted arch is at a chord midpoint, not at a control vertex.
export function wheelEnvelope(spec: VehiclePreset) {
  const well = wheelOpening(spec);
  const geo = buildWheel(spec.id);
  const posAttr = geo.getAttribute('position');
  let extent = 0;
  for (let vertex = 0; vertex < posAttr.count; vertex++) {
    extent = Math.max(
      extent,
      Math.hypot(
        posAttr.getX(vertex),
        (Math.hypot(posAttr.getY(vertex), posAttr.getZ(vertex)) * spec.wheelRadiusM) / tyreRadius,
      ),
    );
  }
  const available = (well.radius - rolledLip) * Math.cos(Math.PI / (2 * archSegments)) - extent;
  return { well, geo, posAttr, available };
}

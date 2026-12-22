import type { BuildingBlockDef } from '../shared/road-graph';

// Project each footprint onto the horizontal axis of the glass. The
// reflective plane is parallel to the window, so angled buildings use the
// breadth of their silhouette at the depth of their closest corner.
type Span = readonly [start: number, end: number, depth: number, height: number];
export const reflectedWalls = ['across', 'acrossLeft', 'acrossRight'] as const;

export function oppositeWalls(
  blocks: readonly BuildingBlockDef[],
  self: BuildingBlockDef,
  rightX: number,
  rightZ: number,
  half: number,
  setback: number,
): readonly Span[] {
  const centre = self.centerX * rightX + self.centerZ * rightZ;
  const candidates: { span: Span; angle: number }[] = [];
  for (const block of blocks) {
    if (block === self) continue;
    const x = block.centerX - self.centerX,
      z = block.centerZ - self.centerZ;
    const across = rightX * x + rightZ * z;
    const normal = rightX * z - rightZ * x;
    const c = Math.cos(block.yawRad ?? 0),
      s = Math.sin(block.yawRad ?? 0);
    const ux = Math.abs(rightX * c - rightZ * s);
    const uz = Math.abs(rightX * s + rightZ * c);
    const width = ux * block.halfWidthX + uz * block.halfLengthZ;
    const depth = normal - setback - (ux * block.halfLengthZ + uz * block.halfWidthX);
    if (depth < 1 || depth > 184 || Math.abs(across) - half - width > 190) continue;
    const angle =
      Math.atan2(across + width + half, depth) - Math.atan2(across - width - half, depth);
    candidates.push({
      span: [centre + across - width, centre + across + width, depth, block.heightM],
      angle,
    });
  }
  candidates.sort((a, b) => b.angle - a.angle);
  const result = candidates.slice(0, reflectedWalls.length).map((c) => c.span);
  while (result.length < reflectedWalls.length) result.push([0, 0, 0, 0]);
  return result;
}

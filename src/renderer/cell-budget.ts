// Sum every possible streaming window once at load. An extremal window
// can always slide until its top and right edges touch occupied cells.
// Keep draw order independent of the summed-area table.
export function cellCapacity<T extends { x: number; z: number }>(
  cells: readonly T[],
  radius: number,
  size: (cell: T) => number,
) {
  if (!cells.length) return 0;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const c of cells) {
    x0 = Math.min(x0, c.x);
    x1 = Math.max(x1, c.x);
    z0 = Math.min(z0, c.z);
    z1 = Math.max(z1, c.z);
  }
  const width = x1 - x0 + 2,
    height = z1 - z0 + 2;
  const span = 2 * Math.floor(radius) + 1;
  if ((width <= span + 1 && height <= span + 1) || width * height > 1_000_000)
    return cells.reduce((sum, c) => sum + size(c), 0);
  const prefix = new Float64Array(width * height);
  for (const c of cells) {
    const i = (c.z - z0 + 1) * width + c.x - x0 + 1;
    prefix[i] = prefix[i]! + size(c);
  }
  let peak = 0;
  for (let z = 1; z < height; z++) {
    const row = z * width,
      prev = Math.max(0, z - span) * width;
    let line = 0;
    for (let x = 1; x < width; x++) {
      const k = row + x,
        left = Math.max(0, x - span);
      line += prefix[k]!;
      prefix[k] = line + prefix[k - width]!;
      peak = Math.max(
        peak,
        prefix[k]! - prefix[prev + x]! - prefix[row + left]! + prefix[prev + left]!,
      );
    }
  }
  return peak;
}

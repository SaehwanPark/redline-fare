// Two actuator hypotheses. A direct response follows the interpolated light.
// A reversible motor responds to the switch and eases at both stops.
export function sweep(name: string) {
  const samples: { switch: number; light: number; lift: number }[] = [];
  let light = 0,
    spring = 0,
    speed = 0;
  let drive = 0;
  for (const [power, count] of [
    [0, 1],
    [0.65, 18],
    [0, 13],
    [1, 180],
    [0.2, 300],
    [0, 300],
  ] as const) {
    for (let n = 0; n < count; n++) {
      light += ((power - light) * 1.4) / 60;
      drive = Math.min(1, Math.max(0, drive + (power ? 1 : -1) / (0.38 * 60)));
      speed += (160 * ((power ? 1 : 0) - spring) - 26 * speed) / 60;
      spring = Math.min(1, Math.max(0, spring + speed / 60));
      const t = name === 'wedged' ? Math.min(1, Math.max(0, (light - 0.08) / 0.45)) : drive;
      samples.push({ switch: power, light, lift: name === 'stand' ? spring : t * t * (3 - 2 * t) });
    }
  }
  return samples;
}

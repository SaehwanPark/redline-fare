import { mountainPreset } from '../../../src/shared/mountain-cars';
import { DriveSound } from '../../../src/audio/drive-sound';
import { Induction } from '../../../src/audio/induction';
import { HeadlessSimulation } from '../../../src/core/simulation';
import { circuitLayout, parseTrack } from '../../../src/shared/circuit/track';
import { readMedia, mediaFor } from '../../../src/shared/vehicle-media';
import { makeInput } from '../../headless/scenarios';
import { until } from './check';

export async function sound(kind: 'edge' | 'response' | 'base', direct = false) {
  const layout = circuitLayout(parseTrack(await (await fetch('circuits/gp.json')).json(), 'gp'), 0);
  const sim = await HeadlessSimulation.create({
    layout,
    presetId: direct ? 'fr_coupe' : 'ff_compact',
    seed: 71,
    drivingMode: 'Sport',
  });
  if (!direct) sim.loadPreset(mountainPreset('ff_compact'), true);
  sim.loadPreset(mountainPreset('fr_coupe'), true);
  const ctx = new OfflineAudioContext(1, 268 * 400, 48000);
  const output = ctx.createGain();
  output.connect(ctx.destination);
  const input = makeInput(1);
  const envelope = new Induction(ctx, output);
  const engine = new DriveSound(ctx, envelope.input, ctx.createGain());
  try {
    if (kind === 'response') {
      envelope.update('fr_coupe');
      await until(() => !!envelope['slot'].current, 'Offline induction');
    }
    const edge =
      kind === 'edge'
        ? await ctx.decodeAudioData(
            await readMedia(mediaFor('fr_coupe')!.induction, new AbortController().signal),
          )
        : null;
    const v = sim.getSnapshot();
    const tape: number[][] = [];
    let open = false;
    for (let i = 0; i < 268; i += 2) {
      input.throttle = Number(i < 252);
      input.brake = 1 - input.throttle;
      sim.step(input);
      sim.step(input);
      const time = i / 120;
      engine.update(v, time);
      if (edge && !open && v.engineLoad > 0.2) {
        const tick = ctx.createBufferSource();
        const trim = ctx.createGain();
        trim.gain.value = 0.21;
        tick.buffer = edge;
        tick.connect(trim).connect(output);
        tick.start(time);
      }
      open = v.engineLoad > 0.2;
      tape.push([v.tick, v.engineRpm, v.gear, v.speedKmh, v.engineLoad, Number(v.brakingLightsOn)]);
    }
    const signal = (await ctx.startRendering()).getChannelData(0);
    const bytes = new Uint8Array(signal.buffer);
    let raw = '';
    for (let i = 0; i < bytes.length; i += 16384)
      raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return { tape, pcm: btoa(raw) };
  } finally {
    envelope.dispose();
    sim.dispose();
  }
}

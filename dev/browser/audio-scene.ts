import { ProceduralAudioEngine } from '../../src/audio';
import { HeadlessSimulation } from '../../src/core/simulation';
import { WHITEBOX_TEST_TRACK } from '../../src/data/whitebox-track';
import { DEFAULT_MIX, type AudioMix } from '../../src/shared/audio-mix';
import { createNpcRenderBuffer, type TurnManeuver } from '../../src/shared/phase2-types';

const nodes = { loop: 0, oscillator: 0, media: 0, spatial: 0 };
let media: HTMLMediaElement;
let left: AnalyserNode, right: AnalyserNode, tire: AnalyserNode;
let context: BaseAudioContext;

// This entry replaces main.ts in a temporary Vite output. Tap the game's
// final stereo signal without touching the OS mixer, microphone or speakers.
const connect = AudioNode.prototype.connect;
AudioNode.prototype.connect = function (this: AudioNode, ...args: Parameters<typeof connect>) {
  const result = Reflect.apply(connect, this, args);
  if (args[0] instanceof AudioDestinationNode) {
    context = this.context;
    const split = context.createChannelSplitter(2);
    this.connect(split);
    left = context.createAnalyser();
    right = context.createAnalyser();
    tire = context.createAnalyser();
    left.fftSize = right.fftSize = tire.fftSize = 32768;
    split.connect(left, 0);
    split.connect(right, 1);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1470;
    filter.Q.value = 5.2;
    this.connect(filter).connect(tire);
  }
  return result;
} as typeof connect;
window.AudioContext = class extends AudioContext {
  override createBufferSource() {
    nodes.loop++;
    return super.createBufferSource();
  }
  override createOscillator() {
    nodes.oscillator++;
    return super.createOscillator();
  }
  override createMediaElementSource(element: HTMLMediaElement) {
    nodes.media++;
    media = element;
    return super.createMediaElementSource(element);
  }
  override createPanner() {
    nodes.spatial++;
    return super.createPanner();
  }
};

function measure(node: AnalyserNode, seconds: number) {
  const data = new Float32Array(node.fftSize);
  node.getFloatTimeDomainData(data);
  let power = 0,
    peak = 0;
  const n = Math.min(data.length, Math.round(seconds * context.sampleRate));
  for (let i = data.length - n; i < data.length; i++) {
    const value = data[i]!;
    power += value * value;
    peak = Math.max(peak, Math.abs(value));
  }
  return { rms: Math.sqrt(power / n), peak };
}

async function start() {
  const audio = new ProceduralAudioEngine();
  const mix = { ...DEFAULT_MIX, radio: 0 };
  audio.setMix(mix);
  const sim = await HeadlessSimulation.create({ layout: WHITEBOX_TEST_TRACK });
  const v = {
    ...sim.getSnapshot(),
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    speedMs: 18,
    groundedWheels: 4,
    engineRpm: 4860,
    engineLoad: 0.97,
    maxGripUtilization: 0.6,
  };
  const cars = createNpcRenderBuffer(48);
  cars.count = 48;
  for (let i = 0; i < cars.count; i++) {
    cars.id[i] = i;
    cars.posX[i] = (i % 2 ? 1 : -1) * (3 + i * 1.2);
    cars.posZ[i] = ((i % 3) - 1) * 5;
    cars.speedMs[i] = 7 + (i % 13);
  }
  let paused = false;
  function frame() {
    v.simTimeSec = context?.currentTime ?? 0;
    audio.update(v, paused, cars);
    requestAnimationFrame(frame);
  }
  frame();
  const button = document.createElement('button');
  button.textContent = 'Start';
  button.onclick = () => audio.unlock();
  // This audio-only scene never attaches a 3D canvas to dismiss the loader.
  document.body.replaceChildren(button);
  const base = { tick: 0, simTimeSec: 0 };
  return {
    setMix(changes: Partial<AudioMix>) {
      audio.setMix(Object.assign(mix, changes));
    },
    pass(x: number) {
      cars.count = 1;
      cars.posX[0] = x;
      cars.posZ[0] = 0;
    },
    grip(value: number) {
      v.maxGripUtilization = value;
      v.tireCue = value > 1 ? 'slide' : value > 0.75 ? 'scrub' : 'quiet';
    },
    pause(value: boolean) {
      paused = value;
    },
    mute(value: boolean) {
      audio.setMuted(value);
    },
    turn(maneuver: TurnManeuver) {
      audio.handleSimEvent({
        ...base,
        type: 'nav_turn_cue',
        maneuver,
        distanceM: 45,
        streetName: 'Broad St',
      });
    },
    door() {
      audio.handleSimEvent({
        ...base,
        type: 'curb_stop',
        phase: 'waiting',
        purpose: 'pickup',
        style: 'Smooth',
        anchorId: 'stop',
        hazardLightsOn: true,
      });
    },
    settle() {
      audio.handleSimEvent({
        ...base,
        type: 'settlement',
        report: {
          callId: 1,
          tier: 'late',
          passengerName: 'Test',
          arrivedInTime: true,
          durationSec: 41,
          etaSec: 50,
          pickupStyle: 'Smooth',
          dropoffStyle: 'Smooth',
          satisfaction: 91,
          stars: 5,
          baseFare: 89,
          tipBonus: 0,
          timeBonus: 0,
          thrillBonus: 0,
          detourBonus: 0,
          nearMissBonus: 0,
          repairDeduction: 0,
          minimumFareTopUp: 0,
          totalPayout: 89,
          collisionsDuringRide: 0,
          exemptCollisionsDuringRide: 0,
          nearMisses: 0,
          peakCombo: 0,
          driftSeconds: 0,
          smartDetourAwarded: false,
          dialogue: '',
        },
      });
    },
    crowded() {
      for (let i = 0; i < 100; i++)
        audio.handleSimEvent({
          ...base,
          type: 'collision',
          impulseNs: 15000,
          worldPos: v.position,
          targetKind: 'npc',
          surface: 'asphalt',
        });
    },
    read(seconds: number) {
      return {
        left: measure(left, seconds),
        right: measure(right, seconds),
        tire: measure(tire, seconds),
        paused: media.paused,
        playhead: media.currentTime,
        voices: audio.getActiveVoiceCount(),
        nodes,
        rate: context.sampleRate,
      };
    },
    close() {
      audio.dispose();
      sim.dispose();
    },
  };
}

declare global {
  interface Window {
    measureStreetAudio: Awaited<ReturnType<typeof start>>;
  }
}
window.measureStreetAudio = await start();

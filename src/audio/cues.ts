import { clamp01 } from '../shared/math';
import type { TurnManeuver } from '../shared/phase2-types';
import type { SimEvent } from '../shared/types';

export const CUE_VOICES = 4;

/** A dedicated channel prevents a collision or a string of relay clicks from
 * cutting off a direction cue. Envelopes run on the audio clock. */
class Tone {
  private readonly hz;
  private readonly volume;

  constructor(ctx: AudioContext, destination: AudioNode, shape: OscillatorType) {
    const source = ctx.createOscillator();
    source.type = shape;
    this.hz = source.frequency;
    const gain = ctx.createGain();
    this.volume = gain.gain;
    this.volume.value = 0;
    source.connect(gain).connect(destination);
    source.start();
  }
  cut(t: number) {
    this.hz.cancelScheduledValues(t);
    this.volume.cancelScheduledValues(t);
    this.volume.setTargetAtTime(0, t, 0.002);
  }
  note(t: number, hz: number, level: number, length: number, end = hz) {
    this.hz.setValueAtTime(hz, t);
    this.hz.exponentialRampToValueAtTime(end, t + length);
    this.volume.setValueAtTime(0, t);
    this.volume.linearRampToValueAtTime(level, t + 0.006);
    this.volume.exponentialRampToValueAtTime(0.0001, t + length);
    this.volume.setValueAtTime(0, t + length + 0.001);
  }
}

export class Cues {
  private readonly nav;
  private readonly pan;
  private readonly fare;
  private readonly impact;
  private readonly relay;
  private blink = false;
  private nextImpact = 0;
  private nextClick = 0;
  quietUntil = 0;

  constructor(ctx: AudioContext, guidance: AudioNode, road: AudioNode, circuit = false) {
    const panner = ctx.createStereoPanner();
    panner.connect(guidance);
    this.pan = panner.pan;
    this.impact = new Tone(ctx, road, 'triangle');
    if (!circuit) {
      this.nav = new Tone(ctx, panner, 'sine');
      this.fare = new Tone(ctx, guidance, 'triangle');
      this.relay = new Tone(ctx, road, 'sine');
    }
  }

  private turn(maneuver: TurnManeuver, now: number) {
    if (!this.nav) return;
    this.nav.cut(now);
    const t = now + 0.01;
    const left = maneuver === 'left';
    const right = maneuver === 'right';
    this.pan.setTargetAtTime(left ? -0.76 : right ? 0.76 : 0, now, 0.005);
    if (left || right) {
      // Falling left and rising right are also distinct on a mono speaker.
      this.nav.note(t, left ? 880 : 587, 0.45, 0.155);
      this.nav.note(t + 0.16, left ? 587 : 880, 0.48, 0.31);
    } else if (maneuver === 'arrive') {
      this.nav.note(t, 988, 0.32, 0.15);
      this.nav.note(t + 0.16, 1319, 0.36, 0.44);
    } else if (maneuver === 'uturn') {
      this.nav.note(t, 784, 0.35, 0.14);
      this.nav.note(t + 0.15, 523, 0.35, 0.14);
      this.nav.note(t + 0.3, 784, 0.35, 0.24);
    } else this.nav.note(t, 740, 0.34, 0.28);
    this.quietUntil = now + 0.52;
  }

  hazard(active: boolean, time: number, now: number) {
    if (!this.relay) return;
    const on = active && Math.floor(time * 4.8) % 2 === 0;
    if (active && on !== this.blink && now >= this.nextClick) {
      this.relay.cut(now);
      this.relay.note(now + 0.008, on ? 1244 : 820, 0.118, 0.039, 390);
    }
    this.blink = on;
  }

  event(e: Readonly<SimEvent>, now: number) {
    const t = now + 0.01;
    switch (e.type) {
      case 'nav_turn_cue':
        this.turn(e.maneuver, now);
        break;
      case 'nav_reroute':
        if (!this.nav || e.reason === 'target_changed' || now < this.quietUntil) return;
        this.nav.cut(now);
        this.pan.setTargetAtTime(0, now, 0.005);
        this.nav.note(t, 392, 0.24, 0.2, 659);
        break;
      case 'curb_stop':
        if (!this.fare || e.phase !== 'waiting') return;
        this.fare.cut(now);
        this.fare.note(t, 980, 0.14, 0.05, 450);
        this.fare.note(t + 0.068, 157, 0.54, 0.24, 47);
        this.fare.note(t + 0.32, e.purpose === 'pickup' ? 784 : 523, 0.21, 0.26);
        this.quietUntil = now + 0.56;
        break;
      case 'settlement':
        if (!this.fare) return;
        this.fare.cut(now);
        this.fare.note(t, 523, 0.32, 0.15);
        this.fare.note(t + 0.16, 659, 0.34, 0.15);
        this.fare.note(t + 0.32, 784, 0.34, 0.17);
        this.fare.note(t + 0.5, e.report.stars >= 4 ? 1175 : 880, 0.31, 0.58);
        this.quietUntil = now + 0.91;
        break;
      case 'collision':
        if (e.impulseNs < 480 || now < this.nextImpact) return;
        this.impact.cut(now);
        this.impact.note(
          t,
          e.targetKind === 'cone' ? 341 : 154,
          0.16 + 0.53 * clamp01(e.impulseNs / 12000),
          0.29,
          39,
        );
        this.nextImpact = now + 0.11;
        break;
      case 'pothole_hit':
        this.impact.cut(now);
        this.impact.note(t, 119, 0.32 + e.severity * 0.11, 0.15, 45);
        this.nextImpact = now + 0.09;
        break;
      case 'near_miss':
        if (!this.relay) return;
        this.relay.cut(now);
        this.relay.note(t, 724, 0.14, 0.31, 220);
        this.nextClick = now + 0.22;
        break;
      case 'shift': {
        if (now < this.nextClick || (!this.relay && now < this.nextImpact)) return;
        const voice = this.relay ?? this.impact;
        voice.cut(now);
        voice.note(t, e.currentGear > e.previousGear ? 146 : 218, 0.19, 0.121, 72);
        this.nextClick = now + 0.087;
      }
    }
  }

  silence(now: number) {
    this.nav?.cut(now);
    this.fare?.cut(now);
    this.impact.cut(now);
    this.relay?.cut(now);
    this.quietUntil = 0;
  }
}

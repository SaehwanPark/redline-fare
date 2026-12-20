import { clamp, clamp01 } from '../shared/math';
import { SURFACES } from '../shared/surfaces';
import type { SimEvent, VehicleSnapshot } from '../shared/types';

const oscMultipliers = [1.0, 1.5, 2.0, 3.0] as const;
const layerScales = [0.16, 0.14, 0.11, 0.08] as const;

/**
 * Procedural zero-asset Web Audio engine (respects <= 16 active voice budget).
 * Implements:
 * - 4-layer RPM engine synth (Idle / Low / Mid / High) with throttle-linked lowpass filter
 * - 2-stage tire friction: Scrubbing (75-95% grip utilization) vs Skid (>95%)
 * - Surface rumble/rail hum scaled by surface definition
 * - Collision impulse thuds with strict voice cap
 */
export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGainNodes: GainNode[] = [];
  private engineOscs: OscillatorNode[] = [];

  private scrubGain: GainNode | null = null;
  private scrubFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;

  private muted = false;
  private masterVolume = 0.45;
  private activeOneShots = 0;
  private readonly maxVoices = 16;
  private readonly persistentVoices = 7; // 4 engine + scrub + skid + rumble
  private initialized = false;
  private lastHazardTickOn = false;
  private readonly layerWeights = new Float64Array(4);

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.initialized) {
      this.setupGraph();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Ignore browser autoplay rejection until next gesture.
      });
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.03,
      );
    }
  }

  setVolume(volume: number): void {
    this.masterVolume = clamp01(volume);
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
  }

  getActiveVoiceCount(): number {
    if (!this.initialized) return 0;
    return this.persistentVoices + this.activeOneShots;
  }

  update(snapshot: Readonly<VehicleSnapshot>, paused: boolean, dt: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.initialized || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (paused) {
      this.engineFilter?.frequency.setTargetAtTime(220, now, 0.08);
      this.scrubGain?.gain.setTargetAtTime(0, now, 0.05);
      this.skidGain?.gain.setTargetAtTime(0, now, 0.05);
      this.rumbleGain?.gain.setTargetAtTime(0, now, 0.05);
      for (let i = 0; i < this.engineGainNodes.length; i += 1) {
        this.engineGainNodes[i]?.gain.setTargetAtTime(i === 0 ? 0.04 : 0, now, 0.08);
      }
      return;
    }

    // 4-layer RPM crossfade
    const rpmNorm = clamp01((snapshot.engineRpm - 750) / Math.max(snapshot.maxRpm - 750, 1));
    const baseFreq = 36 + rpmNorm * 145;
    const layerWeights = this.layerWeights;
    layerWeights[0] = clamp01(1.0 - rpmNorm * 2.4);
    layerWeights[1] = Math.exp(-Math.pow((rpmNorm - 0.3) / 0.25, 2));
    layerWeights[2] = Math.exp(-Math.pow((rpmNorm - 0.62) / 0.28, 2));
    layerWeights[3] = clamp01((rpmNorm - 0.58) / 0.42);
    const loadBoost = 0.65 + snapshot.engineLoad * 0.55;

    for (let i = 0; i < this.engineOscs.length; i += 1) {
      const osc = this.engineOscs[i];
      const gain = this.engineGainNodes[i];
      if (!osc || !gain) continue;
      osc.frequency.setTargetAtTime(baseFreq * (oscMultipliers[i] ?? 1), now, 0.02);
      const targetGain = (layerWeights[i] ?? 0) * (layerScales[i] ?? 0.1) * loadBoost;
      gain.gain.setTargetAtTime(targetGain, now, 0.025);
    }

    // Throttle-load linked lowpass filter
    const cutoffHz = 280 + rpmNorm * 1400 + snapshot.engineLoad * 1650;
    this.engineFilter?.frequency.setTargetAtTime(cutoffHz, now, 0.03);

    // 2-stage tire friction: Scrubbing (0.75-0.95) vs Skid (>0.95)
    const surf = SURFACES[snapshot.dominantSurface];
    const speedFactor = clamp01(snapshot.speedMs / 6.0);
    const util = snapshot.maxGripUtilization;

    const scrubLevel =
      snapshot.groundedWheels > 0
        ? clamp01((util - 0.72) / 0.24) * (1.0 - clamp01((util - 1.05) / 0.25) * 0.45) * speedFactor
        : 0;
    const skidLevel = snapshot.groundedWheels > 0 ? clamp01((util - 0.94) / 0.28) * speedFactor : 0;

    this.scrubFilter?.frequency.setTargetAtTime(420 + 260 * surf.skidPitchScale, now, 0.04);
    this.scrubGain?.gain.setTargetAtTime(scrubLevel * 0.11, now, 0.03);

    const skidFreq = (1180 + Math.min(snapshot.speedMs * 14, 480)) * surf.skidPitchScale;
    this.skidFilter?.frequency.setTargetAtTime(clamp(skidFreq, 550, 2900), now, 0.03);
    this.skidGain?.gain.setTargetAtTime(skidLevel * 0.16, now, 0.025);

    // Surface rumble (cobblestone/trolley rail feedback)
    const rumbleLevel =
      snapshot.groundedWheels > 0 ? surf.rumbleGain * clamp01(snapshot.speedMs / 18) * 0.14 : 0;
    this.rumbleFilter?.frequency.setTargetAtTime(
      snapshot.dominantSurface === 'trolley_rail'
        ? 280 + snapshot.speedMs * 5
        : 115 + snapshot.speedMs * 3.5,
      now,
      0.04,
    );
    this.rumbleGain?.gain.setTargetAtTime(rumbleLevel, now, 0.03);

    // Authentic hazard relay tick-tock click during automated curb stops
    if (snapshot.hazardLightsOn) {
      const blinkOn = Math.floor(snapshot.simTimeSec * 4.8) % 2 === 0;
      if (blinkOn !== this.lastHazardTickOn) {
        this.lastHazardTickOn = blinkOn;
        if (!this.muted && this.persistentVoices + this.activeOneShots < this.maxVoices) {
          this.playHazardTick(blinkOn);
        }
      }
    } else {
      this.lastHazardTickOn = false;
    }
    void dt;
  }

  handleSimEvent(event: Readonly<SimEvent>): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running' || this.muted) return;

    if (event.type === 'collision') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      const intensity = clamp01(event.impulseNs / 12000);
      if (intensity < 0.04) return;
      this.playImpactThud(intensity, event.targetKind === 'cone');
    } else if (event.type === 'shift') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      this.playShiftPop(event.currentGear > event.previousGear);
    } else if (event.type === 'nav_turn_cue') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      this.playNavCue(
        event.maneuver === 'arrive' ? 'arrive' : event.maneuver === 'left' ? 'left' : 'right',
      );
    } else if (event.type === 'nav_reroute') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      this.playRerouteChime();
    } else if (event.type === 'curb_stop') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      if (event.phase === 'waiting') this.playDoorThump();
    } else if (event.type === 'settlement') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      this.playSettlementChime(event.report.stars);
    } else if (event.type === 'near_miss') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      this.playNearMissChime();
    } else if (event.type === 'pothole_hit') {
      if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
      this.playImpactThud(clamp01(0.35 + event.severity * 0.4), false);
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.engineOscs = [];
    this.engineGainNodes = [];
    this.initialized = false;
  }

  private setupGraph(): void {
    const AudioCtx = window.AudioContext;
    if (typeof AudioCtx !== 'function') return;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.masterVolume;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Engine bus -> lowpass -> master
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 380;
    engFilter.Q.value = 1.6;
    engFilter.connect(master);
    this.engineFilter = engFilter;

    const waveTypes: OscillatorType[] = ['triangle', 'sawtooth', 'sawtooth', 'square'];
    const initFreqs = [40, 60, 80, 120];
    for (let i = 0; i < 4; i += 1) {
      const osc = ctx.createOscillator();
      osc.type = waveTypes[i] ?? 'sawtooth';
      osc.frequency.value = initFreqs[i] ?? 50;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.08 : 0;
      osc.connect(g);
      g.connect(engFilter);
      osc.start();
      this.engineOscs.push(osc);
      this.engineGainNodes.push(g);
    }

    // Shared white noise buffer for tire scrub, skid, and road rumble
    const length = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let seed = 0x12345678;
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }

    // Scrubbing layer (lower bandpass rubber shear noise)
    const scrubSrc = ctx.createBufferSource();
    scrubSrc.buffer = noiseBuf;
    scrubSrc.loop = true;
    const scrubFilter = ctx.createBiquadFilter();
    scrubFilter.type = 'bandpass';
    scrubFilter.frequency.value = 460;
    scrubFilter.Q.value = 1.3;
    const scrubGain = ctx.createGain();
    scrubGain.gain.value = 0;
    scrubSrc.connect(scrubFilter);
    scrubFilter.connect(scrubGain);
    scrubGain.connect(master);
    scrubSrc.start();
    this.scrubFilter = scrubFilter;
    this.scrubGain = scrubGain;

    // Skid layer (resonant high tire squeal)
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = noiseBuf;
    skidSrc.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1350;
    skidFilter.Q.value = 6.2;
    const skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(master);
    skidSrc.start();
    this.skidFilter = skidFilter;
    this.skidGain = skidGain;

    // Surface rumble layer
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = noiseBuf;
    rumbleSrc.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 140;
    rumbleFilter.Q.value = 2.0;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(master);
    rumbleSrc.start();
    this.rumbleFilter = rumbleFilter;
    this.rumbleGain = rumbleGain;

    this.initialized = true;
  }

  private playImpactThud(intensity: number, isPlasticCone: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.activeOneShots += 1;

    const osc = ctx.createOscillator();
    osc.type = isPlasticCone ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isPlasticCone ? 220 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(isPlasticCone ? 65 : 34, now + 0.16);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime((isPlasticCone ? 0.12 : 0.32) * intensity, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
    osc.onended = () => {
      this.activeOneShots = Math.max(0, this.activeOneShots - 1);
      osc.disconnect();
      g.disconnect();
    };
  }

  private playShiftPop(isUpshift: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.activeOneShots += 1;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isUpshift ? 95 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(isUpshift ? 52 : 210, now + 0.07);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
    osc.onended = () => {
      this.activeOneShots = Math.max(0, this.activeOneShots - 1);
      osc.disconnect();
      g.disconnect();
    };
  }

  private playTone(
    freqHz: number,
    endFreqHz: number,
    durSec: number,
    gainPeak: number,
    type: OscillatorType,
    delaySec = 0,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    if (this.persistentVoices + this.activeOneShots >= this.maxVoices) return;
    const t0 = ctx.currentTime + delaySec;
    this.activeOneShots += 1;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqHz, t0);
    if (endFreqHz !== freqHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreqHz), t0 + durSec);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.01, durSec * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.02);
    osc.onended = () => {
      this.activeOneShots = Math.max(0, this.activeOneShots - 1);
      osc.disconnect();
      g.disconnect();
    };
  }

  private playHazardTick(high: boolean): void {
    this.playTone(high ? 1180 : 880, high ? 620 : 480, 0.025, 0.045, 'square');
  }

  private playNavCue(kind: 'left' | 'right' | 'arrive'): void {
    if (kind === 'arrive') {
      this.playTone(523, 523, 0.09, 0.08, 'sine', 0);
      this.playTone(659, 659, 0.1, 0.085, 'sine', 0.09);
      this.playTone(784, 784, 0.14, 0.09, 'sine', 0.19);
    } else if (kind === 'left') {
      this.playTone(580, 520, 0.08, 0.075, 'triangle', 0);
      this.playTone(460, 440, 0.09, 0.07, 'triangle', 0.1);
    } else {
      this.playTone(460, 520, 0.08, 0.075, 'triangle', 0);
      this.playTone(620, 650, 0.09, 0.07, 'triangle', 0.1);
    }
  }

  private playRerouteChime(): void {
    this.playTone(420, 310, 0.09, 0.06, 'sine', 0);
    this.playTone(520, 620, 0.1, 0.06, 'sine', 0.1);
  }

  private playDoorThump(): void {
    this.playTone(130, 48, 0.11, 0.16, 'sine', 0);
    this.playTone(180, 90, 0.07, 0.09, 'triangle', 0.18);
  }

  private playSettlementChime(stars: number): void {
    const base = stars >= 4 ? 587 : 440;
    this.playTone(base, base, 0.1, 0.09, 'triangle', 0);
    this.playTone(base * 1.25, base * 1.25, 0.16, 0.095, 'triangle', 0.1);
  }

  private playNearMissChime(): void {
    this.playTone(760, 320, 0.12, 0.06, 'sine', 0);
  }
}

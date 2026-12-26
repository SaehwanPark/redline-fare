import { Induction } from './induction';
import { CircuitEffects, CIRCUIT_EFFECT_VOICES } from './circuit-effects';
import type { Legend } from '../shared/circuit/legends';
import { DEFAULT_MIX, type AudioMix } from '../shared/audio-mix';
import { clamp01 } from '../shared/math';
import type { NpcRenderBuffer } from '../shared/phase2-types';
import type { SimEvent, VehicleSnapshot } from '../shared/types';
import { CUE_VOICES, Cues } from './cues';
import { DRIVE_VOICES, DriveSound } from './drive-sound';
import { TRAFFIC_VOICES, TrafficSound } from './traffic-sound';

const circuitVoices = DRIVE_VOICES + (TRAFFIC_VOICES - 1) + 1;
export const VOICE_LIMIT =
  Math.max(DRIVE_VOICES + TRAFFIC_VOICES + CUE_VOICES, circuitVoices + CIRCUIT_EFFECT_VOICES) + 1;

function bus(ctx: AudioContext, dest: AudioNode) {
  const node = ctx.createGain();
  node.gain.value = 0;
  node.connect(dest);
  return node;
}

type Scene = 'city' | 'circuit' | 'contest';

class Mixer {
  readonly ctx = new AudioContext();
  private readonly ceiling = this.ctx.createDynamicsCompressor();
  private readonly master = bus(this.ctx, this.ceiling);
  private readonly drive = bus(this.ctx, this.master);
  private readonly road = bus(this.ctx, this.master);
  private readonly traffic = bus(this.ctx, this.master);
  private readonly guidance = bus(this.ctx, this.master);
  private readonly radio = bus(this.ctx, this.master);
  readonly induction = new Induction(this.ctx, this.drive);
  private readonly engine: DriveSound;
  private readonly street: TrafficSound;
  readonly cues: Cues;
  private effects?: CircuitEffects;
  private readonly track = new Audio();
  private requested = false;
  private ducked = false;
  private live = false;

  constructor(
    private readonly model?: Legend,
    private readonly scene: Scene = 'city',
  ) {
    const circuit = this.scene !== 'city';
    this.street = new TrafficSound(this.ctx, this.traffic, circuit);
    this.cues = new Cues(this.ctx, this.guidance, this.road, circuit);
    this.engine = new DriveSound(this.ctx, this.induction.input, this.road, model);
    this.ceiling.threshold.value = -2;
    this.ceiling.knee.value = 1;
    this.ceiling.ratio.value = 18;
    this.ceiling.attack.value = 0.001;
    this.ceiling.release.value = 0.12;
    this.ceiling.connect(this.ctx.destination);
    this.track.loop = true;
    this.track.preload = 'none';
    this.ctx.createMediaElementSource(this.track).connect(this.radio);
  }

  get musicFailed() {
    return !!this.track.error;
  }
  get needsGesture() {
    return this.requested && this.track.paused && !this.track.error;
  }

  apply(mix: Readonly<AudioMix>, live: boolean, retry = false) {
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(live ? mix.master : 0, now, 0.016);
    if (this.scene !== 'city' && live)
      this.effects ??= new CircuitEffects(this.ctx, this.road, this.traffic);
    if (!live && this.live) {
      this.cues.silence(now);
      this.effects?.silence(now);
    }
    this.live = live;
    this.road.gain.setTargetAtTime(mix.drive, now, 0.021);
    this.guidance.gain.setTargetAtTime(mix.guidance, now, 0.021);
    this.balance(mix, now, 0.025);
    if (!live || mix.radio === 0 || this.track.error) {
      if (this.requested) this.track.pause();
      this.requested = false;
    } else if (!this.requested || (retry && this.track.paused)) {
      this.requested = true;
      if (!this.track.src) {
        const source = this.scene === 'contest' ? 'audio/last-apex.ogg' : 'audio/after-hours.ogg';
        this.track.src = new URL(source, document.baseURI).href;
      }
      // An embed may deny autoplay. The next gesture can retry without
      // blocking effects, dispatch or the frame loop.
      void this.track.play().catch(() => {});
    }
  }

  private balance(mix: Readonly<AudioMix>, now: number, slew: number) {
    this.drive.gain.setTargetAtTime(
      mix.drive * (this.ducked ? 0.48 : 1),
      now,
      mix.drive === 0 ? 0.016 : slew,
    );
    this.traffic.gain.setTargetAtTime(
      mix.traffic * (this.ducked ? 0.41 : 1),
      now,
      mix.traffic === 0 ? 0.016 : slew,
    );
    this.radio.gain.setTargetAtTime(
      mix.radio * (this.ducked ? 0.29 : 1),
      now,
      mix.radio === 0 ? 0.016 : slew,
    );
  }

  update(v: Readonly<VehicleSnapshot>, mix: Readonly<AudioMix>, cars?: Readonly<NpcRenderBuffer>) {
    if (!this.live || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const duck =
      (mix.guidance > 0 && now < this.cues.quietUntil) ||
      (mix.drive > 0 && v.tireCue !== 'quiet' && v.maxGripUtilization > 0.81);
    if (duck !== this.ducked) {
      this.ducked = duck;
      this.balance(mix, now, duck ? 0.016 : 0.24);
    }
    this.induction.update(this.model ?? v.mountain?.id ?? v.presetId);
    this.engine.update(v, now, this.effects?.hasTyre);
    this.street.update(v, now, cars);
    this.effects?.update(v, now, cars);
    this.cues.hazard(v.hazardLightsOn, v.simTimeSec, now);
  }

  event(e: Readonly<SimEvent>) {
    const now = this.ctx.currentTime;
    if (e.type === 'shift' && this.effects?.shift(e.currentGear > e.previousGear, now)) return;
    this.cues.event(e, now);
  }

  get voices() {
    const sounds =
      this.scene !== 'city'
        ? circuitVoices + (this.effects?.voices ?? 0)
        : DRIVE_VOICES + TRAFFIC_VOICES + CUE_VOICES;
    return sounds + Number(this.requested && !this.track.error);
  }

  dispose() {
    this.induction.dispose();
    this.effects?.dispose();
    this.track.pause();
    this.track.removeAttribute('src');
    this.track.load();
    void this.ctx.close();
  }
}

export class ProceduralAudioEngine {
  private mixer?: Mixer;
  private paused = false;
  private muted = false;
  private readonly mix = { ...DEFAULT_MIX };

  constructor(
    private readonly model?: Legend,
    private readonly scene: Scene = 'city',
  ) {}
  unlock() {
    const existing = this.mixer;
    const mixer = (this.mixer ??= new Mixer(this.model, this.scene));
    if (mixer.ctx.state === 'suspended') void mixer.ctx.resume().catch(() => {});
    if (!existing || (mixer.needsGesture && navigator.userActivation.isActive))
      mixer.apply(this.mix, this.live, true);
  }

  // Polling a controller does not deliver a key or pointer gesture. Try once
  // on entry, then let the HUD offer a real click if Chrome suspended audio.
  startForController() {
    if (!this.live) return true;
    if (!this.mixer) this.unlock();
    return this.mixer?.ctx.state !== 'suspended';
  }

  private get live() {
    return !this.muted && !this.paused && this.mix.master > 0;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.mixer?.apply(this.mix, this.live);
  }

  setMix(mix: Readonly<AudioMix>) {
    this.mix.master = clamp01(mix.master);
    this.mix.drive = clamp01(mix.drive);
    this.mix.traffic = clamp01(mix.traffic);
    this.mix.guidance = clamp01(mix.guidance);
    this.mix.radio = clamp01(mix.radio);
    this.mixer?.apply(this.mix, this.live);
  }

  get musicFailed() {
    return this.mixer?.musicFailed ?? false;
  }

  getActiveVoiceCount() {
    return this.mixer && this.live ? this.mixer.voices : 0;
  }

  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    this.mixer?.apply(this.mix, this.live);
  }

  update(snapshot: Readonly<VehicleSnapshot>, paused: boolean, cars?: Readonly<NpcRenderBuffer>) {
    this.setPaused(paused);
    this.mixer?.update(snapshot, this.mix, cars);
  }

  retryVehicle() {
    this.mixer?.induction.retry();
  }

  handleSimEvent(event: Readonly<SimEvent>) {
    const mixer = this.mixer;
    if (mixer && this.live && mixer.ctx.state === 'running') mixer.event(event);
  }

  dispose() {
    this.mixer?.dispose();
    delete this.mixer;
  }
}

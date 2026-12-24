import type { Battle } from '../../src/core/competition/battle';
import type { SessionHooks } from '../../src/center-session';
import type { ProceduralAudioEngine } from '../../src/audio/audio-engine';
import { yawFromQuat } from '../../src/shared/math';
import { Vector3 } from 'three';

export function observe(game: Battle, hooks: SessionHooks) {
  window.harunaView = inspect(game, hooks);
  return hooks;
}
function inspect(game: Battle, hooks: SessionHooks) {
  const { sim, renderer, step } = hooks;
  const { field, progress } = game;
  const { track, cars } = field;
  const player = cars[0]!,
    other = cars[1]!;
  const v = player.state;
  const scene = renderer['built'];
  const layers = scene.forest!;
  const update = layers.update.bind(layers);
  const rival = renderer['rivals'][0]!;
  let frozen = false;
  hooks.step = (input) => {
    if (!frozen) step(input);
  };
  // Fix all paired captures at the fourth physics tick. Keep the chase camera
  // live for twelve frames after a reset, then hold its transform.
  const draw = renderer.renderFrame.bind(renderer);
  const rig = renderer['cameraRig'];
  const move = rig.update.bind(rig);
  let frames = 0;
  rig.update = (...args) => {
    if (!frozen || frames < 12) move(...args);
  };
  renderer.renderFrame = (...args) => {
    if (frozen) {
      args[1] = 1;
      args[2] = 1 / 60;
      args[3] = 1000 / 60;
      frames++;
    }
    return draw(...args);
  };
  function place(index: number, brake: boolean, behind: boolean) {
    frozen = true;
    const j = track.direction === 'forward' ? index : track.points.length - 1 - index;
    for (const i of [0, 1]) {
      const at = i ? j + (behind ? -4 : 4) : j;
      const c = cars[i]!;
      field['physics'].stage(i, at, i ? (behind ? -1 : 1) : -0.48, 16);
      c.loc.update(c.state.position, at);
      field['inputs'][i] = { ...c.driver.input, throttle: 0, brake: brake ? 1 : 0, steer: 0 };
    }
    for (let i = 0; i < 4; i++) field['advance']();
    for (const i of [0, 1]) progress[i]!.reset(cars[i]!.loc.s);
    frames = 0;
    renderer.resetVisuals(v);
    hooks.draw(false);
  }
  function read() {
    const time = renderer.stats;
    const position = new Vector3().copy(other.state.position);
    const camera = renderer['cameraRig'].camera;
    const point = position.project(camera);
    const dx = other.state.position.x - v.position.x,
      dz = other.state.position.z - v.position.z;
    const yaw = yawFromQuat(v.rotation);
    const p = window.forestAudio['mixer']!;
    const voices = p['street']['voices'].filter((o) => o.level.value > 0.0001);
    const sound = voices[0]?.panner;
    const lights = rival['lamps'];
    return {
      frames,
      backend: time.backendName,
      calls: time.drawCalls,
      progress: player.loc.s,
      guide: renderer['marks']!['mesh'].visible,
      brakes: [v.brakingLightsOn, other.state.brakingLightsOn],
      lit: rival['braking'].value,
      playerBeam: renderer['headlights']!.intensity,
      rivalBeam: lights?.beam.intensity ?? 0,
      front: lights?.front.value,
      x: point.x,
      y: point.y,
      zone: [layers['x'], layers['z']],
      eyes: [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)],
      pan: [sound?.positionX.value ?? 0, sound?.positionZ.value ?? 0],
      voices: voices.length,
      effects: p['effects']?.voices,
      all: p.voices,
      context: p.ctx.state,
      road: p['road'].gain.value,
      traffic: p['traffic'].gain.value,
      cue: v.tireCue,
    };
  }
  function switchLayer(previous: boolean) {
    const prev = track.points[player.loc.index - 1]!;
    layers.update = previous ? () => update(prev.x, prev.z) : update;
  }
  function beam(enable: boolean) {
    const lamps = rival['lamps']!;
    lamps.beam.color.setHex(enable ? 0xfff5e6 : 0);
  }
  function resume() {
    frozen = false;
    layers.update = update;
  }
  const report = { shifts: 0, gears: 0, tyre: 0, wall: 0, impact: 0 };
  let original: AudioContext;
  function listen() {
    const p = window.forestAudio['mixer']!;
    original = p.ctx;
    const gear = p['effects']!['gear']!;
    const set = gear.setValueAtTime.bind(gear);
    gear.setValueAtTime = (value, t) => {
      if (value > 0) report.gears++;
      return set(value, t);
    };
    const bang = p.cues['impact']['volume'];
    const ramp = bang.linearRampToValueAtTime.bind(bang);
    bang.linearRampToValueAtTime = (value, t) => {
      if (value > 0) report.impact++;
      return ramp(value, t);
    };
    sim.eventBus.subscribe((e) => {
      if (e.type === 'shift') report.shifts++;
      if (e.type === 'collision' && e.targetKind === 'wall' && e.impulseNs >= 480) report.wall++;
    });
  }
  async function effects() {
    listen();
    // Drive the real gearbox, then steer into the outer rail.
    const inputs = field['inputs'];
    const stage = (at: number, offset: number, speed: number, heading: number) => {
      field['physics'].stage(0, at, offset, speed, heading);
      player.loc.update(v.position, at);
      field['physics'].stage(1, at + 20, 0, 15);
      other.loc.update(other.state.position, at + 20);
    };
    stage(2258, 0, 31, 0);
    inputs[0] = { ...player.driver.input, throttle: 1, brake: 0, steer: 0 };
    for (let i = 0; i < 70 && !report.shifts; i++) field['advance']();
    stage(2258, 0, 27, 0.28);
    inputs[0] = {
      ...player.driver.input,
      throttle: 0,
      brake: 0,
      steer: 1,
      handbrake: 1,
      isDigitalSteer: false,
    };
    for (let i = 0; i < 65; i++) {
      field['advance']();
      if (v.tireCue !== 'quiet' && v.groundedWheels && v.maxGripUtilization > 0.92) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 215));
    const cue = v.tireCue;
    report.tyre = window.forestAudio['mixer']!['effects']!['tyre']!.level.value;
    stage(2258, 0, 23, 0.5);
    for (let i = 0; i < 95 && !report.wall; i++) field['advance']();
    return { ...report, cue };
  }
  const sameContext = () => original === window.forestAudio['mixer']?.ctx;
  return { place, read, switchLayer, beam, resume, effects, sameContext };
}
declare global {
  interface Window {
    forestAudio: ProceduralAudioEngine;
    harunaView: ReturnType<typeof inspect>;
  }
}

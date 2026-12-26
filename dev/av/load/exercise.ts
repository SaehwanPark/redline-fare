import { modelFor } from '../../../src/shared/vehicle-media';
import { scene } from './scene';
import { ensure, inspect, inject, tick, until } from './check';
import { ProceduralAudioEngine } from '../../../src/audio/audio-engine';
import { DEFAULT_MIX } from '../../../src/shared/audio-mix';

export async function exercise() {
  const faults = inject();
  const s = await scene('ff_compact', true);
  const { controller, vehicle, v, renderer } = s;
  const audio = new ProceduralAudioEngine();
  audio.setMix({ ...DEFAULT_MIX, radio: 0, traffic: 0, guidance: 0 });
  audio.unlock();
  const mixer = audio['mixer']!;
  const { ctx } = mixer;
  await ctx.resume();
  const model = controller['media'];
  const reply = mixer.induction['slot'];
  const dry = ctx.createAnalyser(),
    wet = ctx.createAnalyser();
  mixer['drive'].connect(dry);
  const create = ctx.createConvolver.bind(ctx);
  ctx.createConvolver = () => {
    const node = create();
    node.connect(wet);
    return node;
  };
  function rms(node: AnalyserNode) {
    const data = new Float32Array(node.fftSize);
    node.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((sum, n) => sum + n * n, 0) / data.length);
  }
  async function settle(shell = true, tone = true) {
    await until(() => !model['pending'] && !reply['pending'], 'media');
    ensure(!!model.current === shell && !!model['failed'] !== shell, 'Body state ' + shell);
    ensure(!!reply.current === tone && !!reply['failed'] !== tone, 'Audio state ' + tone);
    ensure(!!vehicle.bodyTiltGroup.getObjectByName('Body') === shell, 'Mount');
    const end = ctx.currentTime + 0.12;
    await until(() => ctx.currentTime > end, 'Audio tail');
    const drive = rms(dry),
      response = rms(wet);
    ensure(
      drive > 0.0001 && (tone ? response > 0.00001 : response < 0.000001),
      'Silent or orphan tone ' + [drive, response],
    );
    return { drive, response };
  }
  function choose(id: 'fr_coupe' | 'ff_compact' | 'r32' | 'nsx') {
    s.change(id);
    s.step(10);
    audio.update(v, false);
    s.paint();
  }
  const captures: Record<string, string> = {};
  const results = [];
  const lifetime = [];
  let closed = false;
  try {
    for (const issue of ['ok', '404', 'flip']) {
      for (const file of issue === 'ok'
        ? ['']
        : ['coupe.glb', 'grain.ktx2', 'finish.ktx2', 'intake.ogg', '*']) {
        s.sim.reset(71);
        const start = s.trace.length;
        faults.set(file, issue);
        choose('fr_coupe');
        const shell = !file || file === 'intake.ogg',
          tone = file !== '*' && file !== 'intake.ogg';
        s.step(242);
        audio.update(v, false);
        s.paint();
        const before = await settle(shell, tone);
        for (let i = 0; i < 35; i++) s.paint();
        ensure(!v.brakingLightsOn && vehicle.brakeMat.emissiveIntensity < 0.45, 'Coast');
        if (file === '*' || !file) captures[issue + '-roll'] = s.draw();
        s.step(16, true);
        audio.update(v, false);
        // Reset camera inertia only. Calling resetVisuals would retry the
        // failed request before recording the failure frame.
        controller['cameraRig'].resetToSnapshot(v);
        for (let i = 0; i < 35; i++) s.paint();
        const stopped = s.draw();
        ensure(
          s.trace.length === start + 268 &&
            JSON.stringify(s.trace.slice(start)) === JSON.stringify(s.trace.slice(0, 268)),
          'Same 268 input ticks ' + issue + ' ' + file,
        );
        ensure(v.brakingLightsOn && vehicle.brakeMat.emissiveIntensity > 2, 'Brake');
        if (file === '*' || !file) captures[issue + '-brake'] = stopped;
        faults.set();
        if (file) {
          const was = model.current,
            sound = reply.current;
          controller.resetVisuals(v);
          audio.retryVehicle();
          await settle();
          if (was) ensure(model.current === was, 'Redundant body');
          if (sound) ensure(reply.current === sound, 'Redundant impulse');
          for (let i = 0; i < 35; i++) s.paint();
          if (file === '*') captures[issue + '-retry'] = s.draw();
        }
        const after = await settle();
        s.paint();
        const detach = inspect(vehicle);
        results.push({
          file,
          issue,
          before,
          after,
          brake: vehicle.brakeMat.emissiveIntensity,
          position: [v.position.x, v.position.y, v.position.z],
          speed: v.speedKmh,
          gear: v.gear,
          tick: v.tick,
        });
        choose('ff_compact');
        lifetime.push(detach());
        ensure(!model.current && !reply.current && vehicle.plateMesh.visible, 'Other model');
      }
    }
    for (const other of ['r32', 'nsx'] as const) {
      faults.set('*', 'delay');
      choose('fr_coupe');
      await until(() => faults.waiting === 4, 'held');
      faults.set();
      choose(other);
      await until(() => !model['pending'], 'Sibling model');
      ensure(model.current?.id === (modelFor(other) ? other : undefined), 'Wrong donor body');
      ensure(!reply.current && !reply['pending'], 'Same donor audio');
      captures[other] = s.draw();
      choose('fr_coupe');
      await settle();
      const next = model.current,
        impulse = reply.current;
      faults.release();
      await tick();
      await tick();
      ensure(model.current === next && reply.current === impulse, 'Stale completion');
      s.paint();
      const detach = inspect(vehicle);
      await controller.view.select('cockpit');
      s.paint();
      ensure(!vehicle.root.visible && vehicle.wheelPivots.every((p) => !p.visible), 'Interior');
      await controller.view.select('chase');
      s.paint();
      choose('ff_compact');
      lifetime.push(detach());
    }
    controller.followGhost({ lap: null, elapsed: 0 });
    const old = controller['ghostCar']!.mesh;
    choose('fr_coupe');
    await settle();
    const ghost = controller['ghostCar']!.mesh;
    ghost.geometry.computeBoundingBox();
    const box = ghost.geometry.boundingBox!;
    const length = box.max.z - box.min.z;
    ensure(!old.parent && ghost.parent && length > 4.45 && length < 4.85, 'Nested ghost ' + length);
    choose('ff_compact');
    faults.set('*', 'delay');
    choose('fr_coupe');
    await until(() => faults.waiting === 4, 'close');
    audio.dispose();
    s.dispose();
    closed = true;
    faults.release();
    await tick();
    await tick();
    ensure(
      !model.current &&
        !reply.current &&
        ctx.state === 'closed' &&
        !renderer.domElement.isConnected,
      'Disposed',
    );
    return {
      backend: renderer.backendName,
      rate: ctx.sampleRate,
      results,
      lifetime,
      ghostLength: length,
      faults: faults.faults,
      captures,
      trace: s.trace.slice(0, 268),
    };
  } finally {
    faults.close();
    if (!closed) {
      audio.dispose();
      s.dispose();
    }
  }
}

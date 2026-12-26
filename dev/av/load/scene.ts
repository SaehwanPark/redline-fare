import { HeadlessSimulation } from '../../../src/core/simulation';
import { RendererController } from '../../../src/renderer';
import { circuitLayout, parseTrack } from '../../../src/shared/circuit/track';
import { mountainPreset } from '../../../src/shared/mountain-cars';
import { makeInput } from '../../headless/scenarios';
import type { CarId } from '../../../src/shared/fleet';
import { skillsLayout } from '../../../src/data/skills-course';

export async function scene(entry: CarId, holdout = false) {
  const layout = holdout
    ? skillsLayout('asphalt')
    : circuitLayout(parseTrack(await (await fetch('circuits/gp.json')).json(), 'gp'), 0);
  const spec = mountainPreset(entry);
  const sim = await HeadlessSimulation.create({
    layout,
    seed: 71,
    presetId: spec.id,
    drivingMode: 'Sport',
  });
  sim.loadPreset(spec, true);
  const v = sim.getSnapshot();
  const controller = await RendererController.create(document.querySelector('main')!, layout, spec);
  const renderer = controller['renderer'];
  const vehicle = controller['built'].vehicle;
  const gas = makeInput(1),
    brake = makeInput(0, 1);
  const empty = new Float32Array(0);
  const trace: number[][] = [];
  function change(id: CarId) {
    const preset = mountainPreset(id);
    sim.loadPreset(preset, true);
    controller.applyPresetVisuals(preset);
    controller.resetVisuals(v);
  }
  function step(count: number, stop = false) {
    for (let i = 0; i < count; i++) {
      sim.step(stop ? brake : gas);
      trace.push([
        v.tick,
        v.position.x,
        v.position.y,
        v.position.z,
        v.speedKmh,
        v.gear,
        Number(v.brakingLightsOn),
      ]);
    }
  }
  function paint() {
    controller.renderFrame(v, 1, 1 / 60, 1000 / 60, 1, empty, empty, 0);
  }
  function draw() {
    paint();
    return renderer.domElement.toDataURL('image/jpeg', 0.97).split(',')[1]!;
  }
  function dispose() {
    controller.dispose();
    sim.dispose();
  }
  return { sim, controller, renderer, vehicle, v, step, change, paint, draw, trace, dispose };
}

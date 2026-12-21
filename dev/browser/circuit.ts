import { watchPad } from '../../src/input/gamepad-menu';
import { runCenter } from '../../src/center-session';
import { HeadlessSimulation } from '../../src/core/simulation';
import { RendererController } from '../../src/renderer';
import { DEFAULT_SETTINGS, CONTROL_SCHEMES } from '../../src/shared/driver-settings';
import { parseTrack, TrackPosition, circuitLayout } from '../../src/shared/circuit/track';
import lab from '../circuit/lab.json';
const track = parseTrack(lab, 'lab');
const params = new URLSearchParams(location.search);
const scheme = CONTROL_SCHEMES.find((s) => s === params.get('scheme')) ?? 'keyboard';
const start = Number(params.get('start') ?? 0);
const loc = new TrackPosition(track, start);
const sim = await HeadlessSimulation.create({ layout: circuitLayout(track, start) });
const renderer = await RendererController.create(
  document.querySelector('main')!,
  sim.layout,
  sim.getPreset(),
);
const pause = document.querySelector<HTMLButtonElement>('#pause')!;
const output = document.querySelector('output')!;
const v = sim.getSnapshot();
const session = runCenter(
  { ...DEFAULT_SETTINGS, scheme },
  {
    sim,
    renderer,
    blocked: () => false,
    step(raw) {
      sim.step(raw);
      loc.update(v.position);
    },
    draw(paused) {
      pause.textContent = paused ? '계속 · P' : '일시정지 · P';
      output.value = `LAB / ${Math.round(loc.s)} m · ${Math.round(v.speedKmh)} km/h · ${v.dominantSurface} · ${v.groundedWheels}/4 · ${renderer.stats.backendName}`;
    },
    restart() {
      loc.index -= loc.index % 8;
      sim.recoverCircuit(loc.index);
      loc.update(v.position);
    },
  },
);
pause.onclick = session.toggle;
document.querySelector<HTMLButtonElement>('#reset')!.onclick = session.restart;
session.input.resetForCircuit();
watchPad((pressed) => {
  if (pressed & (1 << 8)) location.assign('/');
  else if (pressed & 8) session.restart();
  else if (pressed & (1 << 9)) session.toggle();
});

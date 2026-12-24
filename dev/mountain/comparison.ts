import references from '../../docs/data/mountain/pace.json';
import { TurnSample } from './turn';
import type { SessionHooks } from '../../src/center-session';
import type { mountainRun } from '../../src/mountain-run';

function values(sample: Pick<TurnSample, 'brake' | 'minimum' | 'exit'>) {
  return [sample.brake, sample.minimum, sample.exit]
    .map((v) => (Number.isFinite(v) ? v.toFixed(2) : '—'))
    .join(' / ');
}
export function compare(run: Awaited<ReturnType<typeof mountainRun>>, hooks: SessionHooks) {
  const { step, restart, draw, sim } = hooks;
  const state = sim.getSnapshot(),
    track = run.clock.track;
  const reference = references.find(
    (row) => row.direction === track.direction && row.presetId === state.presetId,
  );
  if (!reference) return hooks;
  let player = new TurnSample(track);
  hooks.step = (input) => {
    player.read(run.clock.loc.s, state.speedKmh, input.brake, run.clock.loc.lateral);
    step(input);
  };
  hooks.restart = () => {
    player = new TurnSample(track);
    restart();
  };
  const note = document.createElement('output');
  note.style.cssText =
    'position:absolute;right:2%;top:4%;color:white;background:#07182cec;padding:10px;font:14px/1.6 monospace;white-space:pre';
  hooks.draw = (paused) => {
    draw(paused);
    if (!note.isConnected) document.querySelector('.mp-hud')?.append(note);
    note.textContent =
      '제동 (m) / 최저 (km/h) / 탈출 (m)\nPro  ' + values(reference) + '\n나   ' + values(player);
  };
  return hooks;
}

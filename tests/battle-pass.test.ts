import { expect, it } from 'vitest';
import { readTrack } from '../dev/legends/run';
import { BattleJudge, defaultBattle } from '../src/shared/circuit/battle';
import { GateProgress } from '../src/core/competition/progress';
import { reverseRoute } from '../src/shared/circuit/track';

const down = readTrack('haruna');
const events = [
  'clean',
  'outside',
  'contact',
  'retry',
  'late exit',
  'tie',
  'nose',
  'fault',
] as const;
for (const track of [readTrack('gp'), down, reverseRoute(down)]) {
  for (const leader of [0, 1] as const) {
    it.each(events)(`${track.id} ${track.direction} leader ${leader} · %s`, (event) => {
      function replay() {
        const judge = new BattleJudge({ ...defaultBattle, leader }, 4);
        const from = track.length - 150;
        const lead = new GateProgress(track, from, 140);
        const chase = new GateProgress(track, from, 140);
        const cars = leader ? [chase, lead] : [lead, chase];
        lead.reset(from - 1);
        chase.reset(from - 9);
        const trace = [];
        for (let tick = 1; tick <= 600; tick++) {
          const s = from - 1 + tick * 0.25;
          let gain = Math.min(6, -8 + tick * 0.125);
          if (event === 'retry' && tick > 140)
            gain = Math.min(6, Math.max(6 - (tick - 140) / 8, -6 + (tick - 236) / 8));
          if (event === 'tie' || event === 'nose') gain = Math.min(gain, event === 'tie' ? 0 : 1);
          const contact = tick === 75 && (event === 'contact' || event === 'retry');
          const outside =
            (event === 'outside' && tick === 75) || (event === 'late exit' && tick === 250);
          lead.advance(tick, s, true, 0.6);
          chase.advance(tick, s + gain, !outside, event === 'fault' && tick === 300 ? 4 : 0.6);
          judge.advance(tick, cars, contact);
          if (tick === 250 && event === 'late exit') expect(judge.validPass).toBe(true);
          trace.push([
            tick,
            lead.distance,
            chase.distance,
            lead.inside,
            chase.inside,
            judge.contact,
            judge.rejection,
            judge.validPass,
            lead.finish,
            chase.finish,
            judge.decision,
          ]);
        }
        const win = event === 'clean' || event === 'retry' || event === 'late exit';
        expect(judge.decision).toBe(win ? 'pass' : event === 'fault' ? 'shortcut' : 'swap');
        expect(judge.winner).toBe(win ? judge.chaser : event === 'fault' ? leader : -1);
        return trace;
      }
      expect(replay()).toEqual(replay());
    });
  }
}

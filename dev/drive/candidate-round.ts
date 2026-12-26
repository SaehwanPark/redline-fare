import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Page } from 'playwright';
import { folder, hash } from '../mountain/site';
import type {} from '../duel/watch';
import type { Inputs } from './candidate-inputs';
import { chooseGrid } from './mixed-fields';
import { count, frames } from './candidate-trip';

declare global {
  interface Window {
    candidateAxes: Float64Array;
  }
}

export async function choosePass(page: Page, up: boolean) {
  if (up) await page.locator('.mp-tabs button').nth(1).click();
  await page.locator('.mp-rule').selectOption('classic');
  await page.locator('.mp-roster button').first().click();
  await page.locator('.mp-car').selectOption('evo');
  await page.locator('.mp-opponent').selectOption('ff_compact');
  await page.locator('.mp-role').selectOption('1');
  assert.equal(await page.locator('.mp-mode').inputValue(), 'full');
}

// Collect every gate crossing from the shipping field. Sample a still on
// the way to the line without advancing the presentation clock or the car.
function play({ race, stop, still }: { race: boolean; stop: number; still: boolean }) {
  const h = window.zipSession!,
    game = race ? window.duelRace : window.duelBattle;
  const { sim } = h,
    rev = sim.getPoseRevision(),
    v = sim.getSnapshot();
  const u = {
    steer: 1,
    throttle: 1,
    brake: 0,
    handbrake: 0,
    mouseSteerNorm: 0,
    freelookYaw: 0,
    freelookPitch: 0,
    isDigitalSteer: false,
    gearShiftRequest: 0 as const,
  };
  if ('countdown' in game) while (game.countdown) h.step(u);
  const tape = window.candidateAxes;
  const gates: number[][] = [];
  const last = game.progress.map((p) => p.gate);
  let cross = 0,
    clear = 0,
    pass = 0;
  while (game.ticks < stop) {
    const t = game.ticks,
      i = t * 3;
    if (i >= tape.length || h.blocked() || game.progress[0]!.finish >= 0)
      throw Error('Early stop ' + t);
    u.throttle = tape[i]!;
    u.brake = tape[i + 1]!;
    u.steer = tape[i + 2]!;
    h.step(u);
    if (game.ticks !== t + 1 || sim.getPoseRevision() !== rev || !Number.isFinite(v.speedMs))
      throw Error('State at ' + t);
    for (let j = 0; j < game.progress.length; j++) {
      const p = game.progress[j]!;
      if (p.fault) throw Error([t, j, p.fault].join(':'));
      if (p.gate !== last[j]) {
        gates.push([game.ticks, j, p.gate]);
        last[j] = p.gate;
      }
    }
    if ('judge' in game && game.judge.started) {
      const { judge } = game;
      const gain = game.progress[0]!.distance - game.progress[1]!.distance;
      if (judge.contact) throw Error('Contact at ' + game.ticks);
      if (gain >= 0) cross ||= game.ticks;
      if (gain > judge.clearance) clear ||= game.ticks;
      if (judge.validPass) pass ||= game.ticks;
      if (pass && !judge.validPass) throw Error('Lost pass at ' + game.ticks);
    }
  }
  if (still) {
    window.replayKeys([''], 0);
    h.draw(false);
    if (game.ticks !== stop) throw Error('Unexpected step during still');
  }
  return {
    gates,
    cross,
    clear,
    pass,
    ticks: game.ticks,
    finish: game.progress[0]!.finish,
    clean: game.clean?.clean,
    seconds: game.clean?.lastSeconds,
    view: h.renderer.view.mode,
  };
}

function standing(race: boolean) {
  const game = race ? window.duelRace : window.duelBattle;
  const h = window.zipSession!;
  return {
    ticks: game.ticks,
    finish: game.progress.map((p) => p.finish),
    faults: game.progress.map((p) => p.fault),
    watching: !!h.renderer.spectator,
    blocked: h.blocked(),
    rank: 'board' in game ? [...game.board.rank] : null,
    decision: 'judge' in game ? game.judge.decision : null,
    winner: 'judge' in game ? game.judge.winner : null,
    decided: 'judge' in game ? game.judge.decidedAt : null,
    valid: 'judge' in game ? game.judge.validPass : null,
    receipt: h.challenge?.receipt,
    banner: document.querySelector('.ct-banner')?.textContent ?? '',
    title: document.querySelector('.ct-result h2')?.textContent ?? '',
  };
}

export async function runRound(
  page: Page,
  inputs: Inputs,
  watch: boolean,
  race: boolean,
  shot: (stage: string) => Promise<void>,
) {
  const duel = inputs.duels[Number(watch)]!;
  const name = race ? 'race' : duel.route;
  const ref = race ? inputs.race : duel;
  const bytes = gunzipSync(readFileSync(join(folder, name + '.f64.gz')));
  assert.equal(hash(bytes), ref.input);
  await page.keyboard.press(race ? 'c' : 'h');
  if (race) {
    await chooseGrid(page, 'mix-gp-8');
    await page.locator('.ct-grid-laps button').first().click();
  } else await choosePass(page, watch);
  await page.locator('select:has(option[value=late_night])').selectOption('late_night');
  await page.locator(race ? '.ct-go' : '.mp-go').click();
  await page.locator(race ? '.ct-race-clock' : '.ct-duel-clock').waitFor();
  await frames(page);
  await page.keyboard.press('v');
  await frames(page);
  const roster = await page.evaluate(
    ({ race, base64 }) => {
      window.candidateAxes = new Float64Array(
        Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer,
      );
      const game = race ? window.duelRace : window.duelBattle;
      return game.field.cars.map(({ spec }) => spec.track?.model ?? spec.mountain?.id ?? spec.id);
    },
    { race, base64: bytes.toString('base64') },
  );
  assert.deepEqual(roster, race ? inputs.roster : ['evo', 'ff_compact']);
  const mid = await page.evaluate(play, { race, stop: race ? 1920 : duel.valid + 2, still: true });
  assert.equal(mid.view, race ? 'hood' : 'cockpit');
  await shot(name + '-drive');
  if (!race) {
    assert.deepEqual([mid.cross, mid.clear, mid.pass], [duel.cross, duel.clear, duel.valid]);
    assert.match(await page.innerText('.ct-duel-clock'), /유효 추월|Clean pass/);
  }
  const end = await page.evaluate(play, { race, stop: Math.ceil(ref.finish[0]!), still: false });
  assert.equal(end.finish, ref.finish[0]);
  assert.equal(end.clean, 1);
  const gates = [...mid.gates, ...end.gates];
  if (race)
    assert.deepEqual(
      gates,
      inputs.race.gates.filter((r) => r[0]! <= end.ticks),
    );
  else
    for (let i = 0; i < 2; i++)
      assert.deepEqual(
        gates.filter((r) => r[1] === i).map((r) => r[0]),
        duel.gates[i]!.filter((t) => t <= end.ticks),
      );
  await frames(page);
  const first = await page.evaluate(standing, race);
  console.log(name, 'finish', end.ticks, end.seconds, first.title, first.banner);
  assert.equal(first.watching, watch);
  if (watch) {
    assert.match(first.banner, /Watching/);
    assert.equal(first.title, '');
  } else assert.notEqual(first.title, '');
  if (!race) {
    assert.equal(end.seconds, duel.seconds);
    assert.equal(first.winner, 0);
    assert.equal(first.decision, 'pass');
    assert.equal(first.decided, duel.decided);
    assert.equal(first.valid, true);
    assert.equal(first.blocked, !watch);
  }
  await shot(name + '-line');
  let remaining = 0;
  while (!(await page.evaluate(() => window.zipSession!.blocked()))) {
    const calls = await frames(page, Array(16).fill(''));
    remaining += calls.length;
    assert(remaining < 14000);
  }
  await page.waitForFunction(() => window.zipSession?.challenge?.receipt === 'first', undefined, {
    polling: 30,
  });
  await frames(page);
  await page.locator('.ct-result .ct-leave').waitFor();
  const final = await page.evaluate(standing, race);
  assert(final.blocked && final.faults.every((f) => !f));
  assert.equal(final.receipt, 'first');
  if (race || watch) {
    assert.deepEqual(final.finish, ref.finish);
    assert.equal(final.ticks, ref.ticks);
  }
  if (race) {
    assert.deepEqual(final.rank, inputs.race.rank);
    assert.equal(await page.locator('.ct-finish tbody tr').count(), 8);
    assert.equal(Number(await page.innerText('.ct-own td:first-child')), inputs.race.rank[0]);
  } else {
    assert.equal(final.winner, first.winner);
    assert.equal(final.decided, first.decided);
    assert.equal(final.decision, 'pass');
    assert.equal(final.title, watch ? 'Victory' : '승리');
    assert.match(await page.innerText('.ct-verdict'), /유효 추월|Clean pass/);
    if (!watch) assert.equal(final.finish[1], -1);
  }
  await shot(name + '-result');
  await page.locator('.ct-result .ct-leave').click();
  await page.locator(race ? '.ct-back' : '.mp-tabs:has(.mp-go) button:first-child').click();
  await count(page, race ? 4 : 5);
  await frames(page);
  return { name, roster, mid, end, first, final, remaining, input: ref.input };
}

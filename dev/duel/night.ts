// One uninterrupted Chrome pass on the extracted archive. The media track
// is off in the menu. Both the network log and recorder enforce that choice.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { film, packageSound } from './film';
import { northTape } from './inputs';
import { writeAudio } from './recorder';
import { playFrames } from './watch';
import { candidate, dir, hash, selectDuel } from './candidate';

const run = await northTape();
const frames = run.frames.slice(2);
const pass = frames.findIndex((f) => f.pass);
const beside = frames.findIndex((f) => f.player >= f.opponent);
const first = frames.findIndex((f) => f.tick >= run.finish[0]!);
const last = frames.length - 1;
const count = frames.length + 150;
assert.equal(run.decision, 'pass');
assert.equal(run.winner, 0);
assert(beside > 0 && beside < pass && pass < first && first < last);
assert(!frames.some((f) => f.contacts || !f.inside));
const name = join(dir, 'Redline-Fare-S1-Night-Full');
assert(!existsSync(name + '.mp4'), 'Use a fresh folder to keep the prior take.');
const shots = join(dir, 'stills');
mkdirSync(shots, { recursive: true });
const checkpoints = new Set([
  0,
  90,
  180,
  210,
  beside - 240,
  beside - 60,
  beside,
  beside + 30,
  pass,
  pass + 5,
  pass + 60,
  first - 120,
  first - 5,
  first,
  first + 4,
  first + 120,
  last - 6,
  last - 1,
  last,
  count - 1,
]);
await candidate('night', count, async (page, launch) => {
  await selectDuel(page, true);
  await launch();
  await page.waitForFunction(
    () => window.duelAudio.info.loops === 13 && window.duelAudio.info.triggers === 1,
    null,
    { polling: 30, timeout: 12000 },
  );
  const config = await page.evaluate(() => {
    const { renderer, sim } = window.zipSession!;
    const game = window.duelBattle;
    const { info } = window.duelAudio;
    sim.eventBus.subscribe((e) => {
      if (e.type === 'shift')
        info.events.push({
          tick: e.tick,
          frame: info.frame,
          old: e.previousGear,
          next: e.currentGear,
        });
    });
    const canvas = document.querySelector<HTMLCanvasElement>('#canvas-root canvas')!;
    return {
      tick: game.ticks,
      route: game.route,
      clock: renderer.circuitTime,
      hood: renderer.hoodView,
      cars: game.field.entries.map((e) => e.preset.track?.model),
      judge: game.judge.setup,
      sides: game.field.entries.map((e) => e.preset.halfLengthM),
      screen: [canvas.width, canvas.height],
      guide: document.querySelector('.ct-nav')?.getAttribute('aria-pressed'),
    };
  });
  assert.deepEqual(config.cars, ['evo', 'idr']);
  assert.equal(config.clock, 'late_night');
  assert.equal(config.guide, 'true');
  assert.equal(config.tick, 0);
  assert.equal(config.judge.leader, 1);
  assert.equal(config.judge.rule, 'classic');
  assert.equal(config.judge.level, 'Pro');
  assert.deepEqual(config.route, run.section);
  assert.deepEqual(config.screen, [1920, 1080]);
  const camera = await film(page, name + '-video.mp4');
  const trace: ReturnType<typeof playFrames> = [];
  const points = [];
  let calls = 0,
    voices = 0;
  try {
    for (let i = 0; i < count; i++) {
      const ref = frames[Math.min(i, last)]!;
      const [row] = await page.evaluate(playFrames, {
        frame: i,
        pads: [i > last ? [0, 0, 0, 0] : ref.pad],
      });
      assert(row);
      for (const k of [
        'tick',
        'player',
        'opponent',
        'gear',
        'speed',
        'pass',
        'contacts',
        'cue',
        'kerb',
      ] as const)
        assert.equal(row[k], ref[k], k + ' at ' + i + ' (' + row[k] + ' vs ' + ref[k] + ')');
      if (i <= last) {
        assert(row.webgpu > 0 && row.webgl2 === 0 && row.webgpu <= 100);
        calls = Math.max(calls, row.webgpu);
        voices = Math.max(voices, row.voices);
        if (i < last) assert.equal(row.voices, 15);
      }
      const jpg = await camera.take();
      trace.push(row);
      if (checkpoints.has(i) || i % 300 === 0) {
        const title = String(i).padStart(5, '0');
        writeFileSync(join(shots, title + '.jpg'), jpg);
        const hud = await page.evaluate(() => {
          const body = document.body;
          return {
            text: body.innerText,
            clock: window.zipSession!.renderer.circuitTime,
            guide: document.querySelector('.ct-nav')?.getAttribute('aria-pressed'),
            hint: document.querySelector('.ct-coach')?.textContent ?? '',
            verdict: document.querySelector('.ct-verdict')?.textContent ?? '',
            finish: window.duelBattle.progress.map((p) => p.finish),
            evFiring: window.duelBattle.field.sound.firingHz![0],
          };
        });
        assert(hud.clock === 'late_night' && hud.evFiring === 0);
        points.push({ frame: i, hash: hash(jpg), ...hud });
        console.log(
          title,
          Math.round(row.player),
          Math.round(row.opponent),
          row.pass,
          row.voices,
          row.webgpu,
        );
      }
    }
  } finally {
    await camera.finish();
  }
  const outcome = await page.evaluate(() => {
    const g = window.duelBattle;
    return {
      decision: g.judge.decision,
      winner: g.judge.winner,
      round: g.judge.round,
      start: g.progress.map((p) => p.start),
      finish: g.progress.map((p) => p.finish),
      faults: g.progress.map((p) => p.fault),
      collisions: g.field.cars.map((c) => c.state.totalCollisions),
      verdict: document.querySelector('.ct-verdict')?.textContent,
    };
  });
  assert.deepEqual(outcome.finish, run.finish);
  assert.deepEqual(outcome.start, run.start);
  assert.equal(outcome.decision, 'pass');
  assert.equal(outcome.winner, 0);
  assert(outcome.verdict?.includes('유효 추월'));
  const recorded = Buffer.from(JSON.stringify(trace));
  writeFileSync(join(dir, 'night-trace.json.gz'), gzipSync(recorded));
  console.log('Finish', outcome, 'rendering stereo');
  const { info, stats } = await writeAudio(page, name + '.pcm');
  assert(stats.length === 2 && stats.every((c) => c.peak > 0.02 && c.peak < 1));
  assert.deepEqual(
    info.shifts,
    info.events.map((e) => e.frame),
  );
  packageSound(name, [[0, count]]);
  const short = trace.map((r) => [
    r.tick,
    r.webgpu,
    r.voices,
    Math.round(r.speed * 36),
    Math.round(r.player * 100),
    Math.round(r.opponent * 100),
    +r.pass,
  ]);
  return {
    config,
    outcome,
    beside,
    pass,
    first,
    last,
    count,
    calls,
    voices,
    points,
    info,
    stats,
    short,
    pathHash: hash(recorded),
    padHash: hash(JSON.stringify(frames.map((f) => f.pad))),
  };
});

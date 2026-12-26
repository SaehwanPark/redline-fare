import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { CircuitReplay } from '../src/circuit-replay';
import { parseLap, readLap, storedLap, writeLap } from '../src/circuit-store';
import { referenceFor } from '../src/data/circuit-references';
import { decodeGhost, encodeGhost } from '../src/shared/circuit/ghost';
import { parseSetup, recordKey } from '../src/shared/circuit/setup';
import { DEFAULT_SETTINGS } from '../src/shared/driver-settings';

const setup = parseSetup({ group: 'legends', legend: 'evo' });
const key = recordKey(setup, 1, DEFAULT_SETTINGS);
const ref = referenceFor(setup, 1)!;
const bytes = Uint8Array.from(readFileSync('public/circuits/ghosts/' + ref.file));
const ghost = decodeGhost(bytes, ref.time)!;
const traces = (time: number) => ({
  time,
  splits: [time / 4, time / 4, time / 2],
  trace: [0, time / 3, time / 2, time],
});
afterEach(() => vi.unstubAllGlobals());

it('binds both copies to the course, model, setup, physics and input configuration', () => {
  const lap = traces(ref.time);
  const record = storedLap(key, lap);
  const samples = encodeGhost(ghost, key);
  expect(parseLap(key, 30, record)).toEqual(lap);
  expect(decodeGhost(samples, ref.time, key)?.time).toBe(ref.time);
  for (const other of [
    key.replace('gp:', 'north:'),
    key.replace(':1:4:', ':2:4:'),
    key.replace(':1:4:', ':1:5:'),
    key.replace('evo:', 'one:'),
    key.replace('evo:1:', 'evo:2:'),
    key.replace('keyboard', 'mouse_steer'),
  ]) {
    expect(other).not.toEqual(key);
    expect(parseLap(other, 30, record)).toBeNull();
    expect(decodeGhost(samples, ref.time, other)).toBeNull();
  }
  expect(parseLap(key, 30, { ...record, trace: [0, 1, 2, lap.time] })).toBeNull();
  expect(parseLap(key, 30, { ...record, splits: [1, 2, lap.time - 3] })).toBeNull();
  expect(parseLap(key, 30, lap)).toBeNull();
  expect(decodeGhost(bytes, ref.time, key)).toBeNull();
  expect(decodeGhost(samples, ref.time)).toBeNull();
  samples[500] = samples[500]! ^ 1;
  expect(decodeGhost(samples, ref.time, key)).toBeNull();
});

it('retains a faster write from another tab even when the new attempt has no quota', () => {
  const fast = traces(72);
  const old = JSON.stringify(storedLap(key, fast));
  const write = vi.fn(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  vi.stubGlobal('localStorage', { getItem: () => old, setItem: write });
  expect(writeLap(key, 30, traces(73))).toBe(true);
  expect(writeLap(key, 30, fast)).toBe(true);
  expect(write).not.toHaveBeenCalled();
  expect(writeLap(key, 30, traces(71))).toBe(false);
  expect(readLap(key, 30)).toEqual(fast);
  expect(write).toHaveBeenCalledOnce();
});

it('distinguishes an outstanding personal read from a missing ghost', async () => {
  vi.stubGlobal('indexedDB', {
    open() {
      throw new DOMException('Disabled', 'SecurityError');
    },
  });
  const road = recordKey(parseSetup({ car: 'ff_compact' }), 1, DEFAULT_SETTINGS);
  const replay = new CircuitReplay(road, 'personal', 150);
  expect(replay.loadingPersonal).toBe(true);
  expect(replay.available).toBe(false);
  replay.select('ai');
  expect(replay.loadingPersonal).toBe(false);
  replay.select('personal');
  expect(replay.loadingPersonal).toBe(true);
  await vi.waitFor(() => expect(replay.loadingPersonal).toBe(false));
  expect(replay.available).toBe(false);
});

it('drops late AI responses and preserves the personal source on failure and retry', async () => {
  let finish!: (response: Response) => void;
  const request = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Response>((res) => {
          finish = res;
        }),
    )
    .mockResolvedValueOnce(new Response(new Uint8Array(0)))
    .mockResolvedValueOnce(new Response(bytes));
  vi.stubGlobal('fetch', request);
  const write = vi.fn();
  vi.stubGlobal('localStorage', { setItem: write });
  vi.stubGlobal('indexedDB', { open: write });
  const replay = new CircuitReplay(key, 'off', ghost.time, ref, ghost);
  expect(request).not.toHaveBeenCalled();
  replay.select('ai');
  replay.select('ai');
  expect(request).toHaveBeenCalledOnce();
  replay.select('personal');
  expect(request.mock.calls[0]![1].signal.aborted).toBe(true);
  expect(replay.available).toBe(true);
  replay.select('ai');
  expect(replay.available).toBe(false);
  finish(new Response(bytes));
  await vi.waitFor(() => expect(replay.failed).toBe(true));
  expect(replay.available).toBe(false);
  replay.select('ai');
  await vi.waitFor(() => expect(replay.available).toBe(true));
  expect(replay.failed).toBe(false);
  replay.select('personal');
  expect(replay.available).toBe(true);
  expect(request).toHaveBeenCalledTimes(3);
  expect(write).not.toHaveBeenCalled();
});

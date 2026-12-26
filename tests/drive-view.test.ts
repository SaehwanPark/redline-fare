import { expect, it } from 'vitest';
import { clampFov, cockpitFov, nextView, readView } from '../src/shared/drive-view';
import { ViewStore, VIEW_KEY } from '../src/view-store';

it('carries a driver choice across sessions without touching lap or input settings', () => {
  const slots = new Map([['unrelated', 'unchanged']]);
  const storage = () => ({
    getItem: (k: string) => slots.get(k) ?? null,
    setItem: (k: string, v: string) => {
      slots.set(k, v);
    },
  });
  const store = new ViewStore(storage);
  expect(store.mode(true)).toBe('hood');
  expect(store.mode()).toBe('chase');
  store.change({ fov: 72 });
  expect(new ViewStore(storage).mode(true)).toBe('hood');
  for (let i = 0; i < 30; i++) {
    const next = nextView(store.mode());
    store.change({ mode: next });
    expect(new ViewStore(storage).mode(true)).toBe(['hood', 'cockpit', 'chase'][i % 3]);
  }
  expect([...slots.keys()]).toEqual(['unrelated', VIEW_KEY]);
  expect(new ViewStore(storage).current).toEqual({ mode: 'chase', fov: 72 });
  store.change({ fov: cockpitFov.default });
  expect(new ViewStore(storage).current.fov).toBe(64);
});
it('bounds the vertical field of view and isolates a malformed mode or quota error', () => {
  expect([-1, 55.5, 90, NaN, Infinity].map(clampFov)).toEqual([54, 56, 78, 64, 64]);
  expect(readView({ mode: 'unknown', fov: 73 })).toEqual({ mode: null, fov: 73 });
  expect(readView({ mode: 'cockpit', fov: '80' })).toEqual({ mode: 'cockpit', fov: 64 });
  const store = new ViewStore(() => {
    throw Error('blocked');
  });
  store.change({ mode: 'cockpit', fov: 61 });
  expect(store.temporary).toBe(true);
  expect(store.current).toEqual({ mode: 'cockpit', fov: 61 });
});

it('persists a hidden meter without forcing a view or a route preference', () => {
  const slots = new Map<string, string>();
  const storage = () => ({
    getItem: (key: string) => slots.get(key) ?? null,
    setItem: (key: string, value: string) => {
      slots.set(key, value);
    },
  });
  const store = new ViewStore(storage);
  store.change({ hideMeter: true });
  const after = new ViewStore(storage);
  expect(after.mode(true)).toBe('hood');
  expect(after.current.hideMeter).toBe(true);
  after.change({ hideMeter: false });
  expect(new ViewStore(storage).current).toEqual({ mode: null, fov: 64 });
  expect([...slots.keys()]).toEqual([VIEW_KEY]);
});

it('restores distance independently of the legacy hood choice, FOV and meter', () => {
  let raw = JSON.stringify({ mode: null, fov: 71, hideMeter: true });
  let blocked = false;
  const storage = () => ({
    getItem: () => raw,
    setItem: (_: string, value: string) => {
      if (blocked) throw Error('full');
      raw = value;
    },
  });
  const store = new ViewStore(storage);
  expect(store.current.farChase).toBeUndefined();
  expect(store.mode(true)).toBe('hood');
  store.change({ farChase: true });
  const next = new ViewStore(storage);
  expect(next.current).toEqual({ mode: null, fov: 71, hideMeter: true, farChase: true });
  blocked = true;
  next.change({ farChase: false });
  expect(next.temporary).toBe(true);
  expect(next.current.farChase).toBeUndefined();
  expect(new ViewStore(storage).current.farChase).toBe(true);
  blocked = false;
  next.change({ mode: 'chase' });
  expect(next.temporary).toBe(false);
  expect(new ViewStore(storage).current).toEqual({ mode: 'chase', fov: 71, hideMeter: true });
  expect(readView({ farChase: 'true', fov: 65 })).toEqual({ mode: null, fov: 65 });
});

it('retains all other view choices through motion reduction, quota denial and retry', () => {
  const before = { mode: 'cockpit', fov: 67, farChase: true, hideMeter: true };
  let raw = JSON.stringify(before);
  let blocked = true;
  const storage = () => ({
    getItem: () => raw,
    setItem: (_: string, value: string) => {
      if (blocked) throw Error('full');
      raw = value;
    },
  });
  const prefs = new ViewStore(storage);
  prefs.change({ reduceMotion: true });
  expect(prefs.temporary).toBe(true);
  expect(prefs.current.reduceMotion).toBe(true);
  expect(new ViewStore(storage).current).toEqual(before);
  blocked = false;
  prefs.change({ reduceMotion: true });
  expect(prefs.temporary).toBe(false);
  expect(new ViewStore(storage).current).toEqual({ ...before, reduceMotion: true });
  prefs.change({ reduceMotion: false });
  expect(new ViewStore(storage).current).toEqual(before);
  expect(readView({ ...before, reduceMotion: 'yes' })).toEqual(before);
});

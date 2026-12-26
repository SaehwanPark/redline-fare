import { parseLap, readLap, storedLap, writeLap } from './circuit-store';
import type { Lap } from './shared/circuit/timing';
import { encodeGhost, decodeGhost, type GhostLap } from './shared/circuit/ghost';

import { productId, storageKeys } from './shared/storage-keys';
import { loadReplay, storeReplay } from './replay-database';
import { putVerified } from './migrate-storage';

export async function loadGhost(key: string, time: number) {
  return loadReplay(key, (data) => decodeGhost(data, time));
}
export async function saveGhost(key: string, lap: GhostLap) {
  try {
    return await storeReplay(key, encodeGhost(lap), (data) => {
      if (!(data instanceof Uint8Array) || data.byteLength < 16) return 'damaged';
      const time = new DataView(data.buffer, data.byteOffset, data.byteLength).getFloat64(8, true);
      if (!decodeGhost(data, time)) return 'damaged';
      return time <= lap.time ? 'keep' : 'put';
    });
  } catch {
    return false;
  }
}

// New setups keep a second checked copy of the split and distance trace
// alongside the personal samples. The static AI never enters this store.
function backup(key: string, length: number, data: unknown) {
  if (!data || typeof data !== 'object' || !('record' in data)) return null;
  const lap = parseLap(key, length, data.record);
  if (!lap) return null;
  const ghost = 'ghost' in data ? decodeGhost(data.ghost, lap.time, key) : null;
  return { lap, ghost };
}
// A reload can interrupt indexedDB.open after the finishing tick. Keep only
// the outstanding mountain write in this tab. Never consume career quota.
function pendingCopy(key: string, length: number) {
  if (!key.startsWith(productId + ':mountain:')) return null;
  for (const name of storageKeys(key)) {
    try {
      const raw = sessionStorage.getItem(name);
      if (!raw) continue;
      const value = JSON.parse(raw);
      if (typeof value?.data !== 'string' || value.data.length > 700000) continue;
      const bytes = Uint8Array.from(value.data, (c: string) => c.charCodeAt(0));
      const saved = backup(key, length, { record: value.record, ghost: bytes });
      if (saved?.ghost) return { ...saved, name };
    } catch {
      // Keep malformed pending data in its original namespace.
    }
  }
  return null;
}
function stageCopy(key: string, length: number, record: Lap, bytes: Uint8Array | null) {
  if (!bytes || !key.startsWith(productId + ':mountain:')) return null;
  try {
    const old = sessionStorage.getItem(key);
    if (old !== null) {
      const pending = pendingCopy(key, length);
      if (!pending || pending.name !== key || pending.lap.time < record.time) return null;
    }
    let data = '';
    for (let i = 0; i < bytes.length; i += 8192)
      data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const value = JSON.stringify({ record, data });
    putVerified(sessionStorage, key, value);
    return value;
  } catch {
    return null;
  }
}
export async function loadBoundBest(key: string, length: number) {
  const local = readLap(key, length);
  // A good split trace can outlive its ghost. Check the other copies for
  // that exact drive without joining a different time or distance trace.
  let partial: ReturnType<typeof backup> = null;
  const recovered = await loadReplay(key, (data) => {
    const row = backup(key, length, data);
    if (!row || (local && local.time < row.lap.time)) return null;
    if (partial && JSON.stringify(partial.lap) !== JSON.stringify(row.lap)) return null;
    if (row.ghost) return row;
    partial = row;
    return null;
  });
  let saved: ReturnType<typeof backup> = recovered ?? partial;
  const pending = pendingCopy(key, length);
  if (
    pending &&
    (!local || pending.lap.time <= local.time) &&
    (!saved ||
      pending.lap.time < saved.lap.time ||
      (!saved.ghost && pending.lap.time === saved.lap.time))
  ) {
    saved = { lap: pending.lap, ghost: pending.ghost };
    await saveBoundBest(key, length, pending.lap, pending.ghost);
  }
  if (!saved || (local && local.time < saved.lap.time)) return { lap: local, ghost: null };
  if (!local || local.time > saved.lap.time) writeLap(key, length, saved.lap);
  return saved;
}
export async function saveBoundBest(key: string, length: number, lap: Lap, ghost: GhostLap | null) {
  if (ghost && ghost.time !== lap.time) return false;
  try {
    const copy = { record: storedLap(key, lap), ghost: ghost ? encodeGhost(ghost, key) : null };
    const staged = stageCopy(key, length, copy.record, copy.ghost);
    const written = await storeReplay(key, copy, (data) => {
      const prior = backup(key, length, data);
      if (!prior) return 'damaged';
      // Null is a legitimate split-only backup. Invalid bytes need a separate repair slot.
      const trace = data && typeof data === 'object' && 'ghost' in data ? data.ghost : null;
      if (!prior.ghost && (trace ?? null) !== null) return 'damaged';
      return prior.lap.time > lap.time || (prior.lap.time === lap.time && !prior.ghost && ghost)
        ? 'put'
        : 'keep';
    });
    if (!written) return false;
    if (staged && sessionStorage.getItem(key) === staged) sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

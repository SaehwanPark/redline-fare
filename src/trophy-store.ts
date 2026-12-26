import { fleet } from './shared/fleet';
import {
  readTrophy,
  trophy,
  trophyId,
  trophyRoutes,
  type Trophy,
  type TrophyPlace,
} from './shared/trophies';

type Port = Pick<Storage, 'getItem' | 'setItem'>;
type Lock = <T>(work: () => T) => Promise<T>;
export const trophyPrefix = 'redline-fare:trophies:v1:';
export interface Collection {
  readonly items: Trophy[];
  readonly damaged: number;
  readonly unavailable: boolean;
}

export type Receipt = 'first' | 'repeat' | 'duplicate' | 'failed';

// Detect accidental edits to an individual time or completion ID even when
// the summary and JSON shape still look plausible.
function checked(item: Trophy) {
  const data = JSON.stringify(item);
  let check = 2166136261;
  for (let i = 0; i < data.length; i++) check = Math.imul(check ^ data.charCodeAt(i), 16777619);
  return JSON.stringify({ ...item, check: check >>> 0 });
}
export function parseTrophySlot(raw: string, id: string) {
  try {
    const item = readTrophy(JSON.parse(raw));
    if (item && trophyId(item) === id && checked(item) === raw) return item;
  } catch {
    // A malformed slot must not hide the other 89 cars and routes.
  }
  return null;
}
function readSlot(storage: Port, place: TrophyPlace) {
  const id = trophyId(place),
    primary = trophyPrefix + id;
  const original = storage.getItem(primary);
  const item = original && parseTrophySlot(original, id);
  if (item) return { key: primary, item };
  // Never overwrite an unreadable original, even during file restoration.
  const key = primary + ':repair',
    repair = storage.getItem(key);
  if (repair === null) return { key: original === null ? primary : key, item: null };
  const recovered = parseTrophySlot(repair, id);
  return { key: recovered ? key : null, item: recovered };
}

function writeSlot(storage: Port, addition: Trophy): Receipt {
  const { key, item } = readSlot(storage, addition);
  if (!key) return 'failed';
  const combined = item ? trophy(item, [...item.finishes, ...addition.finishes]) : addition;
  if (combined.count === item?.count) return 'duplicate';
  const raw = checked(combined);
  storage.setItem(key, raw);
  if (storage.getItem(key) !== raw) return 'failed';
  return item ? 'repeat' : 'first';
}

// Only the browser adapter needs Web Locks. Each holder re-reads the latest
// slot before appending, including when another tab gained the same trophy.
export class TrophyStore {
  private readonly pending = new Map<Trophy, ((status: Receipt) => void) | undefined>();
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly storage: () => Port,
    private readonly lock: Lock,
  ) {}

  get unsaved() {
    return this.pending.size;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private changed() {
    for (const listener of this.listeners) listener();
  }

  read(): Collection {
    let damaged = 0;
    const items: Trophy[] = [];
    try {
      const storage = this.storage();
      for (const route of trophyRoutes)
        for (const car of fleet) {
          const { key, item } = readSlot(storage, { route, car });
          if (item) items.push(item);
          else if (key === null || key.endsWith(':repair')) damaged++;
        }
    } catch {
      return { items, damaged, unavailable: true };
    }
    return { items, damaged, unavailable: false };
  }

  async save(result: Trophy, notify?: (status: Receipt) => void): Promise<Receipt> {
    let receipt: Receipt;
    try {
      receipt = await this.lock(() => writeSlot(this.storage(), result));
    } catch {
      receipt = 'failed';
    }
    if (receipt === 'failed') this.pending.set(result, notify);
    else this.pending.delete(result);
    notify?.(receipt);
    this.changed();
    return receipt;
  }

  async retry() {
    for (const [result, notify] of [...this.pending]) await this.save(result, notify);
    return this.unsaved === 0;
  }

  // Merges are additive. A partially written file can be retried from the
  // beginning without replacing newer results or restoring city progress twice.
  async merge(items: readonly Trophy[]) {
    if (!items.length) return true;
    try {
      return await this.lock(() => {
        const storage = this.storage();
        for (const result of items) if (writeSlot(storage, result) === 'failed') return false;
        return true;
      });
    } catch {
      return false;
    } finally {
      this.changed();
    }
  }

  backup() {
    const current = this.read();

    const slots = new Map(current.items.map((item) => [trophyId(item), item]));
    for (const result of this.pending.keys()) {
      const id = trophyId(result);
      const item = slots.get(id);
      slots.set(id, item ? trophy(item, [...item.finishes, ...result.finishes]) : result);
    }
    return { ...current, items: [...slots.values()] };
  }
}

export const trophies = new TrophyStore(
  () => localStorage,
  (work) => navigator.locks.request(trophyPrefix, work),
);

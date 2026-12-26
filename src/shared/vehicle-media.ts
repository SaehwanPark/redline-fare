import cars from './car-models.json';
import pilot from './pilot-media.json';
import type { CarId } from './fleet';

export function mediaFor(id: CarId) {
  return id === 'fr_coupe' ? pilot : undefined;
}

export type VehicleMedia = typeof pilot;
type FileInfo = VehicleMedia[keyof VehicleMedia];
type VisualMedia = Pick<VehicleMedia, 'shell' | 'grain' | 'finish'>;
const models: Partial<Record<CarId, FileInfo>> = cars;

// Resolve the public identity before considering a donor's visual or audio
// resources. Only the neutral surface maps are shared across these cars.
export function modelFor(id: CarId): VisualMedia | undefined {
  const shell = models[id];
  return shell ? { shell, grain: pilot.grain, finish: pilot.finish } : mediaFor(id);
}

export async function readMedia(info: FileInfo, signal: AbortSignal) {
  const response = await fetch(new URL(info.path, document.baseURI), { signal, cache: 'no-cache' });
  if (!response.ok) throw Error('Unavailable vehicle file');
  const buffer = await response.arrayBuffer();
  signal.throwIfAborted();
  if (buffer.byteLength !== info.bytes) throw Error('Incomplete vehicle file');
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  const hash = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
  if (hash !== info.sha256) throw Error('Vehicle file mismatch');
  signal.throwIfAborted();
  return buffer;
}

export interface Attachment {
  attach(): void;
  dispose(): void;
}

// Ownership is per occupant of the scene, not per model. A → B → A must
// reject a late response to the first A even when its URL matches exactly.
export class MediaSlot<T extends Attachment> {
  current?: T;
  private pending?: AbortController;
  private closed = false;
  private prepare?: (signal: AbortSignal) => Promise<T>;
  private failed = false;

  constructor(private readonly attached?: () => void) {}

  clear() {
    this.pending?.abort();
    delete this.pending;
    this.current?.dispose();
    delete this.current;
    delete this.prepare;
    this.failed = false;
  }

  async replace(prepare: (signal: AbortSignal) => Promise<T>) {
    this.clear();
    if (this.closed) return;
    this.prepare = prepare;
    const controller = new AbortController();
    this.pending = controller;
    let value: T | undefined;
    try {
      value = await prepare(controller.signal);
      if (controller.signal.aborted) return;
      value.attach();
      this.attached?.();
      this.current = value;
      value = undefined;
      delete this.prepare;
    } catch {
      if (!controller.signal.aborted) {
        this.failed = true;
        controller.abort();
      }
    } finally {
      value?.dispose();
      if (this.pending === controller) delete this.pending;
    }
  }

  retry() {
    if (this.failed && this.prepare) void this.replace(this.prepare);
  }

  dispose() {
    this.closed = true;
    this.clear();
  }
}

// The probe holds weak references only. A live wrapper for a destroyed GPU
// device or closed audio context is different from an active allocation.
type Kind = 'device' | 'gl' | 'buffer' | 'texture' | 'audio' | 'sample' | 'oscillator';
type Counter = { created: number; disposed: number; collected: number; active: number };
export type Ledger = Record<Kind, Counter>;
interface Item {
  kind: Kind;
  ref: WeakRef<object>;
  owner: Item | undefined;
  released: boolean;
}
declare global {
  interface Window {
    resources: () => Ledger;
  }
}

export function watchResources(gpu: boolean) {
  const names: Kind[] = ['device', 'gl', 'buffer', 'texture', 'audio', 'sample', 'oscillator'];
  const totals = {} as Ledger;
  for (const kind of names) totals[kind] = { created: 0, disposed: 0, collected: 0, active: 0 };
  const index = new WeakMap<object, Item>();
  let pending: Item[] = [];
  const probe = {
    add(kind: Kind, o: object, owner?: Item) {
      const prior = index.get(o);
      if (prior) return prior;
      const item = { kind, ref: new WeakRef(o), owner, released: false };
      index.set(o, item);
      pending.push(item);
      totals[kind].created++;
      return item;
    },
    disposed(o: object) {
      const item = index.get(o);
      if (!item || item.released) return;
      item.released = true;
      totals[item.kind].disposed++;
    },
    hook(
      type: string,
      method: string,
      after: (ctx: object, value: object, args: object[]) => void,
    ) {
      const proto = Reflect.get(window, type)?.prototype;
      if (!proto || typeof proto[method] !== 'function')
        throw Error(type + '.' + method + ' unavailable');
      proto[method] = new Proxy(proto[method], {
        apply(fn, ctx, args) {
          const value = Reflect.apply(fn, ctx, args);
          after(ctx, value as object, args);
          return value;
        },
      });
    },
    read() {
      for (const kind of names) totals[kind].active = 0;
      pending = pending.filter((item) => {
        if (item.released) return false;
        const c = totals[item.kind];
        const object = item.ref.deref();
        if (!object) {
          c.collected++;
          return false;
        }
        // A detached canvas may still have a reachable wrapper after the
        // renderer requests WEBGL_lose_context. Never request loss here.
        if (
          item.kind === 'gl' &&
          object instanceof WebGL2RenderingContext &&
          object.isContextLost()
        ) {
          probe.disposed(object);
          return false;
        }
        // Device destruction, context loss and audio close release their
        // children. A wrapper can survive longer than a native resource.
        if (!item.owner?.released) c.active++;
        return true;
      });
      return totals;
    },
  };
  for (const [type, name] of [
    ['AudioBufferSourceNode', 'sample'],
    ['OscillatorNode', 'oscillator'],
  ] as const) {
    probe.hook(type, 'start', (o) => {
      const ctx = (o as AudioScheduledSourceNode).context;
      probe.add(name, o, probe.add('audio', ctx));
    });
  }
  probe.hook('AudioContext', 'close', (ctx, done) => {
    void (done as Promise<void>).then(() => probe.disposed(ctx));
  });
  for (const [kind, type] of [
    ['buffer', 'Buffer'],
    ['texture', 'Texture'],
  ] as const) {
    probe.hook(gpu ? 'GPUDevice' : 'WebGL2RenderingContext', 'create' + type, (ctx, resource) => {
      if (!resource) throw Error('Failed to allocate ' + kind);
      probe.add(kind, resource, probe.add(gpu ? 'device' : 'gl', ctx));
    });
    if (gpu) probe.hook('GPU' + type, 'destroy', (o) => probe.disposed(o));
    else
      probe.hook('WebGL2RenderingContext', 'delete' + type, (_ctx, _value, args) => {
        if (args[0]) probe.disposed(args[0]);
      });
  }
  if (gpu) probe.hook('GPUDevice', 'destroy', (o) => probe.disposed(o));
  window.resources = probe.read;
}

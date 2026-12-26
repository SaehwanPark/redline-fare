import { expect, it, vi } from 'vitest';
import { mediaFor, modelFor, MediaSlot, type Attachment } from '../src/shared/vehicle-media';
import { carId, fleet } from '../src/shared/fleet';
import { mountainPreset } from '../src/shared/mountain-cars';

function part() {
  return { attach: vi.fn(), dispose: vi.fn() };
}
it('selects the public vehicle, excluding donor chassis', () => {
  expect(fleet.filter((id) => mediaFor(carId(mountainPreset(id))))).toEqual(['fr_coupe']);
  expect(mountainPreset('r32').id).toBe('fr_coupe');
  expect(modelFor('nsx')?.shell.path).toBe('av/cars/nsx.glb');
  expect(modelFor('r32')?.shell.path).toBe('av/cars/r32.glb');
  for (const id of fleet) {
    const model = modelFor(carId(mountainPreset(id)));
    if (model && id !== 'fr_coupe') expect(model.shell.path).toBe('av/cars/' + id + '.glb');
  }
  expect(mountainPreset('nsx').id).toBe('fr_coupe');
});

it('aborts an old request and frees an uninterruptible decoder after re-entry', async () => {
  const slot = new MediaSlot<Attachment>();
  let release!: (result: Attachment) => void;
  let signal!: AbortSignal;
  const a = part(),
    b = part(),
    again = part();
  const pending = slot.replace((s) => {
    signal = s;
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  await slot.replace(async () => b);
  expect(signal.aborted).toBe(true);
  await slot.replace(async () => again);
  expect(b.dispose).toHaveBeenCalledTimes(1);
  release(a);
  await pending;
  expect(a.attach).not.toHaveBeenCalled();
  expect(a.dispose).toHaveBeenCalledTimes(1);
  expect(slot.current).toBe(again);
  slot.dispose();
  slot.dispose();
  expect(again.dispose).toHaveBeenCalledTimes(1);
});

it('cleans up a partial mount and retries only on an explicit reset', async () => {
  const slot = new MediaSlot<Attachment>();
  const broken = part(),
    ok = part();
  broken.attach.mockImplementation(() => {
    throw Error('incomplete');
  });
  const make = vi.fn().mockResolvedValueOnce(broken).mockResolvedValue(ok);
  await slot.replace(make);
  expect(broken.dispose).toHaveBeenCalledTimes(1);
  expect(slot.current).toBeUndefined();
  slot.retry();
  await Promise.resolve();
  expect(slot.current).toBe(ok);
  slot.retry();
  slot.dispose();
  await slot.replace(make);
  expect(make).toHaveBeenCalledTimes(2);
});

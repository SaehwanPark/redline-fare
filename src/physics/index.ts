import RAPIER from '@dimforge/rapier3d-compat';

let rapierInitPromise: Promise<void> | null = null;

/** Initializes single-threaded Rapier WASM once across both browser and Node.js runtimes. */
export function ensureRapierReady(): Promise<void> {
  if (rapierInitPromise === null) {
    rapierInitPromise = RAPIER.init();
  }
  return rapierInitPromise;
}

export * from './tire-model';
export * from './drivetrain';
export * from './suspension';
export * from './input-assist';
export * from './vehicle-rig';

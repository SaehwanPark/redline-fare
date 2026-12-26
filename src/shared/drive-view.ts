export const cameraViews = ['chase', 'hood', 'cockpit'] as const;
export type DriveView = (typeof cameraViews)[number];
export const cockpitFov = { min: 54, default: 64, max: 78 } as const;

export function nextView(view: DriveView): DriveView {
  return cameraViews[(cameraViews.indexOf(view) + 1) % cameraViews.length]!;
}

export function clampFov(degrees: number) {
  return Number.isFinite(degrees)
    ? Math.max(cockpitFov.min, Math.min(cockpitFov.max, Math.round(degrees)))
    : cockpitFov.default;
}
export interface ViewPreferences {
  // Until the driver picks a view, keep honoring the previous circuit camera.
  readonly mode: DriveView | null;
  readonly fov: number;
  readonly hideMeter?: boolean;
  readonly farChase?: boolean;
  readonly reduceMotion?: boolean;
}
export function readView(value: unknown): ViewPreferences {
  const data = value && typeof value === 'object' ? value : {};
  const mode = 'mode' in data ? data.mode : null;
  const fov = 'fov' in data ? data.fov : null;
  return {
    ...('reduceMotion' in data && data.reduceMotion === true ? { reduceMotion: true } : {}),
    ...('farChase' in data && data.farChase === true ? { farChase: true } : {}),
    ...('hideMeter' in data && data.hideMeter === true ? { hideMeter: true } : {}),
    mode: cameraViews.find((v) => v === mode) ?? null,
    fov: typeof fov === 'number' ? clampFov(fov) : cockpitFov.default,
  };
}

export type ViewCommand = 'cycle' | 'wider' | 'narrower' | 'reset' | 'meter';

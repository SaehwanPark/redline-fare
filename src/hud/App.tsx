import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESET_ORDER,
  VEHICLE_PRESETS,
  type DrivingMode,
  type VehicleId,
} from '../shared/presets';
import { SURFACES } from '../shared/surfaces';
import type { HudSnapshot, InputScheme } from '../shared/types';

export interface HudActions {
  onSelectPreset(id: VehicleId): void;
  onSelectMode(mode: DrivingMode): void;
  onSelectInputScheme(scheme: InputScheme): void;
  onReset(): void;
  onResume(): void;
  onTogglePause(): void;
  onToggleMute(): void;
  onTogglePerf(): void;
  onToggleTuning(): void;
}

const INPUT_LABELS: Readonly<Record<InputScheme, string>> = {
  keyboard: 'KB',
  mouse_steer: 'Mouse Steer',
  mouse_freelook: 'KB+Freelook',
  gamepad: 'Pad',
};

const INPUT_ORDER: readonly InputScheme[] = ['keyboard', 'mouse_steer', 'mouse_freelook'];

export function HudApp(props: {
  snapshot: Readonly<HudSnapshot>;
  showPerf: boolean;
  actions: HudActions;
}) {
  const { snapshot, showPerf, actions } = props;
  const surf = SURFACES[snapshot.surface];
  const rpmPct = Math.min(
    100,
    Math.max(0, (snapshot.engineRpm / Math.max(snapshot.maxRpm, 1)) * 100),
  );
  const redline = rpmPct > 84;
  const scrub = snapshot.maxGripUtilization >= 0.75 && snapshot.maxGripUtilization < 0.96;
  const skid = snapshot.maxGripUtilization >= 0.96;

  // Map inertial G-force dot to [-1, 1] inside the meter (braking moves up, left turn throws dot right)
  const gX = Math.max(-1, Math.min(1, -snapshot.latG / 1.4));
  const gY = Math.max(-1, Math.min(1, snapshot.longG / 1.4));
  const gearLabel = snapshot.gear === -1 ? 'R' : snapshot.gear === 0 ? 'N' : String(snapshot.gear);

  return (
    <div class="hud-layer">
      <div class="hud-top-row">
        <div class="hud-top-left">
          {showPerf ? (
            <section class="hud-card hud-perf" aria-label="Performance debug overlay">
              <div class="hud-perf-grid">
                <span>FPS</span>
                <strong>{snapshot.perf.fps}</strong>
                <span>Frame</span>
                <strong>{snapshot.perf.frameMs.toFixed(1)} ms</strong>
                <span>Phys</span>
                <strong>{snapshot.perf.physicsMs.toFixed(2)} ms</strong>
                <span>Calls</span>
                <strong>{snapshot.perf.drawCalls}</strong>
                <span>Tris</span>
                <strong>{snapshot.perf.triangles.toLocaleString()}</strong>
                <span>DRS</span>
                <strong>{Math.round(snapshot.perf.drsScale * 100)}%</strong>
                <span>API</span>
                <strong>{snapshot.perf.backendName}</strong>
                {snapshot.perf.jsHeapMb !== null ? (
                  <>
                    <span>Heap</span>
                    <strong>{snapshot.perf.jsHeapMb.toFixed(1)} MB</strong>
                  </>
                ) : null}
              </div>
            </section>
          ) : null}

          <div class="hud-card hud-hint">
            <span>WASD/Arrows Drive</span>
            <span>Space Handbrake</span>
            <span>Q/E Gear</span>
            <span>R Reset</span>
            <span>1-3 Mode</span>
            <span>T Tune</span>
          </div>
        </div>

        <div class="hud-top-right hud-interactive">
          <div class="hud-pill-group" role="group" aria-label="Drivetrain preset">
            {VEHICLE_PRESET_ORDER.map((id) => {
              const p = VEHICLE_PRESETS[id];
              const active = snapshot.presetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  class={`hud-pill ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  title={p.description}
                  onClick={() => actions.onSelectPreset(id)}
                >
                  {p.drivetrain.type}
                </button>
              );
            })}
          </div>

          <div class="hud-pill-group" role="group" aria-label="Driving mode">
            {DRIVING_MODE_ORDER.map((mode) => {
              const active = snapshot.drivingMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  class={`hud-pill ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => actions.onSelectMode(mode)}
                >
                  {mode}
                </button>
              );
            })}
          </div>

          <div class="hud-pill-group" role="group" aria-label="Input and tools">
            <button
              type="button"
              class="hud-pill"
              title="Switch control scheme (C)"
              onClick={() => {
                const idx = INPUT_ORDER.indexOf(snapshot.inputScheme);
                const next = INPUT_ORDER[(idx + 1) % INPUT_ORDER.length] ?? 'keyboard';
                actions.onSelectInputScheme(next);
              }}
            >
              {INPUT_LABELS[snapshot.inputScheme]}
            </button>
            <button
              type="button"
              class={`hud-pill ${showPerf ? 'is-active' : ''}`}
              aria-pressed={showPerf}
              onClick={actions.onTogglePerf}
            >
              Perf
            </button>
            <button type="button" class="hud-pill" onClick={actions.onToggleTuning}>
              Tune
            </button>
            <button
              type="button"
              class={`hud-pill ${snapshot.audioMuted ? 'is-warn' : ''}`}
              onClick={actions.onToggleMute}
            >
              {snapshot.audioMuted ? 'Muted' : 'Audio'}
            </button>
            <button type="button" class="hud-pill" onClick={actions.onReset}>
              Reset
            </button>
          </div>
        </div>
      </div>

      <div class="hud-bottom-row">
        <div class="hud-bottom-left">
          <div class="hud-card hud-surface-card" aria-live="polite">
            <span
              class="hud-surface-dot"
              style={{ backgroundColor: surf.badgeColorCss }}
              aria-hidden="true"
            />
            <div>
              <div class="hud-surface-name">{snapshot.surfaceLabel}</div>
              <div class="hud-surface-sub">
                Grip μ×{snapshot.surfaceGrip.toFixed(2)} · Hits {snapshot.collisions} · Cones{' '}
                {snapshot.destructiblesHit}
              </div>
            </div>
          </div>

          <div class="hud-card hud-gforce-card" aria-label="G-force meter">
            <div class="hud-g-ring">
              <div class="hud-g-cross-x" />
              <div class="hud-g-cross-y" />
              <div
                class="hud-g-dot"
                style={{
                  transform: `translate(${(gX * 22).toFixed(1)}px, ${(gY * 22).toFixed(1)}px)`,
                }}
              />
            </div>
            <div class="hud-g-readout">
              <div>
                <span>LAT</span> <strong>{snapshot.latG.toFixed(2)}G</strong>
              </div>
              <div>
                <span>LON</span> <strong>{snapshot.longG.toFixed(2)}G</strong>
              </div>
              <div>
                <span>SLP</span> <strong>{Math.abs(snapshot.slipAngleDeg).toFixed(1)}°</strong>
              </div>
            </div>
          </div>
        </div>

        <div class="hud-card hud-tacho">
          <div class="hud-status-row">
            <span class={`hud-badge ${snapshot.absActive ? 'is-amber' : ''}`}>ABS</span>
            <span class={`hud-badge ${snapshot.tcsActive ? 'is-amber' : ''}`}>TCS</span>
            <span class={`hud-badge ${snapshot.handbrakeActive ? 'is-red' : ''}`}>HB</span>
            <span class={`hud-badge ${scrub ? 'is-amber' : skid ? 'is-red' : ''}`}>
              {skid ? 'SKID' : scrub ? 'SCRUB' : 'GRIP'}
            </span>
          </div>
          <div class="hud-speed-row">
            <span class="hud-gear" aria-label={`Gear ${gearLabel}`}>
              {gearLabel}
            </span>
            <span class="hud-speed">{Math.round(snapshot.speedKmh)}</span>
            <span class="hud-unit">km/h</span>
          </div>
          <div class="hud-rpm-track" role="progressbar" aria-valuenow={Math.round(rpmPct)}>
            <div
              class={`hud-rpm-fill ${redline ? 'is-redline' : ''}`}
              style={{ width: `${rpmPct.toFixed(1)}%` }}
            />
          </div>
          <div class="hud-rpm-meta">
            <span>{snapshot.presetName}</span>
            <span>{Math.round(snapshot.engineRpm)} RPM</span>
          </div>
        </div>
      </div>

      {snapshot.paused ? (
        <div class="hud-modal-backdrop hud-interactive" role="dialog" aria-modal="true">
          <div class="hud-modal">
            <h2>{snapshot.pointerLockLost ? 'Pointer Lock Released' : 'Paused'}</h2>
            <p>
              {snapshot.pointerLockLost
                ? 'Click Resume to re-lock mouse steering, or switch back to keyboard controls.'
                : 'Simulation is paused. Resume to continue testing on the whitebox track.'}
            </p>
            <div class="hud-modal-actions">
              <button type="button" class="hud-btn-primary" onClick={actions.onResume}>
                Resume
              </button>
              {snapshot.inputScheme === 'mouse_steer' ? (
                <button
                  type="button"
                  class="hud-btn-secondary"
                  onClick={() => {
                    actions.onSelectInputScheme('keyboard');
                    actions.onResume();
                  }}
                >
                  Use Keyboard
                </button>
              ) : null}
              <button type="button" class="hud-btn-secondary" onClick={actions.onReset}>
                Reset Vehicle
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

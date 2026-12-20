import type { DistrictTag } from '../shared/road-graph';
import {
  DRIVING_MODE_ORDER,
  type DrivingMode,
  type DrivetrainType,
  type VehicleId,
} from '../shared/presets';
import type { SceneId } from '../shared/phase2-types';
import { SURFACES } from '../shared/surfaces';
import type { HudSnapshot, InputScheme } from '../shared/types';
import type { UpgradeSlot } from '../shared/upgrades';
import { DispatchSidePanel, DispatchTopBanner } from './DispatchHud';
import { TitleScreen } from './TitleScreen';
import { GarageModal } from './GarageModal';
import { HudDialog } from './HudDialog';
import { Minimap, type MinimapData } from './Minimap';

export interface HudActions {
  onStart(): void;
  onSelectPreset(id: VehicleId): void;
  onSelectDrivetrainQuick(dt: DrivetrainType): void;
  onBuyUpgrade(slot: UpgradeSlot): void;
  onToggleGarage(): void;
  onSelectMode(mode: DrivingMode): void;
  onSelectInputScheme(scheme: InputScheme): void;
  onSelectScene(scene: SceneId): void;
  onCycleTimeOfDay(): void;
  onToggleNav3d(): void;
  onAcceptOffer(): void;
  onDeclineOffer(): void;
  onRequestCall(): void;
  onReset(): void;
  onResume(): void;
  onTogglePause(): void;
  onToggleMute(): void;
  onTogglePerf(): void;
  onToggleTuning(): void;
}

const DISTRICT_LABELS: Readonly<Record<DistrictTag, string>> = {
  center_city: 'Center City',
  parkway: 'Parkway / Kelly',
  old_city: 'Old City / South',
  highway: 'I-676 / 30th St',
};

const DRIVETRAIN_ORDER: readonly DrivetrainType[] = ['FF', 'FR', 'AWD', 'RR'];

const INPUT_LABELS: Readonly<Record<InputScheme, string>> = {
  keyboard: 'KB',
  mouse_steer: 'Mouse Steer',
  mouse_freelook: 'KB+Freelook',
  gamepad: 'Pad',
};

const INPUT_ORDER: readonly InputScheme[] = ['keyboard', 'mouse_steer', 'mouse_freelook'];

export function HudApp(props: {
  snapshot: Readonly<HudSnapshot>;
  minimap: MinimapData | null;
  showPerf: boolean;
  showGarage: boolean;
  actions: HudActions;
}) {
  const { snapshot, minimap, showPerf, showGarage, actions } = props;
  const garage =
    showGarage && snapshot.phase2?.progression ? (
      <GarageModal
        wallet={snapshot.phase2.progression.wallet}
        ownedVehicleIds={snapshot.phase2.progression.ownedVehicleIds}
        activeVehicleId={snapshot.phase2.progression.activeVehicleId}
        upgradesByVehicle={snapshot.phase2.progression.upgradesByVehicle}
        freeVehicleMode={snapshot.phase2.sceneId === 'mini_city'}
        onSelectOrBuyVehicle={actions.onSelectPreset}
        onBuyUpgrade={actions.onBuyUpgrade}
        onClose={actions.onToggleGarage}
      />
    ) : null;
  if (snapshot.onTitle)
    return (
      <>
        <TitleScreen snapshot={snapshot} actions={actions} />
        {garage}
      </>
    );
  const inCity = snapshot.phase2 && snapshot.phase2.sceneId !== 'whitebox';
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
                {snapshot.phase2 ? (
                  <>
                    <span>Chunk</span>
                    <strong>
                      {snapshot.phase2.chunkLabel} ({snapshot.phase2.activeChunkCount}/
                      {snapshot.phase2.totalChunkCount})
                    </strong>
                    {snapshot.phase2.district ? (
                      <>
                        <span>Area</span>
                        <strong>{DISTRICT_LABELS[snapshot.phase2.district]}</strong>
                      </>
                    ) : null}
                    <span>Holes</span>
                    <strong>{snapshot.phase2.potholesHit}</strong>
                  </>
                ) : null}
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
            <span>WASD Drive</span>
            <span>Space HB</span>
            {inCity && (
              <>
                <span>F Call</span>
                <span>G Garage</span>
                <span>L Time</span>
                <span>N 3D Nav</span>
              </>
            )}
            <span>C Controls</span>
            <span>P Pause</span>
            <span>R Reset</span>
            <span>1-3 Mode</span>
          </div>
        </div>

        {snapshot.phase2 ? <DispatchTopBanner p2={snapshot.phase2} /> : null}

        <div class="hud-top-right-col">
          <div class="hud-top-right hud-interactive">
            {snapshot.phase2 ? (
              <div class="hud-pill-group" role="group" aria-label="World map">
                <button
                  type="button"
                  class={`hud-pill ${snapshot.phase2.sceneId === 'philly' ? 'is-active' : ''}`}
                  onClick={() => actions.onSelectScene('philly')}
                >
                  Philly
                </button>
                <button
                  type="button"
                  class={`hud-pill ${snapshot.phase2.sceneId === 'mini_city' ? 'is-active' : ''}`}
                  onClick={() => actions.onSelectScene('mini_city')}
                >
                  Mini
                </button>
                <button
                  type="button"
                  class={`hud-pill ${snapshot.phase2.sceneId === 'whitebox' ? 'is-active' : ''}`}
                  onClick={() => actions.onSelectScene('whitebox')}
                >
                  Track
                </button>
                {inCity && (
                  <>
                    <button
                      type="button"
                      class="hud-pill"
                      title="Advance time of day (L)"
                      onClick={actions.onCycleTimeOfDay}
                    >
                      {snapshot.phase2.clockLabel}
                    </button>
                    <button
                      type="button"
                      class={`hud-pill ${snapshot.phase2.nav3dEnabled ? 'is-active' : ''}`}
                      title="Toggle 3D floor guide chevrons (N)"
                      onClick={actions.onToggleNav3d}
                    >
                      Guide
                    </button>
                  </>
                )}
              </div>
            ) : null}
            <div class="hud-pill-group" role="group" aria-label="Drivetrain quick select">
              {DRIVETRAIN_ORDER.map((dt) => {
                const active = snapshot.drivetrain === dt;
                return (
                  <button
                    key={dt}
                    type="button"
                    class={`hud-pill ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    title={`Switch to best owned ${dt} chassis (or open Garage)`}
                    onClick={() => actions.onSelectDrivetrainQuick(dt)}
                  >
                    {dt}
                  </button>
                );
              })}
              {snapshot.phase2?.progression ? (
                <button
                  type="button"
                  class={`hud-pill ${showGarage ? 'is-active' : ''}`}
                  onClick={actions.onToggleGarage}
                >
                  Garage
                </button>
              ) : null}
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
              {import.meta.env.DEV && (
                <button type="button" class="hud-pill" onClick={actions.onToggleTuning}>
                  Tune
                </button>
              )}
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
          {inCity && snapshot.phase2 ? (
            <DispatchSidePanel
              p2={snapshot.phase2}
              actions={{
                onAcceptOffer: actions.onAcceptOffer,
                onDeclineOffer: actions.onDeclineOffer,
                onRequestCall: actions.onRequestCall,
              }}
            />
          ) : null}
        </div>
      </div>

      <div class="hud-bottom-row">
        <div class="hud-bottom-left">
          {minimap ? <Minimap data={minimap} /> : null}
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

      {garage}

      {snapshot.paused && !showGarage ? (
        <HudDialog titleId="pause-title" onDismiss={actions.onResume}>
          <div class="hud-modal">
            <h2 id="pause-title">
              {snapshot.pointerLockLost ? 'Pointer Lock Released' : 'Paused'}
            </h2>
            <p>
              {snapshot.pointerLockLost
                ? 'Click Resume to re-lock mouse steering, or switch back to keyboard controls.'
                : 'Resume to keep driving. Reset returns you to the starting point and ends your current trip.'}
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
            {snapshot.phase2?.sceneId === 'philly' ? (
              <small class="hud-map-credit">
                Map data ©{' '}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  OpenStreetMap contributors
                </a>{' '}
                · ODbL 1.0
              </small>
            ) : null}
          </div>
        </HudDialog>
      ) : null}
    </div>
  );
}

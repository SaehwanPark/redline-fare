import type { DrivingMode, DrivetrainType, VehicleId } from '../shared/presets';
import type { SceneId } from '../shared/phase2-types';
import type { HudSnapshot, InputScheme } from '../shared/types';
import type { UpgradeSlot } from '../shared/upgrades';
import { DispatchTopBanner, RideHint } from './DispatchHud';
import { Diagnostics } from './Diagnostics';
import { DrivingControls } from './DrivingControls';
import { TitleScreen } from './TitleScreen';
import { GarageModal } from './GarageModal';
import { HudDialog } from './HudDialog';
import { Minimap, type MinimapData } from './Minimap';
import { Icon } from './Icons';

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

  const p2 = snapshot.phase2;
  return (
    <div class="hud-layer">
      <div class="hud-top-row">
        <div class="hud-top-left">
          {p2 && <DispatchTopBanner p2={p2} />}
          {showPerf ? <Diagnostics snapshot={snapshot} /> : <RideHint snapshot={snapshot} />}
        </div>
        <DrivingControls snapshot={snapshot} showPerf={showPerf} actions={actions} />
      </div>
      <div class="hud-bottom-row">
        {minimap && p2 && (
          <div class="hud-card hud-map">
            <Minimap data={minimap} />
            <button
              type="button"
              class="hud-street hud-interactive"
              title="Advance time of day (L)"
              onClick={actions.onCycleTimeOfDay}
            >
              <span>
                {p2.nav.currentStreetName ||
                  (p2.sceneId === 'philly' ? 'Philadelphia' : 'Mini City')}
              </span>
              <Icon name="clock" />
              {p2.clockLabel}
            </button>
          </div>
        )}
        <Speedometer snapshot={snapshot} />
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

function Speedometer({ snapshot }: { snapshot: Readonly<HudSnapshot> }) {
  const rpmPct = Math.min(
    100,
    Math.max(0, (snapshot.engineRpm / Math.max(snapshot.maxRpm, 1)) * 100),
  );
  const redline = rpmPct > 84;
  const scrub = snapshot.maxGripUtilization >= 0.75 && snapshot.maxGripUtilization < 0.96;
  const skid = snapshot.maxGripUtilization >= 0.96;

  const gearLabel = snapshot.gear === -1 ? 'R' : snapshot.gear === 0 ? 'N' : String(snapshot.gear);

  return (
    <section class="hud-tacho" aria-label={`${snapshot.presetName} instruments`}>
      <div class="hud-status-row">
        {snapshot.absActive && <b>ABS</b>}
        {snapshot.tcsActive && <b>TCS</b>}
        {snapshot.handbrakeActive && <b class="is-red">Handbrake</b>}
        {skid ? <b class="is-red">Skid</b> : scrub && <b>Scrub</b>}
      </div>
      <div class="hud-speed-row">
        <span class="hud-speed">{Math.round(snapshot.speedKmh)}</span>
        <div class="hud-unit">
          <span class="hud-gear" aria-label={`Gear ${gearLabel}`}>
            {gearLabel}
          </span>
          km/h
        </div>
      </div>
      <div
        class="hud-rpm-track"
        role="progressbar"
        aria-label="Engine speed"
        aria-valuenow={Math.round(rpmPct)}
      >
        <div
          class={`hud-rpm-fill ${redline ? 'is-redline' : ''}`}
          style={{ width: `${rpmPct.toFixed(1)}%` }}
        />
      </div>
      <div class="hud-rpm-meta">
        <span>
          {snapshot.drivetrain} · {snapshot.drivingMode}
        </span>
        <span>{Math.round(snapshot.engineRpm)} RPM</span>
      </div>
    </section>
  );
}

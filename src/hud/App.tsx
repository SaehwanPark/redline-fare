import { isSkidding } from '../shared/tire-feedback';
import { useText } from './messages';
import type { DrivingMode, DrivetrainType, VehicleId } from '../shared/presets';
import type { ProgressionState } from '../shared/progression';
import type { SceneId, SaveIssue } from '../shared/phase2-types';
import type { DriverSettings } from '../shared/driver-settings';
import type { HudSnapshot } from '../shared/types';
import type { UpgradeSlot } from '../shared/upgrades';
import { DispatchTopBanner, RideHint } from './DispatchHud';
import { Diagnostics } from './Diagnostics';
import { DrivingControls } from './DrivingControls';
import { TitleScreen } from './TitleScreen';
import { GarageModal } from './GarageModal';
import { BackupMenu } from './BackupMenu';
import { CreditsMenu } from './CreditsMenu';
import { PauseMenu, SettingsMenu } from './Menus';
import { Minimap, type MinimapData } from './Minimap';
import { Icon } from './Icons';

export interface HudActions {
  onStart(): void;
  onPractice(): void;
  onOpenSettings(): void;
  onOpenBackup(): void;
  onOpenCredits(): void;
  onRestoreProgress(progress: ProgressionState): SaveIssue;
  onChangeSettings(changes: Partial<DriverSettings>): void;
  onClosePanel(): void;
  onSelectPreset(id: VehicleId): void;
  onSelectDrivetrainQuick(dt: DrivetrainType): void;
  onBuyUpgrade(slot: UpgradeSlot): void;
  onToggleGarage(): void;
  onSelectMode(mode: DrivingMode): void;
  onCycleInputScheme(): void;
  onSelectScene(scene: SceneId): void;
  onCycleTimeOfDay(): void;
  onToggleNav3d(): void;
  onAcceptOffer(): void;
  onDeclineOffer(): void;
  onRequestCall(): void;
  onReset(): void;
  onTogglePause(): void;
  onToggleMute(): void;
  onTogglePerf(): void;
  onToggleTuning(): void;
}

export function HudApp(props: {
  snapshot: Readonly<HudSnapshot>;
  minimap: MinimapData | null;
  showPerf: boolean;
  actions: HudActions;
}) {
  const t = useText();
  const { snapshot, minimap, showPerf, actions } = props;
  const modal = <ActiveMenu snapshot={snapshot} actions={actions} />;
  if (snapshot.onTitle)
    return (
      <>
        <TitleScreen snapshot={snapshot} actions={actions} />
        {modal}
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
              title={t('Advance time of day (L)')}
              onClick={actions.onCycleTimeOfDay}
            >
              <span>
                {p2.nav.currentStreetName ||
                  (p2.sceneId === 'philly' ? 'Philadelphia' : t('Mini City'))}
              </span>
              <Icon name="clock" />
              <time>{p2.clockLabel}</time>
            </button>
          </div>
        )}
        {snapshot.settings.scheme === 'mouse_steer' && !snapshot.panel && (
          <div class="hud-steering hud-card">
            <SteeringRow
              label={t('Mouse')}
              value={snapshot.mousePosition * 100}
              limit={100}
              unit="%"
            />
            <SteeringRow label={t('Wheels')} value={snapshot.frontWheelDeg} limit={40} unit="°" />
          </div>
        )}
        <Speedometer snapshot={snapshot} />
      </div>
      {modal}
    </div>
  );
}

function SteeringRow({
  label,
  value,
  limit,
  unit,
}: {
  label: string;
  value: number;
  limit: number;
  unit: string;
}) {
  const amount = Math.abs(value).toFixed(unit === '°' ? 1 : 0);
  return (
    <div>
      <span>{label}</span>
      <span class="steering-axis" aria-hidden="true">
        <i style={{ left: `${50 + (value / limit) * 50}%` }} />
      </span>
      <span>
        {Number(amount) === 0 ? '·' : value < 0 ? '←' : '→'} {amount}
        {unit}
      </span>
    </div>
  );
}

function ActiveMenu({
  snapshot,
  actions,
}: {
  snapshot: Readonly<HudSnapshot>;
  actions: HudActions;
}) {
  switch (snapshot.panel) {
    case 'settings':
      return <SettingsMenu snapshot={snapshot} actions={actions} />;
    case 'pause':
      return <PauseMenu snapshot={snapshot} actions={actions} />;
    case 'credits':
      return <CreditsMenu close={actions.onClosePanel} />;
    case 'backup':
      return (
        snapshot.backup && (
          <BackupMenu
            state={snapshot.backup}
            unreadable={snapshot.unreadableSave}
            issue={snapshot.phase2?.progression?.saveIssue ?? null}
            actions={actions}
          />
        )
      );
    case 'garage': {
      const p = snapshot.phase2?.progression;
      return (
        p && (
          <GarageModal
            wallet={p.wallet}
            ownedVehicleIds={p.ownedVehicleIds}
            activeVehicleId={p.activeVehicleId}
            upgradesByVehicle={p.upgradesByVehicle}
            freeVehicleMode={snapshot.phase2?.sceneId === 'mini_city'}
            onSelectOrBuyVehicle={actions.onSelectPreset}
            onBuyUpgrade={actions.onBuyUpgrade}
            onClose={actions.onToggleGarage}
          />
        )
      );
    }
    case null:
      return null;
  }
}

function Speedometer({ snapshot }: { snapshot: Readonly<HudSnapshot> }) {
  const t = useText();
  const rpmPct = Math.min(
    100,
    Math.max(0, (snapshot.engineRpm / Math.max(snapshot.maxRpm, 1)) * 100),
  );
  const redline = rpmPct > 84;
  const scrub = snapshot.tireCue === 'scrub';
  const skid = isSkidding(snapshot.tireCue);

  const gearLabel = snapshot.gear === -1 ? 'R' : snapshot.gear === 0 ? 'N' : String(snapshot.gear);
  const speed = Math.round(snapshot.speedKmh);

  return (
    <section class="hud-tacho" aria-label={`${snapshot.presetName} ${t('instruments')}`}>
      <div class="hud-status-row">
        {snapshot.absActive && <b>ABS</b>}
        {snapshot.tcsActive && <b>TCS</b>}
        {snapshot.handbrakeActive && <b class="is-red">{t('Handbrake')}</b>}
        {skid ? (
          <b class="is-red" data-skid={snapshot.tireCue}>
            {t(
              snapshot.tireCue === 'spin'
                ? 'Wheelspin'
                : snapshot.tireCue === 'lock'
                  ? 'Lockup'
                  : 'Skid',
            )}
          </b>
        ) : (
          scrub && <b>{t('Scrub')}</b>
        )}
      </div>
      <div
        class="hud-speed-row"
        role="img"
        aria-label={`${speed} km/h · ${t('Gear')} ${gearLabel}`}
      >
        <span class="hud-speed">{speed}</span>
        <div class="hud-unit">
          <span class="hud-gear">{gearLabel}</span>
          km/h
        </div>
      </div>
      <div
        class="hud-rpm-track"
        role="progressbar"
        aria-label={t('Engine speed')}
        aria-valuenow={Math.round(rpmPct)}
      >
        <div
          class={`hud-rpm-fill ${redline ? 'is-redline' : ''}`}
          style={{ width: `${rpmPct.toFixed(1)}%` }}
        />
      </div>
      <div class="hud-rpm-meta">
        <span>
          {snapshot.drivetrain} · {t(snapshot.drivingMode)}
        </span>
        <span>{Math.round(snapshot.engineRpm)} RPM</span>
      </div>
    </section>
  );
}

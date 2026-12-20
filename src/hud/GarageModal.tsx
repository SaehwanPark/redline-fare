import { useLayoutEffect, useRef } from 'preact/hooks';
import { VEHICLE_PRESET_ORDER, VEHICLE_PRESETS, type VehicleId } from '../shared/presets';
import { VEHICLE_ECONOMY_CATALOG } from '../shared/progression';
import { HudDialog } from './HudDialog';
import {
  UPGRADE_CATALOG,
  UPGRADE_SLOTS,
  type UpgradeLoadout,
  type UpgradeSlot,
} from '../shared/upgrades';

export interface GarageModalProps {
  readonly wallet: number;
  readonly ownedVehicleIds: readonly VehicleId[];
  readonly activeVehicleId: VehicleId;
  readonly upgradesByVehicle: Readonly<Record<VehicleId, UpgradeLoadout>>;
  readonly freeVehicleMode: boolean;
  onSelectOrBuyVehicle(id: VehicleId): void;
  onBuyUpgrade(slot: UpgradeSlot): void;
  onClose(): void;
}

const SLOT_LABELS: Readonly<Record<UpgradeSlot, string>> = {
  suspension: 'Suspension',
  turbo: 'Turbo / Engine',
  tires: 'Tire Compound',
  brakes: 'Brakes',
};

const TIER_CLASS_LABELS: Readonly<Record<string, string>> = {
  starter: 'Starter',
  vip_black: 'VIP Black',
  sport: 'Sport',
  endgame: 'Endgame',
};

export function GarageModal(props: GarageModalProps) {
  const fleet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = fleet.current;
    const selected = list?.querySelector<HTMLButtonElement>('.is-active');
    if (list && selected && list.scrollHeight > list.clientHeight) {
      selected.scrollIntoView({ block: 'nearest' });
    }
  }, [props.activeVehicleId]);
  const activeLoadout = props.upgradesByVehicle[props.activeVehicleId] ?? {
    suspension: 0,
    turbo: 0,
    tires: 0,
    brakes: 0,
  };
  const activePreset = VEHICLE_PRESETS[props.activeVehicleId];
  const activeEco = VEHICLE_ECONOMY_CATALOG[props.activeVehicleId];

  const activePerf = Math.min(
    100,
    activeEco.basePerfScore +
      activeLoadout.suspension * 6 +
      activeLoadout.turbo * 9 +
      activeLoadout.tires * 7 +
      activeLoadout.brakes * 5,
  );
  const activeComfort = Math.max(
    12,
    activeEco.baseComfortScore -
      (activeLoadout.suspension * 12 +
        activeLoadout.turbo * 6 +
        activeLoadout.tires * 5 +
        activeLoadout.brakes * 4),
  );

  return (
    <HudDialog titleId="garage-title" onDismiss={props.onClose}>
      <div class="hud-garage-modal">
        <div class="hud-garage-header">
          <div>
            <h2 id="garage-title">Garage & Tuning</h2>
            <p class="hud-garage-sub">
              Balance performance gains against passenger comfort &amp; wet trolley-rail grip.
            </p>
          </div>
          <div class="hud-garage-header-right">
            <span class="hud-garage-wallet">${props.wallet}</span>
            <button type="button" class="hud-btn-secondary" onClick={props.onClose}>
              Close (G)
            </button>
          </div>
        </div>

        <div class="hud-garage-grid">
          <section class="hud-garage-section" aria-label="Vehicles">
            <h3>
              Fleet ·{' '}
              {props.freeVehicleMode
                ? 'Free selection'
                : props.ownedVehicleIds.length + ' of ' + VEHICLE_PRESET_ORDER.length + ' owned'}
            </h3>
            <div class="hud-vehicle-list" ref={fleet}>
              {VEHICLE_PRESET_ORDER.map((id) => {
                const preset = VEHICLE_PRESETS[id];
                const eco = VEHICLE_ECONOMY_CATALOG[id];
                const owned = props.freeVehicleMode || props.ownedVehicleIds.includes(id);
                const active = props.activeVehicleId === id;
                const canBuy = !owned && props.wallet >= eco.price;
                return (
                  <button
                    key={id}
                    type="button"
                    class={`hud-vehicle-card ${active ? 'is-active' : ''} ${owned ? 'is-owned' : ''}`}
                    aria-pressed={active}
                    disabled={!owned && !canBuy}
                    onClick={() => props.onSelectOrBuyVehicle(id)}
                  >
                    <div class="hud-vehicle-top">
                      <span class="hud-tier-badge">{preset.drivetrain.type}</span>
                      <strong>{preset.name}</strong>
                      <span class="hud-vehicle-class">{TIER_CLASS_LABELS[eco.tierClass]}</span>
                    </div>
                    <div class="hud-vehicle-tagline">{eco.tagline}</div>
                    <div class="hud-vehicle-foot">
                      <span>
                        Fare ×{eco.farePrestigeMultiplier.toFixed(2)} · Perf {eco.basePerfScore} ·
                        Comf {eco.baseComfortScore}
                      </span>
                      <strong class={owned ? 'hud-owned-tag' : canBuy ? 'hud-buy-tag' : ''}>
                        {active
                          ? 'Active'
                          : owned
                            ? 'Drive'
                            : canBuy
                              ? `Buy $${eco.price}`
                              : `$${eco.price}`}
                      </strong>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section class="hud-garage-section" aria-label="Performance vs Comfort Tuning">
            <h3>Tuning · {activePreset.name}</h3>
            <div class="hud-meter-pair">
              <div>
                <span>Performance {activePerf}</span>
                <div class="hud-meter-bar">
                  <div class="hud-meter-fill is-perf" style={{ width: `${activePerf}%` }} />
                </div>
              </div>
              <div>
                <span>Comfort {activeComfort}</span>
                <div class="hud-meter-bar">
                  <div class="hud-meter-fill is-comfort" style={{ width: `${activeComfort}%` }} />
                </div>
              </div>
            </div>

            <div class="hud-upgrade-list">
              {UPGRADE_SLOTS.map((slot) => {
                const currentTier = activeLoadout[slot];
                const currentSpec = UPGRADE_CATALOG[slot][currentTier];
                const nextTier = currentTier === 0 ? 1 : currentTier === 1 ? 2 : null;
                const nextSpec = nextTier !== null ? UPGRADE_CATALOG[slot][nextTier] : null;
                const canAfford =
                  nextSpec !== null && (props.freeVehicleMode || props.wallet >= nextSpec.cost);
                return (
                  <div key={slot} class="hud-upgrade-card">
                    <div class="hud-upgrade-top">
                      <strong>{SLOT_LABELS[slot]}</strong>
                      <span class="hud-upgrade-pips">Tier {currentTier}/2</span>
                    </div>
                    <div class="hud-upgrade-cur">
                      <span>{currentSpec.label}</span> · <em>{currentSpec.comfortNote}</em>
                    </div>
                    {nextSpec ? (
                      <div class="hud-upgrade-next">
                        <div class="hud-upgrade-delta">
                          <strong>{nextSpec.label}</strong>
                          <span class="hud-perf-txt">▲ {nextSpec.perfNote}</span>
                          <span class="hud-comf-txt">▼ {nextSpec.comfortNote}</span>
                        </div>
                        <button
                          type="button"
                          class="hud-btn-primary hud-upgrade-btn"
                          aria-label={
                            props.freeVehicleMode
                              ? undefined
                              : `Fit ${nextSpec.label} for $${nextSpec.cost}`
                          }
                          disabled={!canAfford}
                          onClick={() => props.onBuyUpgrade(slot)}
                        >
                          {props.freeVehicleMode ? `Fit ${nextSpec.label}` : `$${nextSpec.cost}`}
                        </button>
                      </div>
                    ) : (
                      <div class="hud-upgrade-max">Maxed</div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </HudDialog>
  );
}

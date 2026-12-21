import { useText, fromCatalog } from './messages';
import {
  CURB_STOP_MAX_SPEED_KMH,
  type PassengerTier,
  type Phase2HudSnapshot,
} from '../shared/phase2-types';
import type { HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import { Icon } from './Icons';
import './dispatch.css';

const TIER_META = {
  standard_vip: { label: 'VIP', preference: 'Smooth ride' },
  late: { label: 'Rush', preference: 'Beat the clock' },
  thrill: { label: 'Thrill', preference: 'Build a combo' },
} as const;

// The internal Skid grade also includes hard stops with all four wheels rolling.
const STOP_LABEL = { Smooth: 'Smooth stop', Skid: 'Hard stop', Stylish: 'Stylish stop' } as const;

function Tier({ tier }: { tier: PassengerTier }) {
  const t = useText();
  return <span class={`hud-tier-badge is-${tier}`}>{t(TIER_META[tier].label)}</span>;
}

const TURNS = {
  straight: 'Go straight',
  left: 'Turn left',
  right: 'Turn right',
  uturn: 'U-turn',
  arrive: 'Arrive',
} as const;

export function DispatchTopBanner({ p2 }: { p2: Readonly<Phase2HudSnapshot> }) {
  const t = useText();
  const { nav, dispatch } = p2;
  if (!nav.hasRoute || p2.autoStopActive) return null;
  return (
    <section
      class={`hud-card hud-nav-banner ${nav.brakingHint ? 'is-braking' : ''}`}
      aria-label={t('Directions')}
    >
      <div class="hud-turn-arrow" role="img" aria-label={t(TURNS[nav.nextTurn])}>
        <Icon name={nav.nextTurn} />
      </div>
      <div class="hud-nav-meta">
        <strong>{Math.round(nav.nextTurnDistanceM)} m</strong>
        <span>
          {nav.nextTurn === 'arrive'
            ? dispatch.destination
            : nav.nextStreetName || t(TURNS[nav.nextTurn])}
        </span>
      </div>
      {nav.brakingHint && <b class="hud-brake">{t('Brake')}</b>}
      {(nav.rerouteFlash || nav.troubleAheadKind) && (
        <div class="hud-nav-status" role="status">
          {nav.rerouteFlash
            ? t('Rerouted')
            : nav.troubleAheadKind && t(`${nav.troubleAheadKind} ahead`)}
        </div>
      )}
    </section>
  );
}

export function RideHint({ snapshot }: { snapshot: Readonly<HudSnapshot> }) {
  const t = useText();
  const p2 = snapshot.phase2;
  if (!p2) return null;
  const { dispatch, nav } = p2;
  const mouse = snapshot.settings.scheme === 'mouse_steer';
  const stop = p2.autoStopActive;
  const approach = nav.hasRoute && nav.distanceRemainingM <= 55;
  const first = !dispatch.completedCalls && dispatch.phase === 'to_pickup';
  const stationary = Math.abs(snapshot.speedKmh) < 1;
  if (!stop && !approach && !(first && stationary)) return null;
  return (
    <div class="hud-card hud-ride-hint" role="status">
      {stop ? (
        <>
          <i class={p2.hazardLightsOn ? 'is-lit' : ''} aria-hidden="true">
            ▲
          </i>
          {p2.autoStopCanCancel ? (
            <>
              {p2.autoStopStyle && t(STOP_LABEL[p2.autoStopStyle])} <kbd>W</kbd> {t('Pull away')}
            </>
          ) : (
            t('Pulling in…')
          )}
        </>
      ) : approach ? (
        <>
          <kbd>S</kbd>{' '}
          {t('Enter the marked curb at ≤ {speed} km/h').replace(
            '{speed}',
            String(CURB_STOP_MAX_SPEED_KMH),
          )}
        </>
      ) : (
        <>
          <kbd>W</kbd> {t('Drive')}{' '}
          {mouse ? (
            t('· Mouse to steer')
          ) : (
            <>
              <kbd>A</kbd>
              <kbd>D</kbd> {t('Steer')}
            </>
          )}{' '}
          <kbd>S</kbd> {t('Brake')}
        </>
      )}
    </div>
  );
}

function Ride({ p2 }: { p2: Readonly<Phase2HudSnapshot> }) {
  const t = useText();
  const { dispatch: d, dialogue, nav } = p2;
  if (!d.activeTier) return null;
  const pickup = d.phase === 'to_pickup' || d.phase === 'pickup_stop';
  return (
    <section class="hud-card hud-ride-card" aria-label={pickup ? t('Pickup') : t('Dropoff')}>
      <div class="hud-call-header">
        <Tier tier={d.activeTier} />
        <b>{d.passengerName}</b>
        {!pickup && (
          <span class={d.etaRemainingSec < 15 ? 'hud-time is-urgent' : 'hud-time'}>
            <Icon name="clock" /> {Math.ceil(d.etaRemainingSec)}
            {t('s')}
          </span>
        )}
      </div>
      <div class={pickup ? 'hud-ride-stage' : 'hud-ride-stage is-dropoff'}>
        <span>
          {pickup ? t('Pick up') : t('Drop off')} · {Math.round(nav.distanceRemainingM)} m
        </span>
        <b>{d.destination}</b>
      </div>
      {!pickup && (
        <>
          <div class="hud-ride-metrics">
            <span>{t('Satisfaction')}</span>
            <meter
              min={0}
              max={100}
              low={40}
              high={70}
              optimum={100}
              value={d.satisfaction}
              aria-label={t('Rider satisfaction')}
            />
            <b>{d.satisfaction}%</b>
          </div>
          {(d.activeTier === 'thrill' || d.riskCombo > 0) && (
            <strong class="hud-combo-tag">
              {t('Combo')} {d.riskCombo} · {d.riskMultiplier}×
            </strong>
          )}
        </>
      )}
      {dialogue && <div class="hud-dialogue">“{fromCatalog(t, dialogue)}”</div>}
    </section>
  );
}

export function DispatchSidePanel({
  p2,
  actions,
}: {
  p2: Readonly<Phase2HudSnapshot>;
  actions: HudActions;
}) {
  const t = useText();
  const { dispatch } = p2;
  const { offer, lastSettlement: settlement } = dispatch;
  if (dispatch.phase === 'offered' && offer)
    return (
      <section class="hud-card hud-call-card hud-interactive" aria-label={t('Ride request')}>
        <div class="hud-call-header">
          <strong>${Math.round(offer.baseFare * offer.surgeMultiplier)}</strong>
          <Tier tier={offer.tier} />
          <span class={offer.offerExpiresInSec < 6 ? 'hud-time is-urgent' : 'hud-time'}>
            <Icon name="clock" />
            {Math.ceil(offer.offerExpiresInSec)}
            {t('s')}
          </span>
        </div>
        <div class="hud-rider">
          {offer.passengerName} · {t(TIER_META[offer.tier].preference)}
        </div>
        <div class="hud-call-route">
          <div role="group" aria-label={t('Pickup')}>
            {offer.pickupName}
          </div>
          <div role="group" aria-label={t('Dropoff')}>
            {offer.dropoffName}
          </div>
        </div>
        <div class="hud-route-length">
          {offer.routeDistanceM} {t('m · ETA')} {offer.estimatedEtaSec}
          {t('s')}
        </div>
        <div class="hud-call-actions">
          <button
            type="button"
            class="hud-btn-primary"
            aria-label={t('Accept (F)')}
            aria-keyshortcuts="F"
            onClick={actions.onAcceptOffer}
          >
            {t('Accept')} <kbd>F</kbd>
          </button>
          <button type="button" class="hud-btn-secondary" onClick={actions.onDeclineOffer}>
            {t('Skip')}
          </button>
        </div>
      </section>
    );
  if (dispatch.phase === 'settled' && settlement)
    return (
      <section class="hud-card hud-settlement-card hud-interactive" aria-label={t('Ride complete')}>
        <div class="hud-call-header" role="status">
          <strong>+${settlement.totalPayout}</strong>
          <b>{t(STOP_LABEL[settlement.dropoffStyle])}</b>
          <b class="hud-stars">★ {settlement.stars.toFixed(1)}</b>
        </div>
        <div class="hud-settlement-breakdown">
          <span>
            {t('Base $')}
            {settlement.baseFare}
          </span>
          {(settlement.vehiclePrestigeBonus ?? 0) > 0 && (
            <span>
              {t('Car +$')}
              {settlement.vehiclePrestigeBonus}
            </span>
          )}
          {settlement.tipBonus > 0 && (
            <span>
              {t('Tip +$')}
              {settlement.tipBonus}
            </span>
          )}
          {settlement.timeBonus > 0 && (
            <span>
              {t('Time +$')}
              {settlement.timeBonus}
            </span>
          )}
          {settlement.thrillBonus > 0 && (
            <span>
              {t('Thrill +$')}
              {settlement.thrillBonus}
            </span>
          )}
          {settlement.detourBonus > 0 && (
            <span>
              {t('Detour +$')}
              {settlement.detourBonus}
            </span>
          )}
          {settlement.nearMissBonus > 0 && (
            <span>
              {t('Pass +$')}
              {settlement.nearMissBonus}
            </span>
          )}
          {settlement.repairDeduction > 0 && (
            <span class="hud-deduct">
              {t('Repair -$')}
              {settlement.repairDeduction}
            </span>
          )}
          {settlement.minimumFareTopUp > 0 && (
            <span>
              {t('Min fare +$')}
              {settlement.minimumFareTopUp}
            </span>
          )}
        </div>
        <div class="hud-dialogue">“{fromCatalog(t, settlement.dialogue)}”</div>
        <button type="button" class="hud-btn-secondary" onClick={actions.onRequestCall}>
          {t('Next rider')} <kbd>F</kbd>
        </button>
      </section>
    );
  if (dispatch.phase === 'idle')
    return (
      <button type="button" class="hud-btn-primary hud-interactive" onClick={actions.onRequestCall}>
        {t('Take next ride')} <kbd>F</kbd>
      </button>
    );
  return <Ride p2={p2} />;
}

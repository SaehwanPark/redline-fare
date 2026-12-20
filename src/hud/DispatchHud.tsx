import type { PassengerTier, Phase2HudSnapshot, TurnManeuver } from '../shared/phase2-types';

export interface DispatchHudActions {
  onAcceptOffer(): void;
  onDeclineOffer(): void;
  onRequestCall(): void;
}

const TIER_META: Readonly<Record<PassengerTier, { label: string; badgeClass: string }>> = {
  standard_vip: { label: 'VIP', badgeClass: 'is-vip' },
  late: { label: 'RUSH', badgeClass: 'is-rush' },
  thrill: { label: 'THRILL', badgeClass: 'is-thrill' },
};

function TurnArrow(props: { maneuver: TurnManeuver }) {
  switch (props.maneuver) {
    case 'left':
      return (
        <span class="hud-turn-arrow" aria-label="Turn left">
          ↰
        </span>
      );
    case 'right':
      return (
        <span class="hud-turn-arrow" aria-label="Turn right">
          ↱
        </span>
      );
    case 'uturn':
      return (
        <span class="hud-turn-arrow" aria-label="U-turn">
          ↶
        </span>
      );
    case 'arrive':
      return (
        <span class="hud-turn-arrow" aria-label="Arrive">
          ◎
        </span>
      );
    default:
      return (
        <span class="hud-turn-arrow" aria-label="Go straight">
          ↑
        </span>
      );
  }
}

export function DispatchTopBanner(props: { p2: Readonly<Phase2HudSnapshot> }) {
  const { nav, hazardLightsOn, autoStopActive, autoStopPhase, autoStopStyle, autoStopCanCancel } =
    props.p2;

  if (!nav.hasRoute && !autoStopActive) return null;

  return (
    <div class="hud-center-stack" aria-live="polite">
      {nav.hasRoute ? (
        <div class={`hud-card hud-nav-banner ${nav.brakingHint ? 'is-braking' : ''}`}>
          <TurnArrow maneuver={nav.nextTurn} />
          <div class="hud-nav-meta">
            <div class="hud-nav-dist">
              <strong>{Math.round(nav.nextTurnDistanceM)}m</strong>
              <span>{nav.nextStreetName}</span>
            </div>
            <div class="hud-nav-sub">
              Total {Math.round(nav.distanceRemainingM)}m
              {nav.brakingHint ? <em class="hud-inline-alert"> · BRAKE</em> : null}
              {nav.rerouteFlash ? <em class="hud-inline-info"> · REROUTED</em> : null}
              {nav.troubleAheadKind ? (
                <em class="hud-inline-alert"> · {nav.troubleAheadKind.toUpperCase()} AHEAD</em>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {autoStopActive ? (
        <div class="hud-card hud-stop-pill">
          <span class={`hud-hazard-icon ${hazardLightsOn ? 'is-blink' : ''}`} aria-hidden="true">
            ▲
          </span>
          <span>
            {autoStopPhase === 'aligning' ? 'Aligning to curb...' : 'Curb Stop'}{' '}
            {autoStopStyle ? <strong>[{autoStopStyle}]</strong> : null}
            {autoStopCanCancel ? ' · Press W to launch' : ''}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function DispatchSidePanel(props: {
  p2: Readonly<Phase2HudSnapshot>;
  actions: DispatchHudActions;
}) {
  const { dispatch, dialogue } = props.p2;
  const saveIssue = props.p2.progression?.saveIssue;
  const offer = dispatch.offer;
  const settlement = dispatch.lastSettlement;

  return (
    <div class="hud-dispatch-stack">
      <div class="hud-card hud-wallet-bar">
        <span>
          <strong>${dispatch.wallet}</strong>
        </span>
        <span>
          {dispatch.completedCalls} {dispatch.completedCalls === 1 ? 'trip' : 'trips'}
        </span>
        <span>★ {dispatch.avgStars ? dispatch.avgStars.toFixed(1) : '—'}</span>
        {saveIssue && (
          <span class="hud-save-warning" role="status">
            {saveIssue === 'changed'
              ? 'Not saving · Reload for latest save'
              : 'Not saving · Check browser storage'}
          </span>
        )}
      </div>

      {dispatch.phase === 'offered' && offer ? (
        <div class="hud-card hud-call-card hud-interactive">
          <div class="hud-call-header">
            <span class={`hud-tier-badge ${TIER_META[offer.tier].badgeClass}`}>
              {TIER_META[offer.tier].label}
            </span>
            <strong>${Math.round(offer.baseFare * offer.surgeMultiplier)}</strong>
            <span class="hud-call-exp">{Math.ceil(offer.offerExpiresInSec)}s</span>
          </div>
          <div class="hud-call-route">
            <div>
              <span>P</span> {offer.pickupName}
            </div>
            <div>
              <span>D</span> {offer.dropoffName}
            </div>
          </div>
          <div class="hud-call-meta">
            {offer.passengerName} · {offer.routeDistanceM}m · ETA {offer.estimatedEtaSec}s
          </div>
          <div class="hud-call-actions">
            <button type="button" class="hud-btn-primary" onClick={props.actions.onAcceptOffer}>
              Accept (F)
            </button>
            <button type="button" class="hud-btn-secondary" onClick={props.actions.onDeclineOffer}>
              Skip
            </button>
          </div>
        </div>
      ) : null}

      {(dispatch.phase === 'to_pickup' ||
        dispatch.phase === 'pickup_stop' ||
        dispatch.phase === 'to_dropoff' ||
        dispatch.phase === 'dropoff_stop') &&
      dispatch.activeTier ? (
        <div class="hud-card hud-ride-card">
          <div class="hud-call-header">
            <span class={`hud-tier-badge ${TIER_META[dispatch.activeTier].badgeClass}`}>
              {TIER_META[dispatch.activeTier].label}
            </span>
            <span>
              {dispatch.phase === 'to_pickup' || dispatch.phase === 'pickup_stop'
                ? 'Pickup'
                : 'Dropoff'}
            </span>
            {dispatch.phase === 'to_dropoff' || dispatch.phase === 'dropoff_stop' ? (
              <strong>{Math.ceil(dispatch.etaRemainingSec)}s</strong>
            ) : null}
          </div>
          <div class="hud-ride-metrics">
            <span>Sat {dispatch.satisfaction}%</span>
            {dispatch.activeTier === 'thrill' || dispatch.riskCombo > 0 ? (
              <strong class="hud-combo-tag">
                Combo {dispatch.riskCombo} · {dispatch.riskMultiplier}×
              </strong>
            ) : null}
          </div>
          {dialogue ? <div class="hud-dialogue">“{dialogue}”</div> : null}
        </div>
      ) : null}

      {dispatch.phase === 'settled' && settlement ? (
        <div class="hud-card hud-settlement-card">
          <div class="hud-call-header">
            <span class={`hud-tier-badge ${TIER_META[settlement.tier].badgeClass}`}>
              {settlement.dropoffStyle}
            </span>
            <strong>+${settlement.totalPayout}</strong>
            <span>★ {settlement.stars.toFixed(1)}</span>
          </div>
          <div class="hud-settlement-breakdown">
            <span>Base ${settlement.baseFare}</span>
            {(settlement.vehiclePrestigeBonus ?? 0) > 0 ? (
              <span>Car +${settlement.vehiclePrestigeBonus}</span>
            ) : null}
            {settlement.tipBonus > 0 ? <span>Tip +${settlement.tipBonus}</span> : null}
            {settlement.timeBonus > 0 ? <span>Time +${settlement.timeBonus}</span> : null}
            {settlement.thrillBonus > 0 ? <span>Thrill +${settlement.thrillBonus}</span> : null}
            {settlement.detourBonus > 0 ? <span>Detour +${settlement.detourBonus}</span> : null}
            {settlement.nearMissBonus > 0 ? <span>Pass +${settlement.nearMissBonus}</span> : null}
            {settlement.repairDeduction > 0 ? (
              <span class="hud-deduct">Repair -${settlement.repairDeduction}</span>
            ) : null}
            {settlement.minimumFareTopUp > 0 ? (
              <span>Min fare +${settlement.minimumFareTopUp}</span>
            ) : null}
          </div>
          <div class="hud-dialogue">“{settlement.dialogue}”</div>
        </div>
      ) : null}

      {dispatch.phase === 'idle' ? (
        <div class="hud-interactive">
          <button type="button" class="hud-pill hud-card" onClick={props.actions.onRequestCall}>
            Request Call (F)
          </button>
        </div>
      ) : null}
    </div>
  );
}

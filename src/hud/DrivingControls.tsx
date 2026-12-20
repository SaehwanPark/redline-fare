import { useText, type Message } from './messages';
import { useState } from 'preact/hooks';
import { DRIVING_MODE_ORDER, type DrivetrainType } from '../shared/presets';
import type { InputScheme, HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import { DispatchSidePanel } from './DispatchHud';
import { Icon } from './Icons';

const DRIVETRAIN_ORDER: readonly DrivetrainType[] = ['FF', 'FR', 'AWD', 'RR'];

const INPUT_LABELS: Readonly<Record<InputScheme, Message>> = {
  keyboard: 'KB',
  mouse_steer: 'Mouse Steer',
  mouse_freelook: 'KB+Freelook',
  gamepad: 'Pad',
};

export function DrivingControls({
  snapshot,
  showPerf,
  actions,
}: {
  snapshot: Readonly<HudSnapshot>;
  showPerf: boolean;
  actions: HudActions;
}) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const p2 = snapshot.phase2;
  const inCity = p2 && p2.sceneId !== 'whitebox';
  const issue = p2?.progression?.saveIssue;
  return (
    <aside class="hud-top-right">
      <div class="hud-tools hud-card hud-interactive">
        {inCity && (
          <div class="hud-wallet-bar">
            <strong>
              <Icon name="wallet" />${p2.dispatch.wallet}
            </strong>
            <span>
              {p2.dispatch.completedCalls}{' '}
              {p2.dispatch.completedCalls === 1 ? t('trip') : t('trips')}
            </span>
            <span class="hud-stars">
              ★ {p2.dispatch.avgStars ? p2.dispatch.avgStars.toFixed(1) : '—'}
            </span>
          </div>
        )}
        {p2?.progression && (
          <button
            type="button"
            onClick={actions.onToggleGarage}
            aria-label={t('Garage')}
            title={t('Garage (G)')}
          >
            <Icon name="garage" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={t('Quick controls')}
          title={t('Quick controls')}
        >
          <Icon name={open ? 'close' : 'controls'} />
        </button>
        <button
          type="button"
          onClick={actions.onToggleMute}
          aria-label={snapshot.settings.muted ? t('Unmute') : t('Mute')}
          title={snapshot.settings.muted ? t('Unmute (M)') : t('Mute (M)')}
        >
          <Icon name={snapshot.settings.muted ? 'muted' : 'audio'} />
        </button>
        <button
          type="button"
          onClick={actions.onTogglePause}
          aria-label={t('Pause')}
          title={t('Pause (P)')}
        >
          <Icon name="pause" />
        </button>
      </div>
      {issue && (
        <div class="hud-card hud-save-warning" role="status">
          {issue === 'changed'
            ? t('Not saving · Reload for latest save')
            : t('Not saving · Check browser storage')}
        </div>
      )}
      {open ? (
        <div class="hud-quick hud-card hud-interactive">
          {snapshot.phase2 ? (
            <div class="hud-pill-group" role="group" aria-label={t('World map')}>
              <button
                type="button"
                class={`hud-pill ${snapshot.phase2.sceneId === 'philly' ? 'is-active' : ''}`}
                onClick={() => actions.onSelectScene('philly')}
              >
                {t('Philly')}
              </button>
              <button
                type="button"
                class={`hud-pill ${snapshot.phase2.sceneId === 'mini_city' ? 'is-active' : ''}`}
                onClick={() => actions.onSelectScene('mini_city')}
              >
                {t('Mini')}
              </button>
              <button
                type="button"
                class={`hud-pill ${snapshot.phase2.sceneId === 'whitebox' ? 'is-active' : ''}`}
                onClick={() => actions.onSelectScene('whitebox')}
              >
                {t('Track')}
              </button>
              {inCity && (
                <>
                  <button
                    type="button"
                    class={`hud-pill ${snapshot.phase2.nav3dEnabled ? 'is-active' : ''}`}
                    title={t('Toggle 3D floor guide chevrons (N)')}
                    onClick={actions.onToggleNav3d}
                  >
                    {t('Guide')}
                  </button>
                </>
              )}
            </div>
          ) : null}
          <div class="hud-pill-group" role="group" aria-label={t('Drivetrain quick select')}>
            {DRIVETRAIN_ORDER.map((dt) => {
              const active = snapshot.drivetrain === dt;
              return (
                <button
                  key={dt}
                  type="button"
                  class={`hud-pill ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  title={t('Switch to best owned {type} chassis (or open Garage)').replace(
                    '{type}',
                    dt,
                  )}
                  onClick={() => actions.onSelectDrivetrainQuick(dt)}
                >
                  {dt}
                </button>
              );
            })}
          </div>

          <div class="hud-pill-group" role="group" aria-label={t('Driving mode')}>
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
                  {t(mode)}
                </button>
              );
            })}
          </div>

          <div class="hud-pill-group" role="group" aria-label={t('Input and tools')}>
            <button
              type="button"
              class="hud-pill"
              title={t('Switch control scheme (C)')}
              onClick={actions.onCycleInputScheme}
            >
              {t(INPUT_LABELS[snapshot.settings.scheme])}
            </button>
            <button
              type="button"
              class={`hud-pill ${showPerf ? 'is-active' : ''}`}
              aria-pressed={showPerf}
              onClick={actions.onTogglePerf}
            >
              {t('Perf')}
            </button>
            {import.meta.env.DEV && (
              <button type="button" class="hud-pill" onClick={actions.onToggleTuning}>
                {t('Tune')}
              </button>
            )}
            <button
              type="button"
              class="hud-pill"
              title={t('Respawn at the start and end this ride (R)')}
              onClick={actions.onReset}
            >
              {t('Reset')}
            </button>
          </div>

          <div class="hud-hint">
            <span>{t('WASD Drive')}</span>
            <span>{t('Space Handbrake')}</span>
            <span>{t('Q / E Shift')}</span>
            {inCity && (
              <>
                <span>{t('F Call')}</span>
                <span>{t('G Garage')}</span>
                <span>{t('L Time')}</span>
                <span>{t('N Guide')}</span>
              </>
            )}
            <span>{t('C Controls')}</span>
            <span>{t('P Pause')}</span>
            <span>{t('R Reset')}</span>
            <span>{t('1–3 Mode')}</span>
          </div>
        </div>
      ) : (
        inCity && <DispatchSidePanel p2={p2} actions={actions} />
      )}
    </aside>
  );
}

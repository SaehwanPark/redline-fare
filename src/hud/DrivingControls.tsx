import { useState } from 'preact/hooks';
import { DRIVING_MODE_ORDER, type DrivetrainType } from '../shared/presets';
import type { InputScheme, HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import { DispatchSidePanel } from './DispatchHud';
import { Icon } from './Icons';

const DRIVETRAIN_ORDER: readonly DrivetrainType[] = ['FF', 'FR', 'AWD', 'RR'];

const INPUT_LABELS: Readonly<Record<InputScheme, string>> = {
  keyboard: 'KB',
  mouse_steer: 'Mouse Steer',
  mouse_freelook: 'KB+Freelook',
  gamepad: 'Pad',
};

const INPUT_ORDER: readonly InputScheme[] = ['keyboard', 'mouse_steer', 'mouse_freelook'];

export function DrivingControls({
  snapshot,
  showPerf,
  actions,
}: {
  snapshot: Readonly<HudSnapshot>;
  showPerf: boolean;
  actions: HudActions;
}) {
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
              {p2.dispatch.completedCalls} {p2.dispatch.completedCalls === 1 ? 'trip' : 'trips'}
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
            aria-label="Garage"
            title="Garage (G)"
          >
            <Icon name="garage" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label="Quick controls"
          title="Quick controls"
        >
          <Icon name={open ? 'close' : 'controls'} />
        </button>
        <button
          type="button"
          onClick={actions.onToggleMute}
          aria-label={snapshot.audioMuted ? 'Unmute' : 'Mute'}
          title={snapshot.audioMuted ? 'Unmute (M)' : 'Mute (M)'}
        >
          <Icon name={snapshot.audioMuted ? 'muted' : 'audio'} />
        </button>
        <button type="button" onClick={actions.onTogglePause} aria-label="Pause" title="Pause (P)">
          <Icon name="pause" />
        </button>
      </div>
      {issue && (
        <div class="hud-card hud-save-warning" role="status">
          {issue === 'changed'
            ? 'Not saving · Reload for latest save'
            : 'Not saving · Check browser storage'}
        </div>
      )}
      {open ? (
        <div class="hud-quick hud-card hud-interactive">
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
            <button type="button" class="hud-pill" onClick={actions.onReset}>
              Reset
            </button>
          </div>

          <div class="hud-hint">
            <span>WASD Drive</span>
            <span>Space Handbrake</span>
            <span>Q / E Shift</span>
            {inCity && (
              <>
                <span>F Call</span>
                <span>G Garage</span>
                <span>L Time</span>
                <span>N Guide</span>
              </>
            )}
            <span>C Controls</span>
            <span>P Pause</span>
            <span>R Reset</span>
            <span>1–3 Mode</span>
          </div>
        </div>
      ) : (
        inCity && <DispatchSidePanel p2={p2} actions={actions} />
      )}
    </aside>
  );
}

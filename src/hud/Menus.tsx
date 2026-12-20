import { useState } from 'preact/hooks';
import type { AudioMix } from '../shared/audio-mix';
import {
  CONTROL_SCHEMES,
  DEFAULT_SETTINGS,
  type ControlScheme,
  type DriverSettings,
  type GraphicsPreset,
} from '../shared/driver-settings';
import type { HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import { HudDialog } from './HudDialog';
import { Icon } from './Icons';
import './menus.css';

interface MenuProps {
  readonly snapshot: Readonly<HudSnapshot>;
  readonly actions: HudActions;
}

export function PauseMenu({ snapshot, actions }: MenuProps) {
  const { onClosePanel: resume } = actions;
  const mouse = snapshot.settings.scheme === 'mouse_steer';
  return (
    <HudDialog titleId="pause-title" onDismiss={resume}>
      <section class="menu-card pause-menu">
        <h2 id="pause-title">
          {snapshot.pointerLockLost && mouse ? 'Pointer Lock Released' : 'Paused'}
        </h2>
        <p>
          {mouse
            ? 'Resume to lock the pointer. If your browser blocks it, drag on the road to steer.'
            : snapshot.presetName + ' · ' + snapshot.drivingMode}
        </p>
        <div class="pause-actions">
          <button
            type="button"
            class="hud-btn-primary"
            onClick={resume}
            aria-keyshortcuts="P"
            aria-label="Resume"
          >
            Resume <kbd aria-hidden="true">P</kbd>
          </button>
          {mouse && (
            <button
              type="button"
              class="hud-btn-secondary"
              onClick={() => {
                actions.onChangeSettings({ scheme: 'keyboard' });
                resume();
              }}
            >
              Use Keyboard
            </button>
          )}
          <button type="button" class="hud-btn-secondary" onClick={actions.onOpenSettings}>
            Settings <Icon name="controls" />
          </button>
          {snapshot.phase2?.progression && (
            <button type="button" class="hud-btn-secondary" onClick={actions.onToggleGarage}>
              Garage <kbd aria-hidden="true">G</kbd>
            </button>
          )}
          <button
            type="button"
            class="hud-btn-secondary"
            onClick={actions.onReset}
            aria-describedby="respawn-description"
          >
            Respawn <kbd aria-hidden="true">R</kbd>
          </button>
        </div>
        <p id="respawn-description">
          Respawn returns you to the start
          {snapshot.phase2?.progression ? ' and ends your current ride' : ''}.
        </p>
        <div class="pause-links">
          {snapshot.phase2?.sceneId === 'philly' && (
            <button type="button" onClick={actions.onOpenBackup}>
              Backups
            </button>
          )}
          <button type="button" onClick={actions.onOpenCredits}>
            Credits
          </button>
        </div>
        {snapshot.phase2?.sceneId === 'philly' && (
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
        )}
      </section>
    </HudDialog>
  );
}

type PreferencesProps = {
  value: DriverSettings;
  change: HudActions['onChangeSettings'];
};

const GRAPHICS: readonly { id: GraphicsPreset; label: string; detail: string }[] = [
  { id: 'performance', label: 'Performance', detail: '80% resolution, contact shadows only.' },
  { id: 'adaptive', label: 'Adaptive', detail: '80–100% resolution, adjusts to frame time.' },
  { id: 'quality', label: 'Quality', detail: '100% resolution, full shadows.' },
];

function DisplaySettings({ value, change }: PreferencesProps) {
  return (
    <>
      <fieldset>
        <legend>Graphics preset</legend>
        <div class="menu-options">
          {GRAPHICS.map(({ id, label, detail }) => (
            <label key={id}>
              <input
                type="radio"
                name="preset"
                aria-label={label}
                checked={value.graphics === id}
                onChange={() => change({ graphics: id })}
              />
              <b>{label}</b>
              <span>{detail}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label class="menu-check">
        <input
          type="checkbox"
          checked={value.guide}
          onChange={() => change({ guide: !value.guide })}
        />{' '}
        Show route arrows on the road <kbd aria-hidden="true">N</kbd>
      </label>
    </>
  );
}

function Slider({
  label,
  value,
  onValue,
  control = false,
}: {
  label: string;
  value: number;
  onValue: (percent: number) => void;
  control?: boolean;
}) {
  return (
    <label class="menu-slider">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={value + '%'}
        min={control ? 50 : 0}
        max={control ? 150 : 100}
        step={control ? 5 : 1}
        value={value}
        onInput={(event) => onValue(event.currentTarget.valueAsNumber)}
      />
      <output>{value}%</output>
    </label>
  );
}

const CONTROLS: Record<ControlScheme, { name: string; help: string }> = {
  keyboard: {
    name: 'Keyboard',
    help: 'W to drive, S to brake or reverse, A and D to steer. Space applies the handbrake.',
  },
  mouse_steer: {
    name: 'Mouse steering',
    help: 'Move the mouse to steer. Click the road to lock the pointer or hold and drag. Use W and S for speed.',
  },
  mouse_freelook: {
    name: 'Free look',
    help: 'Drive with WASD. Drag on the road to look around. Release to center the camera.',
  },
};

function ControlSettings({ value, change }: PreferencesProps) {
  return (
    <>
      <fieldset>
        <legend>Controls</legend>
        <div class="menu-options is-compact">
          {CONTROL_SCHEMES.map((scheme) => (
            <label key={scheme}>
              <input
                type="radio"
                name="scheme"
                checked={scheme === value.scheme}
                onChange={() => change({ scheme })}
              />
              <b>{CONTROLS[scheme].name}</b>
            </label>
          ))}
        </div>
      </fieldset>
      <p class="scheme-help">{CONTROLS[value.scheme].help}</p>
      <Slider
        label="Keyboard steering"
        value={value.keyboard}
        control
        onValue={(keyboard) => change({ keyboard })}
      />
      <Slider
        label="Mouse sensitivity"
        value={value.mouse}
        control
        onValue={(mouse) => change({ mouse })}
      />
      <Slider
        label="Free look speed"
        value={value.freelook}
        control
        onValue={(freelook) => change({ freelook })}
      />
    </>
  );
}

const LEVELS: readonly [keyof AudioMix, string][] = [
  ['master', 'Master'],
  ['drive', 'Engine & tires'],
  ['traffic', 'Traffic'],
  ['guidance', 'Directions & alerts'],
  ['radio', 'Radio'],
];

function AudioSettings({ value, change }: PreferencesProps) {
  return (
    <>
      <label class="menu-check">
        <input
          type="checkbox"
          checked={value.muted}
          onChange={() => change({ muted: !value.muted })}
        />
        Mute all audio <kbd aria-hidden="true">M</kbd>
      </label>
      {LEVELS.map(([id, label]) => (
        <Slider
          key={id}
          label={label}
          value={Math.round(value.mix[id] * 100)}
          onValue={(percent) => change({ mix: { ...value.mix, [id]: percent / 100 } })}
        />
      ))}
    </>
  );
}

function AssistSettings({ value, change }: PreferencesProps) {
  const { assists } = value;
  return (
    <>
      <p class="scheme-help">
        Applies to every car after its driving mode. 100% uses the stock response. The spin limit
        stays active.
      </p>
      <Slider
        label="Steering response"
        value={assists.response}
        control
        onValue={(response) => change({ assists: { ...assists, response } })}
      />
      <Slider
        label="Countersteering"
        value={assists.countersteer}
        onValue={(countersteer) => change({ assists: { ...assists, countersteer } })}
      />
      <Slider
        label="Stability assist"
        value={assists.stability}
        onValue={(stability) => change({ assists: { ...assists, stability } })}
      />
    </>
  );
}
const PANES = {
  Display: DisplaySettings,
  Controls: ControlSettings,
  Assists: AssistSettings,
  Audio: AudioSettings,
};
const TABS = ['Display', 'Controls', 'Assists', 'Audio'] as const;
const { graphics, guide, scheme, keyboard, mouse, freelook, muted, mix } = DEFAULT_SETTINGS;
const RESET = {
  Display: { graphics, guide },
  Controls: { scheme, keyboard, mouse, freelook },
  Assists: { assists: DEFAULT_SETTINGS.assists },
  Audio: { muted, mix },
};

export function SettingsMenu({ snapshot, actions }: MenuProps) {
  const [tab, setTab] = useState<keyof typeof PANES>('Display');
  const Pane = PANES[tab];
  return (
    <HudDialog titleId="settings-title" onDismiss={actions.onClosePanel}>
      <section
        class="menu-card settings-menu"
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.isComposing)
            return;
          if (tab === 'Audio' && event.code === 'KeyM') actions.onToggleMute();
          else if (tab === 'Display' && event.code === 'KeyN') actions.onToggleNav3d();
          else return;
          event.stopPropagation();
        }}
      >
        <header>
          <h2 id="settings-title">Settings</h2>
          <button
            class="menu-close"
            type="button"
            aria-label="Close settings"
            onClick={actions.onClosePanel}
          >
            <Icon name="close" />
          </button>
        </header>
        <nav class="settings-tabs" aria-label="Settings pages">
          {TABS.map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </nav>
        <div class="settings-content">
          <Pane value={snapshot.settings} change={actions.onChangeSettings} />
        </div>
        <footer>
          <button
            type="button"
            class="reset-settings"
            onClick={() => actions.onChangeSettings(RESET[tab])}
          >
            Reset {tab.toLowerCase()}
          </button>
          <span role="status">
            {snapshot.settingsTemporary
              ? 'Session only · Storage unavailable'
              : 'Saved on this device'}
          </span>
          <button type="button" class="hud-btn-primary" onClick={actions.onClosePanel}>
            Done
          </button>
        </footer>
      </section>
    </HudDialog>
  );
}

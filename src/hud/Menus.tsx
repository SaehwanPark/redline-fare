import { useText, type Message } from './messages';
import { LanguagePicker } from './LanguagePicker';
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
import { CameraSettings } from './CameraSettings';
import { cockpitFov } from '../shared/drive-view';
import { HudDialog } from './HudDialog';
import { Icon } from './Icons';
import './menus.css';

interface MenuProps {
  readonly snapshot: Readonly<HudSnapshot>;
  readonly actions: HudActions;
}

export function PauseMenu({ snapshot, actions }: MenuProps) {
  const t = useText();
  const { onClosePanel: resume } = actions;
  const mouse = snapshot.settings.scheme === 'mouse_steer';
  return (
    <HudDialog titleId="pause-title" onDismiss={resume}>
      <section class="menu-card pause-menu">
        <h2 id="pause-title">
          {snapshot.pointerLockLost && mouse ? t('Pointer Lock Released') : t('Paused')}
        </h2>
        <p>
          {mouse
            ? t('Resume to lock the pointer. If your browser blocks it, drag on the road to steer.')
            : snapshot.presetName + ' · ' + t(snapshot.drivingMode)}
        </p>
        <div class="pause-actions">
          <button
            type="button"
            class="hud-btn-primary"
            onClick={resume}
            aria-keyshortcuts="P"
            aria-label={t('Resume')}
          >
            {t('Resume')} <kbd aria-hidden="true">P</kbd>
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
              {t('Use Keyboard')}
            </button>
          )}
          <button type="button" class="hud-btn-secondary" onClick={actions.onOpenSettings}>
            {t('Settings')} <Icon name="controls" />
          </button>
          {snapshot.phase2?.progression && (
            <button type="button" class="hud-btn-secondary" onClick={actions.onToggleGarage}>
              {t('Garage')} <kbd aria-hidden="true">G</kbd>
            </button>
          )}
          <button
            type="button"
            class="hud-btn-secondary"
            onClick={actions.onReset}
            aria-describedby="respawn-description"
          >
            {t('Respawn')} <kbd aria-hidden="true">R</kbd>
          </button>
        </div>
        <p id="respawn-description">
          {snapshot.phase2?.progression
            ? t('Respawn returns you to the start and ends your current ride.')
            : t('Respawn returns you to the start.')}
        </p>
        <div class="pause-links">
          {snapshot.phase2?.sceneId === 'philly' && (
            <button type="button" onClick={actions.onPractice}>
              {t('Driving center')}
            </button>
          )}
          {snapshot.phase2?.sceneId === 'philly' && (
            <button type="button" onClick={actions.onOpenBackup}>
              {t('Backups')}
            </button>
          )}
          <button type="button" onClick={actions.onOpenCredits}>
            {t('Credits')}
          </button>
        </div>
        {snapshot.phase2?.sceneId === 'philly' && (
          <small class="hud-map-credit">
            {t('Map data ©')}{' '}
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

const GRAPHICS: readonly { id: GraphicsPreset; label: Message; detail: Message }[] = [
  { id: 'performance', label: 'Performance', detail: '80% resolution, contact shadows only.' },
  { id: 'adaptive', label: 'Adaptive', detail: '80–100% resolution, adjusts to frame time.' },
  { id: 'quality', label: 'Quality', detail: '100% resolution, full shadows.' },
];

function DisplaySettings({ value, change }: PreferencesProps) {
  const t = useText();
  return (
    <>
      <fieldset>
        <legend>{t('Graphics preset')}</legend>
        <div class="menu-options">
          {GRAPHICS.map(({ id, label, detail }) => (
            <label key={id}>
              <input
                type="radio"
                name="preset"
                aria-label={t(label)}
                checked={value.graphics === id}
                onChange={() => change({ graphics: id })}
              />
              <b>{t(label)}</b>
              <span>{t(detail)}</span>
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
        {t('Show route arrows on the road')} <kbd aria-hidden="true">N</kbd>
      </label>
      <label class="menu-check">
        <input
          type="checkbox"
          name="waitForFinish"
          checked={value.waitForFinish}
          onChange={() => change({ waitForFinish: !value.waitForFinish })}
        />
        {t('Wait for trailing drivers to finish')}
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

const CONTROLS: Record<ControlScheme, { name: Message; help: Message }> = {
  keyboard: {
    name: 'Keyboard',
    help: 'W to drive, S to brake or reverse, A and D to steer. Space applies the handbrake.',
  },
  mouse_steer: {
    name: 'Mouse steering',
    help: 'Click the road to lock the pointer or hold and drag to steer. Stop moving sideways to center the wheel, or nudge back for a quicker return. Use W and S for speed.',
  },
  mouse_freelook: {
    name: 'Free look',
    help: 'Drive with WASD. Drag on the road to look around. Release to center the camera.',
  },
};

function ControlSettings({ value, change }: PreferencesProps) {
  const t = useText();
  return (
    <>
      <fieldset>
        <legend>{t('Controls')}</legend>
        <div class="menu-options is-compact">
          {CONTROL_SCHEMES.map((scheme) => (
            <label key={scheme}>
              <input
                type="radio"
                name="scheme"
                checked={scheme === value.scheme}
                onChange={() => change({ scheme })}
              />
              <b>{t(CONTROLS[scheme].name)}</b>
            </label>
          ))}
        </div>
      </fieldset>
      <p class="scheme-help">{t(CONTROLS[value.scheme].help)}</p>
      <Slider
        label={t('Keyboard steering')}
        value={value.keyboard}
        control
        onValue={(keyboard) => change({ keyboard })}
      />
      <Slider
        label={t('Mouse sensitivity')}
        value={value.mouse}
        control
        onValue={(mouse) => change({ mouse })}
      />
      <Slider
        label={t('Free look speed')}
        value={value.freelook}
        control
        onValue={(freelook) => change({ freelook })}
      />
    </>
  );
}

const LEVELS: readonly [keyof AudioMix, Message][] = [
  ['master', 'Master'],
  ['drive', 'Engine & tires'],
  ['traffic', 'Traffic'],
  ['guidance', 'Directions & alerts'],
  ['radio', 'Radio'],
];

function AudioSettings({ value, change }: PreferencesProps) {
  const t = useText();
  return (
    <>
      <label class="menu-check">
        <input
          type="checkbox"
          checked={value.muted}
          onChange={() => change({ muted: !value.muted })}
        />
        {t('Mute all audio')} <kbd aria-hidden="true">M</kbd>
      </label>
      {LEVELS.map(([id, label]) => (
        <Slider
          key={id}
          label={t(label)}
          value={Math.round(value.mix[id] * 100)}
          onValue={(percent) => change({ mix: { ...value.mix, [id]: percent / 100 } })}
        />
      ))}
    </>
  );
}

function AssistSettings({ value, change }: PreferencesProps) {
  const t = useText();
  const { assists } = value;
  return (
    <>
      <p class="scheme-help">
        {t(
          'Applies to every car after its driving mode. 100% uses the stock response. The spin limit stays active.',
        )}
      </p>
      <Slider
        label={t('Steering response')}
        value={assists.response}
        control
        onValue={(response) => change({ assists: { ...assists, response } })}
      />
      <Slider
        label={t('Countersteering')}
        value={assists.countersteer}
        onValue={(countersteer) => change({ assists: { ...assists, countersteer } })}
      />
      <Slider
        label={t('Stability assist')}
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
const TABS = ['Display', 'Camera', 'Controls', 'Assists', 'Audio'] as const;
const { graphics, guide, scheme, keyboard, mouse, freelook, muted, mix } = DEFAULT_SETTINGS;
const RESET_LABEL = {
  Display: 'Reset display',
  Camera: 'Reset camera',
  Controls: 'Reset controls',
  Assists: 'Reset assists',
  Audio: 'Reset audio',
} as const;
const RESET = {
  Display: { graphics, guide, waitForFinish: DEFAULT_SETTINGS.waitForFinish },
  Controls: { scheme, keyboard, mouse, freelook },
  Assists: { assists: DEFAULT_SETTINGS.assists },
  Audio: { muted, mix },
};

export function SettingsMenu({ snapshot, actions }: MenuProps) {
  const t = useText();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Display');
  const Pane = tab === 'Camera' ? null : PANES[tab];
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
          <h2 id="settings-title">{t('Settings')}</h2>
          <LanguagePicker value={snapshot.settings.language} change={actions.onChangeSettings} />
          <button
            class="menu-close"
            type="button"
            aria-label={t('Close settings')}
            onClick={actions.onClosePanel}
          >
            <Icon name="close" />
          </button>
        </header>
        <nav class="settings-tabs" aria-label={t('Settings pages')}>
          {TABS.map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              {t(name)}
            </button>
          ))}
        </nav>
        <div class="settings-content">
          {Pane ? (
            <Pane value={snapshot.settings} change={actions.onChangeSettings} />
          ) : (
            <CameraSettings
              view={snapshot.view}
              change={actions.onChangeView}
              en={snapshot.settings.language === 'en'}
            />
          )}
        </div>
        <footer>
          <button
            type="button"
            class="reset-settings"
            onClick={() =>
              tab === 'Camera'
                ? actions.onChangeView({
                    mode: 'chase',
                    fov: cockpitFov.default,
                    hideMeter: false,
                    farChase: false,
                    reduceMotion: false,
                  })
                : actions.onChangeSettings(RESET[tab])
            }
          >
            {t(RESET_LABEL[tab])}
          </button>
          <span role="status">
            {snapshot.settingsTemporary
              ? t('Session only · Storage unavailable')
              : t('Saved on this device')}
          </span>
          <button type="button" class="hud-btn-primary" onClick={actions.onClosePanel}>
            {t('Done')}
          </button>
        </footer>
      </section>
    </HudDialog>
  );
}

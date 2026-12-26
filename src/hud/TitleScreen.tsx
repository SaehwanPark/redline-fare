import { transferIssue } from '../migrate-storage';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { connectedPad, moveInMenu, watchPad } from '../input/gamepad-menu';
import { tripCount, useText } from './messages';
import { LanguagePicker } from './LanguagePicker';
import type { HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import { Wordmark } from './Wordmark';
import { Cup } from './Cup';
import './title.css';

export function TitleScreen({
  snapshot,
  actions,
}: {
  snapshot: Readonly<HudSnapshot>;
  actions: HudActions;
}) {
  const { panel, titleEntry, license } = snapshot;
  const menu = useRef<HTMLElement>(null);
  const lastPanel = useRef(panel);
  const city = titleEntry === 'drive' || titleEntry === 'garage';
  const t = useText();
  const pad = !!connectedPad();
  const stage =
    license === 'issued' ? t('Licensed') : license === 'skills' ? t('Skills passed') : t('Learner');
  const next =
    license === 'issued'
      ? t('Start shift')
      : license === 'skills'
        ? t('Road test')
        : t('Start skills test');
  useLayoutEffect(() => {
    const root = menu.current;
    const prior = lastPanel.current;
    lastPanel.current = panel;
    if (!root || panel) return;
    // The controller recreates the title after a drive. A modal, on the
    // other hand, can restore its own opener while the title stays mounted.
    if (prior === 'trophies')
      root.querySelector<HTMLButtonElement>('.title-trophies')?.focus({ preventScroll: true });
    else if (!prior || prior === 'garage' || !root.contains(document.activeElement))
      root.querySelector<HTMLButtonElement>('.title-' + titleEntry)?.focus({ preventScroll: true });
    return watchPad((pressed) => {
      if (pressed & 16) actions.onOpenTrophies();
      else if (pressed & 4) actions.onCircuit();
      else if (pressed & 8) actions.onMountain();
      else
        moveInMenu(root, pressed, actions.onTitleBack, city ? actions.onStart : actions.onCityMenu);
    });
  }, [actions, panel, titleEntry, city]);
  const issue = snapshot.phase2?.progression?.saveIssue;
  const rides = snapshot.phase2?.dispatch.completedCalls ?? 0;
  return (
    <main ref={menu} class="title-screen hud-interactive" aria-label={t('Main menu')}>
      <LanguagePicker value={snapshot.settings.language} change={actions.onChangeSettings} />
      <div class="title-content" data-license={snapshot.license}>
        <h1>
          <Wordmark />
        </h1>
        <nav class="title-menu" aria-label={t('Driving menu')}>
          {city ? (
            <div key="city" class="title-routes">
              <h2>
                {t('City driving')} <span>{t('Philadelphia')}</span>
              </h2>
              <div class="title-license">
                {t('Driver license')} · {stage}
                {license !== 'issued' && ' · ' + (license === 'learner' ? '1 / 2' : '2 / 2')}
              </div>
              <button
                class="title-drive"
                aria-label={next}
                onClick={actions.onStart}
                aria-keyshortcuts="Enter"
              >
                <RouteIcon name="drive" />
                <span>
                  {next}
                  <small>{license === 'issued' ? t('Passenger trips') : t('Driving center')}</small>
                </span>
                <kbd aria-hidden="true">{pad ? 'A' : 'Enter'}</kbd>
              </button>
              <button
                class="title-garage"
                aria-label={t('Garage')}
                onClick={actions.onToggleGarage}
                aria-keyshortcuts="G"
              >
                <RouteIcon name="garage" />
                <span>
                  {t('Garage')}
                  <small>{t('Vehicles & upgrades')}</small>
                </span>
                <kbd aria-hidden="true">G</kbd>
              </button>
              <button class="title-back" onClick={actions.onTitleBack} aria-keyshortcuts="Escape">
                <RouteIcon name="back" />
                {t('Main menu')} <kbd aria-hidden="true">{pad ? 'B' : 'Esc'}</kbd>
              </button>
            </div>
          ) : (
            <div key="routes" class="title-routes">
              <button
                class="title-city"
                aria-label={t('City driving')}
                aria-keyshortcuts="Enter"
                onClick={actions.onCityMenu}
              >
                <RouteIcon name="city" />
                <span>
                  {t('City driving')}
                  <small>{t('Philadelphia')}</small>
                </span>
                <kbd aria-hidden="true">{pad ? 'A' : 'Enter'}</kbd>
              </button>
              <button class="title-track" aria-keyshortcuts="C" onClick={actions.onCircuit}>
                <RouteIcon name="track" />
                <span>
                  {t('Circuit driving')}
                  <small>{t('Nürburgring')}</small>
                </span>
                <kbd aria-hidden="true">{pad ? 'X' : 'C'}</kbd>
              </button>
              <button class="title-pass" aria-keyshortcuts="H" onClick={actions.onMountain}>
                <RouteIcon name="pass" />
                <span>
                  {t('Mountain Pass')}
                  <small>{t('Mount Haruna')}</small>
                </span>
                <kbd aria-hidden="true">{pad ? 'Y' : 'H'}</kbd>
              </button>
              <button class="title-center" onClick={actions.onPractice}>
                <RouteIcon name="center" />
                <span>
                  {t('Driving practice')}
                  <small>{t('Free practice')}</small>
                </span>
              </button>
            </div>
          )}
          <div class="title-links">
            <button type="button" class="title-link" onClick={actions.onOpenSettings}>
              {t('Settings')}
            </button>
            <button type="button" class="title-link" onClick={actions.onOpenBackup}>
              {t('Backups')}
            </button>
            <button type="button" class="title-link" onClick={actions.onOpenCredits}>
              {t('Credits')}
            </button>
          </div>
        </nav>
      </div>
      <button
        type="button"
        class="title-trophies"
        aria-keyshortcuts="B"
        onClick={actions.onOpenTrophies}
      >
        <Cup /> {t('Trophies')}{' '}
        <strong>
          {snapshot.collection.items.length}
          <span>/90</span>
        </strong>
        <kbd aria-hidden="true">{pad ? 'LB' : 'B'}</kbd>
      </button>
      {(issue || snapshot.unreadableSave || transferIssue) && (
        <div class="title-warning" role="status">
          {issue === 'changed'
            ? t('Save changed in another tab · Reload before driving')
            : issue === 'unavailable'
              ? t('Local saving unavailable · Export from Backups')
              : snapshot.unreadableSave
                ? t('Local save unreadable · Restore from Backups')
                : t('Older saves kept · Check Backups')}
        </div>
      )}
      <footer class="title-bottom">
        {city ? (
          <>
            <div class="title-car">
              <svg viewBox="0 0 26 20" aria-hidden="true">
                <path
                  d="m4 8 2-5q.5-1 2-1h10q1.5 0 2 1l2 5M3 8h20l1 3v5H2v-5zm0 8v2m19-2v2M6 12h2m10 0h2"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <b>{snapshot.presetName}</b>
              {rides > 0 && (
                <span>
                  {tripCount(t, rides)} · ${snapshot.phase2?.dispatch.wallet}
                </span>
              )}
            </div>
            <div class="title-location">
              <span>Broad Street</span> <i /> Center City
            </div>
          </>
        ) : (
          <div class="title-help">
            <kbd>{pad ? '↕' : 'Tab'}</kbd> {t('Navigate')}
            <kbd>{pad ? 'A' : 'Enter'}</kbd> {t('Select')}
          </div>
        )}
      </footer>
    </main>
  );
}

const signs = {
  city: 'M2 21h24M4 21V8h7v13m0-17h8v17m0-10h5v10M7 12h1m-1 4h1m7-8h1m-1 4h1m-1 4h1',
  track: 'M4 23V3m0 1h19l-4 5 4 5H4M10 4v10m6-10v10M4 9h15',
  pass: 'M1 21 11 4l10 17H1Zm14-10 4-5 8 15h-6M7 11l4 2 4-2',
  drive: 'm4 5 8 8-8 8m10-16 8 8-8 8',
  garage: 'M2 22V10l12-7 12 7v12M7 22V11h14v11M7 15h14M7 19h14',
  center: 'M3 22h22M7 22 12 4h4l5 18M11 9h6M9 16h10',
  back: 'm11 5-8 8 8 8M3 13h21',
};
function RouteIcon({ name }: { name: keyof typeof signs }) {
  return (
    <svg
      viewBox="0 0 28 26"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linejoin="round"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d={signs[name]} />
    </svg>
  );
}

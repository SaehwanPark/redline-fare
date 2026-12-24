import { useLayoutEffect } from 'preact/hooks';
import { connectedPad, watchPad } from '../input/gamepad-menu';
import { tripCount, useText } from './messages';
import { LanguagePicker } from './LanguagePicker';
import type { HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import './title.css';

export function TitleScreen({
  snapshot,
  actions,
}: {
  snapshot: Readonly<HudSnapshot>;
  actions: HudActions;
}) {
  const panel = snapshot.panel;
  useLayoutEffect(() => {
    if (!panel)
      return watchPad((pressed) => {
        if (pressed & 4) actions.onCircuit();
      });
  }, [actions, panel]);
  const t = useText();
  const issue = snapshot.phase2?.progression?.saveIssue;
  const rides = snapshot.phase2?.dispatch.completedCalls ?? 0;
  return (
    <main class="title-screen hud-interactive" aria-label={t('Main menu')}>
      <LanguagePicker value={snapshot.settings.language} change={actions.onChangeSettings} />
      <div class="title-content" data-license={snapshot.license}>
        <h1>
          <img src="./redline-fare.svg" alt="Redline Fare" width="439" height="220" />
        </h1>
        <nav class="title-menu" aria-label={t('Driving menu')}>
          {snapshot.license !== 'issued' && (
            <div class="title-license">
              {t('Driver license')} · {snapshot.license === 'learner' ? 1 : 2} / 2
            </div>
          )}
          <button
            type="button"
            class="title-drive"
            onClick={actions.onStart}
            aria-keyshortcuts="Enter"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 4h5l7 8-7 8H3l7-8zm8 0h5l7 8-7 8h-5l7-8z" fill="currentColor" />
            </svg>
            {snapshot.license === 'issued'
              ? t('Start shift')
              : snapshot.license === 'skills'
                ? t('Road test')
                : t('Start skills test')}{' '}
            <kbd aria-hidden="true">Enter</kbd>
          </button>
          <div class="title-secondary">
            <button type="button" class="title-link title-center" onClick={actions.onPractice}>
              {snapshot.license === 'issued' ? t('Driving center') : t('Free practice')}
            </button>
            <button
              type="button"
              class="title-link title-track"
              onClick={actions.onCircuit}
              aria-keyshortcuts="C"
            >
              <i aria-hidden="true" />
              {snapshot.settings.language === 'ko' ? '서킷 주행' : 'Circuit driving'}{' '}
              <kbd aria-hidden="true">{connectedPad() ? 'X' : 'C'}</kbd>
            </button>
            <button
              class="title-link title-pass"
              type="button"
              aria-keyshortcuts="H"
              onClick={actions.onMountain}
            >
              {snapshot.settings.language === 'ko' ? '산길 주행' : 'Mountain Pass'} <kbd>H</kbd>
            </button>
          </div>
          <div class="title-links">
            <button
              type="button"
              class="title-link"
              onClick={actions.onToggleGarage}
              aria-keyshortcuts="G"
            >
              {t('Garage')} <kbd aria-hidden="true">G</kbd>
            </button>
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
      {(issue || snapshot.unreadableSave) && (
        <div class="title-warning" role="status">
          {issue === 'changed'
            ? t('Save changed in another tab · Reload before driving')
            : issue === 'unavailable'
              ? t('Local saving unavailable · Export from Backups')
              : t('Local save unreadable · Restore from Backups')}
        </div>
      )}
      <footer class="title-bottom">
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
      </footer>
    </main>
  );
}

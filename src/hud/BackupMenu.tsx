import { useText, type Message } from './messages';
import { useRef, useState } from 'preact/hooks';
import type { SaveIssue } from '../shared/phase2-types';
import { VEHICLE_PRESETS } from '../shared/presets';
import type { Trophy } from '../shared/trophies';
import type { ProgressionState } from '../shared/progression';
import { transferIssue } from '../migrate-storage';
import {
  decodeBackup,
  encodeBackup,
  MAX_BACKUP_BYTES,
  type BackupTarget,
} from '../shared/save-backup';
import type { HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import { HudDialog } from './HudDialog';
import { Icon } from './Icons';
import './backup.css';

interface Candidate {
  readonly progress: ProgressionState;
  readonly trophies?: Trophy[] | undefined;
  readonly source: 'Backup file' | 'Legacy file' | 'Previous save';
}

const FILE_ERRORS = {
  format: "Choose a valid Drive, Let's Drive! JSON backup.",
  version: "This backup needs a different version of Drive, Let's Drive!",
  size: 'That file is too large. Backups can be up to 6 MiB.',
  checksum: 'This file has changed since it was downloaded. Choose another copy.',
  unavailable: 'Chrome could not verify this file. Open the game over HTTPS or localhost.',
} as const;

function Summary({
  title,
  value,
  total,
}: {
  title: string;
  value: Readonly<ProgressionState>;
  total: number | undefined;
}) {
  const t = useText();
  const carCount = value.ownedVehicleIds.length;
  const rating = value.ratedCalls ? (value.totalStars / value.ratedCalls).toFixed(2) : '—';
  const parts = value.ownedVehicleIds.reduce(
    (count, id) =>
      count +
      Object.values(value.upgradesByVehicle[id]).reduce((sum: number, tier) => sum + tier, 0),
    0,
  );
  return (
    <article class="backup-summary">
      <h3>
        {title} ·{' '}
        {t(
          value.license === 'issued'
            ? 'Licensed'
            : value.license === 'skills'
              ? 'Skills passed'
              : 'Learner',
        )}
      </h3>
      <b>{VEHICLE_PRESETS[value.activeVehicleId].name}</b>
      <dl>
        <div>
          <dt>{t('Wallet')}</dt>
          <dd>${value.wallet}</dd>
        </div>
        <div>
          <dt>{t('Trips')}</dt>
          <dd>{value.completedCalls}</dd>
        </div>
        <div>
          <dt>{t('Rating')}</dt>
          <dd>{rating}</dd>
        </div>
        <div>
          <dt>{t('Cars')}</dt>
          <dd>{carCount}</dd>
        </div>
        <div>
          <dt>{t('Upgrades')}</dt>
          <dd>{parts}</dd>
        </div>
        {total !== undefined && (
          <div>
            <dt>{t('Trophies')}</dt>
            <dd>{total}/90</dd>
          </div>
        )}
      </dl>
    </article>
  );
}

export function BackupMenu({
  state,
  unreadable,
  issue,
  actions,
}: {
  state: NonNullable<HudSnapshot['backup']>;
  unreadable: boolean;
  issue: SaveIssue;
  actions: HudActions;
}) {
  const t = useText();
  const input = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<BackupTarget>('current');
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [collection, refreshCollection] = useState(() => actions.onBackupTrophies());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | ''>('');
  const [message, setMessage] = useState<Message | ''>('');
  const changed = issue === 'changed';

  function preview(next: Candidate | null) {
    setCandidate(next);
    setMessage('');
    setError('');
  }

  async function download() {
    preview(null);
    setBusy(true);
    try {
      const latest = actions.onBackupTrophies();
      refreshCollection(latest);
      const data = await encodeBackup(state.current, latest.items, target);
      const anchor = document.createElement('a');
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      anchor.href = url;
      anchor.download = `drive-lets-drive-${target === 'current' ? '' : 'v' + target + '-'}${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json`;
      anchor.click();
      setMessage('Backup ready. Check your Chrome downloads.');
    } catch {
      setError('Unable to export. Open the game over HTTPS or localhost and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function inspect(file: File) {
    preview(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setError(FILE_ERRORS.size);
      return;
    }
    setBusy(true);
    try {
      const result = await decodeBackup(await file.text());
      if (result.ok)
        preview({
          progress: result.progress,
          trophies: result.trophies,
          source: result.legacy ? 'Legacy file' : 'Backup file',
        });
      else setError(FILE_ERRORS[result.reason]);
    } catch {
      setError('Chrome could not read this file. Choose another copy.');
    } finally {
      setBusy(false);
    }
  }

  async function replace() {
    if (!candidate || changed || busy) return;
    setBusy(true);
    const result = await actions.onRestoreProgress(candidate.progress, candidate.trophies);
    setBusy(false);
    refreshCollection(actions.onBackupTrophies());
    if (result === 'trophies') {
      setError('Trophy merge incomplete. City progress unchanged. Free space and retry.');
      return;
    }
    if (result) {
      preview(null);
      return;
    }
    preview(null);
    setMessage('Progress restored. Your car is at the start.');
  }

  return (
    <HudDialog titleId="backup-title" onDismiss={actions.onClosePanel}>
      <section class="menu-card backup-menu">
        <header>
          <h2 id="backup-title">{t('Backups')}</h2>
          <button
            type="button"
            class="menu-close"
            aria-label={t('Close backups')}
            onClick={actions.onClosePanel}
          >
            <Icon name="close" />
          </button>
        </header>
        <p>
          {target === '1.67' && !candidate
            ? t(
                'This copy excludes trophies. Download a current backup as well to keep your trophies.',
              )
            : t(
                'Back up license, earnings, garage, ratings and trophies. Restoring merges trophies and keeps settings.',
              )}
        </p>
        {transferIssue && (
          <p class="transfer-notice">
            {t(
              'Older saves kept. Download a backup, check free space and reopen the game to retry.',
            )}
          </p>
        )}
        {!candidate && (
          <label class="backup-target">
            {t('Export for')}
            <select
              value={target}
              disabled={busy}
              onChange={(e) => {
                setTarget(e.currentTarget.value as BackupTarget);
                setMessage('');
              }}
            >
              <option value="current">{t('Current version · progress and trophies')}</option>
              <option value="1.82">{t('1.82.0 · progress and trophies')}</option>
              <option value="1.67">{t('1.67.1 · progress only, no trophies')}</option>
            </select>
          </label>
        )}
        <div class="backup-comparison">
          <Summary title={t('This tab')} value={state.current} total={collection.items.length} />
          {candidate && (
            <Summary
              title={t(candidate.source)}
              value={candidate.progress}
              total={candidate.trophies?.length}
            />
          )}
        </div>
        {(collection.damaged > 0 || collection.unavailable) && (
          <p role="alert">
            {t('Some trophies could not be read. The backup includes recoverable results only.')}
          </p>
        )}
        {changed ? (
          <p role="alert">
            {t('Another tab changed your save. Download this tab’s progress before reloading.')}
          </p>
        ) : issue === 'unavailable' ? (
          <p role="alert">
            {t(
              'Local saving failed. Download a copy before freeing space or enabling site storage.',
            )}
          </p>
        ) : (
          unreadable && (
            <p role="alert">
              {t('Your local save is unreadable. We’ll keep a recovery copy when saving again.')}
            </p>
          )
        )}
        {error && <p role="alert">{t(error)}</p>}
        {message && <p role="status">{t(message)}</p>}
        {candidate ? (
          <>
            {candidate.source === 'Legacy file' && (
              <p role="alert">
                {t('Older file without a checksum. Check these details carefully.')}
              </p>
            )}
            <p>
              {t(
                'This ends your current ride and returns you to the start. Your last valid local save will be kept.',
              )}
            </p>
            <footer>
              <button
                type="button"
                class="hud-btn-secondary"
                disabled={busy}
                onClick={() => preview(null)}
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                class="hud-btn-primary"
                disabled={changed || busy}
                onClick={() => void replace()}
              >
                {t('Replace progress')}
              </button>
            </footer>
          </>
        ) : (
          <footer>
            <input
              type="file"
              ref={input}
              hidden
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void inspect(file);
              }}
            />
            <button
              type="button"
              class="hud-btn-primary"
              disabled={busy}
              onClick={() => void download()}
            >
              {t('Download backup')}
            </button>
            {state.previous && (
              <button
                type="button"
                class="reset-settings"
                disabled={busy || changed}
                onClick={() => {
                  if (state.previous)
                    preview({ progress: state.previous, source: 'Previous save' });
                }}
              >
                {t('Review previous')}
              </button>
            )}
            <button
              type="button"
              class="hud-btn-secondary"
              disabled={busy || changed}
              onClick={() => input.current?.click()}
            >
              {t('Choose file')}
            </button>
          </footer>
        )}
      </section>
    </HudDialog>
  );
}

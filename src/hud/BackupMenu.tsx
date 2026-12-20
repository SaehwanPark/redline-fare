import { useRef, useState } from 'preact/hooks';
import type { SaveIssue } from '../shared/phase2-types';
import { VEHICLE_PRESETS } from '../shared/presets';
import type { ProgressionState } from '../shared/progression';
import { decodeBackup, encodeBackup, MAX_BACKUP_BYTES } from '../shared/save-backup';
import type { HudSnapshot } from '../shared/types';
import type { HudActions } from './App';
import { HudDialog } from './HudDialog';
import { Icon } from './Icons';
import './backup.css';

interface Candidate {
  readonly progress: ProgressionState;
  readonly source: 'Backup file' | 'Legacy file' | 'Previous save';
}

const FILE_ERRORS = {
  format: 'Choose a valid Philly Fare JSON backup.',
  version: 'This backup needs a different version of Philly Fare.',
  size: 'That file is too large. Backups can be up to 64 KB.',
  checksum: 'This file has changed since it was downloaded. Choose another copy.',
  unavailable: 'Chrome could not verify this file. Open the game over HTTPS or localhost.',
};

function Summary({ title, value }: { title: string; value: Readonly<ProgressionState> }) {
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
      <h3>{title}</h3>
      <b>{VEHICLE_PRESETS[value.activeVehicleId].name}</b>
      <dl>
        <div>
          <dt>Wallet</dt>
          <dd>${value.wallet}</dd>
        </div>
        <div>
          <dt>Trips</dt>
          <dd>{value.completedCalls}</dd>
        </div>
        <div>
          <dt>Rating</dt>
          <dd>{rating}</dd>
        </div>
        <div>
          <dt>Cars</dt>
          <dd>{carCount}</dd>
        </div>
        <div>
          <dt>Upgrades</dt>
          <dd>{parts}</dd>
        </div>
      </dl>
    </article>
  );
}

export function BackupMenu({
  state,
  issue,
  actions,
}: {
  state: NonNullable<HudSnapshot['backup']>;
  issue: SaveIssue;
  actions: HudActions;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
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
      const data = await encodeBackup(state.current);
      const anchor = document.createElement('a');
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      anchor.href = url;
      anchor.download = `philly-fare-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json`;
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
          source: result.legacy ? 'Legacy file' : 'Backup file',
        });
      else setError(FILE_ERRORS[result.reason]);
    } catch {
      setError('Chrome could not read this file. Choose another copy.');
    } finally {
      setBusy(false);
    }
  }

  function replace() {
    if (!candidate || changed) return;
    const result = actions.onRestoreProgress(candidate.progress);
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
          <h2 id="backup-title">Backups</h2>
          <button
            type="button"
            class="menu-close"
            aria-label="Close backups"
            onClick={actions.onClosePanel}
          >
            <Icon name="close" />
          </button>
        </header>
        <p>
          Save your earnings, garage and ratings. Settings and unfinished rides stay out of the
          file.
        </p>
        <div class="backup-comparison">
          <Summary title="This tab" value={state.current} />
          {candidate && <Summary title={candidate.source} value={candidate.progress} />}
        </div>
        {changed ? (
          <p role="alert">
            Another tab changed your save. Download this tab’s progress before reloading.
          </p>
        ) : issue === 'unavailable' ? (
          <p role="alert">
            Local saving failed. Download a copy before freeing space or enabling site storage.
          </p>
        ) : (
          state.unreadable && (
            <p role="alert">
              Your local save is unreadable. We’ll keep a recovery copy when saving again.
            </p>
          )
        )}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        {candidate ? (
          <>
            {candidate.source === 'Legacy file' && (
              <p role="alert">Older file without a checksum. Check these details carefully.</p>
            )}
            <p>
              Replacing ends any current ride and returns you to the start. You can review the last
              saved record after replacing it.
            </p>
            <footer>
              <button type="button" class="hud-btn-secondary" onClick={() => preview(null)}>
                Cancel
              </button>
              <button type="button" class="hud-btn-primary" disabled={changed} onClick={replace}>
                Replace progress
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
              Download backup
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
                Review previous
              </button>
            )}
            <button
              type="button"
              class="hud-btn-secondary"
              disabled={busy || changed}
              onClick={() => input.current?.click()}
            >
              Choose file
            </button>
          </footer>
        )}
      </section>
    </HudDialog>
  );
}

import { isVehicleId } from './presets';
import { parseProgressionState, type ProgressionState } from './progression';
import { UPGRADE_SLOTS } from './upgrades';

// A current eight-car file is about 1 KiB. Reject oversized files before reading them.
export const MAX_BACKUP_BYTES = 64 * 1024;
const FORMAT = 'redline-fare';
const VERSION = 1;
const FIELDS = new Set([
  'wallet',
  'totalEarnings',
  'completedCalls',
  'ratedCalls',
  'totalStars',
  'ownedVehicleIds',
  'activeVehicleId',
  'upgradesByVehicle',
]);
const PARTS = new Set<string>(UPGRADE_SLOTS);

export type BackupRead =
  | { ok: true; progress: ProgressionState; legacy: boolean }
  | { ok: false; reason: 'format' | 'version' | 'size' | 'checksum' | 'unavailable' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Local storage can migrate old records. For an explicit replacement, also
// reject unknown vehicles, repeated ownership and misspelled upgrade keys.
function parseFileProgress(value: unknown): ProgressionState | null {
  if (!isRecord(value) || Object.keys(value).some((name) => !FIELDS.has(name))) return null;
  const state = parseProgressionState(value);
  if (
    !state ||
    !Array.isArray(value.ownedVehicleIds) ||
    state.ownedVehicleIds.length !== value.ownedVehicleIds.length ||
    !isRecord(value.upgradesByVehicle)
  )
    return null;
  for (const [id, loadout] of Object.entries(value.upgradesByVehicle)) {
    if (
      !isVehicleId(id) ||
      !isRecord(loadout) ||
      Object.keys(loadout).some((slot) => !PARTS.has(slot))
    )
      return null;
  }
  return state;
}

// Detect accidental edits, including a flipped digit in an otherwise valid save.
// This is not a signature. The game has no server account or secret key.
async function checksum(progress: ProgressionState): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(progress));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}

export async function encodeBackup(value: Readonly<ProgressionState>): Promise<string> {
  const progress = parseFileProgress(value);
  if (!progress) throw Error('Invalid Philadelphia progress');
  return (
    JSON.stringify(
      { format: FORMAT, version: VERSION, progress, sha256: await checksum(progress) },
      null,
      2,
    ) + '\n'
  );
}

export async function decodeBackup(text: string): Promise<BackupRead> {
  if (
    text.length > MAX_BACKUP_BYTES ||
    new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES
  )
    return { ok: false, reason: 'size' };
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'format' };
  }
  if (!isRecord(file)) return { ok: false, reason: 'format' };
  if (!('format' in file)) {
    const progress = parseFileProgress(file);
    return progress ? { ok: true, progress, legacy: true } : { ok: false, reason: 'format' };
  }
  if (file.format !== FORMAT && file.format !== 'philly-fare')
    return { ok: false, reason: 'format' };
  if (file.version !== VERSION) return { ok: false, reason: 'version' };
  const progress = parseFileProgress(file.progress);
  if (!progress || Object.keys(file).length !== 4 || typeof file.sha256 !== 'string')
    return { ok: false, reason: 'format' };
  try {
    if ((await checksum(progress)) !== file.sha256) return { ok: false, reason: 'checksum' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  return { ok: true, progress, legacy: false };
}

import { productId, previousId, storageIds } from './storage-keys';
import { readCollection, type Trophy } from './trophies';
import { isVehicleId } from './presets';
import { parseProgressionState, type ProgressionState } from './progression';
import { UPGRADE_SLOTS } from './upgrades';

// Includes the completion IDs needed to merge an entire browser's trophy history.
export const MAX_BACKUP_BYTES = 6 * 1024 * 1024;
export type BackupTarget = 'current' | '1.82' | '1.67';
const VERSION = 3;
const PARTS = new Set<string>(UPGRADE_SLOTS);

export type BackupRead =
  | { ok: true; progress: ProgressionState; trophies?: Trophy[]; legacy: boolean }
  | { ok: false; reason: 'format' | 'version' | 'size' | 'checksum' | 'unavailable' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Local storage can migrate old records. For an explicit replacement, also
// reject unknown vehicles, repeated ownership and misspelled upgrade keys.
function parseFileProgress(value: unknown): ProgressionState | null {
  if (!isRecord(value)) return null;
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
async function checksum(progress: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(progress));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}

export async function encodeBackup(
  value: Readonly<ProgressionState>,
  items: readonly Trophy[] = [],
  target: BackupTarget = 'current',
): Promise<string> {
  const progress = parseFileProgress(value);
  const trophies = readCollection(items);
  if (!progress || !trophies) throw Error('Invalid backup');
  const format = target === 'current' ? productId : previousId;
  const version = target === '1.67' ? 2 : VERSION;
  const data = version === 2 ? { progress } : { progress, trophies };
  const text =
    JSON.stringify({
      format,
      version,
      ...data,
      sha256: await checksum(version === 2 ? progress : data),
    }) + '\n';
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) throw Error('Backup too large');
  return text;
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
  if (!storageIds.some((id) => id === file.format)) return { ok: false, reason: 'format' };
  if (file.version !== VERSION && file.version !== 2 && file.version !== 1)
    return { ok: false, reason: 'version' };
  if (
    !isRecord(file.progress) ||
    (file.version === 1) !== (!('schema' in file.progress) && !('license' in file.progress))
  )
    return { ok: false, reason: 'format' };
  const progress = parseFileProgress(file.progress);
  const current = file.version === VERSION;
  const trophies = current ? readCollection(file.trophies) : [];
  if (
    !progress ||
    !trophies ||
    Object.keys(file).length !== (current ? 5 : 4) ||
    typeof file.sha256 !== 'string'
  )
    return { ok: false, reason: 'format' };
  try {
    // v1 digests cover the canonical record before migration adds the two fields.
    const { schema, license, ...original } = progress;
    const data = current
      ? { progress, trophies }
      : file.version === 1
        ? original
        : { schema, license, ...original };
    if ((await checksum(data)) !== file.sha256) return { ok: false, reason: 'checksum' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  return trophies.length
    ? { ok: true, progress, trophies, legacy: false }
    : { ok: true, progress, legacy: false };
}

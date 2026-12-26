import { expect, it } from 'vitest';
import {
  createInitialProgression,
  purchaseUpgrade,
  purchaseVehicle,
  recordTripEarnings,
} from '../src/shared/progression';
import { MAX_BACKUP_BYTES, decodeBackup, encodeBackup } from '../src/shared/save-backup';

const earned = recordTripEarnings(createInitialProgression(), 2000, 4.5);
const garage = purchaseVehicle(earned, 'rr_classic')!;
const tuned = purchaseUpgrade(garage, 'ff_compact', 'turbo')!;

it('round trips the full garage, earnings, active vehicle and ratings, including inactive upgrades', async () => {
  const encoded = await encodeBackup(tuned);
  expect(encoded.length).toBeLessThan(MAX_BACKUP_BYTES);
  expect(await decodeBackup(encoded)).toEqual({ ok: true, progress: tuned, legacy: false });
  expect(await encodeBackup({ ...tuned })).toBe(encoded);
});

it('detects a changed digit even if it is valid JSON and a legal balance', async () => {
  const file = JSON.parse(await encodeBackup(tuned));
  file.progress.wallet += 1;
  expect(await decodeBackup(JSON.stringify(file))).toEqual({ ok: false, reason: 'checksum' });
  file.version++;
  expect(await decodeBackup(JSON.stringify(file))).toEqual({ ok: false, reason: 'version' });
});

it('accepts prior raw local saves without inventing old ratings', async () => {
  const raw = JSON.stringify(tuned);
  expect(await decodeBackup(raw)).toEqual({ ok: true, legacy: true, progress: tuned });
  const older = JSON.parse(raw);
  delete older.ratedCalls;
  delete older.totalStars;
  const migrated = await decodeBackup(JSON.stringify(older));
  expect(migrated).toEqual({
    ok: true,
    legacy: true,
    progress: { ...tuned, ratedCalls: 0, totalStars: 0 },
  });
});

it('rejects malformed, unrelated, ambiguous and oversize records', async () => {
  const extra = { ...tuned.upgradesByVehicle, phantom: {} };
  for (const file of [
    '{',
    'null',
    '[1]',
    JSON.stringify({ version: 1, progress: tuned }),
    JSON.stringify({ ...tuned, version: 2 }),
    JSON.stringify({ ...tuned, wallet: -1 }),
    JSON.stringify({ ...tuned, ratedCalls: 20 }),
    JSON.stringify({ ...tuned, ownedVehicleIds: ['ff_compact', 'ff_compact', 'rr_classic'] }),
    JSON.stringify({ ...tuned, activeVehicleId: 'fr_coupe' }),
    JSON.stringify({ ...tuned, upgradesByVehicle: extra }),
    JSON.stringify({
      ...tuned,
      upgradesByVehicle: {
        ...tuned.upgradesByVehicle,
        rr_classic: { ...tuned.upgradesByVehicle.rr_classic, turbo: 4 },
      },
    }),
  ])
    expect(await decodeBackup(file)).toEqual({ ok: false, reason: 'format' });
  expect(await decodeBackup('웃'.repeat(MAX_BACKUP_BYTES / 2))).toEqual({
    ok: false,
    reason: 'size',
  });
});

it('writes the new format and verifies checksums on previous branded backups', async () => {
  const file = JSON.parse(await encodeBackup(tuned));
  expect(file.format).toBe('drive-lets-drive');
  file.format = 'philly-fare';
  expect(await decodeBackup(JSON.stringify(file))).toEqual({
    ok: true,
    progress: tuned,
    legacy: false,
  });
  file.progress.wallet++;
  expect(await decodeBackup(JSON.stringify(file))).toEqual({ ok: false, reason: 'checksum' });
});

it('verifies version 1 before granting an existing driver a license', async () => {
  const { schema, license, ...original } = tuned;
  expect(schema).toBe(2);
  expect(license).toBe('learner');
  const sha256 = (await import('node:crypto'))
    .createHash('sha256')
    .update(JSON.stringify(original))
    .digest('hex');
  const backup = { format: 'philly-fare', version: 1, progress: original, sha256 };
  expect(await decodeBackup(JSON.stringify(backup))).toEqual({
    ok: true,
    legacy: false,
    progress: { ...tuned, license: 'issued' },
  });
  backup.progress.wallet++;
  expect(await decodeBackup(JSON.stringify(backup))).toEqual({ ok: false, reason: 'checksum' });
  for (const raw of [
    { ...tuned, license: undefined },
    { ...tuned, schema: undefined },
    { ...original, licence: 'issued' },
    { ...tuned, license: 2 },
  ])
    expect(await decodeBackup(JSON.stringify(raw))).toEqual({ ok: false, reason: 'format' });
});

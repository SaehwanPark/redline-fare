import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { courses, parseSetup } from '../src/shared/circuit/setup';
import { legends } from '../src/shared/circuit/legends';
import { referenceFor, verifiedReference } from '../src/shared/circuit/reference';
import { encodeGhost } from '../src/shared/circuit/ghost';

it('replays the actual fifteen verified laps and rejects swapped, damaged and mistimed ghosts', async () => {
  const names = new Set<string>();
  let other = new ArrayBuffer(0);
  for (const legend of legends) {
    const reports: {
      id: string;
      seed: number;
      device: string;
      valid: number;
      ghost: string;
      results: { time: number; fault: unknown }[];
    }[] = JSON.parse(readFileSync('docs/data/legends/' + legend + '/runs.json', 'utf8'));
    for (const { id } of courses) {
      const s = parseSetup({ group: 'legends', id, legend });
      const ref = referenceFor(s, 1)!;
      names.add(ref.file);
      expect(referenceFor(s, 2)).toBeUndefined();
      expect(referenceFor({ ...s, group: 'road' }, 1)).toBeUndefined();
      expect(referenceFor({ ...s, attack: false }, 1)).toBeUndefined();
      const record = reports.find(
        (r) => r.device === 'analog' && r.seed === ref.seed && r.id === id,
      )!;
      expect(record.valid).toBe(1);
      expect(record.results[0]).toMatchObject({ time: ref.time, fault: null });
      expect(record.ghost).toBe(ref.sha256);
      const bytes = Uint8Array.from(readFileSync('public/circuits/ghosts/' + ref.file));
      const lap = await verifiedReference(ref, bytes.buffer);
      expect(lap?.time).toBe(ref.time);
      expect(Buffer.from(encodeGhost(lap!)).equals(bytes)).toBe(true);
      expect(
        await verifiedReference({ ...ref, time: ref.time + 0.000001 }, bytes.buffer),
      ).toBeNull();
      expect(await verifiedReference(ref, other)).toBeNull();
      other = bytes.buffer.slice(0);
      bytes[38] = bytes[38]! ^ 1;
      expect(await verifiedReference(ref, bytes.buffer)).toBeNull();
    }
  }
  expect(names.size).toBe(15);
});

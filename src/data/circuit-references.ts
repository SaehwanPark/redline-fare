import entries from './generated/legend-references.json';
import road from './generated/road-references.json';
import { referenceId, roadReferenceId } from '../shared/circuit/challenge';
import type { Setup } from '../shared/circuit/setup';
import { decodeGhost } from '../shared/circuit/ghost';

export interface ReferenceLap {
  readonly file: string;
  readonly sha256: string;
  readonly time: number;
  readonly seed: number;
}
const catalog: Readonly<Partial<Record<string, ReferenceLap>>> = { ...entries, ...road };
export function referenceFor(setup: Setup, trackVersion: number) {
  if (setup.group === 'sports' || !setup.attack || setup.practice !== null) return undefined;
  const key =
    setup.group === 'legends'
      ? referenceId(setup.id, trackVersion, setup.legend)
      : roadReferenceId(setup.id, trackVersion, setup.car);
  return catalog[key];
}

// Bind the *entire* recording to its catalog entry. Never accept a different
// setup's otherwise well-formed samples or synthesize a lap at the target time.
export async function verifiedReference(ref: ReferenceLap, data: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
  return hash === ref.sha256 ? decodeGhost(new Uint8Array(data), ref.time) : null;
}

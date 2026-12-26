import { putVerified, reportTransferIssue } from './migrate-storage';
import { productId, storageIds } from './shared/storage-keys';
import type { SaveNotice } from './shared/circuit/events';
import { advanceCrown, isCrown, type Crown, type Heat } from './shared/circuit/championship';
import { isRivals, recordChallenge, type Challenge, type Rivals } from './shared/circuit/rivals';

const version = 1;
export const competitionKeys = [
  productId + ':competition:v1:a',
  productId + ':competition:v1:b',
] as const;
type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const allKeys = [
  ...competitionKeys,
  ...competitionKeys.map((k) => k + ':repair'),
  ...storageIds
    .slice(1)
    .flatMap((name) => competitionKeys.map((k) => name + k.slice(productId.length))),
];

interface Results {
  readonly crown: Crown | null;
  readonly rivals: Rivals;
}
interface RecordSlot {
  sequence: number;
  results: Results;
}

function initial(): Results {
  return { crown: null, rivals: { cleared: 0, last: [] } };
}

// A checksum catches accidental edits even to fields that remain within range.
function checksum(data: RecordSlot) {
  const s = JSON.stringify([version, data.sequence, data.results]);
  let check = 2166136261;
  for (let i = 0; i < s.length; i++) check = Math.imul(check ^ s.charCodeAt(i), 16777619);
  return check >>> 0;
}
function readSlot(raw: string | null): RecordSlot | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (
      !data ||
      typeof data !== 'object' ||
      !('version' in data) ||
      data.version !== version ||
      !('sequence' in data) ||
      !('results' in data) ||
      !('check' in data)
    )
      return null;
    const { sequence, results } = data;
    if (
      typeof sequence !== 'number' ||
      !Number.isSafeInteger(sequence) ||
      sequence < 1 ||
      !results ||
      typeof results !== 'object' ||
      !('crown' in results) ||
      !('rivals' in results)
    )
      return null;
    const { crown, rivals } = results;
    if ((crown !== null && (!isCrown(crown) || !crown.heats.length)) || !isRivals(rivals))
      return null;
    const slot = { sequence, results: { crown, rivals } };
    return data.check === checksum(slot) ? slot : null;
  } catch {
    return null;
  }
}

// Preserve a damaged current slot even when a result is recovered from another
// generation. The driver's next result goes to the other logical slot.
function address(values: (string | null)[], index: number) {
  const primary = values[index]!;
  if (readSlot(primary) || (primary === null && !readSlot(values[index + 2]!))) return index;
  return primary !== null || values[index + 2] !== null ? index + 2 : index;
}

// Alternate slots only after a complete event. A failed write must neither
// evict the last good finish nor discard this tab's new result.
export class CompetitionBook {
  private saved: (string | null)[] = allKeys.map(() => null);
  private next = 0;
  private sequence = 0;
  private current = initial();
  notice: SaveNotice = 'saved';
  constructor(private readonly storage: () => StoragePort = () => localStorage) {
    try {
      const port = storage();
      this.saved = allKeys.map((k) => port.getItem(k) ?? null);
      const candidates = this.saved
        .flatMap((raw, index) => {
          const slot = readSlot(raw);
          return slot && raw !== null ? [{ index, raw, ...slot }] : [];
        })
        .sort((a, b) => b.sequence - a.sequence);
      const latest = candidates[0];
      if (!latest) {
        if (this.saved.some((v) => v !== null)) this.notice = 'invalid';
        return;
      }
      this.sequence = latest.sequence;
      this.current = latest.results;
      this.next = 1 - (latest.index % 2);
      if (candidates.some((s) => s.sequence === this.sequence && s.raw !== latest.raw)) {
        reportTransferIssue();
        this.notice = 'recovered';
      }
      // Fill free destinations newest first. An interrupted copy must never
      // hide a higher sequence on a subsequent open, even in the same slot.
      for (const entry of candidates) {
        if (entry.index < 4 || (entry.sequence === this.sequence && entry.raw !== latest.raw))
          continue;
        const stored = this.saved.slice(0, 4).indexOf(entry.raw);
        if (stored !== -1) continue;
        const preferred = entry.index % 2;
        const dest = [preferred, 1 - preferred]
          .map((i) => address(this.saved, i))
          .find((i) => this.saved[i] === null);
        if (dest === undefined) {
          if (entry === latest) reportTransferIssue();
          break;
        }
        if (this.changed(port)) {
          this.notice = 'conflict';
          reportTransferIssue();
          return;
        }
        try {
          putVerified(port, allKeys[dest]!, entry.raw);
          this.saved[dest] = entry.raw;
          if (entry === latest) this.next = 1 - (dest % 2);
        } catch {
          reportTransferIssue();
          this.notice = 'recovered';
          break;
        }
      }
      // An explicit restart saves an empty first result in a repair slot.
      // The old unreadable pair is retained for recovery after that restart.
      const restarted =
        this.sequence === 1 &&
        latest.index >= 2 &&
        latest.index < 4 &&
        !this.current.crown &&
        !this.current.rivals.last.length;
      for (const i of [0, 1]) {
        const primary = this.saved[i]!;
        if (primary !== null && !readSlot(primary) && !readSlot(this.saved[i + 2]!) && !restarted)
          this.notice = 'recovered';
      }
    } catch {
      this.notice = 'tab';
    }
  }
  private changed(port: StoragePort) {
    return allKeys.some((key, i) => (port.getItem(key) ?? null) !== this.saved[i]);
  }
  get results() {
    return this.current;
  }
  get temporary() {
    return this.notice === 'tab' || this.notice === 'conflict';
  }

  private save(results: Results) {
    this.current = results;
    try {
      const port = this.storage();
      // A second tab may have finished another race since the menu opened.
      if (this.changed(port)) {
        this.notice = 'conflict';
        return;
      }
      const slot = { sequence: this.sequence + 1, results };
      const raw = JSON.stringify({ version, ...slot, check: checksum(slot) });
      const dest = address(this.saved, this.next);
      if (this.saved[dest] !== null && !readSlot(this.saved[dest]!) && this.sequence !== 0) {
        this.notice = 'conflict';
        reportTransferIssue();
        return;
      }
      putVerified(port, allKeys[dest]!, raw);
      this.saved[dest] = raw;
      this.next = 1 - this.next;
      this.sequence = slot.sequence;
      this.notice = 'saved';
    } catch {
      this.notice = 'tab';
    }
  }
  retry() {
    if (this.temporary) this.save(this.current);
  }
  startFresh() {
    if (this.notice === 'invalid') this.save(initial());
  }
  resetCrown() {
    if (this.notice !== 'invalid' && this.current.crown)
      this.save({ ...this.current, crown: null });
  }
  recordHeat(series: Crown, heat: Heat) {
    const stored = this.current.crown;
    if (this.notice === 'invalid' || (stored ? stored !== series : series.heats.length !== 0))
      return false;
    const crown = advanceCrown(series, heat);
    if (crown === series) return false;
    this.save({ ...this.current, crown });
    return true;
  }
  recordRival(result: Challenge) {
    if (this.notice === 'invalid') return false;
    const previous = this.current.rivals;
    const rivals = recordChallenge(previous, result);
    if (rivals === previous) return false;
    this.save({ ...this.current, rivals });
    return rivals.cleared > previous.cleared;
  }
}

// Keep unsaved progress across circuit visits in this tab.
let book: CompetitionBook | undefined;
export function openCompetition() {
  if (!book?.temporary) book = new CompetitionBook();
  return book;
}

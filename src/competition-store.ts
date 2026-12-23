import type { SaveNotice } from './shared/circuit/events';
import { advanceCrown, isCrown, type Crown, type Heat } from './shared/circuit/championship';
import { isRivals, recordChallenge, type Challenge, type Rivals } from './shared/circuit/rivals';

const version = 1;
export const competitionKeys = [
  'redline-fare:competition:v1:a',
  'redline-fare:competition:v1:b',
] as const;
type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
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

// Alternate slots only after a complete event. A failed write must neither
// evict the last good finish nor discard this tab's new result.
export class CompetitionBook {
  private saved: (string | null)[] = [null, null];
  private next = 0;
  private sequence = 0;
  private current = initial();
  notice: SaveNotice = 'saved';
  constructor(private readonly storage: () => StoragePort = () => localStorage) {
    try {
      const port = storage();
      this.saved = competitionKeys.map((k) => port.getItem(k));
      for (const [index, raw] of this.saved.entries()) {
        const slot = readSlot(raw);
        if (raw !== null && !slot) this.notice = 'recovered';
        if (slot && slot.sequence > this.sequence) {
          this.sequence = slot.sequence;
          this.next = 1 - index;
          this.current = slot.results;
        }
      }
      if (this.notice === 'recovered' && !this.sequence) {
        this.notice = 'invalid';
        if (this.saved[0] === null) this.next = 1;
      }
    } catch {
      this.notice = 'tab';
    }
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
      if (competitionKeys.some((k, i) => port.getItem(k) !== this.saved[i])) {
        this.notice = 'conflict';
        return;
      }
      const slot = { sequence: this.sequence + 1, results };
      const raw = JSON.stringify({ version, ...slot, check: checksum(slot) });
      const key = competitionKeys[this.next]!;
      port.setItem(key, raw);
      this.saved[this.next] = raw;
      this.next = 1 - this.next;
      this.sequence = slot.sequence;
      // Explicit fresh start succeeded. Discard a second unreadable slot
      // only now, so a failed write leaves the originals intact for retry.
      if (this.sequence === 1 && this.saved[this.next] !== null) {
        port.removeItem(competitionKeys[this.next]!);
        this.saved[this.next] = null;
      }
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

// Run in an extracted 1.77.0 checkout. Never synthesize an old checksum with
// the candidate's reader.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { CompetitionBook } from '../../src/competition-store';
import { newCrown } from '../../src/shared/circuit/championship';
import { RivalStore } from '../../src/mountain-rival-store';
import { RivalSeries } from '../../src/shared/mountain-rivals';
import { parseTrack } from '../../src/shared/circuit/track';
import { DEFAULT_SETTINGS } from '../../src/shared/driver-settings';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
assert.equal(version, '1.77.0');
const records = new Map<string, string>();
const globalStorage = {
  getItem: (k: string) => records.get(k) ?? null,
  setItem: (k: string, v: string) => records.set(k, v),
  removeItem: (k: string) => records.delete(k),
};
Object.defineProperty(globalThis, 'localStorage', { value: globalStorage, configurable: true });
const book = new CompetitionBook();
assert(
  book.recordHeat(newCrown('one', 26003), {
    id: 'gp',
    times: [28802, 27001, 31608, 30018],
    ranks: [2, 1, 4, 3],
  }),
);
assert(book.recordRival({ rival: 0, leader: 1, winner: 0, reason: 'pass', round: 1 }));
const track = parseTrack(JSON.parse(readFileSync('public/circuits/haruna.json', 'utf8')), 'haruna');
const store = new RivalStore(track, DEFAULT_SETTINGS),
  series = new RivalSeries('gc8', 'evo6', 'late_night');
assert(series.settle(series.begin(), { winner: 0, decision: 'pass' }));
store.save(series);
assert.equal(records.size, 3);
writeFileSync(process.argv[2]!, JSON.stringify({ version, records: Object.fromEntries(records) }));

import type { Race } from './core/competition/race';
import { Battle } from './core/competition/battle';
import { openCompetition, type CompetitionBook } from './competition-store';
import type { Setup } from './shared/circuit/setup';
import { newCrown, nextHeat, finishHeat, type Crown } from './shared/circuit/championship';
import { eventSetup, type EventPage } from './shared/circuit/events';
import { challengeResult, rivalDuel, rivals } from './shared/circuit/rivals';
import type { Contest } from './shared/circuit/contest';

export class CompetitionLobby {
  readonly book = openCompetition();
  page: EventPage;
  constructor(solo: Setup) {
    const { crown, rivals: progress } = this.book.results;
    this.page = {
      tab: 'crown',
      model: crown?.model ?? (solo.group === 'legends' ? solo.legend : solo.car),
      selected: Math.min(rivals.length - 1, progress.cleared),
      leader: 1,
      reset: false,
    };
  }
  enter(solo: Setup) {
    const { page, book } = this;
    if (book.notice === 'invalid' || page.reset) return null;
    if (page.tab === 'crown') {
      const series = book.results.crown ?? newCrown(page.model);
      const next = nextHeat(series);
      if (!next) return null;
      return new EventSession(book, eventSetup(next.id, series.model, solo), next.contest, series);
    }
    if (page.selected > book.results.rivals.cleared) return null;
    const { id, model } = rivals[page.selected]!;
    return new EventSession(
      book,
      eventSetup(id, model, solo),
      rivalDuel(page.selected, page.leader),
      null,
    );
  }
}

export class EventSession {
  private recorded = false;
  pending = false;
  unlocked = false;
  constructor(
    readonly book: CompetitionBook,
    readonly setup: Setup,
    readonly contest: Contest,
    readonly series: Crown | null,
  ) {}

  rematch() {
    this.recorded = this.unlocked = false;
  }

  // An event can enter the result view several times (e.g. a window resize).
  // Capture the finish once and keep the score independent of UI refreshes.
  resolve(game: Race | Battle, redraw: () => void) {
    if (!game.results || this.recorded) return;
    this.recorded = true;
    if (game instanceof Battle) {
      this.unlocked = this.book.recordRival(challengeResult(game.judge));
      return;
    }
    const commit = () => this.book.recordHeat(this.series!, finishHeat(this.setup.id, game.board));
    if (!game.board.pending) {
      commit();
      return;
    }
    this.pending = true;
    const drain = () => {
      if (game.settle(500)) {
        setTimeout(drain, 0);
        return;
      }
      commit();
      this.pending = false;
      redraw();
    };
    setTimeout(drain, 0);
  }
}

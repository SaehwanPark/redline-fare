import { competitionCar } from './shared/circuit/setup';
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
      model: crown?.model ?? competitionCar(solo),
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
  resolve(game: Race | Battle) {
    if (!game.results || this.recorded || (!(game instanceof Battle) && game.settling)) return;
    this.recorded = true;
    if (game instanceof Battle) {
      this.unlocked = this.book.recordRival(challengeResult(game.judge));
      return;
    }
    this.book.recordHeat(this.series!, finishHeat(this.setup.id, game.board));
  }
}

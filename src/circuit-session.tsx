import type { TrophyPlace } from './shared/trophies';
import { trophyCircuit } from './shared/trophy-setup';
import { courseMap } from './course-map-store';
import { render } from 'preact';
import { CompetitionLobby } from './competition-session';
import { drive } from './circuit-drive';
import { EventsMenu } from './hud/EventsMenu';
import { CircuitMenu } from './hud/CircuitMenu';
import { moveInMenu, watchPad } from './input/gamepad-menu';
import { battleChoice, raceChoice, type Contest } from './shared/circuit/contest';
import { readLap, readSetup, readEntry } from './circuit-store';
import { loadBoundBest } from './ghost-store';
import type { DriverSettings } from './shared/driver-settings';
import { nextGhost } from './shared/circuit/challenge';
import { recordKey, type Setup } from './shared/circuit/setup';
import { parseTrack } from './shared/circuit/track';
import index from './data/generated/circuit-index.json';

export function visitCircuit(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  pick?: TrophyPlace,
) {
  return new Promise<void>((resolve) => {
    const prior = readSetup();
    let setup = pick ? trophyCircuit(prior, pick) : prior,
      loading = false,
      failed = false;
    let contest: Contest | null = null;
    // All competitions in this visit share a level. Never write the city's
    // volume or a music preference into a solo setup or event result.
    const preset = Math.round(settings.mix.radio * 100);
    const music = { initial: preset, level: preset };

    let lobby: CompetitionLobby | null = null;
    const lastDuel = readEntry('battle'),
      lastRace = readEntry('race');
    let duel = lastDuel?.contest.kind === 'battle' ? lastDuel.contest : battleChoice;
    let race = lastRace?.contest.kind === 'race' ? lastRace.contest : null;
    let duelSetup: Setup | null = lastDuel?.setup ?? null;
    let raceSetup: Setup | null = lastRace?.setup ?? null;
    function selected() {
      if (lobby || !contest) return setup;
      return (contest.kind === 'battle' ? duelSetup : raceSetup) ?? setup;
    }
    let menuId = 0;
    function events() {
      lobby = new CompetitionLobby(setup);
      failed = false;
      menu();
    }
    function selectContest(next: Contest | null) {
      if (next?.kind === 'battle') {
        if (next === battleChoice) next = duel;
        else duel = next;
        duelSetup ??= { ...setup };
      } else if (next?.kind === 'race' && contest?.kind !== 'race') {
        raceSetup ??= { ...setup };
        next = race ?? raceChoice(raceSetup.id);
      }
      if (next?.kind === 'race') race = next;
      contest = next;
      failed = false;
      menu();
    }
    let onPad: (pressed: number) => void = setupPad;
    const unwatch = watchPad((pressed) => {
      if (!loading) onPad(pressed);
    });
    function setupPad(pressed: number) {
      const root = hud.querySelector('.ct-menu');
      if (!root) return;
      if (pressed & (1 << 9)) void go();
      else if (!lobby && !contest && setup.attack && pressed & 4) change(nextGhost(setup));
      else moveInMenu(root, pressed, back, go);
    }
    function change(s: Setup) {
      if (s.id !== selected().id && contest?.kind === 'race')
        contest = race = { ...contest, laps: raceChoice(s.id).laps };
      if (contest?.kind === 'battle') duelSetup = s;
      else if (contest?.kind === 'race') raceSetup = s;
      else {
        setup = s;
        duelSetup = null;
        raceSetup = null;
        race = null;
      }
      failed = false;
      menu();
    }
    function back() {
      if (loading) return;
      if (lobby) {
        const cancel = lobby.page.reset;
        if (cancel) lobby.page.reset = false;
        else lobby = null;
        failed = false;
        menu();
        if (!cancel) hud.querySelector<HTMLButtonElement>('.ct-events-link')?.focus();
        return;
      }
      window.removeEventListener('keydown', key);
      menuId++;
      unwatch();
      render(null, hud);
      resolve();
    }
    function key(e: KeyboardEvent) {
      if (
        loading ||
        e.repeat ||
        e.defaultPrevented ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.code === 'Escape') {
        // Cancel only the setup menu, even if the trophy dialog remounts in this task.
        e.preventDefault();
        back();
        return;
      } else if (!lobby && courseMap.shortcut(e)) {
        e.preventDefault();
        menu();
      } else if (
        e.target instanceof HTMLSelectElement &&
        !(e.code === 'KeyN' && e.target.matches('.guide-mode'))
      )
        return;
      else if (lobby) {
        if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) void go();
      } else if (e.code === 'KeyB') selectContest(battleChoice);
      else if (e.code === 'KeyN') change({ ...selected(), guide: !selected().guide });
      else if (!contest && setup.attack && e.code === 'KeyG') change(nextGhost(setup));
      else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) void go();
    }
    function menu() {
      onPad = setupPad;
      window.addEventListener('keydown', key);
      const map = index[selected().id];
      const token = ++menuId;
      if (lobby) {
        const { book, page } = lobby;
        const redraw = () => {
          failed = false;
          menu();
        };
        render(
          <EventsMenu
            en={settings.language === 'en'}
            page={page}
            crown={book.results.crown}
            progress={book.results.rivals}
            notice={book.notice}
            loading={loading}
            failed={failed}
            change={(fields) => {
              Object.assign(page, fields);
              redraw();
            }}
            go={go}
            back={back}
            retry={() => {
              book.retry();
              redraw();
            }}
            resetCrown={() => {
              if (page.reset) book.resetCrown();
              page.reset = !page.reset;
              redraw();
            }}
            startFresh={() => {
              book.startFresh();
              redraw();
            }}
          />,
          hud,
        );
        return;
      }
      const k = recordKey(selected(), map.version, settings);
      const best = contest ? null : readLap(k, map.length);
      const show = (seconds: number) =>
        render(
          <CircuitMenu
            refresh={menu}
            contest={contest}
            music={music}
            setMusic={(value) => {
              music.level = value;
              menu();
            }}
            events={events}
            selectContest={selectContest}
            language={settings.language}
            setup={selected()}
            best={seconds}
            loading={loading}
            failed={failed}
            change={change}
            back={back}
            go={go}
          />,
          hud,
        );
      show(best?.time ?? Infinity);
      if (!loading && !contest && setup.group !== 'road' && setup.attack)
        void loadBoundBest(k, map.length).then(({ lap }) => {
          if (menuId === token && lap && lap.time !== (best?.time ?? Infinity)) show(lap.time);
        });
    }
    async function go() {
      if (loading) return;
      const event = lobby?.enter(setup) ?? null;
      if (lobby && !event) return;
      const id = event?.setup.id ?? selected().id;
      loading = true;
      failed = false;
      menu();
      try {
        const response = await fetch('./circuits/' + id + '.json', {
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error('Track unavailable');
        const track = parseTrack(await response.json(), id);
        if (track.version !== index[id].version || track.length !== index[id].length)
          throw new Error('Unexpected layout');
        onPad = await drive(
          canvas,
          hud,
          settings,
          selected(),
          music,
          track,
          event?.contest ?? contest,
          event,
          menu,
          () => {
            setup = { ...setup, practice: null, attack: true };
            void go();
          },
        );
        window.removeEventListener('keydown', key);
      } catch {
        failed = true;
        loading = false;
        menu();
      }
      loading = false;
    }
    menu();
  });
}

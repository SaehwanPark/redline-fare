import { render } from 'preact';
import { openCenter } from './center';
import { openRoad } from './road-session';
import type { DriverSettings } from './shared/driver-settings';
import type { ProgressionState } from './shared/progression';
import type { SaveIssue } from './shared/phase2-types';

export type SchoolPage = 'practice' | 'skills' | 'road';
export type Destination = SchoolPage | 'home' | 'shift';
export interface SchoolActions {
  go(page: Destination, options?: URLSearchParams): void;
  complete(exam: 'skills' | 'road'): SaveIssue;
  readonly license: ProgressionState['license'];
  readonly pausedShift: boolean;
}

export function schoolPage(value: string | null): SchoolPage | null {
  return value === 'practice' || value === 'skills' || value === 'road' ? value : null;
}

// Keep the same tab and store through every transition, including quota failures.
export async function runSchool(
  canvas: HTMLElement,
  hud: HTMLElement,
  settings: DriverSettings,
  read: () => ProgressionState,
  complete: SchoolActions['complete'],
  first: SchoolPage,
  pausedShift = false,
  skip = false,
) {
  let page: Destination = first;
  let options = new URLSearchParams(location.search);
  if (skip) options.set('skip', '1');
  const seed = options.get('seed');
  while (page !== 'home' && page !== 'shift') {
    if (page === 'road' && read().license === 'learner') page = 'skills';
    options.set('center', page);
    if (seed !== null) options.set('seed', seed);
    history.replaceState(null, '', '?' + options.toString());
    let go!: SchoolActions['go'];
    const next = new Promise<Destination>((resolve) => {
      go = (target, params) => {
        options = params ?? new URLSearchParams();
        resolve(target);
      };
    });
    const actions: SchoolActions = {
      go,
      complete,
      license: read().license,
      pausedShift,
    };
    const dispose =
      page === 'road'
        ? await openRoad(canvas, hud, settings, actions)
        : await openCenter(canvas, hud, settings, read(), page === 'practice', actions);
    page = await next;
    dispose();
    render(null, hud);
  }
  const url = new URL(location.href);
  url.search = seed === null ? '' : '?seed=' + encodeURIComponent(seed);
  history.replaceState(null, '', url);
  return page;
}

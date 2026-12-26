import type { Plugin } from 'vite';
import type { TrophyStore } from '../../src/trophy-store';

declare global {
  interface Window {
    awards: TrophyStore;
  }
}

export const trophyProbe: Plugin = {
  name: 'trophy-test',
  enforce: 'pre',
  transform(source, id) {
    if (id.endsWith('/src/trophy-store.ts')) return source + '\nwindow.awards=trophies;';
  },
};

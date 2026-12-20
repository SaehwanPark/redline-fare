import type { TireCue } from '../shared/tire-feedback';
import { textFor, type Message } from './messages';
import type { Language } from '../shared/driver-settings';

const labels: Record<Exclude<TireCue, 'quiet'>, Message> = {
  spin: 'Wheelspin',
  lock: 'Lockup',
  slide: 'Skid',
  scrub: 'Scrub',
};

export function TireStatus({ cue, language }: { cue: TireCue; language: Language }) {
  if (cue === 'quiet') return null;
  const message = textFor(language)(labels[cue]);
  return cue === 'scrub' ? (
    <b>{message}</b>
  ) : (
    <b class="is-red" data-skid={cue}>
      {message}
    </b>
  );
}

import type { Language } from '../shared/driver-settings';
import type { HudActions } from './App';
import { useText } from './messages';

export function LanguagePicker({
  value,
  change,
}: {
  value: Language;
  change: HudActions['onChangeSettings'];
}) {
  const t = useText();
  return (
    <div role="group" class="language-picker" aria-label={t('Language')}>
      <button
        type="button"
        lang="ko"
        aria-pressed={value === 'ko'}
        onClick={() => change({ language: 'ko' })}
      >
        한국어
      </button>
      <button
        type="button"
        lang="en"
        aria-pressed={value === 'en'}
        onClick={() => change({ language: 'en' })}
      >
        English
      </button>
    </div>
  );
}

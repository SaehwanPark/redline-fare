import './corner-advice.css';
import { chooseGuide, guideMode, type GuideMode, type GuideOptions } from '../shared/circuit/guide';

interface Props {
  en: boolean;
  options: GuideOptions;
  disabled?: boolean;
  change: (v: GuideOptions) => void;
}
export function GuidePicker({ en, options, disabled, change }: Props) {
  return (
    <label class="guide-picker">
      <span>{en ? 'Guide' : '안내'}</span> <kbd>N</kbd>
      <select
        class="guide-mode"
        aria-label={en ? 'Corner guide' : '코너 안내'}
        disabled={disabled}
        value={guideMode(options)}
        aria-keyshortcuts="N"
        onChange={(e) => change(chooseGuide(options, e.currentTarget.value as GuideMode))}
      >
        <option value="off">{en ? 'Off' : '끄기'}</option>
        <option value="compact">{en ? 'Compact' : '간결'}</option>
        <option value="detail">{en ? 'Detailed' : '자세히'}</option>
      </select>
    </label>
  );
}

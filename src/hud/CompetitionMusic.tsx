export interface MusicLevel {
  readonly initial: number;
  level: number;
}

interface Props {
  en: boolean;
  music: Readonly<MusicLevel>;
  change: (level: number) => void;
  failed?: boolean;
  resume?: () => void;
}

export function CompetitionMusic({ en, music, change, failed, resume }: Props) {
  const label = en ? 'Race music' : '대회 음악';
  const levels = [0, 15, 30, 45, 60, 75, 90, 100];
  if (!levels.includes(music.initial)) {
    levels.push(music.initial);
    levels.sort((a, b) => a - b);
  }
  return (
    <label class="ct-music">
      {failed ? (en ? 'Music unavailable' : '음악 로드 실패') : label}
      <select
        class="ct-music-level"
        value={music.level}
        aria-label={label}
        onKeyDown={(e) => {
          if (resume && !e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) {
            e.preventDefault();
            e.stopPropagation();
            resume();
          }
        }}
        onChange={(e) => change(Number(e.currentTarget.value))}
      >
        {levels.map((level) => (
          <option value={level}>{level ? level + '%' : en ? 'Off' : '끄기'}</option>
        ))}
      </select>
    </label>
  );
}

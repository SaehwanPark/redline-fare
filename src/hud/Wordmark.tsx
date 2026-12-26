import { useContext } from 'preact/hooks';
import { Locale, textFor } from './messages';

export function Wordmark({ small = false }: { small?: boolean }) {
  const language = useContext(Locale);
  const t = textFor(language);
  return (
    <img
      src={'./drive-lets-drive-' + language + '.svg'}
      alt={small ? '' : t("Drive, Let's Drive!")}
      width={small ? 148 : 464}
      height={small ? 71 : 224}
    />
  );
}

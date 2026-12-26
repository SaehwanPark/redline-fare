import type { Language } from '../shared/driver-settings';

// Keep a failed result reachable after a course change or a return to the title.
export function trophyNotice(language: () => Language, retry: () => Promise<boolean>) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'trophy-retry';
  button.setAttribute('aria-live', 'polite');
  button.addEventListener('click', async () => {
    button.disabled = true;
    const done = await retry();
    button.disabled = false;
    if (done) button.remove();
  });
  return (count: number) => {
    if (!count) {
      button.remove();
      return;
    }
    button.textContent =
      language() === 'en' ? 'Trophy not saved · Retry' : '트로피 미저장 · 다시 저장';
    if (!button.isConnected) document.body.append(button);
  };
}

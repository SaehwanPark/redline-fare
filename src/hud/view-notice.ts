import type { DriveView } from '../shared/drive-view';

const labels = {
  chase: ['추적', 'Chase'],
  hood: ['보닛', 'Hood'],
  cockpit: ['운전석', 'Cockpit'],
} as const;
export function viewLabel(view: DriveView, en: boolean) {
  return labels[view][en ? 1 : 0];
}
let message: HTMLElement | undefined;
let expires: number | undefined;
export function dismissView() {
  window.clearTimeout(expires);
  message?.remove();
  message = undefined;
}
export function viewNotice(
  mode: DriveView,
  fov: number,
  en: boolean,
  temporary: boolean,
  failed = false,
) {
  dismissView();
  message = document.createElement('div');
  message.className = 'view-notice';
  message.setAttribute('role', 'status');
  message.dataset.view = mode;
  message.textContent = failed
    ? en
      ? 'Cockpit unavailable · Chase camera'
      : '운전석 로드 실패 · 추적 시점'
    : viewLabel(mode, en) +
      (mode === 'cockpit'
        ? ' · ' + fov + '°  ' + (en ? '[ ] Adjust  \\ Reset' : '[ ] 조절  \\ 기본값')
        : '') +
      (temporary ? (en ? ' · Session only' : ' · 이번 주행만') : '');
  document.body.append(message);
  expires = window.setTimeout(dismissView, 2300);
}

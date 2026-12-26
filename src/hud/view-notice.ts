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
let rear: HTMLElement | undefined;
export function rearNotice(held: boolean, en: boolean) {
  rear?.remove();
  rear = undefined;
  if (!held) return;
  rear = document.createElement('div');
  rear.className = 'rear-notice';
  rear.setAttribute('role', 'status');
  rear.textContent = en ? 'Rear view' : '후방 보기';
  document.body.append(rear);
}
export function meterNotice(hidden: boolean, en: boolean, temporary: boolean) {
  toast(
    (en
      ? hidden
        ? 'Instruments off · I'
        : 'Instruments on · I'
      : hidden
        ? '하단 계기 끔 · I'
        : '하단 계기 켬 · I') + sessionHint(temporary, en),
  );
}
function sessionHint(temporary: boolean, en: boolean) {
  return temporary ? (en ? ' · Session only' : ' · 이번 주행만') : '';
}
function toast(text: string, mode?: DriveView) {
  dismissView();
  message = document.createElement('div');
  message.className = 'view-notice';
  message.setAttribute('role', 'status');
  if (mode) message.dataset.view = mode;
  message.textContent = text;
  document.body.append(message);
  expires = window.setTimeout(dismissView, 2300);
}
export function viewNotice(
  mode: DriveView,
  fov: number,
  en: boolean,
  temporary: boolean,
  failed = false,
) {
  toast(
    failed
      ? en
        ? 'Cockpit unavailable · Chase camera'
        : '운전석 로드 실패 · 추적 시점'
      : viewLabel(mode, en) +
          (mode === 'cockpit'
            ? ' · ' + fov + '°  ' + (en ? '[ ] Adjust  \\ Reset' : '[ ] 조절  \\ 기본값')
            : '') +
          sessionHint(temporary, en),
    mode,
  );
}

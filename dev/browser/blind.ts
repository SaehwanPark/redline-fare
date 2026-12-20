import { VEHICLE_PRESETS, VEHICLE_PRESET_ORDER, type VehicleId } from '../../src/shared/presets';

const ui = <E extends HTMLElement = HTMLElement>(id: string) => document.querySelector<E>(id)!;
const setup = ui<HTMLFormElement>('#setup');
const frame = ui<HTMLIFrameElement>('iframe');
const finish = ui<HTMLButtonElement>('#finish');
const note = ui<HTMLTextAreaElement>('#note');
const status = ui('#status');
const order: VehicleId[] = [];
const empty = () => ({ movingMs: 0, peakKmh: 0, throttleMs: 0, brakingMs: 0, steeringMs: 0 });
type Trial = ReturnType<typeof empty> & { vehicle: string; note: string };
const results: Trial[] = [];
let stats = empty();
let timer = 0;

// Operate the Mini garage using the existing UI. This page is only served by
// Vite's dev server and never writes a save or exports input events.
async function prepare(id: VehicleId) {
  const doc = frame.contentDocument!;
  const wait = async (selector: string) => {
    for (let n = 0; n < 300; n++) {
      const found = doc.querySelector<HTMLElement>(selector);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw Error('게임 화면을 불러오지 못했습니다.');
  };
  const style = doc.createElement('style');
  style.textContent =
    '.hud-top-right-col,.hud-perf,.hud-hint,.hud-rpm-meta span:first-child,.lil-gui {display:none!important}';
  doc.head.append(style);
  const group = await wait('[aria-label="Drivetrain quick select"]');
  group.querySelector<HTMLElement>('button:last-child')!.click();
  await wait('.hud-vehicle-card');
  const card = Array.from(doc.querySelectorAll<HTMLButtonElement>('.hud-vehicle-card')).find(
    (el) => el.querySelector('strong')?.textContent === VEHICLE_PRESETS[id].name,
  );
  if (!card || card.disabled) throw Error('비교 차량을 선택하지 못했습니다.');
  card.click();
  await wait('.hud-vehicle-card.is-active');
  (await wait('.hud-garage-header-right button')).click();
  const name = await wait('.hud-rpm-meta span');
  // Preact refreshes the gauges on the next render.
  for (let i = 0; i < 50 && name.textContent !== VEHICLE_PRESETS[id].name; i++)
    await new Promise((resolve) => setTimeout(resolve, 30));
  if (name.textContent !== VEHICLE_PRESETS[id].name)
    throw Error('차량 변경을 확인하지 못했습니다.');
  const keys = new Set<string>();
  const win = frame.contentWindow!;
  win.addEventListener(
    'keydown',
    (e) => {
      if (['KeyF', 'KeyG', 'KeyL', 'KeyT', 'Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
        e.stopImmediatePropagation();
        return;
      }
      if (
        [
          'KeyW',
          'KeyS',
          'KeyA',
          'KeyD',
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
        ].includes(e.code)
      )
        keys.add(e.code);
    },
    true,
  );
  win.addEventListener('keyup', (e) => keys.delete(e.code));
  win.addEventListener('blur', () => keys.clear());
  const speed = await wait('.hud-speed');
  frame.style.visibility = 'visible';
  win.focus();
  status.textContent = '같은 길에서 조작을 비교하세요.';
  let last = performance.now();
  timer = window.setInterval(() => {
    const now = performance.now();
    const dt = Math.round(now - last);
    last = now;
    if (document.hidden || doc.querySelector('[role="dialog"]') || dt > 500) return;
    const kmh = Number(speed.textContent);
    stats.peakKmh = Math.max(stats.peakKmh, kmh);
    if (kmh > 0) stats.movingMs += dt;
    if (keys.has('KeyW') || keys.has('ArrowUp')) stats.throttleMs += dt;
    if (keys.has('KeyS') || keys.has('ArrowDown')) stats.brakingMs += dt;
    if (keys.has('KeyA') || keys.has('KeyD') || keys.has('ArrowLeft') || keys.has('ArrowRight'))
      stats.steeringMs += dt;
    if (stats.movingMs > 0) finish.disabled = false;
  }, 100);
}

function start() {
  stats = empty();
  finish.disabled = true;
  ui('#review').hidden = true;
  ui('#run').hidden = false;
  ui('#progress').textContent = '주행 ' + (results.length + 1) + ' / 4';
  status.textContent = '차량을 준비하고 있습니다.';
  frame.style.visibility = 'hidden';
  frame.onload = () =>
    void prepare(order[results.length]!).catch((error: Error) => {
      status.textContent = error.message + ' 새로고침 후 다시 시도하세요.';
    });
  frame.src = '/?track=mini_city';
}

setup.onsubmit = (e) => {
  e.preventDefault();
  const selected = ui<HTMLSelectElement>('#drive').value;
  const pair = VEHICLE_PRESET_ORDER.filter(
    (id) => VEHICLE_PRESETS[id].drivetrain.type === selected,
  );
  if (crypto.getRandomValues(new Uint8Array(1))[0]! % 2) pair.reverse();
  order.push(...pair, ...pair.reverse());
  ui('#intro').hidden = setup.hidden = true;
  ui('#progress').hidden = false;
  start();
};

finish.onclick = () => {
  clearInterval(timer);
  frame.onload = null;
  frame.src = 'about:blank';
  ui('#run').hidden = true;
  ui('#review').hidden = false;
  ui('#next').textContent = results.length === 3 ? '기록하고 차종 공개' : '기록하고 다음 주행';
  note.focus();
};

ui<HTMLFormElement>('#notes').onsubmit = (e) => {
  e.preventDefault();
  if (!note.value.trim()) return;
  const vehicle = VEHICLE_PRESETS[order[results.length]!].name;
  results.push({ ...stats, vehicle, note: note.value.trim() });
  note.value = '';
  if (results.length < order.length) return start();
  ui('#review').hidden = true;
  ui('#results').hidden = false;
  for (const r of results) {
    const row = document.createElement('li');
    const sec = (ms: number) => (ms / 1000).toFixed(1) + '초';
    row.textContent =
      r.vehicle +
      ' · ' +
      r.peakKmh +
      ' km/h · 이동 ' +
      sec(r.movingMs) +
      '\n가속 ' +
      sec(r.throttleMs) +
      ' · 제동 ' +
      sec(r.brakingMs) +
      ' · 조향 ' +
      sec(r.steeringMs) +
      '\n' +
      r.note;
    ui('ol').append(row);
  }
};

ui('#again').onclick = () => location.reload();
ui('#download').onclick = () => {
  const a = document.createElement('a');
  a.download = 'philly-fare-comparison.json';
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

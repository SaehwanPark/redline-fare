import { exercises, measure } from '../grip-lab';
const select = document.querySelector('select')!;
const link = document.querySelector('a')!;
const output = document.querySelector('output')!;
const ctx = document.querySelector('canvas')!.getContext('2d')!;
for (const name of exercises) select.add(new Option(name));
let last: Awaited<ReturnType<typeof measure>>;
async function run(play = false) {
  const name = exercises[select.selectedIndex]!;
  const data = await measure(name, 'Comfort', 'asphalt', play ? last.inputs : undefined);
  const { result: r, telemetry } = data;
  if (play && JSON.stringify(last.telemetry) !== JSON.stringify(telemetry))
    throw Error('Replay mismatch');
  last = data;
  URL.revokeObjectURL(link.href);
  link.download = name + '.json';
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  ctx.clearRect(0, 0, 850, 280);
  ctx.fillStyle = '#a2b7c8';
  ctx.fillRect(0, 260 - 0.28 * 220, 850, 1);
  ctx.font = '16px system-ui';
  for (const [col, color, label] of [
    [0, '#60edcc', 'km/h ÷ 120'],
    [1, '#ffb45b', 'Slip (0.28)'],
    [3, '#76adff', 'TCS'],
    [4, '#ff7189', 'Skid'],
  ] as const) {
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.fillText(label, 12 + col * 155, 24);
    ctx.beginPath();
    telemetry.forEach((row, i) =>
      ctx.lineTo(
        (i * 850) / telemetry.length,
        260 - row[col]! * (col === 0 ? 220 / 120 : col === 3 ? 185 : 220),
      ),
    );
    ctx.stroke();
  }
  output.textContent =
    (play ? '재생 일치 · ' : '') +
    '최고 슬립 ' +
    r.peak +
    ' · 초과 ' +
    r.spin +
    's · TCS ' +
    r.tcs +
    's · Skid ' +
    r.skid +
    's · 종료 ' +
    r.kmh +
    ' km/h';
}
select.onchange = () => void run();
document.querySelector('#run')!.addEventListener('click', () => void run());
document.querySelector('#play')!.addEventListener('click', () => void run(true));
void run();

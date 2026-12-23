import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { legends, legendPreset } from '../../src/shared/circuit/legends';

const car = legends.find((k) => k === process.argv[2]);
assert(car);
const spec = legendPreset(car);
assert(spec.track?.hybrid);
const root = process.argv[3] ?? 'docs/data/legends/' + car;
const file = JSON.parse(readFileSync(root + '/audio.json', 'utf8'));
const rows: number[][] = file.webgpu.samples.slice(0, 81);
const control = (r: number[]) => r.slice(0, 21);
assert.deepEqual(rows.map(control), file.webgl2.samples.slice(0, 81).map(control));
assert(
  rows.every(
    (r, i) =>
      r[0] === 24 * i + 2 &&
      r[11]! * r[12]! === 0 &&
      Math.abs(r[16]! + r[17]! + r[18]! - r[11]!) < 1e-7,
  ),
);
const ink = '#182e3b',
  front = '#00758d',
  rear = '#aa3d20',
  crank = '#6d47a5',
  regen = '#146442',
  grid = '#cedce1';
const parts = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="555" viewBox="0 0 1040 555" role="img">',
  '<title>하이브리드 직선 시험</title><desc>1초에 가속한 뒤 10초에 가속 페달을 놓고 11초부터 제동한다. 위는 구동, 아래는 회수 출력이며 중간 띠는 날개 개방률이다.</desc>',
  '<rect width="1040" height="555" fill="#fbfcfd"/>',
  '<g font-family="system-ui, sans-serif" font-size="16" fill="' + ink + '">',
];
function label(
  x: number,
  y: number,
  text: string,
  fill = ink,
  anchor = 'start',
  size = 16,
  weight = 500,
) {
  parts.push(
    `<text x="${x}" y="${y}" fill="${fill}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}">${text}</text>`,
  );
}
const x = (i: number) => 104 + 11 * i;
label(34, 41, '구동과 에너지 회수', ink, 'start', 26, 700);
label(984, 40, spec.name + '   /   0.2초 간격', '#405b6b', 'end');
const max = Math.ceil(spec.track.hybrid.engineKW / 100) * 100;
const rec = Math.ceil(spec.track.electric!.chargeKW / 100) * 100;
const top = 114,
  base = 289,
  low = 385,
  end = 482;
for (let i = 0; i <= 80; i += 10) {
  parts.push(`<path d="M${x(i)} ${top}V${end}" stroke="${grid}"/>`);
  label(x(i), 518, String(i / 5) + (i === 80 ? '초' : ''), '#486471', 'middle');
}
function gridline(y: number, text: string) {
  parts.push(`<path d="M104 ${y}H984" stroke="${grid}"/>`);
  label(88, y + 5, text, ink, 'end');
}
for (const n of [0, 0.5, 1]) {
  gridline(base - (base - top) * n, String(n * max));
  gridline(end - (end - low) * n, String(n * rec));
}
function series(column: number, isRecovery: boolean, name: string, color: string, legendX: number) {
  const y = isRecovery ? end : base;
  const step = isRecovery ? (end - low) / rec : (base - top) / max;
  const points = rows.map((r, i) => x(i) + ',' + (y - step * r[column]!).toFixed(2));
  const legendY = isRecovery ? 361 : 85;
  parts.push(`<path d="M${legendX} ${legendY - 5}h24" stroke="${color}" stroke-width="4"/>`);
  label(legendX + 34, legendY, name, color);
  // Omit the idle baseline so the zero traces cannot obscure one another.
  for (let i = 1; i < rows.length; i++) {
    if (rows[i - 1]![column] === 0 && rows[i]![column] === 0) continue;
    const from = i - 1;
    while (i < rows.length - 1 && rows[i]![column]! > 0) i++;
    const path = points.slice(from, i + 1).join(' ');
    parts.push(
      `<path d="M${path}" fill="none" stroke="${color}" stroke-width="3.5" stroke-linejoin="round"/>`,
    );
  }
}
label(88, 85, '구동 kW', ink, 'end', 16, 700);
label(88, 361, '회수 kW', ink, 'end', 16, 700);
series(15, false, '엔진', rear, 120);
series(16, false, '전륜 모터', front, 232);
if (spec.track.hybrid.crankKW) series(17, false, '크랭크 모터', crank, 386);
series(19, true, '배기 발전', rear, 120);
series(12, true, '회생 제동', regen, 266);
label(88, 322, 'DRS', ink, 'end');
parts.push('<path d="M104 316H984" stroke="#e4ebee" stroke-width="12"/>');
for (const [i, row] of rows.entries())
  if (row[13]! > 0)
    parts.push(
      `<rect x="${x(i)}" y="310" width="11" height="12" fill="${ink}" opacity="${row[13]}"/>`,
    );
for (const [sec, text] of [
  [1, '가속'],
  [10, '타력'],
  [11, '제동'],
] as const) {
  parts.push(
    `<path d="M${x(sec * 5)} ${top - 15}V${end}" stroke="#4d6272" stroke-dasharray="3 5"/>`,
  );
  label(x(sec * 5) + 8, top + 24, text, '#4d6272');
}
const reverse = rows.findIndex((r) => r[2]! < 0 && r[15]! > 0);
if (reverse >= 0) label(x(reverse), base - 16, 'R', rear, 'middle');
parts.push('</g></svg>');
writeFileSync(root + '/power.svg', parts.join('\n') + '\n');

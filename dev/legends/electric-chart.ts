import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// The chart uses the public control samples, not values from a separate run.
const root = process.argv[2] ?? 'docs/data/legends/idr';
const file = JSON.parse(readFileSync(root + '/audio.json', 'utf8'));
const samples: number[][] = file.webgpu.samples.slice(0, 81);
assert.deepEqual(
  samples.map((c) => c.slice(0, 15)),
  file.webgl2.samples.slice(0, 81).map((c: number[]) => c.slice(0, 15)),
);
assert(samples.every((r, i) => r[0] === 24 * i + 2 && r[3] === r[10] && r[11]! * r[12]! === 0));
const ink = '#152c40',
  grid = '#d5e0e7',
  blue = '#006597',
  green = '#00745a',
  orange = '#ac4210';
const parts = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="478" viewBox="0 0 1000 478" role="img">',
  '<title>전기 프로토타입 직선 시험</title><desc>정지 후 가속하면서 항력 저감 장치가 열리고, 10초에 타력으로 바뀌면 닫힌다. 11초 제동부터 회생이 시작된다.</desc>',
  '<rect width="1000" height="478" fill="#fbfcfe"/>',
  '<g font-family="system-ui, sans-serif" font-size="15" fill="' + ink + '">',
  '<text x="34" y="40" font-size="24" font-weight="700">직선 가속과 제동</text>',
  '<text x="960" y="40" text-anchor="end" fill="#476172">전동 프로토타입 · 0.2초 간격</text>',
];
const x = (i: number) => 104 + i * 10.5;
for (let i = 0; i <= 80; i += 10) {
  parts.push(
    '<path d="M' + x(i) + ' 70V409" stroke="' + grid + '"/>',
    '<text text-anchor="middle" x="' +
      x(i) +
      '" y="444">' +
      i / 5 +
      (i === 80 ? '초' : '') +
      '</text>',
  );
}
function rule(y: number, label: string) {
  parts.push(
    '<path d="M104 ' + y + 'H944" stroke="' + grid + '"/>',
    '<text x="88" y="' + (y + 5) + '" text-anchor="end">' + label + '</text>',
  );
}
rule(84, '250');
rule(184, '0');
rule(277, '500');
rule(355, '0');
rule(405, '−320');
function line(column: number, base: number, scale: number, tint: string) {
  const d = samples.map((r, i) => x(i) + ',' + (base - scale * r[column]!).toFixed(2)).join(' ');
  parts.push(
    '<path d="M' +
      d +
      '" fill="none" stroke="' +
      tint +
      '" stroke-width="3.5" stroke-linejoin="round"/>',
  );
}
for (const [i, c] of samples.entries())
  if (c[13]! > 0)
    parts.push(
      '<rect x="' +
        x(i) +
        '" width="10.5" y="209" height="16" fill="#5f62a6" opacity="' +
        c[13] +
        '"/>',
    );
parts.push(
  '<text x="88" y="223" text-anchor="end">DRS</text>',
  '<text x="36" y="124" fill="' + blue + '">km/h</text>',
  '<text x="45" y="326">kW</text>',
);
line(1, 184, 0.4, blue);
line(11, 355, 0.156, green);
line(12, 355, -0.156, orange);
parts.push(
  '<text x="462" y="157" fill="' + blue + '">차속</text>',
  '<text x="394" y="222" fill="white" font-weight="600">윙 개방</text>',
  '<text x="407" y="308" fill="' + green + '">모터 출력</text>',
  '<text x="744" y="390" fill="' + orange + '">회생</text>',
  '<text x="642" y="308">타력</text>',
  '<text x="874" y="157">정지</text>',
  '<path d="M104 355H944" stroke="#738494"/>',
  '</g></svg>',
);
writeFileSync(root + '/power.svg', parts.join('\n') + '\n');

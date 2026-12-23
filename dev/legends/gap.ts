import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const root = process.argv[2] ?? 'artifacts/legends/evidence';
interface Pass {
  seed: number;
  time: number;
  times: number[];
}
const [a, b] = ['gt2', 'gt3'].map((car) => {
  const data: { median: number; runs: Pass[]; ordinary: Pass } = JSON.parse(
    readFileSync(root + '/' + car + '/holdout.json', 'utf8'),
  );
  const median = data.runs.find((r) => r.time === data.median);
  assert(median && data.ordinary);
  return [median, data.ordinary] as const;
});
assert(a && b);
const x = (i: number) => 100 + Math.min(20.832, i) * 41.5;
const y = (t: number) => 278 - 82 * t;
const parts = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="530" viewBox="0 0 1100 530" role="img" aria-labelledby="title desc">',
  '<title id="title">GT3 − GT2 · 누적 시간차</title>',
  '<desc id="desc">한계 주행과 일반 주행 모두 18km 지점에서는 GT3가 앞선다. 결승점에서는 한계 주행에서 GT2가, 일반 주행에서 GT3가 앞선다.</desc>',
  '<rect width="1100" height="530" rx="14" fill="#101b27"/>',
  '<g font-family="Arial, sans-serif" font-size="17" fill="#d4dfeb">',
  '<text x="44" y="50" font-size="26" fill="white" font-weight="bold">GT3 − GT2 · 누적 시간차 (초)</text>',
  '<text x="44" y="83">북쪽 20.832km · 1km마다 두 차의 통과 시각 비교</text>',
  '<rect x="847" y="103" width="83" height="352" fill="#ffffff" fill-opacity=".055"/>',
];
for (let n = -2; n <= 2; n++) {
  const yy = y(n);
  parts.push(
    '<path d="M100 ' +
      yy +
      'H965" stroke="' +
      (n ? '#304356' : '#889daf') +
      '"/><text x="78" y="' +
      (yy + 6) +
      '" text-anchor="end">' +
      (n > 0 ? '+' : '') +
      n +
      '</text>',
  );
}
for (let i = 0; i <= 20; i += 2) {
  parts.push(
    '<path d="M' + x(i) + ' 103V455" stroke="#435668" stroke-opacity=".5" stroke-dasharray="4 5"/>',
  );
  parts.push('<text x="' + x(i) + '" y="490" text-anchor="middle">' + i + '</text>');
}
parts.push('<text x="995" y="490">km</text>');
for (const k of [0, 1] as const) {
  const left = a[k],
    right = b[k];
  assert(left.seed === right.seed && left.times.length === 22 && right.times.length === 22);
  const color = k ? '#79dfcb' : '#ffbe5c';
  const diff = right.times.map((v, i) => v - left.times[i]!);
  const line = diff.map((t, i) => x(i).toFixed(2) + ',' + y(t).toFixed(2));
  const key = 638 + k * 216;
  const label = k ? '일반 · 731' : '한계 · ' + left.seed;
  parts.push(
    '<path d="M' +
      key +
      ' 49h42" stroke="' +
      color +
      '" stroke-width="4"/><text x="' +
      (key + 54) +
      '" y="55">' +
      label +
      '</text>',
  );
  parts.push(
    '<polyline points="' +
      line.join(' ') +
      '" stroke="' +
      color +
      '" stroke-linejoin="round" stroke-width="3.5" fill="none"/>',
  );
  diff.forEach((d, i) =>
    parts.push(
      '<circle cx="' +
        x(i) +
        '" cy="' +
        y(d).toFixed(2) +
        '" r="4.5" fill="' +
        color +
        '"><title>' +
        Math.min(i, 20.832) +
        ' km · ' +
        d.toFixed(3) +
        ' s</title></circle>',
    ),
  );
  const d = diff.at(-1)!;
  parts.push(
    '<text x="980" y="' +
      (y(d) + 7).toFixed(1) +
      '" fill="' +
      color +
      '" font-size="21" font-weight="bold">' +
      (d > 0 ? '+' : '') +
      d.toFixed(3) +
      '</text>',
  );
}
parts.push('<text x="112" y="143">GT2 앞섬</text><text x="112" y="425">GT3 앞섬</text></g></svg>');
writeFileSync(root + '/rr-gap.svg', parts.join('\n') + '\n');

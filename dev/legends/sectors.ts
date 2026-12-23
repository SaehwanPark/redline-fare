// Each independent run has its own 21 segments. Read the earlier detailed
// observation files after proving every value against this candidate.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { legends, records, type Legend } from '../../src/shared/circuit/legends';
import { gates } from './gates';
import type { Measured } from './holdout';

const names: Record<Legend, string> = {
  gt2: '911 GT2 RS Manthey',
  gt3: '911 GT3 RS Manthey',
  idr: 'Volkswagen ID.R',
  one: 'Mercedes-AMG ONE',
  evo: '919 Hybrid Evo',
};
const folder = process.argv[2];
const seeds = [14729, 58313, 91009];
const summary = [
  '# 북쪽 15랩의 구간별 기록',
  '',
  '[판정 기준과 원자료](legends-reference.md) · [통합 검증](legends-release.md)',
  '',
  '1.40.1 후보에서 준비 주행을 포함해 시드별로 새로 출발했다. 마른 노면, 주간, 고정 사양과 초기 에너지로 T13에서 20,832m를 계측했다. 각 차의 세 기록 중 중앙값을 실차와 비교했다. 양수는 게임이 더 느리다는 뜻이다. 시간은 초, 속도는 km/h다. 판정에는 반올림 전 값을 썼다.',
  '',
  '| 차량 | 실차 | 14729 | 58313 | 91009 | 중앙값 | 오차 | ±3% | ±1% |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |',
];
const tables = [
  '',
  '독립 검증 지점은 Flugplatz(2,180–2,560m)와 Aremberg(3,780–4,040m)의 최저 속도, 두 최저점 사이 시간, Döttinger Höhe(17,800–20,100m)의 최고 속도와 그 안에서 가장 빠른 연속 1,000m 시간이다. 15랩의 75개 값을 각각 판정했다. Evo의 최고 속도도 369.4km/h에서 ±3% 이내여야 한다.',
  '',
  '각 구간에는 경과 시간과 최저–최고 속도를 나란히 적었다. 1km 경계는 120Hz 계측에서 거리를 선형 보간했다. 마지막 구간은 832m다. 차량별 원본 표에는 누적 초, 전가속과 제동 비율, 평균 다운포스와 대조 주행도 있다. 대조 주행은 검증 세 랩에서 제외했다.',
];
const seconds = (v: number) => v.toFixed(3);
const speed = (v: number) => v.toFixed(1);

for (const car of legends) {
  const path = 'data/legends/' + car + '/holdout.json';
  const { runs, median, error }: { runs: Measured[]; median: number; error: number } = JSON.parse(
    readFileSync(join('docs', path), 'utf8'),
  );
  if (folder) {
    const candidate = JSON.parse(
      readFileSync(join(folder, 'limits', car + '-holdout.json'), 'utf8'),
    );
    assert.deepEqual(candidate, { car, runs, median, error });
  }
  assert.deepEqual(
    runs.map((x) => x.seed),
    seeds,
  );
  assert.equal(median, runs.map((r) => r.time).sort((a, b) => a - b)[1]);
  assert.equal(error, 100 * (median / records[car] - 1));
  assert(Math.abs(error) <= 3);
  summary.push(
    '| ' +
      [
        names[car],
        seconds(records[car]),
        ...runs.map((x) => seconds(x.time)),
        seconds(median),
        (error >= 0 ? '+' : '−') + Math.abs(error).toFixed(3) + '%',
        '통과',
        Math.abs(error) <= 1 ? '달성' : '미달',
      ].join(' | ') +
      ' |',
  );
  tables.push(
    '',
    '## ' + names[car],
    '',
    '[반올림 전 구간표와 입력 비율](' + path + ')',
    '',
    '| 시드 | Flugplatz | Aremberg | 사이 시간 | 직선 최고 | 직선 1km | 랩 최고 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    '| 기준 | ' +
      gates[car].map(([m, t]) => m + ' ±' + t).join(' | ') +
      ' | ' +
      (car === 'evo' ? '369.4 ±3%' : '참고') +
      ' |',
  );
  for (const r of runs) {
    assert(r.pass && r.kmTable.length === 21 && r.values.length === 5);
    assert.equal(r.times[0], 0);
    assert.equal(r.times[21], r.time);
    if (car === 'evo') assert(Math.abs(r.peak / 369.4 - 1) <= 0.03);
    r.values.forEach((v, i) => {
      const [target, band] = gates[car][i]!;
      assert(Math.abs(v - target!) <= band!);
    });
    tables.push(
      '| ' +
        [
          r.seed,
          ...r.values.map((v, i) => (i === 2 || i === 4 ? seconds(v) : speed(v))),
          speed(r.peak),
        ].join(' | ') +
        ' |',
    );
  }
  tables.push(
    '',
    '| km | 14729 초 | 속도 | 58313 초 | 속도 | 91009 초 | 속도 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  );
  for (let i = 0; i < 21; i++) {
    const values = runs.flatMap((r) => {
      const k = r.kmTable[i]!;
      assert.equal(k.start, i * 1000);
      assert.equal(k.seconds, r.times[i + 1]! - r.times[i]!);
      assert(k.seconds > 0 && k.min > 0 && k.max >= k.min && k.max <= r.peak);
      return [seconds(k.seconds), speed(k.min) + '–' + speed(k.max)];
    });
    tables.push('| ' + i + '–' + (i === 20 ? '20.832' : i + 1) + ' | ' + values.join(' | ') + ' |');
  }
}
const text = [...summary, ...tables, ''].join('\n');
const out = 'docs/legends-sectors.md';
if (folder) writeFileSync(out, text);
else assert.equal(readFileSync(out, 'utf8'), text);
console.log('15 laps, 75 holdouts, 315 segments checked');

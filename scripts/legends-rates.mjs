import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { legends } from './legends-proof.mjs';

const stages = { evening_rush: '퇴근길', midday: '한낮', late_night: '심야' };
const labels = ['Flat Six Turbo', 'Flat Six RS', 'Electric Prototype', 'V6 Hybrid', 'V4 Sprint'];

export function rates(rows) {
  const city = rows.filter((r) => r.car === 'city');
  const total = rows.reduce((n, r) => n + r.all.frames, 0);
  const primary = rows.reduce((n, r) => n + r.first.frames, 0);
  const table = [
    '# 1.40.1 실시간 주행 52조건',
    '',
    '[통합 판정](legends-release.md) · [측정 방법](legends-release-replay.md#chrome-실시간-주행) · [프레임별 수치](data/legends/release/budget.json.gz)',
    '',
    '각 조건의 첫 180초에서 총 ' +
      primary.toLocaleString('en-US') +
      '개의 프레임 간격을 쟀다. 도심은 첫 정산을 포함해 210초까지 계속 달렸다. 도심의 앞부분을 중복해서 세지 않으면 총 ' +
      total.toLocaleString('en-US') +
      '개다.',
    '',
    'p95·p99·최장은 밀리초다. 콜은 프레임당 최대 드로우 콜, 배율은 동적 해상도의 최솟값이다. 소리는 출력 절댓값이 0.00001을 넘은 프레임 수, 고스트는 메시의 표시 플래그가 켜진 프레임 수다. 북쪽은 모든 프레임에서 AI 재생이 활성 상태여야 하며 차체가 겹칠 때는 고스트를 숨긴다.',
  ];
  function section(title, conditions, field) {
    table.push(
      '',
      '## ' + title,
      '',
      '| 시간대 | 화면 | 렌더러 | 간격 수 | p95 | p99 | 최장 | 콜 | 배율 | 소리 | 고스트 |',
      '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    );
    for (const r of conditions) {
      const s = r[field];
      const cols = [
        stages[r.stage],
        r.width + '×' + r.height,
        r.backend === 'webgpu' ? 'WebGPU' : 'WebGL2',
        s.frames,
        s.p95,
        s.p99,
        s.worst,
        s.calls,
        +(s.minScale * 100).toFixed(2) + '%',
        s.audible,
        r.car === 'city' ? '—' : s.ghostFrames,
      ];
      table.push('| ' + cols.join(' | ') + ' |');
    }
  }
  section('도심 첫 180초', city, 'first');
  section('도심 정산 포함 210초', city, 'all');
  for (const [i, car] of legends.entries()) {
    const conditions = rows.filter((r) => r.car === car);
    assert(conditions.every((r) => r.result.chassis.startsWith(labels[i] + ' · ')));
    section('북쪽 ' + labels[i] + ' · 180초', conditions, 'first');
  }
  const source = [...table, ''].join('\n');
  const file = 'docs/legends-performance.md';
  if (argv[2])
    writeFileSync(
      argv.includes('--archive') ? file : join(argv[2], 'checked', 'legends-performance.md'),
      source,
    );
  else assert.equal(readFileSync(file, 'utf8'), source);
}

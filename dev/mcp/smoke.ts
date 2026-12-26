import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import metadata from '../../package.json' with { type: 'json' };
import { parseReplayDocument, type CityFullSnapshot } from '../../src/core';
import type { SimEvent } from '../../src/shared';
import type { StepSummary } from './tools';

const client = new Client({ name: 'drive-lets-drive-smoke', version: metadata.version });
const called = new Set<string>();
async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const response = await client.callTool({ name, arguments: args });
  const first = Array.isArray(response.content) && response.content[0];
  assert(first && first.type === 'text', name);
  assert(!response.isError, name + ' ' + first.text);
  called.add(name);
  return JSON.parse(first.text) as T;
}
try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', 'dev/mcp/server.ts'],
    }),
  );
  const { tools } = await client.listTools();
  assert.equal(client.getServerVersion()?.version, metadata.version);
  const seed = 20261219;
  const start = await call<StepSummary>('reset', { scene: 'philly', seed, presetId: 'awd_rally' });
  assert.equal(start.tick, 0);
  assert.equal(
    (await call<CityFullSnapshot>('get_snapshot')).progression.activeVehicleId,
    'awd_rally',
  );
  await call('load_preset', { presetId: 'ff_compact', drivingMode: 'Sport' });
  assert((await call<unknown[]>('list_scenarios')).length > 0);
  await call('spawn_call', { tier: 'late', autoAccept: true });
  await call('trigger_trouble', { kind: 'accident' });
  const step = await call<StepSummary>('step', { ticks: 120, throttle: 0.5 });
  assert.equal(step.tick, 120);
  assert.equal(step.dispatch?.phase, 'to_pickup');
  assert.equal(step.traffic?.activeTroubles, 1);
  assert.deepEqual(step.anomalies, []);
  const snapshot = await call<CityFullSnapshot>('get_snapshot');
  assert.equal(snapshot.vehicle.tick, 120);
  assert.equal(snapshot.progression.activeVehicleId, 'ff_compact');
  assert(snapshot.progression.ownedVehicleIds.includes('ff_compact'));
  const events = await call<SimEvent[]>('get_events');
  assert(events.some((e) => e.type === 'trouble_spawned'));
  const replay = parseReplayDocument(await call('capture_replay'));
  assert(replay && replay.totalTicks === 120 && replay.seed === seed);
  assert.equal(replay.presetId, 'ff_compact');
  assert.equal(replay.drivingMode, 'Sport');
  assert.equal(replay.samples[0]?.throttle, 0.5);
  assert.deepEqual(called, new Set(tools.map((tool) => tool.name)));
  console.log(called.size, 'stdio tools passed, including pre-drive preset and replay consistency');
} finally {
  await client.close();
}

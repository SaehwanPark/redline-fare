// Costs per instance, checked against the generated meshes below. The
// shadow plane, brake lenses and centre stop lamp did not change.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const bodies = ['saloon', 'bus', 'hatch', 'saloon', 'hatch'];
const old = { saloon: 562, hatch: 574, bus: 456, wheel: 124, running: 160, turn: 44, brake: 44 };
const current = {
  saloon: 1394,
  hatch: 1442,
  bus: 816,
  wheel: 180,
  running: 344,
  turn: 236,
  brake: 44,
};

export function trafficChange({ traffic, tick }) {
  const { count, archetypeCode, blinkerCode } = JSON.parse(traffic);
  const blink = Math.floor((tick / 120) * 4.8) % 2 === 0;
  assert(Number.isInteger(count) && count >= 0 && count <= 48);
  let extra = 0;
  for (let i = 0; i < count; i++) {
    const body = bodies[archetypeCode[i]];
    const sides = blinkerCode[i];
    assert(body && Number.isInteger(sides) && sides >= 0 && sides <= 3);
    extra += current[body] - old[body];
    extra += 4 * (current.wheel - old.wheel) + current.running - old.running;
    if (blink) extra += ((sides & 1) + (sides >> 1)) * (current.turn - old.turn);
  }
  return extra;
}

async function geometry(root) {
  const load = (path) => import(pathToFileURL(resolve(root, 'src', path)).href);
  const { trafficBody, trafficWheel, runningLights, trafficSignal } = await load(
    'renderer/traffic-coachwork.ts',
  );
  const { NPC_ARCHETYPE_CODES: codes, NPC_BLINKER_CODES: lamps } =
    await load('shared/phase2-types.ts');
  assert.deepEqual(
    [codes.commuter, codes.heavy, codes.double_parked, codes.lane_changer, codes.hesitant],
    [0, 1, 2, 3, 4],
  );
  assert.deepEqual(lamps, { none: 0, left: 1, right: 2, hazard: 3 });
  function faces(mesh) {
    const vertices = mesh.index?.count ?? mesh.attributes.position.count;
    assert.equal(vertices % 3, 0);
    mesh.dispose();
    return vertices / 3;
  }
  const body = (kind) => Object.values(trafficBody(kind)).reduce((sum, g) => sum + faces(g), 0);
  return {
    saloon: body('saloon'),
    hatch: body('hatch'),
    bus: body('bus'),
    wheel: faces(trafficWheel()),
    running: faces(runningLights()),
    turn: faces(trafficSignal(true)),
    brake: faces(trafficSignal(false)),
  };
}

if (import.meta.main) {
  assert.equal(process.argv.length, 4);
  assert.deepEqual(await geometry(process.argv[2]), old);
  assert.deepEqual(await geometry(process.argv[3]), current);
  console.log('Traffic triangles per instance', { old, current });
}

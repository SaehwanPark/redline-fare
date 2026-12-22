import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { NPC_ARCHETYPES } from '../../src/traffic/archetypes';
import { NPC_ARCHETYPE_CODES } from '../../src/shared/phase2-types';

// Separate from the driving evidence. The player and the traffic manager
// are frozen. Feed a private copy of the draw buffer to the real batch to
// exercise its light states under the game's midday and night lighting.
function previewLight({
  code,
  widthM,
  heightM,
  lengthM,
  color,
  front,
  brake,
  blink,
}: {
  code: number;
  widthM: number;
  heightM: number;
  lengthM: number;
  color: number;
  front: boolean;
  brake: boolean;
  blink: number;
}) {
  const city = window.zipReplay.ramp();
  const snapshot = city.getVehicleSnapshot();
  const renderer = window.zipRenderer!;
  const traffic = renderer['cityOverlays']!['traffic'];
  const eye = renderer['cameraRig'].camera.clone();
  const npcs = structuredClone(city.npcRenderBuffer);
  const q = snapshot.rotation;
  const yaw = Math.atan2(2 * (q.w * q.y + q.z * q.x), 1 - 2 * (q.y * q.y + q.x * q.x));
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  const x = snapshot.position.x - 19 * s,
    z = snapshot.position.z - 19 * c;
  npcs.count = 1;
  npcs.id[0] = 0;
  npcs.posX[0] = x;
  npcs.posY[0] = heightM / 2;
  npcs.posZ[0] = z;
  npcs.yawRad[0] = yaw + (front ? Math.PI : 0);
  npcs.rollOffsetRad[0] = 0;
  npcs.lengthM[0] = lengthM;
  npcs.widthM[0] = widthM;
  npcs.heightM[0] = heightM;
  npcs.speedMs[0] = 0;
  npcs.archetypeCode[0] = code;
  npcs.colorHex[0] = color;
  npcs.brakeOn[0] = Number(brake);
  npcs.blinkerCode[0] = blink;
  const glow = renderer['glow'];
  traffic.update(npcs, true, glow);
  const distance = lengthM / 2 + heightM * 2.14;
  eye.position.set(x + distance * s, heightM * 0.88, z + distance * c);
  eye.lookAt(x, heightM * 0.53, z);
  eye.fov = 44;
  eye.updateMatrixWorld(true);
  eye.updateProjectionMatrix();
  const rd = renderer['renderer'];
  rd.render(renderer['built'].scene, eye);
  const canvas = document.createElement('canvas');
  canvas.width = rd.domElement.width;
  canvas.height = rd.domElement.height;
  if (canvas.width !== 1280 || canvas.height !== 720) throw Error('Wrong lamp resolution');
  canvas.getContext('2d')!.drawImage(rd.domElement, 0, 0);
  return {
    png: canvas.toDataURL().split(',')[1]!,
    stage: renderer['lightStage'],
    glow,
    tick: snapshot.tick,
    camera: [eye.fov, ...eye.matrixWorld.toArray()],
    backend: renderer.stats.backendName,
    bodies: traffic.bodyCount,
    stops: traffic['stop'].count,
    signals: traffic['signals'].count,
    brakes: traffic['brakes'].count,
  };
}

export async function lampTable(page: Page, base: string) {
  for (let i = 0; i < 8; i++) await page.evaluate(() => window.replayKeys(Array(15).fill('')));
  await page.waitForTimeout(90);
  const rows = [];
  for (const name of ['commuter', 'hesitant', 'heavy'] as const) {
    const { widthM, heightM, lengthM, paletteHex } = NPC_ARCHETYPES[name];
    const code = NPC_ARCHETYPE_CODES[name];
    for (const front of [false, true]) {
      const side = front ? 'front' : 'rear';
      const modes = front
        ? ['off', 'left', 'right', 'again']
        : ['off', 'brake', 'left', 'right', 'both', 'again'];
      for (const mode of modes) {
        const blink = mode === 'left' ? 1 : mode === 'right' ? 2 : mode === 'both' ? 3 : 0;
        const brake = mode === 'brake' || mode === 'both';
        const { png, ...info } = await page.evaluate(previewLight, {
          code,
          widthM,
          heightM,
          lengthM,
          color: paletteHex[0]!,
          brake,
          blink,
          front,
        });
        const file = [name, side, mode].join('-') + '.png';
        const data = Buffer.from(png, 'base64');
        writeFileSync(base + '-' + file, data);
        rows.push({
          name,
          side,
          mode,
          file,
          hash: createHash('sha256').update(data).digest('hex'),
          ...info,
        });
      }
    }
  }
  return rows;
}

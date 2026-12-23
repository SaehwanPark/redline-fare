import { cameraControl } from '../art/fixed-camera';
import { build, preview } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function withPreview(run: (url: string) => Promise<void>, film = false) {
  const legend = process.env.REDLINE_LEGEND;
  const outDir = mkdtempSync(join(tmpdir(), 'redline-circuit-'));
  try {
    await build({
      logLevel: 'error',
      build: { outDir },
      plugins: [
        cameraControl(),
        {
          name: 'circuit-test-only',
          enforce: 'pre',
          transform(code, id) {
            if (id.endsWith('/src/center-session.ts')) {
              if (film)
                code = code.replaceAll('request = requestAnimationFrame(frame);', 'request=0;');
              return code.replace(
                '  const { sim, renderer } = hooks;',
                '  window.circuitHooks=hooks;const { sim, renderer } = hooks;',
              );
            }
            if (legend && id.endsWith('/dev/circuit/probe.ts'))
              return code
                .replace(
                  "import { Driver } from './driver'",
                  "import {LimitDriver as Driver} from '../legends/driver'",
                )
                .replace('sim.getPreset(), 71', 'sim.getPreset(),731,.8');
            if (legend && id.endsWith('/src/circuit-session.tsx')) {
              const preset = 'legendPreset(' + JSON.stringify(legend) + ')';
              code =
                "import {legendPreset} from '/src/shared/circuit/legends.ts';" +
                code
                  .replace(
                    'applyUpgradeLoadout(VEHICLE_PRESETS[setup.car], setup.parts).preset',
                    preset,
                  )
                  .replace(
                    'track.points.length - 36',
                    'track.points.findIndex(point=>point.s>=track.length-600)',
                  );
            }
            if (id.endsWith('/src/circuit-session.tsx'))
              return (
                "import {attach} from '/dev/circuit/" +
                (film ? (legend ? '../legends/film' : 'film-probe') : 'probe') +
                ".ts';\n" +
                code.replace(
                  'draw(false)',
                  'attach(window.circuitHooks,()=>clock,replay);draw(false)',
                )
              );
          },
        },
      ],
    });
    const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4198 } });
    try {
      const url = server.resolvedUrls!.local[0]!;
      await run(url);
    } finally {
      await server.close();
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

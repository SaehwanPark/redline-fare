import { cameraControl } from '../art/fixed-camera';
import { build, preview } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function withPreview(
  run: (url: string) => Promise<void>,
  film = false,
  competition = false,
) {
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
            if (competition && id.endsWith('/src/circuit-session.tsx'))
              return code.replace(
                'session.input.resetForCircuit();',
                'window.testField=field;session.input.resetForCircuit();',
              );
            if (legend && id.endsWith('/dev/circuit/probe.ts'))
              return code
                .replace(
                  "import { Driver } from './driver'",
                  "import {LimitDriver as Driver} from '../legends/driver'",
                )
                .replace('sim.getPreset(), 71', 'sim.getPreset(),731,.8');
            if (legend && id.endsWith('/src/circuit-session.tsx')) {
              // Keep the same production preset, run-up and storage key. The
              // probe requests personal playback to inspect its own lap.
              code = code.replace(
                'let setup = readSetup(),',
                `let setup = Object.assign(readSetup(),{ group:'legends', legend:${JSON.stringify(legend)},legendGhost:'personal' }),`,
              );
            }
            if (id.endsWith('/src/circuit-session.tsx'))
              return (
                "import {attach} from '/dev/circuit/" +
                (film ? (legend ? '../legends/film' : 'film-probe') : 'probe') +
                ".ts';\n" +
                code.replace(
                  'session.input.resetForCircuit();',
                  'attach(window.circuitHooks,()=>clock,replay);session.input.resetForCircuit();',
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

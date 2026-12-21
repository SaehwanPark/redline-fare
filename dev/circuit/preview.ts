import { cameraControl } from '../art/fixed-camera';
import { build, preview } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function withPreview(run: (url: string) => Promise<void>, film = false) {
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
            if (id.endsWith('/src/circuit-session.tsx'))
              return (
                "import {attach} from '/dev/circuit/" +
                (film ? 'film-probe' : 'probe') +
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

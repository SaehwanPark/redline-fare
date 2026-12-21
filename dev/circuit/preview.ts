import { build, preview } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function withPreview(run: (url: string) => Promise<void>) {
  const outDir = mkdtempSync(join(tmpdir(), 'redline-circuit-'));
  try {
    await build({
      logLevel: 'error',
      build: { outDir },
      plugins: [
        {
          name: 'circuit-test-only',
          enforce: 'pre',
          transform(code, id) {
            if (id.endsWith('/src/center-session.ts'))
              return code.replace(
                '  const { sim, renderer } = hooks;',
                '  window.circuitHooks=hooks;const { sim, renderer } = hooks;',
              );
            if (id.endsWith('/src/circuit-session.tsx'))
              return (
                "import {attach} from '/dev/circuit/probe.ts';\n" +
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

import { availableParallelism } from 'node:os';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

// A previous or interrupted run must never supply a missing result.
export const sweepId = process.env.REDLINE_SWEEP_ID ?? randomUUID();

/** Each child has its own single-threaded Rapier instance. */
export async function sweep(
  file: string,
  run: (count: number, index: number) => Promise<void>,
  summary: () => void,
) {
  const shard = process.argv.indexOf('--shard');
  if (shard >= 0) {
    const count = Number(process.argv[shard + 1]);
    const index = Number(process.argv[shard + 2]);
    if (!Number.isSafeInteger(count) || !Number.isSafeInteger(index) || index < 0 || index >= count)
      throw Error('Use --shard <count> <zero-based index>');
    await run(count, index);
    return;
  }
  const count = Math.min(8, availableParallelism());
  const codes = await Promise.all(
    Array.from(
      { length: count },
      (_, index) =>
        new Promise<number>((resolve, reject) => {
          const child = spawn(
            process.execPath,
            [
              '--import',
              'tsx',
              file,
              ...process.argv.slice(2),
              '--shard',
              String(count),
              String(index),
            ],
            { stdio: 'inherit', env: { ...process.env, REDLINE_SWEEP_ID: sweepId } },
          );
          child.on('error', reject);
          child.on('exit', (code) => resolve(code ?? 2));
        }),
    ),
  );
  if (codes.some((code) => code !== 0)) process.exitCode = 1;
  summary();
}

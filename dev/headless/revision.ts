import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Unpacked source may live inside a different checkout. Never record the
// enclosing project's HEAD in a driving report.
export function sourceRevision(): string {
  const root = resolve(import.meta.dirname, '../..');
  if (existsSync(join(root, '.git'))) {
    const git = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    });
    return git.status === 0 ? git.stdout.trim() : 'unversioned';
  }
  const stamp = join(root, 'SOURCE_REVISION');
  if (!existsSync(stamp)) return 'unversioned';
  const revision = readFileSync(stamp, 'utf8').trim();
  return /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision) ? revision : 'unversioned';
}

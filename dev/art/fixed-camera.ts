import { execFileSync } from 'node:child_process';
import type { Plugin } from 'vite';

// Match the earlier camera at every tick, including its smoothing history.
// The production Vite config has no reference to this development plugin.
const revision = process.env.REDLINE_CAMERA_REV;
if (revision && !/^[0-9a-f]{40}$/.test(revision)) throw Error('Use a full camera commit hash');
export const fixedCamera = revision ? { cameraRevision: revision } : {};
export function cameraControl(): Plugin {
  return {
    name: 'redline-camera-control',
    enforce: 'pre',
    transform(_code, id) {
      if (!revision) return;
      for (const path of ['src/renderer/camera-rig.ts', 'src/renderer/chase-profile.ts']) {
        if (id.endsWith('/' + path))
          return execFileSync('git', ['show', revision + ':' + path], { encoding: 'utf8' });
      }
    },
  };
}

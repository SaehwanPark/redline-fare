import { execFileSync } from 'node:child_process';
import type { Plugin } from 'vite';

// Match the earlier camera at every tick, including its smoothing history.
// The production Vite config has no reference to this development plugin.
const revision = process.env.REDLINE_CAMERA_REV;
if (revision && !/^[0-9a-f]{40}$/.test(revision)) throw Error('Use a full camera commit hash');
// Keep the road and illumination unchanged when measuring just the
// outline. Record the replaced module in every instrumented trace.
const guide = process.env.REDLINE_GUIDE_REV;
if (guide && !/^[0-9a-f]{40}$/.test(guide)) throw Error('Use a full guide commit hash');
if (guide && revision) throw Error('Compare either the camera or the chevron');
export const fixedCamera = revision
  ? { cameraRevision: revision }
  : guide
    ? { guideRevision: guide }
    : {};
export function cameraControl(): Plugin {
  return {
    name: 'redline-camera-control',
    enforce: 'pre',
    transform(_code, id) {
      const arrow = 'src/renderer/circuit-guide.ts';
      if (guide && id.endsWith('/' + arrow))
        return execFileSync('git', ['show', guide + ':' + arrow], { encoding: 'utf8' });
      if (!revision) return;
      for (const path of ['src/renderer/camera-rig.ts', 'src/renderer/chase-profile.ts']) {
        if (id.endsWith('/' + path))
          return execFileSync('git', ['show', revision + ':' + path], { encoding: 'utf8' });
      }
    },
  };
}

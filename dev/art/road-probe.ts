import { fixtureStudy } from './track-clearance';
import { crossEdges } from './track-crossings';
import { WebGPURenderer } from 'three/webgpu';
import { parseTrack } from '../../src/shared/circuit/track';
import { SurfaceStudy } from './road-mask';

async function probe(fallback: boolean) {
  const renderer = new WebGPURenderer({ forceWebGL: fallback });
  await renderer.init();
  const webgpu = !!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend;
  if (webgpu === fallback) throw Error('Unexpected renderer');
  const results = [];
  try {
    for (const id of ['gp', 'north', 'south']) {
      const track = parseTrack(await (await fetch('/circuits/' + id + '.json')).json(), id);
      const mask = new SurfaceStudy(track);
      mask.survey();
      const crossings = await crossEdges(mask);
      const summary = await mask.compare(renderer);
      results.push({ id, webgpu, ...summary, crossings, fixtures: fixtureStudy(track) });
    }
    return results;
  } finally {
    renderer.dispose();
  }
}
declare global {
  interface Window {
    studyRoad: typeof probe;
  }
}
window.studyRoad = probe;

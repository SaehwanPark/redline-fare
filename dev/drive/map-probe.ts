import type { MapMarkers } from '../../src/shared/circuit/map-markers';
import type { Plugin } from 'vite';
import type { CourseWindow } from '../../src/shared/circuit/course-window';
import type {} from '../mountain/probe';

declare global {
  interface Window {
    mapMarkers: MapMarkers | null;
    mapReads: number;
    routeView: CourseWindow;
    firstRoute?: {
      direction: string;
      s: number;
      rival: number | null;
      rx: number;
      rz: number;
      from: number;
      to: number;
    };
  }
}
export const mapProbe: Plugin = {
  name: 'map-observer',
  enforce: 'pre',
  transform(src, id) {
    if (id.endsWith('/src/hud/RouteMap.tsx'))
      return src.replace(
        'if (ctx) drawRoute(ctx, m, props, marks);',
        `
      if(ctx){
        drawRoute(ctx,m,props,marks);
        window.mapMarkers=marks;
        if(window.routeView!==m) delete window.firstRoute;
        window.routeView=m;
        window.mapReads=(window.mapReads||0)+1;
        window.firstRoute??={direction:m.track.direction,s:m.here,rival:props.field?.[1]?.loc.s??null,rx:m.rx,rz:m.rz,from:m.from,to:m.to};
      }`,
      );
    if (id.endsWith('/src/mountain-drive.tsx'))
      return (
        "import {observe} from '../dev/mountain/probe';\n" +
        src.replace(
          '  function recover() {',
          `
      observe(run,{...window.driveHooks,step:window.driveStep});
      function recover() {`,
        )
      );
  },
};

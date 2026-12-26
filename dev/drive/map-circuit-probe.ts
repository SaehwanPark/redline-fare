import type { Plugin } from 'vite';
import type { CircuitDriver } from '../../src/core/competition/driver';
import type { LapClock } from '../../src/shared/circuit/timing';
import type { PracticeTimer } from '../../src/shared/circuit/practice';
import type { CircuitReplay } from '../../src/circuit-replay';
declare global {
  interface Window {
    courseProbe: {
      clock: LapClock;
      pilot: CircuitDriver;
      key: string;
      practice: PracticeTimer | null;
      replay: CircuitReplay | null;
    };
  }
}
export const courseProbe: Plugin = {
  name: 'circuit-observer',
  enforce: 'pre',
  transform(src, id) {
    if (id.endsWith('/src/circuit-drive.tsx'))
      return (
        "import {CircuitDriver} from './core/competition/driver';\n" +
        src.replace(
          'const v = sim.getSnapshot();',
          `
      const v=sim.getSnapshot();
      window.courseProbe={get clock(){return clock},get practice(){return practice},key,replay,
        pilot:new CircuitDriver(track,71,1,undefined,sim.getPreset())};`,
        )
      );
  },
};

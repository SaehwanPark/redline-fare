import type { Plugin } from 'vite';
import type { mountainRun } from '../../src/mountain-run';
import type { CircuitDriver } from '../../src/core/competition/driver';
declare global {
  interface Window {
    passRun: Awaited<ReturnType<typeof mountainRun>>;
    passPilot: CircuitDriver;
  }
}

export const passProbe: Plugin = {
  name: 'mountain-observer',
  enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/src/mountain-drive.tsx'))
      return (
        "import {CircuitDriver} from './core/competition/driver';\n" +
        code.replace(
          '  session.input.resetForCircuit();',
          '  window.passRun=run; window.passPilot=new CircuitDriver(track,41001,1,undefined,sim.getPreset()); session.input.resetForCircuit();',
        )
      );
  },
};

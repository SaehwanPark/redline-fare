import { render } from 'preact';
import type { HudSnapshot } from '../shared/types';
import { HudApp, type HudActions } from './App';
import type { MinimapData } from './Minimap';
import './styles.css';
import './drive.css';

/** Manages the decoupled Preact DOM HUD overlay outside the WebGPU/WebGL2 render resolution. */
export class HudController {
  private readonly root: HTMLElement;
  private readonly actions: HudActions;
  private showPerf = false;
  private showGarage = false;
  private lastRenderMs = 0;

  constructor(root: HTMLElement, actions: HudActions) {
    this.root = root;
    this.actions = actions;
  }

  isPerfVisible(): boolean {
    return this.showPerf;
  }

  togglePerf(): void {
    this.showPerf = !this.showPerf;
  }

  isGarageVisible(): boolean {
    return this.showGarage;
  }

  setGarageVisible(visible: boolean): void {
    this.showGarage = visible;
  }

  shouldRender(force: boolean): boolean {
    return force || performance.now() - this.lastRenderMs >= 33;
  }

  update(snapshot: Readonly<HudSnapshot>, minimap: MinimapData | null): void {
    const now = performance.now();
    // Throttle DOM reconciliation to ~24-30Hz to keep main loop overhead minimal

    this.lastRenderMs = now;
    render(
      <HudApp
        snapshot={snapshot}
        minimap={minimap}
        showPerf={this.showPerf}
        showGarage={this.showGarage}
        actions={this.actions}
      />,
      this.root,
    );
  }

  dispose(): void {
    render(null, this.root);
  }
}

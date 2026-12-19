import { render } from 'preact';
import type { HudSnapshot } from '../shared/types';
import { HudApp, type HudActions } from './App';
import './styles.css';

/** Manages the decoupled Preact DOM HUD overlay outside the WebGPU/WebGL2 render resolution. */
export class HudController {
  private readonly root: HTMLElement;
  private readonly actions: HudActions;
  private showPerf = true;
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

  update(snapshot: Readonly<HudSnapshot>, force = false): void {
    const now = performance.now();
    // Throttle DOM reconciliation to ~30Hz to keep main loop overhead minimal
    if (!force && now - this.lastRenderMs < 33) return;
    this.lastRenderMs = now;
    render(
      <HudApp snapshot={snapshot} showPerf={this.showPerf} actions={this.actions} />,
      this.root,
    );
  }

  dispose(): void {
    render(null, this.root);
  }
}

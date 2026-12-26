import { Locale, textFor } from './messages';
import type { Language } from '../shared/driver-settings';
import { render } from 'preact';
import type { HudSnapshot } from '../shared/types';
import { HudApp, type HudActions } from './App';
import type { MinimapData } from './Minimap';
import './styles.css';
import './drive.css';

export function setDocumentLanguage(language: Language) {
  const t = textFor(language);
  document.documentElement.lang = language;
  document.title = t("Drive, Let's Drive!");
  const description = t(
    'Drive passengers in Philadelphia, race the Nürburgring, battle on Mount Haruna or practice at your own pace in this browser game.',
  );
  const meta = (selector: string, value: string) =>
    document.querySelector('meta[' + selector + ']')?.setAttribute('content', value);
  meta('name="description"', description);
  meta('name="application-name"', document.title);
  meta('property="og:title"', document.title);
  meta('property="og:description"', description);
  meta('property="og:locale"', language === 'ko' ? 'ko_KR' : 'en_US');
  meta('property="og:locale:alternate"', language === 'ko' ? 'en_US' : 'ko_KR');
  document.getElementById('canvas-root')?.setAttribute('aria-label', t('3D driving viewport'));
}

/** Manages the decoupled Preact DOM HUD overlay outside the WebGPU/WebGL2 render resolution. */
export class HudController {
  private readonly root: HTMLElement;
  private readonly actions: HudActions;
  private showPerf = false;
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

  shouldRender(force: boolean): boolean {
    return force || performance.now() - this.lastRenderMs >= 33;
  }

  update(snapshot: Readonly<HudSnapshot>, minimap: MinimapData | null): void {
    const now = performance.now();
    // Throttle DOM reconciliation to ~24-30Hz to keep main loop overhead minimal

    this.lastRenderMs = now;
    render(
      <Locale.Provider value={snapshot.settings.language}>
        <HudApp
          snapshot={snapshot}
          minimap={minimap}
          showPerf={this.showPerf}
          actions={this.actions}
        />
      </Locale.Provider>,
      this.root,
    );
  }

  dispose(): void {
    render(null, this.root);
  }
}

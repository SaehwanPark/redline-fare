import { viewStore } from './view-store';
import type { RendererController } from './renderer';
import type { Language } from './shared/driver-settings';
import { nextView, cockpitFov, type DriveView, type ViewCommand } from './shared/drive-view';
import { viewNotice } from './hud/view-notice';

// Camera preferences are independent of tuning, laps and controller state.
// A failed lazy load leaves the exterior camera usable and can be retried.
function show(renderer: RendererController, mode: DriveView, language: Language) {
  void renderer.view.select(mode, viewStore.current.fov).catch(() => {
    viewNotice('chase', viewStore.current.fov, language === 'en', viewStore.temporary, true);
  });
}
export function restoreView(renderer: RendererController, language: Language, hood = false) {
  show(renderer, viewStore.mode(hood), language);
}
export function changeView(renderer: RendererController, language: Language, command: ViewCommand) {
  const old = renderer.view.mode;
  if (command !== 'cycle' && old !== 'cockpit') return;
  const mode = command === 'cycle' ? nextView(old) : old;
  const fov =
    command === 'reset'
      ? cockpitFov.default
      : viewStore.current.fov + (command === 'wider' ? 2 : command === 'narrower' ? -2 : 0);
  viewStore.change({ mode, fov });
  show(renderer, mode, language);
  viewNotice(mode, viewStore.current.fov, language === 'en', viewStore.temporary);
}

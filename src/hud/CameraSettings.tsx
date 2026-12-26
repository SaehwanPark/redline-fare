import type { HudActions } from './App';
import { cameraViews, cockpitFov, type ViewPreferences } from '../shared/drive-view';
import { viewLabel } from './view-notice';

export function CameraSettings({
  view,
  change,
  en,
}: {
  view: ViewPreferences;
  change: HudActions['onChangeView'];
  en: boolean;
}) {
  const fovLabel = en ? 'Cockpit field of view' : '운전석 시야각';
  return (
    <>
      <fieldset>
        <legend>{en ? 'Driving camera' : '주행 시점'}</legend>
        <div class="menu-options is-compact">
          {cameraViews.map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="camera-mode"
                value={mode}
                checked={mode === (view.mode ?? 'chase')}
                onChange={() => change({ mode })}
              />
              <b>{viewLabel(mode, en)}</b>
            </label>
          ))}
        </div>
      </fieldset>
      <p class="scheme-help">
        {en
          ? 'Press V or LB while driving to cycle views.'
          : '주행 중 V 또는 패드 LB로 시점을 바꿉니다.'}
      </p>
      <label class="menu-slider">
        <span>{fovLabel}</span>
        <input
          type="range"
          aria-label={fovLabel}
          aria-valuetext={view.fov + '°'}
          name="camera-fov"
          min={cockpitFov.min}
          max={cockpitFov.max}
          step={1}
          value={view.fov}
          onInput={(e) => change({ fov: e.currentTarget.valueAsNumber })}
        />
        <output>{view.fov}°</output>
      </label>
      <p class="scheme-help">
        {en
          ? 'In the cockpit, press [ or ] to adjust the vertical angle. Press \\ to reset to 64°.'
          : '운전석에서 [ 또는 ]로 수직 시야각을 조절하세요. \\ 키로 기본값 64°로 돌아갑니다.'}
      </p>
    </>
  );
}

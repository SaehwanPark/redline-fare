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
    <div class="camera-settings">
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
          ? 'V / LB changes the camera. Hold Z / L3 to look back.'
          : 'V 또는 LB로 전환합니다. Z 또는 왼쪽 스틱 버튼을 누르고 있으면 뒤를 봅니다.'}
      </p>
      <fieldset>
        <legend>{en ? 'Chase distance' : '추적 거리'}</legend>
        <div class="menu-options is-compact chase-distances">
          {(['near', 'far'] as const).map((distance) => (
            <label key={distance}>
              <input
                type="radio"
                name="chase-distance"
                value={distance}
                checked={(distance === 'far') === !!view.farChase}
                onChange={() => change({ farChase: distance === 'far' })}
              />
              <b>{distance === 'near' ? (en ? 'Near' : '근접') : en ? 'Far' : '원거리'}</b>
            </label>
          ))}
        </div>
      </fieldset>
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
      <div class="camera-options">
        <label class="menu-check">
          <input
            type="checkbox"
            name="driving-meter"
            checked={!view.hideMeter}
            onChange={() => change({ hideMeter: !view.hideMeter })}
          />
          {en ? 'Show on-screen instruments' : '화면 하단 계기 표시'}{' '}
          <kbd aria-hidden="true">I</kbd>
        </label>
        <label class="menu-check">
          <input
            type="checkbox"
            name="reduce-motion"
            checked={!!view.reduceMotion}
            onChange={() => change({ reduceMotion: !view.reduceMotion })}
          />
          {en ? 'Reduce camera motion' : '카메라 움직임 줄이기'}
        </label>
      </div>
    </div>
  );
}

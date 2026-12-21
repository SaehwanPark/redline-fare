import { useText, fromCatalog } from './messages';
import type { HudSnapshot } from '../shared/types';
import type { DistrictTag } from '../shared/road-graph';
import { SURFACES } from '../shared/surfaces';

const DISTRICT_LABELS: Readonly<Record<DistrictTag, string>> = {
  center_city: 'Center City',
  parkway: 'Parkway / Kelly',
  old_city: 'Old City / South',
  highway: 'I-676 / 30th St',
};

export function Diagnostics({ snapshot }: { snapshot: Readonly<HudSnapshot> }) {
  const t = useText();
  const surf = SURFACES[snapshot.surface];
  // Map inertial G-force dot to [-1, 1] inside the meter (braking moves up, left turn throws dot right)
  const gX = Math.max(-1, Math.min(1, -snapshot.latG / 1.4));
  const gY = Math.max(-1, Math.min(1, snapshot.longG / 1.4));

  return (
    <aside class="hud-diagnostics">
      <section class="hud-card hud-perf" aria-label={t('Performance debug overlay')}>
        <div class="hud-perf-grid">
          <span>FPS</span>
          <strong>{snapshot.perf.fps}</strong>
          <span>{t('Frame')}</span>
          <strong>{snapshot.perf.frameMs.toFixed(1)} ms</strong>
          <span>{t('Phys')}</span>
          <strong>{snapshot.perf.physicsMs.toFixed(2)} ms</strong>
          <span>{t('Calls')}</span>
          <strong>{snapshot.perf.drawCalls}</strong>
          <span>{t('Tris')}</span>
          <strong>{snapshot.perf.triangles.toLocaleString()}</strong>
          <span>DRS</span>
          <strong>{Math.round(snapshot.perf.drsScale * 100)}%</strong>
          <span>API</span>
          <strong>{snapshot.perf.backendName}</strong>
          {snapshot.phase2 ? (
            <>
              <span>{t('Chunk')}</span>
              <strong>
                {snapshot.phase2.chunkLabel} ({snapshot.phase2.activeChunkCount}/
                {snapshot.phase2.totalChunkCount})
              </strong>
              {snapshot.phase2.district ? (
                <>
                  <span>{t('Area')}</span>
                  <strong>{DISTRICT_LABELS[snapshot.phase2.district]}</strong>
                </>
              ) : null}
              <span>{t('Holes')}</span>
              <strong>{snapshot.phase2.potholesHit}</strong>
            </>
          ) : null}
          {snapshot.perf.jsHeapMb !== null ? (
            <>
              <span>{t('Heap')}</span>
              <strong>{snapshot.perf.jsHeapMb.toFixed(1)} MB</strong>
            </>
          ) : null}
        </div>
      </section>
      <div class="hud-card hud-surface-card" aria-live="polite">
        <span
          class="hud-surface-dot"
          style={{ backgroundColor: surf.badgeColorCss }}
          aria-hidden="true"
        />
        <div>
          <div class="hud-surface-name">{fromCatalog(t, snapshot.surfaceLabel)}</div>
          <div class="hud-surface-sub">
            {t('Grip μ×')}
            {snapshot.surfaceGrip.toFixed(2)} {t('· Hits')} {snapshot.collisions} {t('· Cones')}{' '}
            {snapshot.destructiblesHit}
          </div>
        </div>
      </div>
      <div class="hud-card hud-gforce-card" role="group" aria-label={t('G-force meter')}>
        <div class="hud-g-ring">
          <div class="hud-g-cross-x" />
          <div class="hud-g-cross-y" />
          <div
            class="hud-g-dot"
            style={{
              transform: `translate(${(gX * 22).toFixed(1)}px, ${(gY * 22).toFixed(1)}px)`,
            }}
          />
        </div>
        <div class="hud-g-readout">
          <div>
            <span>{t('LAT')}</span> <strong>{snapshot.latG.toFixed(2)}G</strong>
          </div>
          <div>
            <span>{t('LON')}</span> <strong>{snapshot.longG.toFixed(2)}G</strong>
          </div>
          <div>
            <span>{t('SLP')}</span> <strong>{Math.abs(snapshot.slipAngleDeg).toFixed(1)}°</strong>
          </div>
        </div>
      </div>
    </aside>
  );
}

import type { GhostPlayback } from '../shared/circuit/ghost';
import { MapMarkers, type MapCar } from '../shared/circuit/map-markers';
import { drawMarkers } from './draw-markers';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { TrackPosition } from '../shared/circuit/track';
import { CourseWindow } from '../shared/circuit/course-window';
import type { Vec3 } from '../shared/types';
import { courseMap } from '../course-map-store';
import './route-map.css';

export function MapSwitch({
  en,
  change,
  disabled,
}: {
  en: boolean;
  change: () => void;
  disabled?: boolean;
}) {
  return (
    <label class="map-switch">
      <input
        type="checkbox"
        checked={courseMap.enabled}
        aria-keyshortcuts="K"
        onChange={() => {
          courseMap.toggle();
          change();
        }}
        disabled={disabled}
      />
      {en ? 'Map' : '지도'} <kbd>K</kbd>
      {courseMap.temporary && <em>{en ? 'Session only' : '임시'}</em>}
    </label>
  );
}

interface RouteProps {
  hood: boolean;
  loc: Readonly<TrackPosition>;
  car: { readonly position: Readonly<Vec3>; readonly speedMs: number };
  section: { from: number; to: number } | null;
  field?: readonly MapCar[] | undefined;
  ghost?: GhostPlayback | null;
  en: boolean;
}

function road(
  ctx: CanvasRenderingContext2D,
  m: CourseWindow,
  a: number,
  b: number,
  color: string,
  width: number,
) {
  if (b <= a) return;
  ctx.beginPath();
  ctx.moveTo(m.x[a]!, m.y[a]!);
  for (let i = a + 1; i <= b; i++) ctx.lineTo(m.x[i]!, m.y[i]!);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function flag(ctx: CanvasRenderingContext2D, m: CourseWindow, finish: boolean) {
  if (!m.at(finish ? m.finish : m.start)) return;
  const x = m.px,
    y = m.py;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(x > 175 ? -1 : 1, y < 25 ? -1 : 1);
  ctx.fillStyle = '#071421';
  ctx.fillRect(-1, -2, 17, 4);
  ctx.fillRect(12, -18, 4, 20);
  ctx.fillRect(11, -20, 16, 12);
  ctx.fillStyle = finish ? '#fff' : '#ffcf51';
  ctx.fillRect(0, -1, 15, 2);
  ctx.fillRect(13, -18, 2, 19);
  ctx.fillRect(13, -18, 12, 8);
  if (finish) {
    ctx.fillStyle = '#0d1727';
    ctx.fillRect(13, -18, 4, 4);
    ctx.fillRect(17, -14, 4, 4);
    ctx.fillRect(21, -18, 4, 4);
  }
  ctx.restore();
}
function drawRoute(
  ctx: CanvasRenderingContext2D,
  m: CourseWindow,
  props: RouteProps,
  marks: MapMarkers | null,
) {
  const { car, field } = props;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, 210, 148);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  road(ctx, m, 0, m.count - 1, '#011322', 10);
  road(ctx, m, 0, m.split, '#768da2', 5);
  road(ctx, m, m.split, m.count - 1, '#97ffed', 6);
  if (!m.track.closed || (props.section && props.section.to - props.section.from < m.track.length))
    flag(ctx, m, false);
  flag(ctx, m, true);
  const p = car.position;
  m.project(p.x, p.z);
  const x = m.px,
    y = m.py;
  if (marks) {
    marks.update(m, p, field, props.ghost);
    drawMarkers(ctx, marks);
  } else if (field)
    for (let i = 1; i < field.length; i++) {
      const rival = field[i]!;
      if (rival.withdrawn) continue;
      const pos = rival.state.position;
      const s = rival.loc.s;
      if (s < m.from || s > m.to) {
        ctx.font = 'bold 14px system-ui';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffad88';
        ctx.fillText(
          (s > m.here ? '▲ +' : '▼ −') + Math.round(Math.abs(s - m.here)) + ' m',
          201,
          s > m.here ? 17 : 141,
        );
        continue;
      }
      m.project(pos.x, pos.z);
      let rx = m.px;
      const ry = m.py;
      // The exact dot stays on the road. Offset its ring when the player
      // arrow would obscure it on a tightly spaced rolling grid.
      if (Math.hypot(rx - x, ry - y) < 17) {
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        rx += rx < x ? -18 : 18;
        ctx.lineTo(rx, ry);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ff8954';
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(rx, ry, 7, 0, 2 * Math.PI);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#051320';
      ctx.stroke();
      ctx.fillStyle = '#ff8755';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx, ry, 2.7, 0, 2 * Math.PI);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
  ctx.beginPath();
  ctx.moveTo(x, y - 11);
  ctx.lineTo(x + 8, y + 8);
  ctx.lineTo(x, y + 5);
  ctx.lineTo(x - 8, y + 8);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#06152c';
  ctx.stroke();
  ctx.fillStyle = '#ffda4f';
  ctx.fill();
}
export function RouteMap(props: RouteProps) {
  const { loc, en } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const m = useMemo(() => new CourseWindow(loc.track), [loc.track]);
  const track = loc.track;
  const marks = useMemo(() => (track.closed ? new MapMarkers(track) : null), [track]);
  m.update(loc, props.car.speedMs, props.section?.from ?? 0, props.section?.to ?? track.length);
  const next = track.closed
    ? (track.landmarks.find(([, i]) => track.points[i]!.s > loc.s) ?? track.landmarks[0])
    : null;
  // The caller unmounts the canvas entirely when disabled. Draw on the
  // same HUD update as the timer, including the first frame after a reset.
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawRoute(ctx, m, props, marks);
  });
  return (
    <div class={track.closed ? 'route-map ct-mini' : 'route-map'} data-hood={props.hood}>
      <canvas
        width="420"
        height="296"
        ref={canvas}
        aria-label={en ? 'Course map, forward up' : '진행 방향이 위인 코스 지도'}
        role="img"
      />
      {next && (
        <div class="route-landmark">
          <div>
            {next[0]} {Math.round((track.length + track.points[next[1]]!.s - loc.s) % track.length)}{' '}
            m
          </div>
          <div>
            {(loc.s / 1000).toFixed(2)} / {(track.length / 1000).toFixed(3)} km
          </div>
        </div>
      )}
      <div class="route-scale">
        <kbd>K</kbd>
        {en ? 'Map' : '지도'}
        <div>
          {en ? 'Ahead' : '전방'} {Math.round((m.to - m.here) / 5) * 5} m
        </div>
      </div>
    </div>
  );
}

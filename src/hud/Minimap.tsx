import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { clamp01, lerp } from '../shared/math';
import type { LandmarkDef, ParkZoneDef, WaterZoneDef } from '../shared/city-pack';
import type { ActiveTrouble, NpcRenderBuffer } from '../shared/phase2-types';
import type { RoadGraph } from '../shared/road-graph';
import { useText } from './messages';

export interface MinimapData {
  readonly graph: RoadGraph;
  readonly playerX: number;
  readonly playerZ: number;
  readonly playerYawRad: number;
  readonly speedKmh: number;
  readonly routeEdgeIndices: readonly number[];
  readonly targetPos: { x: number; z: number } | null;
  readonly targetPurpose: 'pickup' | 'dropoff' | null;
  readonly troubles: readonly ActiveTrouble[];
  readonly npcs: Readonly<NpcRenderBuffer> | null;
  readonly waterZones?: readonly WaterZoneDef[];
  readonly parkZones?: readonly ParkZoneDef[];
  readonly landmarks?: readonly LandmarkDef[];
}

const SIZE_PX = 166;

/**
 * Speed-sensitive auto-zoom 2D minimap rendered onto a crisp isolated <canvas>.
 * Receives read-only road graph & telemetry props from the app shell so HUD never imports Traffic/Nav.
 */
export function Minimap(props: { data: MinimapData }) {
  const t = useText();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { data } = props;
  const marker = data.targetPurpose === 'dropoff' ? 'D' : 'P';
  const size = useRef(SIZE_PX);
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const measure = () => {
      size.current = canvas.clientWidth || SIZE_PX;
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(canvas);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const backing = Math.round(size.current * dpr);
    if (canvas.width !== backing || canvas.height !== backing) {
      canvas.width = backing;
      canvas.height = backing;
    }

    const ratio = backing / SIZE_PX;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, SIZE_PX, SIZE_PX);

    // Background circle/rounded box
    ctx.fillStyle = '#132033';
    ctx.fillRect(0, 0, SIZE_PX, SIZE_PX);

    // Auto-zoom out smoothly as vehicle speeds up (scaled naturally for 2x2km vs 4x4 city)
    const isLargeCity = data.graph.halfExtentM > 320;
    const zoomT = clamp01(data.speedKmh / 110);
    const halfViewM = isLargeCity ? lerp(175, 420, zoomT) : lerp(98, 200, zoomT);
    const scale = SIZE_PX / (halfViewM * 2);
    const cx = SIZE_PX * 0.5;
    const cz = SIZE_PX * 0.5;

    const toScreenX = (wx: number) => cx + (wx - data.playerX) * scale;
    const toScreenY = (wz: number) => cz + (wz - data.playerZ) * scale;

    // 0. Water & park footprints for immediate Philly geographic orientation
    if (data.waterZones) {
      ctx.fillStyle = 'rgba(29, 78, 216, 0.55)';
      for (const wz of data.waterZones) {
        const x = toScreenX(wz.x - wz.halfWidthX);
        const y = toScreenY(wz.z - wz.halfLengthZ);
        ctx.fillRect(x, y, wz.halfWidthX * 2 * scale, wz.halfLengthZ * 2 * scale);
      }
    }
    if (data.parkZones) {
      ctx.fillStyle = 'rgba(22, 163, 74, 0.35)';
      for (const pk of data.parkZones) {
        const x = toScreenX(pk.x - pk.halfWidthX);
        const y = toScreenY(pk.z - pk.halfLengthZ);
        ctx.fillRect(x, y, pk.halfWidthX * 2 * scale, pk.halfLengthZ * 2 * scale);
      }
    }

    // 1. Road corridors
    for (const edge of data.graph.edges) {
      if (edge.oppositeEdgeIndex !== -1 && edge.index > edge.oppositeEdgeIndex) continue;
      const from = data.graph.nodes[edge.fromNodeIndex];
      const to = data.graph.nodes[edge.toNodeIndex];
      if (!from || !to) continue;
      const x0 = toScreenX(from.x);
      const y0 = toScreenY(from.z);
      const x1 = toScreenX(to.x);
      const y1 = toScreenY(to.z);
      const width = Math.max(2, edge.roadHalfWidthM * 1.55 * scale);
      // The centerline may lie outside the canvas while a round cap is visible.
      const margin = width * 0.5 + 1;
      if (
        Math.max(x0, x1) < -margin ||
        Math.min(x0, x1) > SIZE_PX + margin ||
        Math.max(y0, y1) < -margin ||
        Math.min(y0, y1) > SIZE_PX + margin
      )
        continue;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineWidth = width;
      ctx.strokeStyle =
        edge.surface === 'cobblestone'
          ? '#785f4b'
          : edge.surface === 'trolley_rail'
            ? '#637991'
            : '#475c74';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // 2. Active A* route polyline
    if (data.routeEdgeIndices.length > 0) {
      ctx.beginPath();
      let started = false;
      for (const edgeIdx of data.routeEdgeIndices) {
        const edge = data.graph.edges[edgeIdx];
        if (!edge) continue;
        const sx = toScreenX(edge.startX);
        const sy = toScreenY(edge.startZ);
        const ex = toScreenX(edge.endX);
        const ey = toScreenY(edge.endZ);
        if (!started) {
          ctx.moveTo(sx, sy);
          started = true;
        } else {
          ctx.lineTo(sx, sy);
        }
        ctx.lineTo(ex, ey);
      }
      ctx.strokeStyle = data.targetPurpose === 'dropoff' ? '#34d399' : '#38bdf8';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // 3. Nearby NPC dots
    if (data.npcs) {
      const n = data.npcs;
      for (let i = 0; i < n.count; i += 1) {
        const nx = toScreenX(n.posX[i] ?? 0);
        const ny = toScreenY(n.posZ[i] ?? 0);
        if (nx < -6 || nx > SIZE_PX + 6 || ny < -6 || ny > SIZE_PX + 6) continue;
        const arch = n.archetypeCode[i] ?? 0;
        ctx.fillStyle =
          arch === 2 ? '#f59e0b' : arch === 1 ? '#e2e8f0' : 'rgba(203, 213, 225, 0.72)';
        const r = arch === 1 ? 3.1 : 2.1;
        ctx.beginPath();
        ctx.arc(nx, ny, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Active trouble hazard triangles
    for (const tr of data.troubles) {
      const tx = toScreenX(tr.worldPos.x);
      const ty = toScreenY(tr.worldPos.z);
      ctx.fillStyle = tr.kind === 'accident' ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(tx, ty - 6);
      ctx.lineTo(tx + 5.5, ty + 4.5);
      ctx.lineTo(tx - 5.5, ty + 4.5);
      ctx.closePath();
      ctx.fill();
    }

    // 4b. Landmark diamond markers
    if (data.landmarks) {
      ctx.fillStyle = '#fde68a';
      for (const lm of data.landmarks) {
        const lx = toScreenX(lm.x);
        const ly = toScreenY(lm.z);
        if (lx < -8 || lx > SIZE_PX + 8 || ly < -8 || ly > SIZE_PX + 8) continue;
        ctx.beginPath();
        ctx.moveTo(lx, ly - 4);
        ctx.lineTo(lx + 4, ly);
        ctx.lineTo(lx, ly + 4);
        ctx.lineTo(lx - 4, ly);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 5. Pickup / Dropoff beacon
    if (data.targetPos) {
      const rawX = toScreenX(data.targetPos.x);
      const rawY = toScreenY(data.targetPos.z);
      const pad = 10;
      const mx = Math.max(pad, Math.min(SIZE_PX - pad, rawX));
      const my = Math.max(pad, Math.min(SIZE_PX - pad, rawY));
      ctx.fillStyle = data.targetPurpose === 'dropoff' ? '#10b981' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(mx, my, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(marker, mx, my + 0.5);
    }

    // 6. Player arrow centered (heading from -Z forward yawRad)
    ctx.save();
    ctx.translate(cx, cz);
    // In screen space (+X right, +Y down == +Z south), yaw=0 faces North (-Y)
    ctx.rotate(-data.playerYawRad);
    ctx.fillStyle = '#ffce36';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [data, marker]);

  const name = t('Auto-zoom minimap');
  const label =
    data.targetPos && data.targetPurpose
      ? `${name} · ${marker} ${t(data.targetPurpose === 'dropoff' ? 'Dropoff' : 'Pickup')}`
      : name;
  return (
    <div class="hud-minimap" role="img" aria-label={label}>
      <canvas ref={canvasRef} />
      <span class="hud-minimap-compass" aria-hidden="true">
        N
      </span>
    </div>
  );
}

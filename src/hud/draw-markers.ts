import type { MapMarkers } from '../shared/circuit/map-markers';

export function drawMarkers(ctx: CanvasRenderingContext2D, marks: MapMarkers) {
  for (let i = 0; i < marks.count; i++) {
    if (marks.edge[i]) continue;
    ctx.beginPath();
    ctx.moveTo(marks.x[i]!, marks.y[i]!);
    ctx.lineTo(marks.labelX[i]!, marks.labelY[i]!);
    ctx.lineWidth = 2;
    ctx.strokeStyle = marks.id[i] ? '#ff945d' : '#dfbaff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(marks.x[i]!, marks.y[i]!, 3, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  }
  ctx.font = '900 15px system-ui';
  ctx.textAlign = 'center';
  for (let i = 0; i < marks.count; i++) {
    const id = marks.id[i]!,
      x = marks.labelX[i]!,
      y = marks.labelY[i]!,
      edge = marks.edge[i]!;
    ctx.beginPath();
    if (id) ctx.arc(x, y, 9, 0, Math.PI * 2);
    else {
      ctx.moveTo(x, y - 11);
      ctx.lineTo(x + 11, y);
      ctx.lineTo(x, y + 11);
      ctx.lineTo(x - 11, y);
      ctx.closePath();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#091625';
    ctx.stroke();
    ctx.fillStyle = id ? '#ff9a67' : '#e7bcff';
    ctx.fill();
    if (edge) {
      ctx.beginPath();
      ctx.moveTo(x - 5, y - edge * 8);
      ctx.lineTo(x + 5, y - edge * 8);
      ctx.lineTo(x, y - edge * 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#0a192e';
    ctx.fillText(id ? String(id) : 'G', x, y + 5);
  }
}

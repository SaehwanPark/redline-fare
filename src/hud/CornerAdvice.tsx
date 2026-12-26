import type { CornerGuide } from '../shared/circuit/guide';
import './corner-advice.css';

const shapes = [
  'M9 33V26Q9 20 13 16L24 5M14 5H24V15',
  'M7 33V22Q7 14 14 11L29 6M18 2L29 6L24 17',
  'M6 33V17Q6 11 12 11H31M23 3L31 11L23 19',
  'M6 33V15A11 11 0 0 1 28 15V24M21 17L28 24L35 17',
];
const curves = [
  ['완만', '보통', '급커브', '헤어핀'],
  ['Gentle', 'Medium', 'Tight', 'Hairpin'],
];
function bend(direction: number, severity: number, en: boolean) {
  const side = direction > 0 ? (en ? 'right' : '우') : en ? 'left' : '좌';
  const level = curves[+en]![severity]!;
  return (
    <svg
      role="img"
      aria-label={level + ' ' + side}
      viewBox="0 0 38 38"
      fill="none"
      stroke="currentColor"
      stroke-width="4"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path
        d={shapes[severity]}
        transform={direction < 0 ? 'translate(38 0) scale(-1 1)' : undefined}
      />
    </svg>
  );
}
interface Props {
  guide: Readonly<CornerGuide>;
  detail: boolean;
  en: boolean;
  top: number;
  left?: number;
}
export function CornerAdvice({ guide: g, detail, en, top, left }: Props) {
  const limit = left === undefined ? Infinity : left + 5;
  if (!g.visible || !g.direction || g.distance > limit) return null;
  const next = detail && !!g.nextDirection && g.distance + g.nextDistance <= limit;
  const action = g.brake ? (en ? 'Brake' : '감속') : en ? 'Target' : '권장';
  return (
    <div
      class={
        'corner-call ' +
        (left === undefined ? 'ct-coach' : 'mp-turn') +
        (g.brake ? ' ct-brake' : '')
      }
      data-brake={g.brake}
      data-lifted={top < 22}
      style={{ top: top + '%' }}
    >
      {bend(g.direction, g.severity, en)}
      <div class="corner-cue">
        <div>
          {curves[+en]![g.severity]}{' '}
          {en ? (g.direction > 0 ? 'right' : 'left') : g.direction > 0 ? '우' : '좌'}
        </div>
        <div>
          {g.brake ? '! ' : ''}
          {action} · {g.distance} m
        </div>
      </div>
      <div class="corner-target">
        {g.targetKmh}
        <div>km/h</div>
      </div>
      {next && (
        <div class="corner-next">
          {bend(g.nextDirection, g.nextSeverity, en)}
          <div>
            {en ? 'Next' : '다음'}
            <br />+{g.nextDistance} m
          </div>
        </div>
      )}
    </div>
  );
}

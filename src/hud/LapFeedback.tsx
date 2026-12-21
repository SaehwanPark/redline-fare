import { formatTime, type LapClock } from '../shared/circuit/timing';

interface Props {
  clock: Readonly<LapClock>;
  en: boolean;
}
function tone(delta: number | null) {
  return delta === null ? '' : delta < -0.0005 ? 'faster' : delta > 0.0005 ? 'slower' : '';
}
export function Sectors({ clock: c }: Pick<Props, 'clock'>) {
  return (
    <div class="ct-sectors">
      {[0, 1, 2].map((i) => {
        const delta = c.sectorDelta(i);
        const current = c.lap && i === c.sector;
        return (
          <span
            class={current ? 'current' : tone(delta)}
            aria-current={current ? 'step' : undefined}
          >
            S{i + 1} {delta === null ? '' : delta < -0.0005 ? '−' : delta > 0.0005 ? '+' : '='}
          </span>
        );
      })}
    </div>
  );
}
export function SplitNotice({ clock: c }: Pick<Props, 'clock'>) {
  const i = c.sector - 1,
    time = c.sectorTime(i);
  if (time === null || c.elapsed - c.split >= 4.5) return null;
  const delta = c.sectorDelta(i);
  return (
    <div class="ct-split">
      S{c.sector}
      {' · '}
      {formatTime(time)}
      {delta !== null && (
        <small class={delta > 0 ? 'ct-loss' : 'ct-gain'}>
          Δ {delta > 0 ? '+' : ''}
          {delta.toFixed(3)} s
        </small>
      )}
    </div>
  );
}

export function LapTable({ clock: c, en }: Props) {
  if (!c.last && !c.best) return null;
  return (
    <table class="ct-report">
      <thead>
        <tr>
          <th>{en ? 'Lap' : '랩'}</th>
          <th>S1</th>
          <th>S2</th>
          <th>S3</th>
          <th>{en ? 'Time' : '시간'}</th>
        </tr>
      </thead>
      <tbody>
        {c.last > 0 && (
          <tr>
            <th>{en ? 'Last' : '직전'}</th>
            {c.lastFault ? (
              <td colSpan={3} class="ct-loss">
                {en ? 'Invalid lap' : '무효 랩'}
              </td>
            ) : (
              c.lastSplits.map((s, i) => {
                const fastest = c.best?.splits[i];
                return (
                  <td class={fastest === undefined ? '' : tone(s - fastest)}>{formatTime(s)}</td>
                );
              })
            )}
            <td>{formatTime(c.last)}</td>
          </tr>
        )}
        {c.best && (
          <tr class="ct-gain">
            <th>{en ? 'Best' : '최고'}</th>
            {c.best.splits.map((s) => (
              <td>{formatTime(s)}</td>
            ))}
            <td>{formatTime(c.best.time)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

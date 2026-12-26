import { useState } from 'preact/hooks';
import { moveInMenu } from '../input/gamepad-menu';
import { carName, fleet } from '../shared/fleet';
import { formatTime } from '../shared/circuit/timing';
import { trophyId, trophyRoutes, type TrophyRoute, type TrophySelection } from '../shared/trophies';
import type { HudSnapshot } from '../shared/types';
import { Showroom } from './CircuitCar';
import { Cup } from './Cup';
import { HudDialog } from './HudDialog';
import './trophies.css';

interface Props {
  collection: HudSnapshot['collection'];
  en: boolean;
  initial: TrophySelection | null;
  close: () => void;
  prepare: (selection: TrophySelection) => void;
}
const defaultPick: TrophySelection = {
  route: 'gp',
  car: 'ff_compact',
  oneRoute: false,
  oneCar: false,
};

export function TrophyCase({ collection, en, initial, close, prepare }: Props) {
  const [pick, select] = useState(initial ?? defaultPick);
  const { car, route, oneRoute, oneCar } = pick;
  const courses: Record<TrophyRoute, string> = {
    gp: 'GP-Strecke',
    north: 'Nordschleife',
    south: 'Südschleife',
    down: en ? 'Haruna · Downhill' : '하루나산 · 다운힐',
    up: en ? 'Haruna · Uphill' : '하루나산 · 업힐',
  };
  const short: Record<TrophyRoute, string> = {
    gp: 'GP',
    north: en ? 'North' : '북쪽',
    south: en ? 'South' : '남쪽',
    down: en ? 'Down' : '다운힐',
    up: en ? 'Up' : '업힐',
  };
  const slots = new Map(collection.items.map((item) => [trophyId(item), item]));
  const current = slots.get(trophyId(pick));
  const cars = oneCar ? [car] : fleet,
    routes = oneRoute ? [route] : trophyRoutes;
  const shown = collection.items.filter(
    (t) => (!oneCar || car === t.car) && (!oneRoute || route === t.route),
  ).length;
  const earned = en ? 'Collected' : '획득',
    missing = en ? 'Not collected' : '미획득';

  function move(dialog: Element, key: string) {
    const row = cars.indexOf(car),
      col = routes.indexOf(route);
    let next = row,
      across = col;
    switch (key) {
      case 'ArrowLeft':
        across--;
        break;
      case 'ArrowRight':
        across++;
        break;
      case 'ArrowUp':
        next--;
        break;
      case 'ArrowDown':
        next++;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = cars.length - 1;
        break;
      case 'PageUp':
        next = Math.max(0, row - 5);
        break;
      case 'PageDown':
        next = Math.min(cars.length - 1, row + 5);
        break;
      case ' ':
      case 'Enter':
        next = cars.length;
        break;
      default:
        return false;
    }
    const target =
      next < 0
        ? '.tc-cars'
        : next >= cars.length
          ? '.tc-go'
          : '[data-pick="' +
            cars[next] +
            ':' +
            routes[(across + routes.length) % routes.length] +
            '"]';
    dialog.querySelector<HTMLElement>(target)?.focus();
    return true;
  }
  function pad(dialog: HTMLDialogElement, pressed: number) {
    if (pressed & 2) return close();
    if (pressed & 4) return prepare(pick);
    const active = document.activeElement;
    if (active?.hasAttribute('data-pick')) {
      const key =
        pressed & 1
          ? 'Enter'
          : pressed & 0x1000
            ? 'ArrowUp'
            : pressed & 0x2000
              ? 'ArrowDown'
              : pressed & 0x4000
                ? 'ArrowLeft'
                : pressed & 0x8000
                  ? 'ArrowRight'
                  : '';
      move(dialog, key);
      return;
    }
    if (pressed & 0x3000) {
      const controls = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          '.menu-close, select,.tc-go,[data-pick][tabindex="0"]',
        ),
      );
      const index = controls.findIndex((el) => el === active);
      controls[(index + (pressed & 0x1000 ? -1 : 1) + controls.length) % controls.length]?.focus();
    } else moveInMenu(dialog, pressed, close, () => prepare(pick));
  }

  return (
    <HudDialog
      titleId="trophies-heading"
      initialFocus='[data-pick][tabindex="0"]'
      onPad={pad}
      onDismiss={close}
    >
      <section class="trophy-case">
        <header>
          <Cup />
          <h2 id="trophies-heading">{en ? 'Clean driving trophies' : '무충돌 트로피'}</h2>
          <strong class="tc-total">
            {slots.size}
            <span> / 90</span>
          </strong>
          <progress max={90} value={slots.size} aria-labelledby="trophies-heading" />
          <button
            type="button"
            class="menu-close"
            onClick={close}
            aria-label={en ? 'Close trophies' : '진열장 닫기'}
          >
            ×
          </button>
        </header>
        <div class="tc-browser">
          <div class="tc-filters">
            <select
              class="tc-courses"
              aria-label={en ? 'Course' : '코스'}
              value={oneRoute ? route : ''}
              onChange={(e) => {
                const next = trophyRoutes.find((id) => id === e.currentTarget.value);
                select({ ...pick, route: next ?? route, oneRoute: !!next });
              }}
            >
              <option value="">{en ? 'All courses' : '전체 코스'}</option>
              {trophyRoutes.map((id) => (
                <option key={id} value={id}>
                  {courses[id]}
                </option>
              ))}
            </select>
            <select
              class="tc-cars"
              aria-label={en ? 'Car' : '차량'}
              value={oneCar ? car : ''}
              onChange={(e) => {
                const next = fleet.find((id) => id === e.currentTarget.value);
                select({ ...pick, car: next ?? car, oneCar: !!next });
              }}
            >
              <option value="">{en ? 'All cars' : '전체 차량'}</option>
              {fleet.map((id) => (
                <option key={id} value={id}>
                  {carName(id)}
                </option>
              ))}
            </select>
            <span class="tc-count" aria-live="polite">
              {shown} / {cars.length * routes.length}
            </span>
          </div>
          <div
            class="tc-matrix"
            onKeyDown={(e) => {
              if (
                e.target instanceof HTMLButtonElement &&
                move(e.currentTarget.closest('dialog')!, e.key)
              )
                e.preventDefault();
            }}
          >
            <table aria-label={en ? 'Trophies by car and course' : '차량·코스별 트로피'}>
              <thead>
                <tr>
                  <th scope="col">{en ? 'Car' : '차량'}</th>
                  {routes.map((id) => (
                    <th scope="col" key={id} title={courses[id]}>
                      {short[id]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cars.map((model) => (
                  <tr key={model} class={model === car ? 'tc-selected' : ''}>
                    <th scope="row">{carName(model)}</th>
                    {routes.map((id) => {
                      const has = slots.has(trophyId({ route: id, car: model }));
                      const active = model === car && route === id;
                      const choose = () => {
                        if (!active) select({ ...pick, car: model, route: id });
                      };
                      return (
                        <td key={id}>
                          <button
                            type="button"
                            data-pick={model + ':' + id}
                            data-owned={has}
                            aria-current={active ? 'true' : undefined}
                            aria-label={
                              carName(model) +
                              ' · ' +
                              courses[id] +
                              ' · ' +
                              (has ? earned : missing)
                            }
                            tabIndex={active ? 0 : -1}
                            onFocus={choose}
                            onClick={choose}
                          >
                            <Cup filled={has} />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <article class="tc-detail" aria-live="polite">
          <div class="tc-name">{courses[route]}</div>
          <h3>{carName(car)}</h3>
          <div class="tc-car">
            <Showroom model={car} />
          </div>
          <div class="tc-state" data-owned={!!current}>
            <Cup filled={!!current} />
            {current ? earned : missing}
          </div>
          {current ? (
            <dl>
              <div>
                <dt>{en ? 'First earned' : '첫 획득'}</dt>
                <dd>
                  {new Date(current.firstAt).toLocaleDateString(en ? 'en-US' : 'ko-KR', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </dd>
              </div>
              <div>
                <dt>{en ? 'First time' : '최초 기록'}</dt>
                <dd>{formatTime(current.firstSeconds)}</dd>
              </div>
              <div>
                <dt>{en ? 'Best time' : '최고 기록'}</dt>
                <dd>{formatTime(current.bestSeconds)}</dd>
              </div>
              <div>
                <dt>{en ? 'Clean finishes' : '무충돌 완주'}</dt>
                <dd>
                  {current.count}
                  {en ? '' : '회'}
                </dd>
              </div>
            </dl>
          ) : (
            <p>
              {en
                ? 'Avoid impacts and stay on course. A full second off track ends the challenge. Any pace or position counts.'
                : '충돌 없이 완주하세요. 1초 이상 연속 이탈하면 도전이 끝납니다. 속도와 순위는 상관없습니다.'}
            </p>
          )}
          <button class="tc-go" type="button" onClick={() => prepare(pick)}>
            {en ? 'Set up drive' : '주행 준비'}
            <span aria-hidden="true">→</span>
          </button>
        </article>
        <footer>
          {collection.damaged || collection.unavailable ? (
            <span role="alert">
              {en
                ? 'Some records could not be read. Check Backups.'
                : '읽을 수 없는 기록이 있습니다. 백업을 확인하세요.'}
            </span>
          ) : (
            <>
              {en ? 'Arrow keys or D-pad to browse' : '방향키 또는 십자키로 이동'}
              <span>
                {en
                  ? 'Enter / A · Select     Esc / B · Close'
                  : 'Enter / A · 선택     Esc / B · 닫기'}
              </span>
            </>
          )}
        </footer>
      </section>
    </HudDialog>
  );
}

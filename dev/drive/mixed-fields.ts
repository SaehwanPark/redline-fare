import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { courses } from '../../src/shared/circuit/setup';
import { gridSizes, raceChoice, type RaceSetup } from '../../src/shared/circuit/grid';

export function mixedField(route: string) {
  const [, name, size] = route.split('-');
  const course = courses.find((c) => c.id === name);
  const count = gridSizes.find((n) => String(n) === size);
  assert(course && count);
  const player = 'r32';
  const config: RaceSetup = {
    ...raceChoice(course.id),
    format: 'open',
    count,
    laps: count === 8 ? 5 : 1,
    opponents: ['evo', 'ff_compact', 'one', 'idr', 'gc8', 'gt3', 'fr_grand'],
  };
  const roster = [player, ...config.opponents.slice(0, count - 1)];
  return { id: course.id, config, player, roster } as const;
}
export async function chooseGrid(page: Page, route: string) {
  const { id, player, config, roster } = mixedField(route);
  await page.locator('.ct-race').click();
  await page
    .locator('.ct-routes button')
    .nth(courses.findIndex((c) => c.id === id))
    .click();
  await page.locator('.ct-roster button').first().click();
  await page.locator('.ct-setup select:has(option[value=r32])').first().selectOption(player);
  await page.locator('.ct-format').selectOption('open');
  await page.locator('.ct-count').selectOption(String(config.count));
  for (let i = 1; i < roster.length; i++)
    await page.locator('#entry-' + i).selectOption(roster[i]!);
  const laps = page.locator('.ct-grid-laps button');
  assert.equal(await laps.count(), 5);
  await laps.nth(config.laps - 1).click();
}
export async function chooseDuel(page: Page, route: string) {
  const id = route.slice('duel-'.length);
  if (id === 'up' || id === 'down') {
    if (id === 'up') await page.locator('.mp-tabs button').nth(1).click();
    await page.locator('.mp-rule').selectOption('classic');
    await page.locator('.mp-car').selectOption('evo');
    await page.locator('.mp-opponent').selectOption('r32');
  } else {
    const i = courses.findIndex((c) => c.id === id);
    assert(i >= 0);
    await page.locator('.ct-battle').click();
    await page.locator('.ct-routes button').nth(i).click();
    await page.locator('.ct-setup select[title]').first().selectOption('evo');
    await page.locator('.ct-format').selectOption('open');
    await page.locator('.ct-opponent-car').selectOption('r32');
    await page.locator('.ct-battle-route select').first().selectOption('3');
  }
}
export async function checkField(page: Page, route: string) {
  const race = route.startsWith('mix-');
  await page.locator(race ? '.ct-race-clock' : '.ct-duel-clock').waitFor();
  const cars = await page.evaluate(
    (race) =>
      (race ? window.driveRace : window.driveBattle).field.cars.map(
        ({ spec }) => spec.track?.model ?? spec.mountain?.id ?? spec.id,
      ),
    race,
  );
  assert.deepEqual(cars, race ? mixedField(route).roster : ['evo', 'r32']);
}

// The settings of a column: format and formula, new columns, and the buttons
// that put a column into a text.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { App, Key, waitFor } from './driver';
import { COLUMNS, PRODUCTS, writeSample } from './list';
import { button, DIALOG, dialogGone, field, icon, object, texts } from './ui';

const { column, list, settings, topBar, insert } = texts;

let app: App;
beforeEach(async () => {
  app = await App.start();
});
afterEach(() => app.close());

let paths: ReturnType<typeof writeSample>;

/** Opens the sample with these columns, and shows its list. */
async function open(columns: object = {}) {
  paths = writeSample(app, PRODUCTS, { columns });
  await app.answerDialog('open', paths.label);
  await app.click(icon(topBar.open));
  await app.click(`button[title="${topBar.listHint}"]`);
  await app.see(list.rows(3));
}

const textOf = (selector: string) =>
  app.run((css: string) => document.querySelector(css)?.textContent?.trim() ?? '', selector);
const cell = (name: string, row: number) =>
  textOf(`[data-list] [role="cell"][aria-label="${list.cell(name, row)}"]`);
const settingsOf = (name: string) =>
  app.click(`[data-list] [role="columnheader"] ${icon(list.settings(name))}`);
const choose = (name: string) =>
  app.click(`//div[@role="dialog"]//button[normalize-space()="${name}"]`);
const preview = () => textOf('[data-preview]');
const previewShows = (text: string) =>
  waitFor(async () => (await preview()).includes(text), `the preview "${text}"`);
const done = async () => {
  await choose(column.done);
  await dialogGone(app);
};
const formulaField = `${DIALOG} input.font-mono`;
const disabled = () =>
  app.run(
    () => document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.disabled,
  );

/** Saves the label and gives its columns. */
async function savedColumns() {
  const before = readFileSync(paths.label, 'utf8');
  await app.press(Key.Ctrl, 's');
  await waitFor(() => readFileSync(paths.label, 'utf8') !== before, 'the label to be saved');
  return JSON.parse(readFileSync(paths.label, 'utf8')).columns;
}

test('the format of each column is chosen, shown for the row and saved with the label', async () => {
  await open();
  await settingsOf('price');
  await app.see(column.title('price'));
  await choose(column.number);
  await previewShows('1250000');
  await choose('۱۲۳');
  await previewShows('۱۲۵۰۰۰۰');
  await app.click(`//div[@role="dialog"]//label[contains(., "Separate")]//button`);
  await previewShows('۱٬۲۵۰٬۰۰۰');
  await done();
  await settingsOf('weight');
  await choose('۱۲۳');
  await previewShows('۴٫۶ گرم');
  await done();
  await settingsOf('barcode');
  await choose(column.barcode);
  await done();
  expect(await savedColumns()).toEqual(COLUMNS);
});

test('Cancel and Escape change nothing, and Done can be undone', async () => {
  await open(COLUMNS);
  const marked = async () => (await app.count(`[title="${topBar.unsaved}"]`)) === 1;
  for (const close of [() => choose(column.cancel), () => app.press(Key.Escape)]) {
    await settingsOf('price');
    await choose('123');
    await close();
    await dialogGone(app);
    expect(await marked()).toBe(false);
  }
  await settingsOf('price');
  await app.fill(formulaField, '{price} * 2');
  await previewShows('۲٬۵۰۰٬۰۰۰');
  await done();
  expect(await marked()).toBe(true);
  await app.press(Key.Ctrl, 'z');
  expect(await marked()).toBe(false);
});

test('removing a calculated column leaves nothing of its format in the label', async () => {
  const total = { show: 'number', thousands: true, persian_digits: true, formula: '{price} * 2' };
  await open({ ...COLUMNS, total });
  await settingsOf('total');
  await app.fill(formulaField, '');
  await app.see(column.removes);
  await done();
  expect(await app.count(`[data-list] ${icon(list.settings('total'))}`)).toBe(0);
  expect(await savedColumns()).toEqual(COLUMNS);
});

test('a formula shows what the row becomes, or why it cannot', async () => {
  await open(COLUMNS);
  await settingsOf('price');
  await app.fill(formulaField, '{price} * 1.1');
  await previewShows('۱٬۳۷۵٬۰۰۰');
  await app.fill(formulaField, '{prise} * 1.1');
  await previewShows('there is no column "prise"');
  await app.fill(formulaField, '{price} / 0');
  await previewShows('divided by 0');
  await app.fill(formulaField, '({price}');
  await previewShows('a ) is missing');
});

test('a new column with a formula is calculated, without one it is empty in the list', async () => {
  await open(COLUMNS);
  const before = readFileSync(paths.list);
  const addColumn = () => app.click(`//section[@data-list]//button[normalize-space()="${list.column}"]`);

  await addColumn();
  await app.see(column.newTitle);
  expect(await disabled()).toBe(true);
  for (const [name, why] of [
    ['price', column.nameTaken],
    ['today', column.nameTaken],
    ['a{b}', column.wrongName],
    ['a"b', column.wrongName],
  ]) {
    await app.fill(field(column.name), name);
    await app.see(why);
    expect(await disabled(), name).toBe(true);
  }
  await app.fill(field(column.name), 'new price');
  await app.fill(formulaField, 'round({price} * 1.1, -5)');
  await previewShows('1400000');
  await done();
  expect([await cell('new price', 1), await cell('new price', 2)]).toEqual(['1400000', '900000']);
  // A calculated cell cannot be edited.
  await app.click(`[data-list] [role="cell"][aria-label="${list.cell('new price', 1)}"]`);
  expect(await app.count('[data-list] input[aria-label]:not([type="checkbox"])')).toBe(0);

  await addColumn();
  await app.fill(field(column.name), 'note');
  await done();
  await app.click(`[data-list] [role="cell"][aria-label="${list.cell('note', 2)}"]`);
  await app.type(`[data-list] input[aria-label="${list.cell('note', 2)}"]`, 'hello');
  await app.press(Key.Escape);
  expect(readFileSync(paths.list).equals(before)).toBe(true);
  expect((await savedColumns())['new price']).toEqual({ formula: 'round({price} * 1.1, -5)' });
});

test('the column buttons put {name} where the cursor is', async () => {
  await open(COLUMNS);
  // The name on the label.
  const name = await app.rect(object('text'));
  await app.clickAt({ x: name.x + name.width - 10, y: name.y + name.height / 2 });
  await waitFor(async () => (await app.value('textarea')) === '{name}', 'the name is selected');
  await app.fill('textarea', 'ab');
  await app.press('\uE012'); // Left
  await app.click(`aside ${icon(insert.value('price'))}`);
  expect(await app.value('textarea')).toBe('a{price}b');
  await app.click(`aside ${icon(insert.value('today'))}`);
  expect(await app.value('textarea')).toBe('a{price}{today}b');
});

describe('without a list', () => {
  test('a new column needs a formula, and today has only a style', async () => {
    await app.click(`button[title="${topBar.listHint}"]`);
    await app.see(list.noList);
    await app.click(`//section[@data-list]//button[normalize-space()="${list.column}"]`);
    await app.fill(field(column.name), 'expiry');
    expect(await disabled()).toBe(true);
    await app.fill(formulaField, 'months({today}, 6)');
    expect(await disabled()).toBe(false);
    await done();
    await settingsOf('today');
    await app.see(column.dateStyle);
    expect(await app.count(formulaField)).toBe(0);
    await choose('2026-12-25');
    await done();
    expect(await cell('today', 1)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await app.text()).not.toContain(settings.data);
  });
});

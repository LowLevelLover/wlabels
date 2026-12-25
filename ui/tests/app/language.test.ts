// The window in Persian: the switch, the direction, and what must not change.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { useTexts } from '../../src/lib/texts';
import { App, Key, ROOT, sleep, waitFor } from './driver';
import { add, button, dialogGone, field, icon, newLabel, object, saveAs, texts } from './ui';

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());

/** Presses the button of the other language. The tests then look for its texts. */
async function speak(code: 'en' | 'fa') {
  await app.click(button(texts.otherLanguage));
  useTexts(code);
  await waitFor(() => app.count(icon(texts.topBar.new)), 'the other language');
}
beforeEach(async () => {
  await newLabel(app);
  await speak('fa');
});
afterEach(() => speak('en'));

const page = () =>
  app.run(() => {
    const { lang, dir } = document.documentElement;
    return { lang, dir };
  });

test('the window turns around, the label does not, and the choice is remembered', async () => {
  const places = async () => [
    (await app.rect('nav')).x,
    (await app.rect('[data-label]')).x,
    (await app.rect('aside')).x,
  ];
  expect(await page()).toEqual({ lang: 'fa', dir: 'rtl' });
  const [tools, label, settings] = await places();
  expect(tools).toBeGreaterThan(label);
  expect(label).toBeGreaterThan(settings);

  await app.run(() => location.reload());
  await sleep(500);
  await waitFor(() => app.count('[data-label]'), 'the window again');
  expect(await page()).toEqual({ lang: 'fa', dir: 'rtl' });
  expect(await places()).toEqual([tools, label, settings]);
});

test('another language keeps the label, the selection and undo', async () => {
  await add(app, 'text');
  await app.press(Key.Ctrl, 'a');
  await app.type('textarea', 'Saffron');
  await speak('en');
  expect(await page()).toEqual({ lang: 'en', dir: 'ltr' });
  expect(await app.value('textarea')).toBe('Saffron');
  await app.see(texts.objectNames.text);
  await app.click(icon(texts.topBar.undo));
  await waitFor(async () => (await app.value('textarea')) === 'متن', 'the text before');
  await speak('fa');
  expect(await app.count(object('text'))).toBe(1);
});

test('numbers are shown and typed in Persian, and the file holds normal ones', async () => {
  await add(app, 'rectangle');
  const { x, line } = texts.settings;
  await app.fill(field(x), '۱۲٫۵');
  await app.press(Key.Enter);
  await app.fill(field(line), '1.5');
  await app.press(Key.Enter);
  expect(await app.value(field(x))).toBe('۱۲٫۵');
  expect(await app.value(field(line))).toBe('۱٫۵');
  const path = join(app.folder, 'numbers.json');
  await saveAs(app, path);
  expect(JSON.parse(readFileSync(path, 'utf8')).objects[0]).toMatchObject({
    x_mm: 12.5,
    line_mm: 1.5,
  });
});

test('the buttons for left and right lie on their own side', async () => {
  await add(app, 'text');
  const { alignStart, alignEnd, left, right } = texts.settings;
  for (const [one, other] of [[alignStart, alignEnd], [left, right]]) {
    expect((await app.rect(icon(one))).x).toBeLessThan((await app.rect(icon(other))).x);
  }
});

test('messages of the app are in Persian: on the label, in a dialog and for a print', async () => {
  await add(app, 'qr');
  await app.fill(field(texts.settings.data), '');
  await app.see('این کد QR محتوایی ندارد.');
  await app.click(button(texts.topBar.print));
  await app.see(texts.print.fixFirst);
  await app.press(Key.Escape);
  await dialogGone(app);

  const path = join(app.folder, 'wrong.png');
  writeFileSync(path, 'this is no picture');
  await app.answerDialog('open', path);
  await add(app, 'image');
  await app.see('تصویر PNG یا JPEG نیست.');
  await app.click(button(texts.files.ok));
  await dialogGone(app);
});

test('no English is left in the window with a list', async () => {
  await app.answerDialog('open', join(ROOT, 'examples/products.json'));
  await app.click(icon(texts.topBar.open));
  await waitFor(() => app.count('[data-pager]'), 'the list');
  await app.press(Key.Ctrl, 'l');
  await app.click('[data-list] [data-row="2"] [role="rowheader"]');
  await app.see('ردیف ۲ از ۳');
  await app.click(button(texts.topBar.print));
  await app.see(texts.print.printLabels(3));
  // The columns, the files, the printers and what is always written in English.
  const known =
    /name|price|barcode|weight|copies|today|products\.(json|csv)|Test_printer|Code 128|EAN-13|QR|English/g;
  expect((await app.text()).replace(known, '').match(/[a-z]{2,}/gi)).toBeNull();
  await app.press(Key.Escape);
  await dialogGone(app);
  await app.press(Key.Ctrl, 'l');
});

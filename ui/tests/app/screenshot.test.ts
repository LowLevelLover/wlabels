// Takes pictures of the window, for people to look at. Skipped unless asked:
//   SHOTS=/tmp/shots npx vitest run --project app screenshot
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, test } from 'vitest';
import { useTexts } from '../../src/lib/texts';
import { App, Key, ROOT, sleep } from './driver';
import { manyProducts, writeSample, type Product } from './list';
import { add, button, field, icon, object, texts } from './ui';

const { SHOTS } = process.env;
const LOOKS = ['light', 'dark', 'persian'];

/** Starts the app in one of the looks. The tests then look for its texts. */
async function start(look: string): Promise<App> {
  const app = await App.start({ dark: look === 'dark' });
  if (look === 'persian') {
    await app.click(button(texts.otherLanguage));
    useTexts('fa');
  }
  return app;
}
afterEach(() => useTexts('en'));

test.runIf(SHOTS).each(LOOKS)(
  'screenshots of the window, %s',
  async (look) => {
    mkdirSync(SHOTS!, { recursive: true });
    const app = await start(look);
    const shot = async (name: string) => {
      await sleep(800);
      await app.screenshot(join(SHOTS!, `${look}-${name}.png`));
    };
    try {
      await app.answerDialog('open', join(ROOT, 'examples/all-objects.json'));
      await app.click(icon(texts.topBar.open));
      await shot('label');
      for (const name of ['turned-once', 'turned-twice', 'turned-three-times']) {
        await app.click(button(texts.settings.turnLabel));
        await shot(name);
      }
      await app.click(button(texts.settings.turnLabel));
      await app.clickAt(await app.center(object('text')));
      await shot('text-selected');

      const qr = await app.center(object('qr'));
      const to = { x: qr.x - 60, y: qr.y - 25 };
      await app.hold(qr, to);
      await shot('dragging');
      await app.release();
      await app.click(icon(texts.topBar.undo));

      const { x, y, width, height } = await app.rect('[data-label]');
      await app.hold({ x: x - 20, y: y - 20 }, { x: x + width * 0.82, y: y + height * 0.92 });
      await shot('selecting');
      await app.release();
      await shot('several-selected');
      await app.press(Key.Escape);
      for (let i = 0; i < 3; i++) await app.ctrlWheel(qr, -300);
      await shot('zoomed');
      await app.press(Key.Ctrl, '0');
      await add(app, 'code128');
      await app.fill(field(texts.settings.data), '');
      await shot('broken-object');
      await app.click(button(texts.topBar.print));
      await shot('print');
      await app.press(Key.Escape);
      await app.click(icon(texts.topBar.new));
      await shot('unsaved');
    } finally {
      await app.close();
    }
  },
);

/** Eight products: row 4 has a long name, row 6 a short barcode, row 8 a long weight. */
function eightProducts(): Product[] {
  const names = [
    'زعفران قائنات',
    'پسته اکبری',
    'چای لاهیجان',
    'زعفران سرگل ممتاز صادراتی قائنات در جعبه خاتم',
    'خرما مضافتی بم',
    'گلاب قمصر کاشان',
    'عسل گون خوانسار',
    'برنج هاشمی گیلان',
  ];
  return manyProducts(names.length).map((product, i) => ({
    ...product,
    name: names[i],
    barcode: i === 5 ? '20000000006' : product.barcode,
    weight: i === 7 ? '10 کیلوگرم خالص در کیسه' : '500 گرم',
    copies: i === 3 ? '2' : i === 7 ? '3' : '1',
  }));
}

test.runIf(SHOTS).each(LOOKS)(
  'screenshots of the list and the print window, %s',
  async (look) => {
    mkdirSync(SHOTS!, { recursive: true });
    const app = await start(look);
    const shot = async (name: string) => {
      await sleep(1500);
      await app.screenshot(join(SHOTS!, `${look}-${name}.png`));
    };
    try {
      const paths = writeSample(app, eightProducts());
      await app.answerDialog('open', paths.label);
      await app.click(icon(texts.topBar.open));
      await app.click(`button[title="${texts.topBar.listHint}"]`);
      await app.clickAt(await app.center(object('text')));
      await shot('list');
      await app.click(`[data-list] ${icon(texts.list.cell('price', 1))}`);
      await shot('list-editing');
      await app.press(Key.Escape);
      await app.click(`[data-list] ${icon(texts.list.fill)}`);
      await shot('list-full');
      await app.click(`[data-list] ${icon(texts.list.back)}`);
      await app.click(`[data-list] [role="columnheader"] ${icon(texts.list.settings('price'))}`);
      await shot('column-number');
      await app.press(Key.Escape);
      await app.click(`//section[@data-list]//button[normalize-space()="${texts.list.column}"]`);
      await shot('column-new');
      await app.press(Key.Escape);
      await app.click(button(texts.topBar.print));
      await shot('print');
      await app.press(Key.Escape);
    } finally {
      await app.close();
    }
  },
);

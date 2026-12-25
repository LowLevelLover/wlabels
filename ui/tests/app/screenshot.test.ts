// Takes pictures of the window, for people to look at. Skipped unless asked:
//   SHOTS=/tmp/shots npx vitest run --project app screenshot
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { App, Key, ROOT, sleep } from './driver';
import { add, button, field, icon, object, texts } from './ui';

const { SHOTS } = process.env;

test.runIf(SHOTS).each(['light', 'dark'])(
  'screenshots of the window, %s',
  async (theme) => {
    mkdirSync(SHOTS!, { recursive: true });
    const app = await App.start({ dark: theme === 'dark' });
    const shot = async (name: string) => {
      await sleep(800);
      await app.screenshot(join(SHOTS!, `${theme}-${name}.png`));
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

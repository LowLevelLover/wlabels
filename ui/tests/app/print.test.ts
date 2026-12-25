// The print dialog. `lp` and `lpstat` are the fake ones: see the driver.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { App, CLI, FAKE_LP, Key, NO_SERVER, PRINTERS, sleep, waitFor } from './driver';
import { add, button, dialogGone, field, icon, saveAs, texts } from './ui';

const { print, topBar } = texts;

let app: App;
afterEach(() => app.close());

async function start(variables = {}) {
  app = await App.start({ variables });
}

const openPrint = () => app.click(button(topBar.print));
/** Print is off while the label is still being checked. */
const ready = () => waitFor(async () => !(await disabled()), 'Print to be on');
const copies = () => `[role="dialog"] input`;
const printButton = () => `[role="dialog"] button[type="submit"]`;
const disabled = () =>
  app.run(
    (css: string) => document.querySelector<HTMLButtonElement>(css)!.disabled,
    printButton(),
  );

/** What the `wlabels` command gives to the fake `lp` for this label file. */
function printedByTheCommand(label: string, printer: string, count: string): Buffer {
  const folder = join(app.folder, 'by-command');
  mkdirSync(folder, { recursive: true });
  execFileSync(CLI, ['print', label, printer, count], {
    env: {
      PATH: FAKE_LP,
      CUPS_SERVER: NO_SERVER,
      FAKE_LP_DIR: folder,
      FAKE_LP_CAT: app.env.FAKE_LP_CAT,
    },
  });
  return readFileSync(join(folder, 'stdin'));
}

test('prints the exact bytes, says so, closes and remembers the printer', async () => {
  await start();
  await add(app, 'text');
  await app.type('textarea', 'سلام 25');
  await add(app, 'code128');
  const label = join(app.folder, 'printed.json');
  await saveAs(app, label);

  await openPrint();
  await app.see(PRINTERS[0]);
  await app.fill(copies(), '۳');
  await ready();
  await app.click(printButton());
  await app.see(print.sent(PRINTERS[0]));
  await dialogGone(app);
  const sent = app.printed()!;
  expect(sent.args).toBe(`-d\n${PRINTERS[0]}\n-o\nraw\n`);
  expect(sent.bytes.equals(printedByTheCommand(label, PRINTERS[0], '3'))).toBe(true);

  await openPrint();
  await app.click(`[aria-label="${print.printer}"]`);
  await app.click(`[role="option"][data-value="${PRINTERS[1]}"]`);
  await ready();
  await app.click(printButton());
  await dialogGone(app);
  expect(app.printed()!.args).toContain(PRINTERS[1]);

  await openPrint();
  await app.see(PRINTERS[1]);
  expect(await app.text()).not.toContain(PRINTERS[0]);
});

test('wrong copies and a broken object stop the print', async () => {
  await start();
  await openPrint();
  await app.see(PRINTERS[0]);
  await ready();
  for (const wrong of ['', '0', '-1', '1.5', 'two', '1e3']) {
    await app.fill(copies(), wrong);
    expect(await disabled(), wrong).toBe(true);
    await app.press(Key.Enter);
  }
  await app.see(print.wrongCopies);
  await app.press(Key.Escape);
  await dialogGone(app);

  await add(app, 'qr');
  await app.fill(field(texts.settings.data), '');
  await app.see(texts.objectError('qr', 'has no data.'));
  await openPrint();
  await app.see(print.fixFirst);
  expect(await disabled()).toBe(true);
  await app.click(copies());
  await app.press(Key.Enter);
  await sleep(500);
  expect(app.printed()).toBeUndefined();
});

test('9999 copies are the most that can be printed', async () => {
  await start();
  await openPrint();
  await app.see(PRINTERS[0]);
  await ready();
  for (const tooMany of ['10000', '5000000000']) {
    await app.fill(copies(), tooMany);
    expect(await disabled(), tooMany).toBe(true);
    await app.see(print.wrongCopies);
    await app.press(Key.Enter);
  }
  expect(app.printed()).toBeUndefined();
  await app.fill(copies(), '9999');
  await ready();
  await app.click(printButton());
  await app.see(print.sent(PRINTERS[0]));
  expect(app.printed()!.bytes.toString('latin1')).toMatch(/PRINT 1,9999\r\n$/);
});

test('pressing Print twice sends one job', async () => {
  await start();
  await openPrint();
  await app.see(PRINTERS[0]);
  await ready();
  await app.clickAt(await app.center(printButton()), 2);
  await app.press(Key.Enter);
  await app.see(print.sent(PRINTERS[0]));
  expect(app.printed()!.bytes.toString('latin1')).toMatch(/PRINT 1,1\r\n$/);
});

describe('problems', () => {
  test('a failing lp shows its message and the dialog stays', async () => {
    await start({ FAKE_LP_FAIL: 'lp: The printer is on fire.' });
    await openPrint();
    await app.see(PRINTERS[0]);
    await ready();
    await app.click(printButton());
    await app.see('The printer is on fire.');
    await sleep(2000);
    await app.see('The printer is on fire.');
  });

  test.each([
    ['no printer', {}, print.noPrinter],
    ['a failing lpstat', { FAKE_LPSTAT_FAIL: 'lpstat: broken' }, 'lpstat: broken'],
  ])('%s is said, and Print is off', async (_name, variables, message) => {
    await start({ FAKE_LPSTAT_PRINTERS: '', ...variables });
    await openPrint();
    await app.see(message);
    await app.see(print.lookAgain);
    expect(await disabled()).toBe(true);
    await app.click(button(print.lookAgain));
    await app.see(print.noPrinter);
  });
});

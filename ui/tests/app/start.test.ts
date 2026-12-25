import { delimiter } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { App } from './driver';

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());

test('the running app cannot reach the printer', () => {
  expect(app.env.PATH.split(delimiter)[0]).toMatch(/tests\/data\/fake-lp$/);
  expect(app.env.CUPS_SERVER).toBe('127.0.0.1:1');
});

test('the window has the focus, as a window that a user works in', async () => {
  expect(await app.run(() => document.hasFocus())).toBe(true);
});

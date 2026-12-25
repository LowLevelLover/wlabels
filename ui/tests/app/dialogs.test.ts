// What the app asks the system's file windows for. The windows themselves are
// not driven: see `answerDialog`.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { texts } from '../../src/lib/texts';
import { App, waitFor } from './driver';

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());

const labelFiles = [{ name: texts.files.labelFiles, extensions: ['json'] }];
const pictures = [{ name: texts.files.pictures, extensions: ['png', 'jpg', 'jpeg'] }];

test.each([
  ['Open', 'open', { filters: labelFiles }],
  ['Save (', 'save', { filters: labelFiles, defaultPath: texts.files.newName }],
  ['Save as', 'save', { filters: labelFiles, defaultPath: texts.files.newName }],
  ['Add image', 'open', { filters: pictures }],
] as const)('%s asks for the right kind of file', async (button, kind, options) => {
  const asked = (await app.dialogsAsked()).length;
  await app.answerDialog(kind, null);
  await app.click(`[aria-label^="${button}"]`);
  const question = await waitFor(
    async () => (await app.dialogsAsked())[asked],
    'the question about a file',
  );
  expect(question.name).toBe(`plugin:dialog|${kind}`);
  expect(question.args.options).toMatchObject(options);
});

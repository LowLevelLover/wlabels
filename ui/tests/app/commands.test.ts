// The commands that the window calls, in the real app.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { App, CLI, FAKE_LP, NO_SERVER, PRINTERS, ROOT } from './driver';

const EXAMPLE = join(ROOT, 'examples/test-label.json');
const ALL_OBJECTS = join(ROOT, 'examples/all-objects.json');

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());

const file = (name: string) => join(app.folder, name);
const open = (path: string) => app.invoke<any>('open_label', { path });
const save = (path: string, label: unknown) => app.invoke('save_label', { path, label });
/** A label without a list is a list with one row and no columns. */
const noList = (on: App) =>
  on.invoke('calculate', { table: { names: [], rows: [[]] }, columns: {}, today: '2026-12-25' });
const print = async (label: unknown, printer: string, copies: number, on = app) =>
  on.invoke('print_labels', {
    label,
    values: await noList(on),
    labels: [{ row: 0, copies }],
    printer,
  });
const draw = (object: unknown) =>
  app.invoke<Buffer>('draw_object', { object, names: [], cells: [], hasList: false, halvings: 0 });

/** What the `wlabels` command gives to the fake `lp` for this label file. */
function printedByTheCommand(label: string, printer: string, copies: number): Buffer {
  const folder = file('by-command');
  mkdirSync(folder, { recursive: true });
  execFileSync(CLI, ['print', label, printer, `${copies}`], {
    env: {
      PATH: FAKE_LP,
      CUPS_SERVER: NO_SERVER,
      FAKE_LP_DIR: folder,
      FAKE_LP_CAT: app.env.FAKE_LP_CAT,
    },
  });
  return readFileSync(join(folder, 'stdin'));
}

test('the printers and fonts to choose from', async () => {
  expect(await app.invoke('printer_names')).toEqual(PRINTERS);
  expect(await app.invoke('font_names')).toContain('Dastkhat');
});

describe('files', () => {
  test.each([EXAMPLE, ALL_OBJECTS])('%s opens, saves and opens the same', async (path) => {
    const label = await open(path);
    await save(file('copy.json'), label);
    expect(await open(file('copy.json'))).toEqual(label);
    const fields = (json: string) => JSON.parse(readFileSync(json, 'utf8')).objects.length;
    expect(fields(file('copy.json'))).toBe(fields(path));
  });

  test('a label that could not be opened again is not saved', async () => {
    const label = await open(EXAMPLE);
    await expect(save(file('wide.json'), { ...label, width_mm: 500 })).rejects.toThrow('width');
    expect(existsSync(file('wide.json'))).toBe(false);
  });

  test('a failed save leaves the old file as it was', async () => {
    const label = await open(EXAMPLE);
    // The user's own file next to it must not be touched.
    writeFileSync(file('kept.json.tmp'), 'mine');
    await save(file('kept.json'), label);
    expect(readFileSync(file('kept.json.tmp'), 'utf8')).toBe('mine');
    const before = readFileSync(file('kept.json'), 'utf8');
    // A folder where the new file should be written first makes writing fail.
    mkdirSync(file('kept.json.wlabels-tmp'));
    await expect(save(file('kept.json'), { ...label, gap_mm: 7 })).rejects.toThrow(
      'Could not save',
    );
    expect(readFileSync(file('kept.json'), 'utf8')).toBe(before);
    await expect(save('/no-such-folder/a.json', label)).rejects.toThrow('Could not save');
  });

  test('missing and broken files are clear errors', async () => {
    await expect(open(file('missing.json'))).rejects.toThrow('Could not read');
    writeFileSync(file('broken.json'), '{ "width_mm": ');
    await expect(open(file('broken.json'))).rejects.toThrow('not valid');
    for (const path of [file('missing.png'), file('broken.json'), app.folder]) {
      await expect(app.invoke('read_picture', { path })).rejects.toThrow(path);
    }
  });

  test('a picture file is read with its size', async () => {
    const path = join(ROOT, 'app/icons/32x32.png');
    expect(await app.invoke('read_picture', { path })).toEqual({
      width: 32,
      height: 32,
      data: readFileSync(path).toString('base64'),
    });
  });
});

describe('drawing and printing', () => {
  test('an object is drawn as a PNG as big as its box in printer dots', async () => {
    const object = { type: 'line', x_mm: 0, y_mm: 0, width_mm: 25.4, height_mm: 2.54 };
    const png = await draw(object);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([300, 30]);
    // Grey with opacity: white is see-through, edges are smooth.
    expect(png[25]).toBe(4);
    await expect(draw({ ...object, type: 'qr', data: '' })).rejects.toThrow('has no data.');
  });

  test('lp gets exactly the bytes of the wlabels command', async () => {
    const label = await open(ALL_OBJECTS);
    await print(label, PRINTERS[0], 3);
    const sent = app.printed()!;
    expect(sent.args).toBe(`-d\n${PRINTERS[0]}\n-o\nraw\n`);
    expect(sent.bytes.equals(printedByTheCommand(ALL_OBJECTS, PRINTERS[0], 3))).toBe(true);
  });

  test('wrong printing input does not reach lp', async () => {
    const label = await open(EXAMPLE);
    const empty = { type: 'qr', x_mm: 0, y_mm: 0, width_mm: 10, height_mm: 10, data: '' };
    const lpArguments = file('args');
    writeFileSync(lpArguments, 'not called');
    for (const [sent, printer, copies] of [
      [label, PRINTERS[0], 0],
      [label, PRINTERS[0], -1],
      [label, PRINTERS[0], 1.5],
      [label, '  ', 1],
      [{ ...label, objects: [empty] }, PRINTERS[0], 1],
      [{ ...label, width_mm: 500 }, PRINTERS[0], 1],
    ] as const) {
      await expect(print(sent, printer, copies)).rejects.toThrow();
    }
    expect(readFileSync(lpArguments, 'utf8')).toBe('not called');
  });
});

describe('what the window may not do', () => {
  test('nothing from a server is loaded or sent', async () => {
    let requests = 0;
    const server = createServer((_, response) => {
      requests += 1;
      response.writeHead(200, { 'Access-Control-Allow-Origin': '*' }).end('ok');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as { port: number };
    const result = await app.run(async (url: string) => {
      const image = new Image();
      const loaded = new Promise((done) => {
        image.onload = () => done('image loaded');
        image.onerror = () => done('image blocked');
      });
      image.src = url;
      const fetched = await fetch(url).then(
        () => 'fetched',
        () => 'fetch blocked',
      );
      return [fetched, await loaded];
    }, `http://127.0.0.1:${port}/`);
    server.close();
    expect([result, requests]).toEqual([['fetch blocked', 'image blocked'], 0]);
  });

  test.each(['plugin:window|set_title', 'plugin:window|create', 'plugin:fs|read_text_file'])(
    '%s is refused',
    async (command) => {
      await expect(app.invoke(command, { label: 'main', value: 'x' })).rejects.toThrow(
        /not allowed|not found/,
      );
    },
  );
});

test('a failing lp shows its message', async () => {
  const failing = await App.start({
    variables: { FAKE_LP_FAIL: 'lp: The printer or class does not exist.' },
  });
  try {
    const label = await failing.invoke('open_label', { path: EXAMPLE });
    await expect(print(label, 'Gone', 1, failing)).rejects.toThrow('does not exist');
  } finally {
    await failing.close();
  }
});

// Drives the real app like a user, in a hidden screen.
//
// `cage` is a screen that exists only in memory. `WebKitWebDriver` runs inside
// it, starts the app and takes orders over HTTP (the WebDriver standard).
//
// SAFETY: a real label printer may be connected. Every app is started by
// `startApp` only, which puts the fake `lp` and `lpstat` first in PATH, sets
// CUPS_SERVER to an address that nobody listens on, and checks both in the
// running app.
import { spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
/** Where the programs are built. Set CARGO_TARGET_DIR to leave `target/` alone. */
const target = process.env.CARGO_TARGET_DIR ?? join(root, 'target');
const APP = join(target, 'release/wlabels-app');
/** The `wlabels` command. */
export const CLI = join(target, 'release/wlabels');
export const FAKE_LP = join(root, 'tests/data/fake-lp');
export const NO_SERVER = '127.0.0.1:1';
export const ROOT = root;
export const PRINTERS = ['Test_printer', 'Second_printer'];

/** Keys that are not a character, as WebDriver names them. */
export const Key = {
  Backspace: '\uE003',
  Tab: '\uE004',
  Enter: '\uE007',
  Shift: '\uE008',
  Ctrl: '\uE009',
  Alt: '\uE00A',
  Escape: '\uE00C',
  PageDown: '\uE00F',
  Left: '\uE012',
  Up: '\uE013',
  Right: '\uE014',
  Down: '\uE015',
  Delete: '\uE017',
} as const;

export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };

/** What no test may change: the fake printer programs and a server that is not there. */
function sealed(folder: string) {
  return {
    PATH: `${FAKE_LP}${delimiter}${process.env.PATH}`,
    CUPS_SERVER: NO_SERVER,
    FAKE_LP_DIR: folder,
  };
}

/** The variables of the app: nothing of the user's screen, session or printers. */
function environment(folder: string): Record<string, string> {
  const inherited = ['XDG_DATA_DIRS', 'FONTCONFIG_FILE', 'FONTCONFIG_PATH', 'LANG', 'LC_ALL'];
  const env: Record<string, string> = {
    ...sealed(folder),
    FAKE_LP_CAT: which('cat'),
    FAKE_LPSTAT_PRINTERS: PRINTERS.join('\n'),
    HOME: folder,
    XDG_CONFIG_HOME: join(folder, 'config'),
    XDG_DATA_HOME: join(folder, 'data'),
    XDG_CACHE_HOME: join(folder, 'cache'),
    XDG_RUNTIME_DIR: join(folder, 'run'),
    // Without the session bus no system window can open on the user's screen.
    DBUS_SESSION_BUS_ADDRESS: 'disabled:',
    NO_AT_BRIDGE: '1',
    GTK_USE_PORTAL: '0',
    // Through cage's own X server the window gets the focus, so focus and blur
    // work as for a user. `DISPLAY` is set by cage and never inherited.
    GDK_BACKEND: 'x11',
    WLR_BACKENDS: 'headless',
    WLR_LIBINPUT_NO_DEVICES: '1',
    WLR_RENDERER: 'pixman',
    TAURI_WEBVIEW_AUTOMATION: 'true',
  };
  for (const name of inherited) {
    const value = process.env[name];
    if (value) env[name] = value;
  }
  return env;
}

/** The app has a home of its own, but the user's installed fonts are part of the test. */
function keepUserFonts(folder: string) {
  const fonts = join(process.env.HOME ?? '', '.local/share/fonts');
  if (!existsSync(fonts)) return;
  mkdirSync(join(folder, '.local/share'), { recursive: true });
  mkdirSync(join(folder, 'data'), { recursive: true });
  // `fonts` is only read through these two links, and `rmSync` does not follow them.
  symlinkSync(fonts, join(folder, '.local/share/fonts'));
  symlinkSync(fonts, join(folder, 'data/fonts'));
}

function which(program: string): string {
  const found = (process.env.PATH ?? '')
    .split(delimiter)
    .map((folder) => join(folder, program))
    .find((file) => existsSync(file));
  if (!found) throw new Error(`${program} is not installed. Run the tests inside \`nix develop\`.`);
  return found;
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Repeats `check` until it gives something that is not false or empty. */
export async function waitFor<T>(
  check: () => T | Promise<T>,
  what: string,
  timeout = 5000,
): Promise<NonNullable<T>> {
  const end = Date.now() + timeout;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      last = error;
    }
    await sleep(20);
  }
  throw new Error(`Timed out waiting for ${what}. ${last ?? ''}`);
}

/** The process of the app: it must be one that our `cage` has started. */
function findApp(parent: number): number | undefined {
  const parents = new Map<number, number>();
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const stat = readFileSync(`/proc/${name}/stat`, 'utf8');
      parents.set(Number(name), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]));
    } catch {
      // The process has ended.
    }
  }
  const ours = (pid: number | undefined): boolean =>
    pid !== undefined && pid > 1 && (pid === parent || ours(parents.get(pid)));
  return [...parents.keys()].find((pid) => {
    try {
      return readlinkSync(`/proc/${pid}/exe`) === APP && ours(pid);
    } catch {
      return false;
    }
  });
}

/** Reads the variables of the running app and stops if the printer is not sealed off. */
function checkSealed(pid: number): Record<string, string> {
  const env = Object.fromEntries(
    readFileSync(`/proc/${pid}/environ`, 'utf8')
      .split('\0')
      .filter(Boolean)
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
  );
  if (env.PATH?.split(delimiter)[0] !== FAKE_LP || env.CUPS_SERVER !== NO_SERVER) {
    throw new Error(`The app is not sealed off from the printer: ${env.CUPS_SERVER} ${env.PATH}`);
  }
  return env;
}

export class App {
  private constructor(
    /** An empty folder for this app: its home, and where the fake `lp` saves. */
    readonly folder: string,
    private cage: ChildProcess,
    private url: string,
    /** The variables that the running app really has. */
    readonly env: Record<string, string>,
  ) {}

  /**
   * `variables` are added to the app's own, for example to make `lp` fail.
   * Without `motion` the system asks for less movement, and everything is in its
   * place at once: most tests measure where things are.
   */
  static async start({ dark = false, motion = false, variables = {} } = {}): Promise<App> {
    if (!existsSync(APP)) throw new Error(`${APP} is missing`);
    const folder = mkdtempSync(join(tmpdir(), 'wlabels-'));
    // The variables that keep the printer and the user safe come last.
    const env = { ...environment(folder), ...variables, ...sealed(folder) };
    if (dark) env.GTK_THEME = 'Adwaita:dark';
    keepUserFonts(folder);
    mkdirSync(join(env.XDG_CONFIG_HOME, 'gtk-3.0'), { recursive: true });
    writeFileSync(
      join(env.XDG_CONFIG_HOME, 'gtk-3.0/settings.ini'),
      `[Settings]\ngtk-enable-animations=${motion}\n`,
    );
    mkdirSync(env.XDG_RUNTIME_DIR);
    chmodSync(env.XDG_RUNTIME_DIR, 0o700);

    const port = await freePort();
    let log = '';
    // Its own process group, so that `close` stops exactly what was started here.
    // The `cage` of Nix puts its own folder in front of PATH, so a small shell
    // script sets PATH once more before it starts the driver.
    const driver = [which('WebKitWebDriver'), `--port=${port}`];
    const script = 'PATH=$0; export PATH; exec "$@"';
    const cage = spawn(which('cage'), ['--', which('sh'), '-c', script, env.PATH, ...driver], {
      env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    cage.stdout?.on('data', (data) => (log += data));
    cage.stderr?.on('data', (data) => (log += data));
    const url = `http://127.0.0.1:${port}`;
    try {
      await waitFor(() => fetch(`${url}/status`), 'WebKitWebDriver', 10_000);
      const session = await request(url, 'POST', '/session', {
        capabilities: {
          alwaysMatch: { 'webkitgtk:browserOptions': { binary: APP, args: [] } },
        },
      });
      const pid = await waitFor(() => findApp(cage.pid!), 'the app process');
      const app = new App(folder, cage, `${url}/session/${session.sessionId}`, checkSealed(pid));
      await waitFor(
        () => app.run(() => document.readyState === 'complete' && location.href !== 'about:blank'),
        'the window',
        10_000,
      );
      return app;
    } catch (error) {
      stop(cage);
      rmSync(folder, { recursive: true, force: true });
      throw new Error(`Could not start the app: ${error}\n${log.slice(-3000)}`);
    }
  }

  async close() {
    await request(this.url, 'DELETE', '').catch(() => {});
    stop(this.cage);
    rmSync(this.folder, { recursive: true, force: true });
  }

  /** Runs a function inside the page. It cannot use anything from outside itself. */
  async run<A extends unknown[], R>(script: (...args: A) => R, ...args: A): Promise<Awaited<R>> {
    return request(this.url, 'POST', '/execute/sync', {
      script: `return (${script}).apply(null, arguments)`,
      args,
    });
  }

  /** Calls a command of the app, as the window does. Fails with the app's message. */
  async invoke<R = unknown>(command: string, args: object = {}): Promise<R> {
    const answer = await this.run(
      (name: string, sent: object) => {
        const tauri = (window as any).__TAURI_INTERNALS__;
        return tauri.invoke(name, sent).then(
          (value: unknown) =>
            value instanceof ArrayBuffer
              ? { bytes: Array.from(new Uint8Array(value)) }
              : { value },
          (error: unknown) => ({ error: String(error) }),
        );
      },
      command,
      args,
    );
    if ('error' in answer) throw new Error(answer.error);
    return ('bytes' in answer ? Buffer.from(answer.bytes) : answer.value) as R;
  }

  /** Starts to count the calls of a command. The function it gives back tells how many. */
  async countCalls(command: string): Promise<() => Promise<number>> {
    await this.run((name: string) => {
      const page = window as unknown as { calls: Record<string, number> };
      page.calls ??= {};
      page.calls[name] = 0;
      const real = window.fetch.bind(window);
      window.fetch = (input, init) => {
        if (String(input).endsWith(`/${name}`)) page.calls[name] += 1;
        return real(input, init);
      };
    }, command);
    return () =>
      this.run(
        (name: string) => (window as unknown as { calls: Record<string, number> }).calls[name],
        command,
      );
  }

  /** The text that the window shows. */
  text(): Promise<string> {
    return this.run(() => document.body.innerText);
  }

  /** `selector` is CSS, or XPath if it starts with "//". */
  private async element(selector: string): Promise<string> {
    const using = selector.startsWith('//') ? 'xpath' : 'css selector';
    const found = await waitFor(
      () => request(this.url, 'POST', '/element', { using, value: selector }),
      `an element ${selector}`,
    );
    return Object.values(found)[0] as string;
  }

  /** Clicks in the middle of the element, once nothing lies over it. */
  async click(selector: string) {
    const id = await this.element(selector);
    const end = Date.now() + 5000;
    for (;;) {
      try {
        await request(this.url, 'POST', `/element/${id}/click`, {});
        return;
      } catch (error) {
        // A dialog that is just closing still covers the window for a moment.
        if (!String(error).includes('click intercepted') || Date.now() > end) throw error;
        await sleep(50);
      }
    }
  }

  /** Types into the element, at the cursor. */
  async type(selector: string, text: string) {
    const id = await this.element(selector);
    await request(this.url, 'POST', `/element/${id}/value`, { text });
  }

  /** What is in a field. */
  async value(selector: string): Promise<string> {
    const id = await this.element(selector);
    return request(this.url, 'GET', `/element/${id}/property/value`);
  }

  /** Replaces what is in a field. It does not press Enter or leave the field. */
  async fill(selector: string, text: string) {
    await this.click(selector);
    await this.press(Key.Ctrl, 'a');
    await this.press(Key.Delete);
    if (text) await this.type(selector, text);
  }

  /** How many elements match the CSS selector. */
  count(selector: string): Promise<number> {
    return this.run((css: string) => document.querySelectorAll(css).length, selector);
  }

  /** Waits until the window shows this text. */
  async see(text: string) {
    await waitFor(async () => (await this.text()).includes(text), `the text "${text}"`);
  }

  /** Where the element is in the window, in screen pixels. */
  async rect(selector: string): Promise<Rect> {
    await this.element(selector);
    return this.run((css: string) => {
      const box = document.querySelector(css)!.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    }, selector);
  }

  async center(selector: string): Promise<Point> {
    const box = await this.rect(selector);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /** The keys that are down while the mouse is held; unset when it is not. */
  private held?: string[];

  private async actions(...actions: object[]) {
    await request(this.url, 'POST', '/actions', { actions });
    if (!this.held) await request(this.url, 'DELETE', '/actions');
  }

  /** Presses keys together, for example `press(Key.Ctrl, 'z')`. */
  async press(...keys: string[]) {
    await this.actions({
      type: 'key',
      id: 'keyboard',
      actions: [
        ...keys.map((value) => ({ type: 'keyDown', value })),
        ...[...keys].reverse().map((value) => ({ type: 'keyUp', value })),
      ],
    });
  }

  /**
   * Presses the mouse at `from` and moves it in small steps to `to`, without
   * letting go. `held` are keys such as Shift or Alt that stay down meanwhile.
   */
  async hold(from: Point, to: Point, ...held: string[]) {
    this.held = held;
    const move = (point: Point) => ({
      type: 'pointerMove',
      x: Math.round(point.x),
      y: Math.round(point.y),
      duration: 16,
    });
    const steps = [1, 2, 3, 4, 5].map((i) => ({
      x: from.x + ((to.x - from.x) * i) / 5,
      y: from.y + ((to.y - from.y) * i) / 5,
    }));
    const mouse = [move(from), { type: 'pointerDown', button: 0 }, ...steps.map(move)];
    // Both lists run side by side, one step at a time.
    const pause = (count: number) => Array(count).fill({ type: 'pause' });
    await this.actions(
      {
        type: 'key',
        id: 'keyboard',
        actions: [...held.map((value) => ({ type: 'keyDown', value })), ...pause(mouse.length)],
      },
      {
        type: 'pointer',
        id: 'mouse',
        parameters: { pointerType: 'mouse' },
        actions: [...pause(held.length), ...mouse],
      },
    );
  }

  /** Moves the mouse that `hold` pressed. */
  async moveTo(point: Point) {
    const move = { type: 'pointerMove', x: Math.round(point.x), y: Math.round(point.y) };
    await this.actions({
      type: 'pointer',
      id: 'mouse',
      parameters: { pointerType: 'mouse' },
      actions: [{ ...move, duration: 0 }],
    });
  }

  /** Lets go of the mouse and of all held keys. */
  async release() {
    const held = this.held ?? [];
    this.held = undefined;
    await this.actions(
      {
        type: 'pointer',
        id: 'mouse',
        parameters: { pointerType: 'mouse' },
        actions: [{ type: 'pointerUp', button: 0 }, ...held.map(() => ({ type: 'pause' }))],
      },
      {
        type: 'key',
        id: 'keyboard',
        actions: [{ type: 'pause' }, ...held.map((value) => ({ type: 'keyUp', value }))],
      },
    );
  }

  /** `hold` and `release` in one. */
  async drag(from: Point, to: Point, ...held: string[]) {
    await this.hold(from, to, ...held);
    await this.release();
  }

  /** Clicks a point, `times` times in a row (2 is a double click). */
  async clickAt(point: Point, times = 1, ...held: string[]) {
    const click = [
      { type: 'pointerDown', button: 0 },
      { type: 'pointerUp', button: 0 },
    ];
    await this.actions(
      {
        type: 'key',
        id: 'keyboard',
        actions: [
          ...held.map((value) => ({ type: 'keyDown', value })),
          ...Array(1 + times * 2).fill({ type: 'pause' }),
          ...held.map((value) => ({ type: 'keyUp', value })),
        ],
      },
      {
        type: 'pointer',
        id: 'mouse',
        parameters: { pointerType: 'mouse' },
        actions: [
          ...held.map(() => ({ type: 'pause' })),
          { type: 'pointerMove', x: Math.round(point.x), y: Math.round(point.y), duration: 0 },
          ...Array(times).fill(click).flat(),
          ...held.map(() => ({ type: 'pause' })),
        ],
      },
    );
  }

  /** Turns the mouse wheel at a point. A negative `deltaY` is away from the user. */
  async wheel(point: Point, deltaY: number) {
    // Without `actions`: letting go of the wheel would turn it back.
    const scroll = { type: 'scroll', x: Math.round(point.x), y: Math.round(point.y), deltaX: 0, deltaY };
    await request(this.url, 'POST', '/actions', {
      actions: [{ type: 'wheel', id: 'wheel', actions: [scroll] }],
    });
  }

  /**
   * The wheel with Ctrl. WebKitWebDriver cannot send it (its wheel events have
   * no modifiers), so the page makes the event. True when the app handled it.
   */
  ctrlWheel(point: Point, deltaY: number) {
    return this.run(
      (x: number, y: number, deltaY: number) => {
        const event = new WheelEvent('wheel', {
          clientX: x,
          clientY: y,
          deltaY,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        });
        return !document.elementFromPoint(x, y)!.dispatchEvent(event);
      },
      Math.round(point.x),
      Math.round(point.y),
      deltaY,
    ) as Promise<boolean>;
  }

  async screenshot(file: string) {
    const png = await request(this.url, 'GET', '/screenshot');
    writeFileSync(file, Buffer.from(png, 'base64'));
  }

  /**
   * The system's file windows cannot be driven, so this answers the window's
   * next question to them with `path` (`null` = the user pressed Cancel).
   * Only the question is replaced: reading and saving the file stay real.
   */
  async answerDialog(kind: 'open' | 'save', path: string | null) {
    await this.run(
      (command: string, answer: string | null) => {
        const page = window as unknown as { dialogs?: Record<string, unknown[]>; asked?: unknown[] };
        if (!page.dialogs) {
          page.dialogs = {};
          page.asked = [];
          const real = window.fetch.bind(window);
          window.fetch = async (input, init) => {
            const name = decodeURIComponent(String(input)).split('/').pop()!;
            const answers = page.dialogs![name];
            if (!name.startsWith('plugin:dialog|') || !answers?.length) return real(input, init);
            page.asked!.push({ name, args: JSON.parse(String(init?.body)) });
            return new Response(JSON.stringify(answers.shift()), {
              headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' },
            });
          };
        }
        (page.dialogs[command] ??= []).push(answer);
      },
      `plugin:dialog|${kind}`,
      path,
    );
  }

  /** The file questions that were answered so far. */
  dialogsAsked(): Promise<{ name: string; args: any }[]> {
    return this.run(() => (window as unknown as { asked?: never[] }).asked ?? []);
  }

  /** What the fake `lp` got, or nothing if it was not called. */
  printed(): { args: string; bytes: Buffer } | undefined {
    if (!existsSync(join(this.folder, 'args'))) return undefined;
    return {
      args: readFileSync(join(this.folder, 'args'), 'utf8'),
      bytes: readFileSync(join(this.folder, 'stdin')),
    };
  }
}

async function request(url: string, method: string, path: string, body?: unknown): Promise<any> {
  const response = await fetch(url + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const { value } = (await response.json()) as { value: any };
  if (!response.ok) throw new Error(`${method} ${path}: ${value?.error} ${value?.message}`);
  return value;
}

function stop(cage: ChildProcess) {
  try {
    // The negative number means the whole group: cage, the driver and the app.
    process.kill(-cage.pid!, 'SIGKILL');
  } catch {
    // Already gone.
  }
}

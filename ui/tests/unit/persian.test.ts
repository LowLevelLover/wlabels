// The Persian texts, and that no text and no message of the app is left out.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { showNumber } from '$lib/components/settings/fields';
import { inPersian } from '$lib/messages-persian';
import { typedRows } from '$lib/print-order';
import { texts, useTexts } from '$lib/texts';

const ROOT = join(import.meta.dirname, '../../..');
afterEach(() => useTexts('en'));

/** Without the invisible characters that keep names in one piece. */
const seen = (text: string) => text.replace(/[\u200f\u2066-\u2069]/g, '');
const PERSIAN = /[آ-ی]/;

/** Every text by its place, such as "print.title". Functions get sample values. */
function all(part: object, place = ''): [string, string][] {
  return Object.entries(part).flatMap(([name, value]): [string, string][] => {
    const here = place + name;
    if (typeof value === 'object') return all(value, `${here}.`);
    if (typeof value === 'string') return [[here, value]];
    if (here === 'print.rowNames') {
      return [[1], [1, 2], [1, 2, 3, 4, 5, 6, 7]].map((rows) => [here, value(rows)]);
    }
    if (/^(addBar|objectError|print\.theObject)$/.test(here)) {
      return Object.keys(texts.objectNames).map((type) => [here, value(type, 'has no data.')]);
    }
    // It takes the names of rows, which are a text of their own.
    if (here === 'print.mustFix') return [[here, value(texts.print.rowNames([12]))]];
    return [[here, value(12, 34, 56)]];
  });
}

test('every text of the window is in Persian, with Persian digits', () => {
  // The same in every language, or only made of numbers.
  const same = /^(direction|otherLanguage|number|message|files\.newName|objectNames\.(code128|ean13)|topBar\.zoom|print\.(typedHint|together|rounds))$/;
  // Names and keys that are written in English also in a Persian text.
  const names = /Code 128|EAN-13|QR|\bpt\b|Ctrl\S*|Page (Up|Down)|Del\b|1,250,000/g;
  const english = all(texts);
  useTexts('fa');
  const persian = all(texts);
  expect(persian.map(([place]) => place)).toEqual(english.map(([place]) => place));
  for (const [place, text] of persian) {
    if (same.test(place)) continue;
    expect(text, place).toMatch(PERSIAN);
    // Sample values stand for names here, which are not translated.
    const values = /\u2068[^\u2069]*\u2069/g;
    expect(seen(text.replace(values, '')).replace(names, ''), place).not.toMatch(/[a-z0-9]/i);
  }
});

/** The texts between quotes in a Rust file, without comments. */
function rustTexts(source: string): string[] {
  const code = source.replace(/^\s*\/\/.*$/gm, '').replace(/b?'(\\.|[^'\\])'/g, "''");
  return [...code.matchAll(/"((?:[^"\\]|\\[^])*)"/g)].map(([, text]) =>
    text.replace(/\\\n\s*/g, '').replace(/\\"/g, '"'),
  );
}

test('every message of the app has a translation', () => {
  // What is never shown in the window: printer commands, dates, and what only
  // stops the program. The two values are parts of "is not {wanted}".
  const others =
    /^(a number|a date|could not start the window|lp was started with .*|(SIZE|CLS|PRINT|Column)\b.*|(\{[\w:]+\}[- ]?)+)$/;
  const messages = ['src', 'app/src'].flatMap((folder) =>
    readdirSync(join(ROOT, folder))
      // The command `wlabels` speaks English.
      .filter((file) => file.endsWith('.rs') && !(folder === 'src' && file === 'main.rs'))
      .flatMap((file) => rustTexts(readFileSync(join(ROOT, folder, file), 'utf8')))
      .filter((text) => /[a-z]/i.test(text) && text.includes(' ') && !others.test(text)),
  );
  expect(messages.length).toBeGreaterThan(70);
  const left = messages
    .flatMap((message) =>
      message.includes('{wanted}') && message.includes('is not')
        ? ['a number', 'a date'].map((wanted) => message.replace('{wanted}', wanted))
        : [message],
    )
    .map((message) =>
      message
        .replace(/\{\{/g, '\u0001')
        .replace(/\}\}/g, '\u0002')
        .replace(/\{[^{}]*\}/g, '7')
        .replace(/\u0001/g, '{')
        .replace(/\u0002/g, '}'),
    )
    // A message without a translation comes back as it was.
    .filter((message) => seen(inPersian(message)) === message);
  expect(left).toEqual([]);
});

test('a message inside a message is translated, and names stay as they are', () => {
  const cases = {
    'Row 12: Object 2 (qr) has no data.': 'ردیف ۱۲: مورد ۲ (کد QR) محتوایی ندارد.',
    'Could not read /home/a b/p 2.csv: No such file or directory (os error 2)':
      '/home/a b/p 2.csv خوانده نشد: چنین فایل یا پوشه‌ای وجود ندارد',
    'The file /a b/x.png has a picture that is not a PNG or JPEG file.':
      'فایل /a b/x.png تصویر PNG یا JPEG نیست.',
    'has a wrong value: "12x" in price 2 is not a number.':
      'مقدار اشتباهی دارد: «12x» در price 2 عدد نیست.',
    'has a wrong value: "123" in code has a wrong last digit. It should be 5.':
      'مقدار اشتباهی دارد: رقم آخر «123» در code اشتباه است. رقم درست ۵ است.',
    'does not fit in its box, even at 2.5 pt. Make the box bigger.':
      'حتی با اندازهٔ ۲٫۵ هم در کادرش جا نمی‌شود. کادر را بزرگ‌تر کنید.',
    'there is no function "sum". A column is written as {name}':
      'تابعی به نام «sum» وجود ندارد. نام ستون را داخل { } بنویسید',
    'lp: The printer is on fire.': 'lp: The printer is on fire.',
  };
  for (const [english, persian] of Object.entries(cases)) {
    expect(seen(inPersian(english))).toBe(persian);
  }
});

test('what a Persian field shows can be read back', () => {
  useTexts('fa');
  expect(showNumber(-2.456)).toBe('-۲٫۴۶');
  expect(typedRows(texts.print.typedHint, 10)).toEqual([0, 1, 2, 3, 4, 7]);
});

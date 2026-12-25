// A label with a list, and what the printer must get for it.
//
// The expected picture of a row is the same label with the values of the row
// typed in, printed by the `wlabels` command. So a wrong value, a value of
// another row or a `{name}` on paper gives other bytes.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLI, FAKE_LP, NO_SERVER, ROOT, type App } from './driver';

export const LISTS = join(ROOT, 'tests/data/lists');

/** 1234567 as ۱۲۳۴۵۶۷. */
export const persianDigits = (text: string) =>
  text.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

/** A price as the sample shows it: ۱٬۲۵۰٬۰۰۰. */
export const price = (value: number) =>
  persianDigits(value.toLocaleString('en-US').replaceAll(',', '٬'));

/** Today as ۱۴۰۵/۱۰/۰۴, by the calendar of Node and the computer's clock. */
export function today(): string {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return persianDigits(`${get('year')}/${get('month')}/${get('day')}`);
}

export type Product = { name: string; price: number; barcode: string; weight: string; copies: string };

/** The rows of `tests/data/lists/products.csv`. */
export const PRODUCTS: Product[] = [
  { name: 'زعفران قائنات', price: 1250000, barcode: '2000000000015', weight: '4.6 گرم', copies: '1' },
  { name: 'پسته اکبری', price: 780000, barcode: '2000000000022', weight: '500 گرم', copies: '1' },
  { name: 'چای لاهیجان', price: 320000, barcode: '2000000000039', weight: '450 گرم', copies: '1' },
];

/** The last digit of an EAN-13 barcode, from the first twelve. */
export function ean(twelve: string): string {
  const sum = [...twelve].reduce((all, digit, i) => all + Number(digit) * (i % 2 ? 3 : 1), 0);
  return twelve + ((10 - (sum % 10)) % 10);
}

/** `count` different products. 200… are a shop's own codes. */
export function manyProducts(count: number): Product[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `کالا ${i + 1}`,
    price: 1000 + i,
    barcode: ean(`200${String(i + 1).padStart(9, '0')}`),
    weight: '1 گرم',
    copies: '1',
  }));
}

/** The text of a CSV file with these products. */
export function csv(products: Product[], separator = ','): string {
  const names = ['name', 'price', 'barcode', 'weight', 'copies'] as const;
  const rows = products.map((product) => names.map((name) => String(product[name])));
  return [[...names], ...rows].map((row) => `${row.join(separator)}\r\n`).join('');
}

const text = (x: number, y: number, width: number, height: number, content: string, size: number, weight = 400) => ({
  type: 'text',
  x_mm: x,
  y_mm: y,
  width_mm: width,
  height_mm: height,
  text: content,
  font: 'Dastkhat',
  size_pt: size,
  weight,
  vertical_align: 'middle',
});

/**
 * The label of the design, with these texts on it. The boxes of the name and of
 * the price are higher than in the design: there, 30 pt and 24 pt do not fit,
 * so every row would be yellow.
 */
function design(name: string, cost: string, weight: string, date: string, barcode: string) {
  return {
    width_mm: 100,
    height_mm: 60,
    gap_mm: 2,
    objects: [
      { type: 'rectangle', x_mm: 1.5, y_mm: 1.5, width_mm: 97, height_mm: 57, line_mm: 0.5, filled: false, corner_mm: 3 },
      text(5, 2, 90, 17.5, name, 30, 700),
      { type: 'line', x_mm: 5, y_mm: 20, width_mm: 90, height_mm: 0.5 },
      text(5, 22, 90, 14, `${cost} تومان`, 24, 700),
      text(52, 37, 43, 8, `وزن: ${weight}`, 14),
      text(52, 46, 43, 8, `تاریخ: ${date}`, 14),
      { type: 'ean13', x_mm: 5, y_mm: 36.5, width_mm: 43, height_mm: 19, data: barcode, show_text: true },
    ],
  };
}

/** How the sample shows its columns. */
export const COLUMNS = {
  price: { show: 'number', persian_digits: true, thousands: true },
  weight: { persian_digits: true },
  barcode: { show: 'barcode' },
};

/** The label of the design that takes its values from the list `file`. */
export const listLabel = (file: string, more: object = {}) => ({
  ...design('{name}', '{price}', '{weight}', '{today}', '{barcode}'),
  list: { file },
  columns: COLUMNS,
  ...more,
});

/** The label of one product, with the values typed in. */
export const typedLabel = (product: Product) =>
  design(
    product.name,
    price(product.price),
    persianDigits(product.weight.replace('.', '٫')),
    today(),
    product.barcode,
  );

/** Writes the label with its list into the app's folder. Gives the two paths. */
export function writeSample(app: App, products = PRODUCTS, more: object = {}) {
  const folder = mkdtempSync(join(app.folder, 'list-'));
  const list = join(folder, 'products.csv');
  writeFileSync(list, csv(products));
  const label = join(folder, 'products.json');
  writeFileSync(label, JSON.stringify(listLabel('products.csv', more)));
  return { folder, list, label };
}

export function copyList(folder: string, name: string): string {
  copyFileSync(join(LISTS, name), join(folder, name));
  return join(folder, name);
}

export type Job = { start: string; labels: { dots: Buffer; copies: number }[] };

/** Takes a printer job apart. Fails on any byte that does not belong there. */
export function parseJob(bytes: Buffer): Job {
  const first = bytes.indexOf('CLS\r\n');
  if (first < 0) throw new Error(`no label in the job: ${bytes.subarray(0, 200)}`);
  const start = bytes.subarray(0, first).toString('latin1');
  const labels: Job['labels'] = [];
  let at = first;
  while (at < bytes.length) {
    const head = /^CLS\r\nBITMAP 0,0,(\d+),(\d+),1,/.exec(bytes.subarray(at, at + 60).toString('latin1'));
    if (!head) throw new Error(`unknown bytes at ${at}: ${bytes.subarray(at, at + 60)}`);
    const length = Number(head[1]) * Number(head[2]);
    const dots = bytes.subarray(at + head[0].length, at + head[0].length + length);
    at += head[0].length + length;
    const tail = /^\r\nPRINT 1,(\d+)\r\n/.exec(bytes.subarray(at, at + 40).toString('latin1'));
    if (!tail) throw new Error(`no PRINT after the picture at ${at}`);
    labels.push({ dots, copies: Number(tail[1]) });
    at += tail[0].length;
  }
  return { start, labels };
}

/** What the `wlabels` command sends to the fake `lp` for this label. */
export function commandBytes(app: App, label: object, printer = 'Test_printer', copies = 1): Buffer {
  const folder = mkdtempSync(join(app.folder, 'command-'));
  const file = join(folder, 'label.json');
  writeFileSync(file, JSON.stringify(label));
  mkdirSync(join(folder, 'lp'));
  execFileSync(CLI, ['print', file, printer, String(copies)], {
    env: {
      PATH: FAKE_LP,
      CUPS_SERVER: NO_SERVER,
      FAKE_LP_DIR: join(folder, 'lp'),
      FAKE_LP_CAT: app.env.FAKE_LP_CAT,
    },
  });
  return readFileSync(join(folder, 'lp', 'stdin'));
}

/** The pictures of typed labels, so that each is printed by the command once. */
const typedDots = new Map<string, Buffer>();

export function dotsOf(app: App, product: Product): Buffer {
  const label = JSON.stringify(typedLabel(product));
  let dots = typedDots.get(label);
  if (!dots) {
    dots = parseJob(commandBytes(app, JSON.parse(label))).labels[0].dots;
    typedDots.set(label, dots);
  }
  return dots;
}

/**
 * The labels of a job as `[row, copies]`, rows counting from 1. A picture that
 * is none of the rows gives row 0.
 */
export function rowsOf(app: App, job: Buffer, products: Product[]): [number, number][] {
  return parseJob(job).labels.map(({ dots, copies }) => {
    // The command refuses a wrong barcode, so such a row has no picture.
    const found = products.findIndex(
      (product) => ean(product.barcode.slice(0, 12)) === product.barcode && dots.equals(dotsOf(app, product)),
    );
    return [found + 1, copies];
  });
}

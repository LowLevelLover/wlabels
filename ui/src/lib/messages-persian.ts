// The messages of the app in Persian. The app writes them in English, also for
// the `wlabels` command; here each one is found again by its words. A unit test
// reads the source of the app and fails if a message is missing here.

/**
 * `{name}` on the left is any text. On the right it stands for that text:
 * `{name}` as it is, `{name#}` with Persian digits, and `{name!}` is a message
 * itself. The first line that fits is used, so the special ones come first.
 */
const MESSAGES: [english: string, persian: string][] = [
  // Files
  ['Could not read the list: the file is broken.', 'لیست خوانده نشد: فایل خراب است.'],
  ['Could not read the list: {error}', 'لیست خوانده نشد: {error!}'],
  ['Could not write the list: {error}', 'لیست نوشته نشد: {error!}'],
  ['Could not write the label: {error}', 'برچسب نوشته نشد: {error!}'],
  ['Could not read {path}: {error}', '{path} خوانده نشد: {error!}'],
  ['Could not save {path}: {error}', '{path} ذخیره نشد: {error!}'],
  ['The label file is not valid: {error}', 'فایل برچسب درست نیست: {error!}'],
  ['The list must be a CSV or Excel file.', 'لیست باید یک فایل CSV یا Excel باشد.'],
  [
    'The list is not UTF-8 text. Save it as "CSV UTF-8".',
    'نوشته‌های لیست UTF-8 نیست. آن را در Excel به شکل «CSV UTF-8» ذخیره کنید.',
  ],
  [
    'the quotes (") on line {line} are wrong, so rows could get lost.',
    'علامت‌های نقل قول (") در خط {line#} درست نیست و ممکن است ردیف‌هایی گم شود.',
  ],
  ['The list has no sheet "{name}".', 'لیست برگه‌ای به نام «{name}» ندارد.'],
  ['The list has no sheet.', 'لیست هیچ برگه‌ای ندارد.'],
  ['The list has no row {row}.', 'لیست ردیف {row#} ندارد.'],
  [
    'A list can only be saved as a .csv, .tsv or .txt file.',
    'لیست فقط به شکل فایل csv، tsv یا txt ذخیره می‌شود.',
  ],
  [
    'The list was changed by another program. Nothing was saved. Read the list again.',
    'برنامهٔ دیگری لیست را تغییر داده است. چیزی ذخیره نشد. لیست را دوباره بخوانید.',
  ],
  [
    'The file {path} has a picture that is not a PNG or JPEG file.',
    'فایل {path} تصویر PNG یا JPEG نیست.',
  ],
  [
    'The file {path} has a damaged or too big picture. ({error})',
    'تصویر فایل {path} خراب یا بیش از حد بزرگ است. ({error})',
  ],
  ['The file {path} {problem}', 'فایل {path} {problem!}'],
  ['No such file or directory (os error 2)', 'چنین فایل یا پوشه‌ای وجود ندارد'],
  ['Permission denied (os error 13)', 'اجازهٔ این کار را ندارید'],
  ['Is a directory (os error 21)', 'این یک پوشه است، نه فایل'],
  ['No space left on device (os error 28)', 'دیسک پر است'],
  ['Read-only file system (os error 30)', 'روی این دیسک نمی‌شود نوشت'],
  ['stream did not contain valid UTF-8', 'نوشته‌های فایل UTF-8 نیست'],

  // The label
  ['The label rotation must be 0, 90, 180 or 270.', 'چرخش برچسب باید ۰، ۹۰، ۱۸۰ یا ۲۷۰ باشد.'],
  [
    'The label width must be more than 0 and at most {widest} mm.',
    'عرض برچسب باید بیشتر از ۰ و حداکثر {widest#} میلی‌متر باشد.',
  ],
  [
    'The label height must be more than 0 and at most {highest} mm.',
    'ارتفاع برچسب باید بیشتر از ۰ و حداکثر {highest#} میلی‌متر باشد.',
  ],
  ['The gap must be 0 mm or more.', 'فاصلهٔ دو برچسب باید ۰ میلی‌متر یا بیشتر باشد.'],
  [
    'The column "{name}" must have decimals from 0 to {most}.',
    'تعداد رقم اعشار ستون «{name}» باید از ۰ تا {most#} باشد.',
  ],
  [
    'The label is smaller than one dot. Make it wider or higher.',
    'برچسب از یک نقطه هم کوچک‌تر است. آن را بزرگ‌تر کنید.',
  ],
  ['Object {number} ({kind}) {problem}', 'مورد {number#} ({kind!}) {problem!}'],
  ['text', 'متن'],
  ['code128', 'بارکد Code 128'],
  ['qr', 'کد QR'],
  ['ean13', 'بارکد EAN-13'],
  ['rectangle', 'مستطیل'],
  ['ellipse', 'بیضی'],
  ['line', 'خط'],
  ['image', 'تصویر'],

  // Printing
  ['Row {row}: {problem}', 'ردیف {row#}: {problem!}'],
  [
    'The number of copies must be a whole number of 1 or more.',
    'تعداد باید یک عدد کامل و حداقل ۱ باشد.',
  ],
  [
    'At most {most} labels can be printed at once, not {total}.',
    'در هر بار حداکثر {most#} برچسب چاپ می‌شود، نه {total#} تا.',
  ],
  ['Could not run the lpstat program: {error}', 'برنامهٔ lpstat اجرا نشد: {error!}'],
  ['Could not run the lp program: {error}', 'برنامهٔ lp اجرا نشد: {error!}'],
  ['Could not list the printers ({status}): {error}', 'چاپگرها پیدا نشدند ({status}): {error}'],
  ['Printing failed ({status}): {error}', 'چاپ انجام نشد ({status}): {error}'],
  ['Could not send the label to lp: {error}', 'برچسب به lp فرستاده نشد: {error!}'],
  ['The printer name is empty.', 'نام چاپگر خالی است.'],
  ['Could not make the PNG picture: {error}', 'تصویر PNG ساخته نشد: {error}'],
  ['Could not tell the window: {error}', 'خبر به پنجره نرسید: {error}'],
  ['{today} is not a date.', '{today} تاریخ نیست.'],

  // About one object: they go on after its name, "This QR code has no data."
  ['has no data.', 'محتوایی ندارد.'],
  [
    'has characters that Code 128 cannot hold. Use only English letters, digits and signs, or a QR code.',
    'حرف‌هایی دارد که در Code 128 جا نمی‌گیرد. فقط از حروف انگلیسی، رقم و علامت استفاده کنید، یا یک کد QR بگذارید.',
  ],
  ['is too wide for its box. Make the box wider.', 'در کادرش جا نمی‌شود. کادر را پهن‌تر کنید.'],
  [
    'is too low to scan. Make the box higher.',
    'آن‌قدر کوتاه است که خوانده نمی‌شود. کادر را بلندتر کنید.',
  ],
  ['is too big for its box. Make the box bigger.', 'در کادرش جا نمی‌شود. کادر را بزرگ‌تر کنید.'],
  [
    'could not be made. It may have too much data. ({error})',
    'ساخته نشد. شاید محتوایش زیاد است. ({error})',
  ],
  [
    'needs 13 digits, but the list gives {count}. Excel drops a 0 in front: store the column as text.',
    'باید ۱۳ رقم داشته باشد، ولی در لیست {count#} رقم است. Excel صفرِ اول را حذف می‌کند: ستون را به شکل متن ذخیره کنید.',
  ],
  ['needs 13 digits.', 'باید ۱۳ رقم داشته باشد.'],
  ['needs 12 or 13 digits.', 'باید ۱۲ یا ۱۳ رقم داشته باشد.'],
  [
    'has a wrong last digit. It should be {check}.',
    'رقم آخرش اشتباه است. رقم درست {check#} است.',
  ],
  ['has a wrong value: {error}.', 'مقدار اشتباهی دارد: {error!}.'],
  [
    'needs the column "{name}", which the list does not have.',
    'به ستون «{name}» نیاز دارد، ولی لیست این ستون را ندارد.',
  ],
  ['has no picture.', 'تصویری ندارد.'],
  ['has a picture that is not a PNG or JPEG file.', 'فایل PNG یا JPEG نیست.'],
  [
    'has a damaged or too big picture. ({error})',
    'خراب یا بیش از حد بزرگ است. ({error})',
  ],
  ['is partly outside the label.', 'از برچسب بیرون زده است.'],
  ['must have a width and a height above 0.', 'باید عرض و ارتفاع بیشتر از ۰ داشته باشد.'],
  ['is bigger than the biggest label.', 'از بزرگ‌ترین برچسب هم بزرگ‌تر است.'],
  ['must have a rotation of 0, 90, 180 or 270.', 'باید چرخش ۰، ۹۰، ۱۸۰ یا ۲۷۰ داشته باشد.'],
  ['must have a size_pt above 0.', 'باید اندازهٔ بیشتر از ۰ داشته باشد.'],
  ['must have a weight from 100 to 900.', 'باید وزن قلم ۱۰۰ تا ۹۰۰ داشته باشد.'],
  ['must have a lightness from -100 to 100.', 'باید روشنی \u2066-۱۰۰\u2069 تا ۱۰۰ داشته باشد.'],
  ['must have a detail from 0 to 100.', 'باید جزئیات ۰ تا ۱۰۰ داشته باشد.'],
  ['must have a corner_mm of 0 or more.', 'باید گردی گوشهٔ ۰ یا بیشتر داشته باشد.'],
  ['must have a line_mm above 0.', 'باید خطی کلفت‌تر از ۰ داشته باشد.'],
  [
    'needs the font "{font}", which is not available.',
    'به فونت «{font}» نیاز دارد که روی این کامپیوتر نیست.',
  ],
  [
    'does not fit in its box, even at {size} pt. Make the box bigger.',
    'حتی با اندازهٔ {size#} هم در کادرش جا نمی‌شود. کادر را بزرگ‌تر کنید.',
  ],

  // Columns and formulas
  ['{name} cannot use itself', '{name} نمی‌تواند از خودش استفاده کند'],
  [
    '"{name}" comes after this column, so it cannot be used',
    '«{name}» بعد از این ستون است و نمی‌شود از آن استفاده کرد',
  ],
  ['there is no column "{name}"', 'ستونی به نام «{name}» وجود ندارد'],
  ['{name} has the Excel error {error}', '{name} خطای Excel دارد: {error}'],
  ['"{rest}" in the formula is not understood', '«{rest}» در فرمول معنی ندارد'],
  ['"{text}" in {name} is not a number', '«{text}» در {name} عدد نیست'],
  ['"{text}" in {name} is not a date', '«{text}» در {name} تاریخ نیست'],
  ['"{text}" in {name} needs 13 digits', '«{text}» در {name} باید ۱۳ رقم داشته باشد'],
  [
    '"{text}" in {name} needs 13 digits, but the list gives {count}. Excel drops a 0 in front: store the column as text',
    '«{text}» در {name} باید ۱۳ رقم داشته باشد، ولی {count#} رقم است. Excel صفرِ اول را حذف می‌کند: ستون را به شکل متن ذخیره کنید',
  ],
  [
    '"{text}" in {name} has a wrong last digit. It should be {check}',
    'رقم آخر «{text}» در {name} اشتباه است. رقم درست {check#} است',
  ],
  ['"{text}" in {name} {problem}', '«{text}» در {name} {problem!}'],
  ['"{text}" is not a number', '«{text}» عدد نیست'],
  ['"{text}" is not a date', '«{text}» تاریخ نیست'],
  ['a {sign} is missing', 'یک {sign} کم است'],
  ['a number is too big', 'یک عدد بیش از حد بزرگ است'],
  ['a date is not in the years 1300 to 1500', 'یک تاریخ بین سال‌های ۱۳۰۰ تا ۱۵۰۰ نیست'],
  ['two dates cannot be added', 'دو تاریخ را نمی‌شود با هم جمع کرد'],
  ['a date cannot be taken from a number', 'تاریخ را نمی‌شود از عدد کم کرد'],
  ['a number is divided by 0', 'عددی بر ۰ تقسیم شده است'],
  ['the formula has too many brackets', 'فرمول پرانتزهای زیادی دارد'],
  ['the formula is not complete', 'فرمول کامل نیست'],
  [
    'there is no function "{name}". A column is written as {name}',
    'تابعی به نام «{name}» وجود ندارد. نام ستون را داخل { } بنویسید',
  ],
  ['{column} is empty', '{column} خالی است'],
];

/** Also a point: "2.5" becomes "۲٫۵". */
export function persianDigits(text: string): string {
  return text
    .replace(/(?<=\d)\.(?=\d)/g, '٫')
    .replace(/\d/g, (digit) => String.fromCharCode('۰'.charCodeAt(0) + Number(digit)));
}

/** A name or value that keeps its own direction, so that an English file name
    does not mix up the Persian words around it. */
export const isolated = (text: string) => `\u2068${text}\u2069`;

const literally = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const patterns = MESSAGES.map(([english, persian]) => {
  const names: string[] = [];
  const pattern = english
    .split(/\{(\w+)\}/)
    .map((part, i) => {
      if (i % 2 === 0) return literally(part);
      names.push(part);
      return '([^]*?)';
    })
    .join('');
  return { pattern: new RegExp(`^${pattern}$`), names, persian };
});

function find(message: string): string | undefined {
  for (const { pattern, names, persian } of patterns) {
    const found = pattern.exec(message);
    if (!found) continue;
    return persian.replace(/\{(\w+)([!#]?)\}/g, (_, name: string, kind: string) => {
      const text = found[names.indexOf(name) + 1];
      if (kind === '#') return persianDigits(text);
      return kind === '!' ? inPersian(text) : isolated(text);
    });
  }
}

/** A message that is not known, such as one of the system, stays as it is. */
export function inPersian(message: string): string {
  return find(message) ?? isolated(message);
}

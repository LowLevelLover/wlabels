// Writes `persian-years.txt`: the first day of every Persian year from 1300 to
// 1501 by the calendar that is built into Node, as "year date days-since-1970".
// Before it writes, it compares every single day with what the test rebuilds
// from the table (six months of 31 days, five of 30, then the rest), so the
// short table stands for all days.
//
//     node tests/data/dates/make.mjs
import { writeFileSync } from 'node:fs';

const persian = new Intl.DateTimeFormat('en-US-u-ca-persian', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});
const DAY = 86_400_000;

function parts(days) {
  const found = Object.fromEntries(persian.formatToParts(days * DAY).map((p) => [p.type, p.value]));
  return [Number(found.year), Number(found.month), Number(found.day)];
}

const lines = [];
let expected;
for (let days = Date.UTC(1920, 0, 1) / DAY; ; days++) {
  const [year, month, day] = parts(days);
  if (year < 1300) continue;
  if (month === 1 && day === 1) {
    // The last month has 29 or 30 days, so the walk expected day 30 or a 13th month.
    const end = expected && `${expected[1]}/${expected[2]}`;
    if (end && end !== '12/30' && end !== '13/1') {
      throw new Error(`year ${year - 1} ends strangely: ${expected}`);
    }
    lines.push(`${year} ${new Date(days * DAY).toISOString().slice(0, 10)} ${days}`);
    if (year === 1501) break;
  } else if (!expected || expected.join() !== [year, month, day].join()) {
    throw new Error(`day ${days}: ${year}/${month}/${day}, expected ${expected}`);
  }
  const length = month <= 6 ? 31 : 30;
  expected = day < length ? [year, month, day + 1] : [year, month + 1, 1];
}
writeFileSync(new URL('persian-years.txt', import.meta.url), `${lines.join('\n')}\n`);

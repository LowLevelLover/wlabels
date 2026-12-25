//! Gregorian and Persian dates. A day is one number, so adding days is just +.
//! Persian dates follow the 33-year rule, which is right for 1300 to 1500.
//! Other years are refused.

use crate::label::DateStyle;
use crate::numbers::{all_digits, to_normal_digits, to_persian_digits};

/// Days since 1970-01-01.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd)]
pub struct Day(pub i64);

const FIRST_PERSIAN_YEAR: i64 = 1300;
const LAST_PERSIAN_YEAR: i64 = 1500;
/// The day before 1 Farvardin of the Persian year 1, counted from 1970.
const PERSIAN_START: i64 = -492_269;

const PERSIAN_MONTHS: [&str; 12] = [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
];

/// Whether the day is in the Persian years 1300 to 1500, the only ones that are
/// used here.
pub fn in_range(day: Day) -> bool {
    let first = from_persian(FIRST_PERSIAN_YEAR, 1, 1);
    let after_last = from_persian(LAST_PERSIAN_YEAR + 1, 1, 1);
    first <= day && day < after_last
}

/// Reads a Gregorian or a Persian date, such as "2026-12-25" or "1405/10/04". A
/// year under 1700 is Persian. A time behind the date is ignored.
pub fn parse_day(text: &str) -> Option<Day> {
    let text = to_normal_digits(text.trim());
    let date = match text.split_once([' ', 'T']) {
        Some((date, time)) if is_time(time.trim_start()) => date,
        Some(_) => return None,
        None => &text,
    };

    let separator = if date.contains('/') { '/' } else { '-' };
    let mut parts = date.split(separator);
    let (year, month, day) = (parts.next()?, parts.next()?, parts.next()?);
    let written_right = parts.next().is_none()
        && year.len() == 4
        && [month, day]
            .iter()
            .all(|part| (1..=2).contains(&part.len()))
        && [year, month, day].iter().all(|part| all_digits(part));
    if !written_right {
        return None;
    }
    let (year, month, day) = (year.parse().ok()?, month.parse().ok()?, day.parse().ok()?);

    if !(1..=12).contains(&month) {
        return None;
    }
    let persian = year < 1700;
    let last_day = if persian {
        persian_month_length(year, month)
    } else {
        gregorian_month_length(year, month)
    };
    if !(1..=last_day).contains(&day) {
        return None;
    }
    let day = if persian {
        from_persian(year, month, day)
    } else {
        from_gregorian(year, month, day)
    };
    in_range(day).then_some(day)
}

fn is_time(text: &str) -> bool {
    text.starts_with(|c: char| c.is_ascii_digit()) && text.contains(':')
}

/// The day some Persian months later. A day that the new month does not have
/// becomes its last day.
pub fn add_months(day: Day, months: i64) -> Day {
    if !in_range(day) {
        return day;
    }
    let (year, month, day_of_month) = persian(day);
    // More than this leaves the years that are used, so it cannot overflow.
    let months = months.clamp(-100_000, 100_000);
    let total = year * 12 + month - 1 + months;
    let (year, month) = (total.div_euclid(12), total.rem_euclid(12) + 1);
    from_persian(
        year,
        month,
        day_of_month.min(persian_month_length(year, month)),
    )
}

/// The day as text. Gives an empty text for a day outside 1300 to 1500.
pub fn show_day(day: Day, style: DateStyle) -> String {
    if !in_range(day) {
        return String::new();
    }
    let (year, month, day_of_month) = persian(day);
    match style {
        DateStyle::Persian => to_persian_digits(&format!("{year}/{month:02}/{day_of_month:02}")),
        DateStyle::PersianMonth => {
            let name = PERSIAN_MONTHS[(month - 1) as usize];
            to_persian_digits(&format!("{day_of_month} {name} {year}"))
        }
        DateStyle::Gregorian => {
            let (year, month, day_of_month) = gregorian(day);
            format!("{year}-{month:02}-{day_of_month:02}")
        }
    }
}

/// The days of the years before this Persian year.
fn days_before_persian_year(year: i64) -> i64 {
    // 8 of every 33 years have a day more.
    365 * (year - 1) + (8 * year + 21).div_euclid(33)
}

/// The days of the months before this month: six of 31 days, then 30.
fn days_before_persian_month(month: i64) -> i64 {
    if month <= 7 {
        31 * (month - 1)
    } else {
        30 * (month - 1) + 6
    }
}

fn persian_month_length(year: i64, month: i64) -> i64 {
    match month {
        ..=6 => 31,
        7..=11 => 30,
        // The last month has what the eleven months before it, 336 days, leave
        // of the year.
        _ => days_before_persian_year(year + 1) - days_before_persian_year(year) - 336,
    }
}

fn from_persian(year: i64, month: i64, day: i64) -> Day {
    Day(PERSIAN_START + days_before_persian_year(year) + days_before_persian_month(month) + day)
}

/// The Persian year, month and day.
fn persian(day: Day) -> (i64, i64, i64) {
    // 33 years are 12053 days.
    let year = (33 * (day.0 - PERSIAN_START - 1) + 3).div_euclid(12053) + 1;
    let day_of_year = day.0 - from_persian(year, 1, 1).0;
    // The first six months have 186 days.
    let month = if day_of_year < 186 {
        day_of_year / 31 + 1
    } else {
        (day_of_year - 6) / 30 + 1
    };
    (
        year,
        month,
        day_of_year - days_before_persian_month(month) + 1,
    )
}

fn gregorian_month_length(year: i64, month: i64) -> i64 {
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    match month {
        2 => {
            if leap {
                29
            } else {
                28
            }
        }
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

// The two functions below count in years that start on 1 March, so that the
// extra day of February comes last. 400 years are 146097 days, the five months
// from March on are 153 days, and 1970-01-01 is 719468 days after 1 March of
// the year 0.

fn from_gregorian(year: i64, month: i64, day: i64) -> Day {
    let year = if month <= 2 { year - 1 } else { year };
    let months_since_march = (month + 9) % 12;
    let day_of_year = (153 * months_since_march + 2) / 5 + day - 1;
    let day_of_era = 365 * (year % 400) + year % 400 / 4 - year % 400 / 100 + day_of_year;
    Day(year / 400 * 146_097 + day_of_era - 719_468)
}

/// The Gregorian year, month and day, for a day after the year 0.
fn gregorian(day: Day) -> (i64, i64, i64) {
    let days = day.0 + 719_468;
    let day_of_era = days % 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let months_since_march = (5 * day_of_year + 2) / 153;
    let day_of_month = day_of_year - (153 * months_since_march + 2) / 5 + 1;
    let month = (months_since_march + 2) % 12 + 1;
    let year = days / 146_097 * 400 + year_of_era + i64::from(month <= 2);
    (year, month, day_of_month)
}

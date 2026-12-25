//! Gregorian and Persian dates.
//!
//! `tests/data/dates/persian-years.txt` holds the first day of every Persian
//! year from 1300 to 1501 by the calendar of Node (`make.mjs` wrote it and
//! checked every day in between).

use wlabels::dates::{Day, add_months, parse_day, show_day};
use wlabels::label::DateStyle;

const YEARS: &str = include_str!("../data/dates/persian-years.txt");

const MONTHS: [&str; 12] = [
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

/// The year, its first day as (year, month, day) Gregorian, and its day number.
fn years() -> Vec<(i64, [i64; 3], i64)> {
    YEARS
        .lines()
        .map(|line| {
            let mut fields = line.split(' ');
            let year = fields.next().unwrap().parse().unwrap();
            let date: Vec<i64> = fields
                .next()
                .unwrap()
                .split('-')
                .map(|part| part.parse().unwrap())
                .collect();
            let number = fields.next().unwrap().parse().unwrap();
            (year, [date[0], date[1], date[2]], number)
        })
        .collect()
}

/// The Gregorian day after this one.
fn next_day([year, month, day]: [i64; 3]) -> [i64; 3] {
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let length = match month {
        2 => 28 + i64::from(leap),
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    match (day < length, month < 12) {
        (true, _) => [year, month, day + 1],
        (false, true) => [year, month + 1, 1],
        (false, false) => [year + 1, 1, 1],
    }
}

fn persian_digits(text: &str) -> String {
    text.chars()
        .map(|c| match c.to_digit(10) {
            Some(digit) => char::from_u32('۰' as u32 + digit).unwrap(),
            None => c,
        })
        .collect()
}

#[test]
fn every_day_from_1300_to_1500_is_the_day_of_the_node_calendar() {
    let years = years();
    assert_eq!((years[0].0, years.last().unwrap().0), (1300, 1501));

    let mut gregorian = years[0].1;
    let mut number = years[0].2;
    let mut days = 0;
    for pair in years.windows(2) {
        let (year, first, start) = pair[0];
        assert_eq!(
            (gregorian, number),
            (first, start),
            "the table, year {year}"
        );
        let length = pair[1].2 - start;
        assert!(length == 365 || length == 366, "year {year}: {length} days");
        for of_year in 0..length {
            let (month, day) = if of_year < 186 {
                (of_year / 31 + 1, of_year % 31 + 1)
            } else {
                ((of_year - 186) / 30 + 7, (of_year - 186) % 30 + 1)
            };
            let [g_year, g_month, g_day] = gregorian;
            let western = format!("{g_year:04}-{g_month:02}-{g_day:02}");
            let persian = format!("{year}/{month:02}/{day:02}");
            let farsi = persian_digits(&persian);
            let named = persian_digits(&format!("{day} {} {year}", MONTHS[month as usize - 1]));

            let this = Day(number);
            assert_eq!(show_day(this, DateStyle::Persian), farsi, "{western}");
            assert_eq!(show_day(this, DateStyle::PersianMonth), named, "{western}");
            assert_eq!(show_day(this, DateStyle::Gregorian), western, "{persian}");
            for text in [&western, &persian, &farsi] {
                assert_eq!(parse_day(text), Some(this), "{text}");
            }
            gregorian = next_day(gregorian);
            number += 1;
            days += 1;
        }
    }
    assert!(days > 73_000, "only {days} days");
}

fn day(text: &str) -> Day {
    parse_day(text).unwrap_or_else(|| panic!("{text:?} is not read"))
}

#[test]
fn a_date_can_be_typed_in_several_ways() {
    let wanted = Some(Day(20812));
    assert_eq!(parse_day("2026-12-25"), wanted);
    for text in [
        "2026/12/25",
        "1405/10/04",
        "1405/10/4",
        "1405-10-4",
        "۱۴۰۵/۱۰/۰۴",
        "۲۰۲۶-۱۲-۲۵",
        "2026-12-25 14:30",
        "1405/10/04 23:59",
    ] {
        assert_eq!(parse_day(text), wanted, "{text:?}");
    }
}

#[test]
fn what_is_no_date_is_not_read_as_one() {
    for text in [
        "",
        " ",
        "abc",
        "2026",
        "1405/10",
        "1405/10/04/1",
        "25/12/2026",
        "12-25-2026",
        "1405/13/01",
        "1405/00/01",
        "1405/01/00",
        "1405/01/32",
        "1405/07/31",
        "1405/12/30",
        "2026-02-29",
        "2026-04-31",
        "2026-13-01",
        "-1405/01/01",
        "1405//01",
        "99999999999999999999/1/1",
        "1405/1/99999999999999999999",
        "1250000",
        "4.6",
        // Persian years outside 1300 to 1500: no date rather than a wrong one.
        "1299/12/29",
        "1501/01/01",
        "1699/01/01",
    ] {
        assert_eq!(parse_day(text), None, "{text:?}");
    }
}

#[test]
fn months_are_persian_months_and_short_months_end_earlier() {
    for (from, months, to) in [
        ("1405/10/04", 0, "1405/10/04"),
        ("1405/10/04", 6, "1406/04/04"),
        ("1405/10/04", 12, "1406/10/04"),
        ("1405/06/31", 1, "1405/07/30"),
        ("1405/01/31", 11, "1405/12/29"),
        ("1403/01/31", 11, "1403/12/30"),
        ("1404/11/30", 1, "1404/12/29"),
        ("1403/06/31", 6, "1403/12/30"),
        ("1403/11/30", 1, "1403/12/30"),
        ("1403/12/30", 12, "1404/12/29"),
        ("1405/01/31", -1, "1404/12/29"),
        ("1405/01/01", -13, "1403/12/01"),
        ("1405/10/04", -120, "1395/10/04"),
    ] {
        assert_eq!(add_months(day(from), months), day(to), "{from} + {months}");
    }
}

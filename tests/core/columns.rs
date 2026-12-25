//! Formulas and formats: what each cell of a list becomes on the label.

use std::collections::BTreeMap;

use serde_json::{Value, json};
use wlabels::columns::{Cell, Values, calculate};
use wlabels::dates::parse_day;
use wlabels::label::Column;

use crate::helpers::*;

/// The values of a list with these columns and rows. `columns` are the settings
/// as they are in a label file. Today is 1405/10/04.
fn values(names: &[&str], rows: &[&[&str]], columns: Value) -> Values {
    let columns: BTreeMap<String, Column> = serde_json::from_value(columns).unwrap();
    calculate(
        &table(names, rows),
        &columns,
        parse_day("2026-12-25").unwrap(),
    )
}

/// The cell of the column `name` in the first row.
fn cell<'a>(values: &'a Values, name: &str) -> &'a Cell {
    let at = values.names.iter().position(|n| n == name);
    &values.rows[0][at.unwrap_or_else(|| panic!("no column {name}: {:?}", values.names))]
}

/// One cell of a column "x" with these settings.
fn shown_as(settings: Value, value: &str) -> Cell {
    cell(&values(&["x"], &[&[value]], json!({ "x": settings })), "x").clone()
}

/// What a formula gives for a row with the columns a and b.
fn formula(formula: &str, a: &str, b: &str) -> Cell {
    let columns = json!({ "r": { "formula": formula } });
    cell(&values(&["a", "b"], &[&[a, b]], columns), "r").clone()
}

fn assert_cell(cell: &Cell, plain: &str, shown: &str, what: &str) {
    assert_eq!(
        (cell.plain.as_str(), cell.shown.as_str(), &cell.error),
        (plain, shown, &None),
        "{what}"
    );
}

/// The cell must have an error that holds `part`, and never a number.
fn assert_error(cell: &Cell, part: &str, what: &str) {
    let error = cell
        .error
        .as_deref()
        .unwrap_or_else(|| panic!("no error for {what}: {cell:?}"));
    assert!(
        error.contains(part),
        "{what}: {error:?} does not say {part:?}"
    );
}

#[test]
fn the_columns_of_the_list_come_first_then_the_formulas_then_today() {
    let columns = json!({
        "z": { "formula": "1" },
        "new": { "formula": "2" },
        "b": { "show": "number" },
        // Settings of a column that is gone, without a formula.
        "old": { "show": "number", "thousands": true },
    });
    let values = values(&["b", "a"], &[&["1", "2"], &["3", "4"]], columns);
    assert_eq!(values.names, ["b", "a", "new", "z", "today"]);
    assert_eq!(values.rows.len(), 2);
    for row in &values.rows {
        assert_eq!(row.len(), 5);
    }
    assert_eq!(values.rows[1][0].plain, "3");
}

#[test]
fn a_formula_calculates_like_a_spreadsheet() {
    for (text, a, b, result) in [
        ("{a} * 1.1", "1250000", "", "1375000"),
        ("round({a} * 1.1, -3)", "123456", "", "136000"),
        ("{a} + {b} * 3", "1", "2", "7"),
        ("({a} + {b}) * 3", "1", "2", "9"),
        ("-{a} + 10", "3", "", "7"),
        ("-(-{a})", "3", "", "3"),
        ("{a} - 3 - 2", "10", "", "5"),
        ("{a} / 10 / 2", "100", "", "5"),
        ("{a} / 4", "10", "", "2.5"),
        ("0.1 + 0.2", "", "", "0.3"),
        ("round(1.005, 2)", "", "", "1.01"),
        ("round(2.5, 0)", "", "", "3"),
        ("round(-2.5, 0)", "", "", "-3"),
        ("round(1234.5678, 2)", "", "", "1234.57"),
        ("round(1250, -2)", "", "", "1300"),
        ("round(4, -3)", "", "", "0"),
        ("{a} * 2", "۱٬۲۵۰٬۰۰۰", "", "2500000"),
        ("{a} * 2", "1,250,000", "", "2500000"),
        ("{a} + {b}", "4.6", "۴٫۶", "9.2"),
        ("{a} & \" - \" & {b}", "x", "y", "x - y"),
        ("\"a{a}\"", "1", "", "a{a}"),
        ("1 + 2 & 3", "", "", "33"),
        ("{a}*{b}", " 3 ", "4", "12"),
    ] {
        let cell = formula(text, a, b);
        assert_cell(&cell, result, result, &format!("{text} with {a:?}, {b:?}"));
    }
}

#[test]
fn a_wrong_formula_or_value_is_an_error_that_names_the_place() {
    for (text, a, part) in [
        ("{a} * 2", "", "a is empty"),
        ("{a} * 2", "abc", "\"abc\" in a is not a number"),
        ("{a} * 2", "1,5", "\"1,5\" in a is not a number"),
        ("{a} * 2", "12,50,000", "is not a number"),
        ("{a} * 2", "#N/A", ""),
        ("{prise} * 2", "1", "there is no column \"prise\""),
        ("{a} / 0", "1", "a number is divided by 0"),
        ("{a} / ({a} - 1)", "1", "a number is divided by 0"),
        ("({a} * 2", "1", "a ) is missing"),
        ("round({a}, 0", "1", "a ) is missing"),
        ("{a} *", "1", ""),
        ("{a} 2", "1", ""),
        ("{a", "1", ""),
        ("\"open", "1", ""),
        ("unknown({a})", "1", ""),
        ("round({a})", "1", ""),
        ("months({a}, 1)", "abc", ""),
        ("months({today}, 100000000000)", "1", ""),
        ("{today} + 100000000000", "1", ""),
    ] {
        let cell = formula(text, a, "");
        assert_error(&cell, part, &format!("{text} with {a:?}"));
    }
}

#[test]
fn a_formula_never_gives_infinity_and_never_crashes() {
    let huge = format!("1{}", "0".repeat(200));
    assert_error(&formula("{a} * {a}", &huge, ""), "", "1e400");
    for brackets in [10_000, 1_000_000] {
        let deep = format!("{}1{}", "(".repeat(brackets), ")".repeat(brackets));
        assert_error(&formula(&deep, "", ""), "", "deep brackets");
        let minus = format!("{}1", "-".repeat(brackets));
        formula(&minus, "", "");
    }
    // A long formula that is not deep is fine.
    let long = ["1"; 2000].join(" + ");
    assert_cell(&formula(&long, "", ""), "2000", "2000", "2000 ones");
    let ten = format!("{}1{}", "(".repeat(10), ")".repeat(10));
    assert_cell(&formula(&ten, "", ""), "1", "1", "ten brackets");
}

#[test]
fn a_formula_sees_the_columns_before_it_as_calculated_and_itself_as_in_the_file() {
    let columns = json!({
        "price": { "formula": "{price} * 1.1" },
        "rounded": { "formula": "round({price}, -5)" },
        "zz": { "formula": "{rounded} & \"!\"" },
    });
    let done = values(&["price"], &[&["1250000"], &["100"]], columns);
    assert_eq!(cell(&done, "price").plain, "1375000");
    assert_eq!(cell(&done, "rounded").plain, "1400000");
    assert_eq!(cell(&done, "zz").plain, "1400000!");
    // Each row is calculated from its own values.
    assert_eq!(done.rows[1][0].plain, "110");
    assert_eq!(done.rows[1][1].plain, "0");

    // A column that comes later cannot be used, and this is said.
    let later = values(
        &["a"],
        &[&["1"]],
        json!({ "b": { "formula": "{c} + 1" }, "c": { "formula": "{a}" } }),
    );
    assert_error(cell(&later, "b"), "c", "a later column");
    let own = values(&["a"], &[&["1"]], json!({ "b": { "formula": "{b} + 1" } }));
    assert_error(cell(&own, "b"), "", "a formula that uses itself");

    // An error goes on to the columns that use it.
    let broken = values(
        &["a"],
        &[&["x"]],
        json!({ "b": { "formula": "{a} + 1" }, "c": { "formula": "{b} & \"!\"" } }),
    );
    assert_error(cell(&broken, "c"), "", "a value with an error");
}

#[test]
fn a_cell_with_an_error_keeps_the_value_of_the_file() {
    for show in ["number", "date", "barcode"] {
        let cell = shown_as(json!({ "show": show }), "abc");
        assert_error(&cell, "", show);
        assert_eq!((cell.plain.as_str(), cell.shown.as_str()), ("abc", "abc"));
    }
    for error in [
        "#N/A", "#VALUE!", "#DIV/0!", "#REF!", "#NAME?", "#NUM!", "#NULL!",
    ] {
        for show in ["text", "number", "date", "barcode"] {
            let cell = shown_as(json!({ "show": show }), error);
            assert_error(&cell, "", &format!("{error} as {show}"));
        }
    }
    // Text that only starts like an Excel error is a value.
    assert_cell(&shown_as(json!({}), "#1"), "#1", "#1", "#1");
}

#[test]
fn an_empty_cell_stays_empty_and_is_no_error() {
    for show in ["text", "number", "date", "barcode"] {
        let cell = shown_as(
            json!({ "show": show, "persian_digits": true, "thousands": true, "decimals": 2 }),
            "",
        );
        assert_cell(&cell, "", "", show);
    }
}

#[test]
fn numbers_are_shown_as_the_column_asks() {
    for (settings, value, plain, shown) in [
        (json!({}), "1250000", "1250000", "1250000"),
        (
            json!({ "thousands": true }),
            "1250000",
            "1250000",
            "1,250,000",
        ),
        (
            json!({ "thousands": true, "persian_digits": true }),
            "1250000",
            "1250000",
            "۱٬۲۵۰٬۰۰۰",
        ),
        (
            json!({ "persian_digits": true }),
            "1250000",
            "1250000",
            "۱۲۵۰۰۰۰",
        ),
        (json!({ "persian_digits": true }), "4.6", "4.6", "۴٫۶"),
        (json!({ "thousands": true }), "۱٬۲۵۰", "1250", "1,250"),
        (json!({ "thousands": true }), "999", "999", "999"),
        (
            json!({ "thousands": true }),
            "-1234567.5",
            "-1234567.5",
            "-1,234,567.5",
        ),
        (json!({ "thousands": true }), "-100", "-100", "-100"),
        (
            json!({ "thousands": true }),
            "2000000000015",
            "2000000000015",
            "2,000,000,000,015",
        ),
        (json!({}), "0.0000001", "0.0000001", "0.0000001"),
        (json!({}), "007", "7", "7"),
    ] {
        let mut settings = settings;
        settings["show"] = json!("number");
        let cell = shown_as(settings.clone(), value);
        assert_cell(&cell, plain, shown, &format!("{value} {settings}"));
    }
}

#[test]
fn the_digits_after_the_point_are_rounded_half_away_from_zero() {
    for (decimals, value, shown) in [
        (0, "4.6", "5"),
        (0, "2.5", "3"),
        (0, "-2.5", "-3"),
        (0, "-0.4", "0"),
        (1, "4", "4.0"),
        (2, "4.6", "4.60"),
        (2, "1.005", "1.01"),
        (6, "0.1234567", "0.123457"),
    ] {
        let cell = shown_as(json!({ "show": "number", "decimals": decimals }), value);
        assert_eq!(cell.error, None, "{value}");
        assert_eq!(cell.shown, shown, "{value} with {decimals} digits");
    }
}

#[test]
fn a_text_can_get_persian_digits_and_a_barcode_keeps_western_ones() {
    let persian = json!({ "persian_digits": true });
    let weight = shown_as(persian.clone(), "4.6 گرم");
    assert_cell(&weight, "4.6 گرم", "۴٫۶ گرم", "weight");
    let grams = shown_as(persian, "500 گرم");
    assert_cell(&grams, "500 گرم", "۵۰۰ گرم", "grams");

    let barcode = json!({ "show": "barcode" });
    let good = shown_as(barcode.clone(), "2000000000015");
    assert_cell(&good, "2000000000015", "2000000000015", "a barcode");
    for wrong in [
        "200000000001",
        "20000000000",
        "2000000000016",
        "20000000000150",
        "200000000001a",
        "2000000000015.0",
        "2.000000000015E+12",
    ] {
        assert_error(&shown_as(barcode.clone(), wrong), "", wrong);
    }
    // A barcode that a formula makes is checked too.
    let columns = json!({ "r": { "show": "barcode", "formula": "{a} + 1" } });
    let calculated = values(&["a"], &[&["2000000000015"]], columns);
    assert_error(cell(&calculated, "r"), "", "a wrong calculated barcode");
}

#[test]
fn dates_are_read_from_both_calendars_and_shown_in_three_styles() {
    for value in ["2026-12-25", "1405/10/04", "۱۴۰۵/۱۰/۰۴", "2026-12-25 14:30"] {
        for (style, shown) in [
            ("persian", "۱۴۰۵/۱۰/۰۴"),
            ("persian_month", "۴ دی ۱۴۰۵"),
            ("gregorian", "2026-12-25"),
        ] {
            let cell = shown_as(json!({ "show": "date", "style": style }), value);
            assert_cell(&cell, "2026-12-25", shown, &format!("{value} {style}"));
        }
    }
    assert_error(
        &shown_as(json!({ "show": "date" }), "1405/13/01"),
        "",
        "a wrong date",
    );
}

#[test]
fn today_is_there_without_settings_and_dates_can_be_calculated() {
    let none = values(&[], &[&[]], json!({}));
    assert_eq!(none.names, ["today"]);
    assert_cell(cell(&none, "today"), "2026-12-25", "۱۴۰۵/۱۰/۰۴", "today");

    let styled = values(
        &[],
        &[&[]],
        json!({ "today": { "show": "date", "style": "gregorian" } }),
    );
    assert_cell(cell(&styled, "today"), "2026-12-25", "2026-12-25", "today");

    for (text, date) in [
        ("months({today}, 6)", "2027-06-25"),
        ("{today} + 7", "2027-01-01"),
        ("{today} - 1", "2026-12-24"),
        ("months({a}, 1) + 1", "2026-05-22"),
    ] {
        let columns = json!({ "r": { "show": "date", "style": "gregorian", "formula": text } });
        let done = values(&["a"], &[&["1405/01/31"]], columns);
        assert_cell(cell(&done, "r"), date, date, text);
    }
    let between = formula("{today} - {a}", "1405/10/01", "");
    assert_cell(&between, "3", "3", "days between two dates");

    // A column of the list with the name "today" wins.
    let own = values(
        &["today"],
        &[&["soon"]],
        json!({ "r": { "formula": "{today} & \"!\"" } }),
    );
    assert_eq!(own.names, ["today", "r"]);
    assert_cell(cell(&own, "today"), "soon", "soon", "the list's today");
    assert_cell(
        cell(&own, "r"),
        "soon!",
        "soon!",
        "the list's today in a formula",
    );
}

/// A price of 1250000 in Persian digits with separators, an expiry date with
/// the name of the month, and what `formula` makes of them in the column r.
fn joined(price: &str, today_style: &str, formula: &str) -> Cell {
    let columns = json!({
        "price": { "show": "number", "thousands": true, "persian_digits": true },
        "expiry": { "show": "date", "style": "persian_month", "formula": "months({today}, 6)" },
        "r": { "formula": formula },
        "today": { "show": "date", "style": today_style },
    });
    cell(&values(&["price"], &[&[price]], columns), "r").clone()
}

#[test]
fn a_join_takes_a_column_as_the_label_shows_it() {
    for (text, result) in [
        ("\"تا \" & {expiry}", "تا ۴ تیر ۱۴۰۶"),
        ("{price} & \" تومان\"", "۱٬۲۵۰٬۰۰۰ تومان"),
        ("({price}) & \"\"", "۱٬۲۵۰٬۰۰۰"),
        ("{price} & \" - \" & {expiry}", "۱٬۲۵۰٬۰۰۰ - ۴ تیر ۱۴۰۶"),
        // What is calculated inside the formula has no column to look like.
        ("1100000 * 1.25 & \"\"", "1375000"),
        ("{price} * 2 & \"\"", "2500000"),
        ("round({price}, -6) & \"\"", "1000000"),
        ("\"تا \" & months({today}, 6)", "تا ۱۴۰۶/۰۴/۰۴"),
        ("{expiry} - 1 & \"\"", "۱۴۰۶/۰۴/۰۳"),
        // Without a join, a formula gives plain values.
        ("{price} * 2", "2500000"),
    ] {
        let cell = joined("1250000", "persian", text);
        assert_eq!(
            (cell.shown.as_str(), &cell.error),
            (result, &None),
            "{text}"
        );
    }
}

#[test]
fn a_join_takes_today_in_its_style_and_a_calculated_date_in_the_usual_one() {
    for (style, today) in [
        ("persian", "۱۴۰۵/۱۰/۰۴"),
        ("persian_month", "۴ دی ۱۴۰۵"),
        ("gregorian", "2026-12-25"),
    ] {
        let text = "{today} & \" / \" & months({today}, 6)";
        let result = format!("{today} / ۱۴۰۶/۰۴/۰۴");
        let cell = joined("1", style, text);
        assert_eq!((cell.shown, cell.error), (result, None), "{style}");
    }
}

#[test]
fn in_a_join_an_empty_value_is_nothing_and_an_error_stays_one() {
    let empty = joined("", "persian", "{price} & \" تومان\"");
    assert_cell(&empty, " تومان", " تومان", "an empty price");
    let wrong = joined("abc", "persian", "{price} & \" تومان\"");
    assert_error(&wrong, "abc", "a price that is no number");
}

#[test]
fn a_joined_column_can_be_used_and_read_as_a_number_again() {
    let columns = json!({
        "price": { "show": "number", "thousands": true, "persian_digits": true },
        // Its own name is the value from the file, not as the label shows it.
        "code": { "show": "number", "thousands": true, "formula": "{code} & \"0\"" },
        "again": { "show": "number", "thousands": true, "formula": "{price} & \"\"" },
        "double": { "formula": "{again} * 2" },
        "text": { "formula": "{again} & \" تومان\"" },
        "wrap": { "formula": "{text} & \"!\"" },
    });
    let done = values(&["price", "code"], &[&["1250000", "1234"]], columns);
    assert_cell(cell(&done, "code"), "12340", "12,340", "its own name");
    assert_cell(
        cell(&done, "again"),
        "1250000",
        "1,250,000",
        "a number again",
    );
    assert_cell(
        cell(&done, "double"),
        "2500000",
        "2500000",
        "calculated with",
    );
    let text = "1,250,000 تومان";
    assert_cell(cell(&done, "text"), text, text, "a join of a joined number");
    let more = "1,250,000 تومان!";
    assert_cell(cell(&done, "wrap"), more, more, "a chain");
}

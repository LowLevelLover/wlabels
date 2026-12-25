//! `{name}` in an object gets the value of one row, and `Painter` draws and
//! checks a label for a row.

use serde_json::{Value, json};
use wlabels::bitmap::Bitmap;
use wlabels::columns::Cell;
use wlabels::fill::{fill, names_in};
use wlabels::label::Label;
use wlabels::painter::{Painter, Problem};

use crate::helpers::*;

#[test]
fn the_names_are_what_stands_in_braces() {
    let text = "{a} and {new price}{b} {} {\"x\"} {y\nz} {{c}} {open";
    assert_eq!(names_in(text), ["a", "new price", "b", "c"]);
    assert!(names_in("no braces } {").is_empty());
}

fn cell(plain: &str, shown: &str) -> Cell {
    Cell {
        plain: plain.into(),
        shown: shown.into(),
        error: None,
    }
}

/// One row: the names and the cells.
fn row(cells: &[(&str, &str, &str)]) -> (Vec<String>, Vec<Cell>) {
    let names = cells.iter().map(|(name, ..)| name.to_string()).collect();
    let cells = cells.iter().map(|&(_, plain, shown)| cell(plain, shown));
    (names, cells.collect())
}

fn sample_row() -> (Vec<String>, Vec<Cell>) {
    row(&[
        ("name", "پسته", "پسته"),
        ("price", "1250000", "۱٬۲۵۰٬۰۰۰"),
        ("code", "2000000000015", "shown-code"),
    ])
}

/// The label of `objects`, with a list, so a name that is missing is an error.
fn list_label(objects: &[Value]) -> Label {
    let mut json: Value = serde_json::from_str(&label_json(100.0, 60.0, objects)).unwrap();
    json["list"] = json!({ "file": "list.csv" });
    Label::from_json(&json.to_string()).unwrap()
}

/// What the object holds after the row was put in.
fn filled(object: Value, has_list: bool) -> Result<String, String> {
    let label = Label::from_json(&label_json(100.0, 60.0, &[object])).unwrap();
    let (names, cells) = sample_row();
    let object = fill(&label.objects[0], &names, &cells, has_list)?;
    let value = serde_json::to_value(object).unwrap();
    let content = if value["type"] == "text" {
        "text"
    } else {
        "data"
    };
    Ok(value[content].as_str().unwrap().to_string())
}

const AREA: Box4 = [0.0, 0.0, 60.0, 20.0];

#[test]
fn a_text_gets_the_shown_value_and_a_code_the_plain_one() {
    let written = "{name}: {price} {price}";
    assert_eq!(
        filled(text(AREA, written, 10.0), true).unwrap(),
        "پسته: ۱٬۲۵۰٬۰۰۰ ۱٬۲۵۰٬۰۰۰"
    );
    for code in [code128(AREA, "P-{price}"), qr(AREA, "P-{price}")] {
        assert_eq!(filled(code, true).unwrap(), "P-1250000");
    }
    assert_eq!(
        filled(ean13(AREA, "{code}"), true).unwrap(),
        "2000000000015"
    );
    assert_eq!(
        filled(text(AREA, "{code}", 10.0), true).unwrap(),
        "shown-code"
    );
}

#[test]
fn a_name_without_a_column_is_an_error_with_a_list_and_stays_without_one() {
    let object = text(AREA, "{name} {prise}", 10.0);
    let message = filled(object.clone(), true).unwrap_err();
    assert_eq!(
        message,
        "needs the column \"prise\", which the list does not have."
    );
    assert_eq!(filled(object, false).unwrap(), "پسته {prise}");
}

#[test]
fn a_value_that_looks_like_a_name_is_not_filled_again() {
    let label = list_label(&[text(AREA, "{a} {b}", 10.0)]);
    let (names, cells) = row(&[("a", "{b}", "{b}"), ("b", "{a}", "{a}")]);
    let object = fill(&label.objects[0], &names, &cells, true).unwrap();
    assert_eq!(serde_json::to_value(object).unwrap()["text"], "{b} {a}");
}

#[test]
fn a_cell_with_an_error_stops_the_object_that_uses_it() {
    let label = list_label(&[text(AREA, "{a}", 10.0), text(AREA, "{b}", 10.0)]);
    let (names, mut cells) = row(&[("a", "x", "x"), ("b", "y", "y")]);
    cells[0].error = Some("a is wrong".into());
    let message = fill(&label.objects[0], &names, &cells, true).unwrap_err();
    assert_eq!(message, "has a wrong value: a is wrong.");
    fill(&label.objects[1], &names, &cells, true).unwrap();
}

#[test]
fn a_barcode_from_a_list_needs_all_13_digits() {
    let label = list_label(&[ean13(AREA, "{code}")]);
    let fill_with = |code: &str| {
        let (names, cells) = row(&[("code", code, code)]);
        fill(&label.objects[0], &names, &cells, true)
    };
    fill_with("2000000000015").unwrap();
    assert_eq!(
        fill_with("200000000001").unwrap_err(),
        "needs 13 digits, but the list gives 12. Excel drops a 0 in front: store the column as text."
    );
    for wrong in ["", "20000000000", "2000000000016", "20000000000150", "abc"] {
        assert!(fill_with(wrong).is_err(), "{wrong:?}");
    }
    // 12 digits that are typed by hand stay allowed.
    assert_eq!(
        filled(ean13(AREA, "200000000001"), true).unwrap(),
        "200000000001"
    );
}

/// What `check` says about one row.
fn problems(objects: &[Value], cells: &[(&str, &str, &str)]) -> Vec<Problem> {
    let label = list_label(objects);
    let (names, cells) = row(cells);
    with_fonts(|fonts| Painter::new(&label, fonts).check(&names, &cells, fonts))
}

fn paint(label: &Label, cells: &[(&str, &str, &str)]) -> Result<Bitmap, String> {
    let (names, cells) = row(cells);
    with_fonts(|fonts| Painter::new(label, fonts).paint(&names, &cells, fonts))
}

#[test]
fn a_painted_row_is_the_label_with_the_values_typed_in() {
    let label_with = |name: &str, code: &str, price: &str| {
        list_label(&[
            rectangle([1.0, 1.0, 98.0, 58.0], 0.5),
            text([5.0, 3.0, 90.0, 12.0], name, 24.0),
            text([5.0, 17.0, 40.0, 10.0], "ثابت", 14.0),
            ean13([5.0, 30.0, 45.0, 22.0], code),
            qr([60.0, 30.0, 20.0, 20.0], price),
            code128([5.0, 18.0, 90.0, 10.0], price),
        ])
    };
    let label = label_with("{name}", "{code}", "{price}");
    with_fonts(|fonts| {
        // One painter for all rows, as in a print job.
        let painter = Painter::new(&label, fonts);
        for (name, code, price) in [
            ("زعفران", "2000000000015", "1250000"),
            ("پسته", "2000000000022", "780000"),
            ("زعفران", "2000000000015", "1250000"),
        ] {
            let (names, cells) = row(&[
                ("name", name, name),
                ("code", code, code),
                ("price", price, price),
            ]);
            let painted = painter.paint(&names, &cells, fonts).unwrap();
            let typed = label_with(name, code, price);
            let expected = wlabels::render::render(&typed, fonts).unwrap();
            assert_same(&painted, &dots(&expected), name);
        }
    });
}

#[test]
fn a_row_that_cannot_be_drawn_is_broken_and_is_not_painted() {
    let objects = [
        rectangle([0.0, 0.0, 100.0, 60.0], 0.2),
        ean13([5.0, 30.0, 45.0, 22.0], "{code}"),
        text([5.0, 3.0, 90.0, 12.0], "{prise}", 12.0),
    ];
    let cells = [("code", "20000000000", "20000000000")];
    let found = problems(&objects, &cells);
    let broken: Vec<(usize, &str)> = found
        .iter()
        .filter_map(|problem| match problem {
            Problem::Broken { object, message } => Some((*object, message.as_str())),
            _ => None,
        })
        .collect();
    assert_eq!(broken.len(), 2, "{found:?}");
    assert_eq!(broken[0].0, 1);
    assert_eq!(
        broken[1],
        (
            2,
            "needs the column \"prise\", which the list does not have."
        )
    );

    let message = paint(&list_label(&objects), &cells).unwrap_err();
    assert!(
        message.contains('2') && message.contains("13 digits"),
        "{message}"
    );
}

#[test]
fn every_kind_of_wrong_value_makes_the_row_broken() {
    let area = [5.0, 5.0, 40.0, 20.0];
    let long = "9".repeat(5000);
    for (object, value) in [
        (code128(area, "{v}"), ""),
        (code128(area, "{v}"), "سلام"),
        (
            code128([5.0, 5.0, 8.0, 10.0], "{v}"),
            "A-LONG-CODE-1234567890",
        ),
        (qr(area, "{v}"), ""),
        (qr([5.0, 5.0, 4.0, 4.0], "{v}"), long.as_str()),
        (ean13(area, "{v}"), ""),
        (ean13(area, "{v}"), "200000000001"),
        (text([5.0, 5.0, 5.0, 3.0], "{v}", 20.0), long.as_str()),
    ] {
        let found = problems(std::slice::from_ref(&object), &[("v", value, value)]);
        assert!(
            found
                .iter()
                .any(|p| matches!(p, Problem::Broken { object: 0, .. })),
            "{object} with {:.20}: {found:?}",
            value
        );
    }
}

#[test]
fn only_a_value_that_was_made_smaller_is_said() {
    let long = "زعفران سرگل ممتاز صادراتی قائنات در جعبه خاتم";
    let area = [5.0, 5.0, 60.0, 14.0];
    let found = problems(&[text(area, "{name}", 30.0)], &[("name", long, long)]);
    let [
        Problem::Smaller {
            object: 0,
            from_pt,
            to_pt,
        },
    ] = found[..]
    else {
        panic!("{found:?}");
    };
    assert_eq!(from_pt, 30.0);
    assert!(to_pt < 30.0 && to_pt > 1.0, "{to_pt}");

    // A fixed text is made smaller too, but every row is the same then.
    assert_eq!(
        problems(&[text(area, long, 30.0)], &[("name", "a", "a")]),
        []
    );
    assert_eq!(
        problems(&[text(area, "{name}", 12.0)], &[("name", "a", "a")]),
        []
    );
}

#[test]
fn a_value_that_lies_on_another_object_is_said_once() {
    // 20 pt fit into the 14 mm, so the text is not made smaller.
    let value = text([5.0, 5.0, 60.0, 14.0], "{name}", 20.0);
    let cells = [("name", "MMMMMMMM", "MMMMMMMM")];
    let across = line([5.0, 11.0, 60.0, 1.0]);
    assert_eq!(
        problems(&[value.clone(), across.clone()], &cells),
        [Problem::Overlaps {
            object: 0,
            other: 1
        }]
    );
    // Named after the object with the value, wherever it stands.
    assert_eq!(
        problems(&[across.clone(), value.clone()], &cells),
        [Problem::Overlaps {
            object: 1,
            other: 0
        }]
    );
    let both = problems(&[value.clone(), value.clone()], &cells);
    assert_eq!(both.len(), 1, "{both:?}");
    // Two fixed objects may lie on each other.
    let cross = line([30.0, 5.0, 1.0, 20.0]);
    assert_eq!(problems(&[across, cross], &cells), []);
    // The boxes meet but the dots do not: a frame around the value.
    let frame = rectangle([1.0, 1.0, 98.0, 50.0], 0.5);
    assert_eq!(problems(&[frame.clone(), value.clone()], &cells), []);
    let ring = ellipse([0.0, 0.0, 100.0, 60.0], 0.5);
    assert_eq!(
        problems(
            &[ring, text([30.0, 20.0, 40.0, 14.0], "{name}", 12.0)],
            &cells
        ),
        []
    );
}

#[test]
fn the_white_border_of_a_barcode_must_stay_white() {
    // The line lies in the box of the barcode, but on none of its black dots:
    // at the very left edge, where the barcode is white.
    for code in [
        ean13([20.0, 20.0, 45.0, 22.0], "{code}"),
        qr([20.0, 20.0, 22.0, 22.0], "{code}"),
        code128([20.0, 20.0, 45.0, 22.0], "{code}"),
    ] {
        let edge = line([20.0, 20.0, 0.3, 5.0]);
        let found = problems(
            &[code.clone(), edge],
            &[("code", "2000000000015", "2000000000015")],
        );
        assert_eq!(
            found,
            [Problem::Overlaps {
                object: 0,
                other: 1
            }],
            "{code}"
        );
        // Beside the box is fine.
        let beside = line([19.0, 20.0, 0.3, 5.0]);
        let found = problems(
            &[code, beside],
            &[("code", "2000000000015", "2000000000015")],
        );
        assert_eq!(found, []);
    }
}

#[test]
fn an_empty_value_in_a_text_is_said() {
    let objects = [text([5.0, 5.0, 60.0, 10.0], "وزن: {weight}", 12.0)];
    for empty in ["", "  "] {
        assert_eq!(
            problems(&objects, &[("weight", empty, empty)]),
            [Problem::Empty {
                object: 0,
                column: "weight".into()
            }]
        );
    }
    let alone = [text([5.0, 5.0, 60.0, 10.0], "{weight}", 12.0)];
    assert_eq!(
        problems(&alone, &[("weight", "", "")]),
        [Problem::Empty {
            object: 0,
            column: "weight".into()
        }]
    );
    assert_eq!(problems(&objects, &[("weight", "0", "0")]), []);
}

#[test]
fn problems_go_to_the_window_with_these_fields() {
    let problems = [
        Problem::Broken {
            object: 1,
            message: "m".into(),
        },
        Problem::Smaller {
            object: 2,
            from_pt: 30.0,
            to_pt: 20.0,
        },
        Problem::Overlaps {
            object: 3,
            other: 4,
        },
        Problem::Empty {
            object: 5,
            column: "c".into(),
        },
    ];
    assert_eq!(
        serde_json::to_value(problems).unwrap(),
        json!([
            { "kind": "broken", "object": 1, "message": "m" },
            { "kind": "smaller", "object": 2, "from_pt": 30.0, "to_pt": 20.0 },
            { "kind": "overlaps", "object": 3, "other": 4 },
            { "kind": "empty", "object": 5, "column": "c" },
        ])
    );
}

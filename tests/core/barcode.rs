//! Code 128 and QR, read back with `zbarimg`.

use std::fs;

use wlabels::bitmap::{Bitmap, mm_to_dots};

use crate::helpers::*;

const BARS: Box4 = [10.0, 10.0, 80.0, 20.0];
const SQUARE: Box4 = [10.0, 5.0, 50.0, 50.0];

/// Draws the object and returns what `zbarimg` reads in the PNG.
fn read_back(name: &str, value: serde_json::Value) -> String {
    let file = temp_dir(name).join("label.png");
    fs::write(&file, draw(value).unwrap().to_png().unwrap()).unwrap();
    zbar(&file)
}

fn row(bitmap: &Bitmap, y: i32) -> Vec<bool> {
    (0..bitmap.width)
        .map(|x| bitmap.is_black(x, y as usize))
        .collect()
}

fn error_of(value: serde_json::Value) -> String {
    let message = draw(value.clone())
        .map(|_| ())
        .expect_err(&value.to_string());
    assert!(!message.is_empty());
    message
}

#[test]
fn zbar_reads_code128() {
    for (i, data) in [
        "ABC-123",
        "0123456789012",
        "aZ 9!\"#$%&'()*+,./:;<=>?@[\\]^_`{|}~",
    ]
    .iter()
    .enumerate()
    {
        for show_text in [true, false] {
            let value = with(code128(BARS, data), "show_text", show_text);
            let read = read_back(&format!("code128-{i}-{show_text}"), value);
            assert_eq!(read, format!("{data}\n"));
        }
    }
}

#[test]
fn zbar_reads_qr_also_with_persian() {
    let long = "0123456789abcdefghij".repeat(30);
    for (i, data) in [
        "https://example.com/?a=1&b=2",
        "سلام دنیا ۱۲۳",
        "پ چ ژ گ - Latin 42",
        "two\nlines",
        "25°C ±1",
        "25°C ±1 café",
        &long,
    ]
    .iter()
    .enumerate()
    {
        let read = read_back(&format!("qr-{i}"), qr(SQUARE, data));
        assert_eq!(read, format!("{data}\n"));
    }
}

#[test]
fn barcodes_stay_in_their_area_centred_and_with_whole_dots() {
    for value in [
        with(code128(BARS, "ABC-123"), "show_text", false),
        qr(SQUARE, "ABC-123"),
    ] {
        let area = if value["type"] == "qr" { SQUARE } else { BARS };
        let bitmap = draw(value).unwrap();
        let drawn = ink(&bitmap).unwrap();
        drawn.assert_inside(area);

        let [x, _, width, _] = area;
        let left = drawn.left - mm_to_dots(x);
        let right = mm_to_dots(x + width) - drawn.right;
        assert!(
            (left - right).abs() <= 3,
            "not centred: {left} dots left, {right} right"
        );

        // Every bar and space is a whole number of modules wide.
        let line = row(&bitmap, drawn.top + 1);
        let mut runs = Vec::new();
        let mut length = 1;
        for x in drawn.left as usize + 1..=drawn.right as usize {
            if line[x] == line[x - 1] {
                length += 1;
            } else {
                runs.push(length);
                length = 1;
            }
        }
        runs.push(length);
        let module = *runs.iter().min().unwrap();
        assert!(module >= 2, "a module is only {module} dot wide");
        assert!(
            runs.iter().all(|run| run % module == 0),
            "uneven bars: {runs:?}"
        );
        // The white border that scanners need, inside the area.
        let border = if area == SQUARE { 4 } else { 10 };
        assert!(
            left.min(right) >= border * module,
            "border {left}/{right} dots, module {module}"
        );
    }
}

#[test]
fn show_text_adds_the_value_under_the_bars() {
    let drawn = |show_text: bool| draw(with(code128(BARS, "ABC-123"), "show_text", show_text));
    let (without, with_value) = (drawn(false).unwrap(), drawn(true).unwrap());

    let [_, y, _, height] = BARS;
    let (top, bottom) = (mm_to_dots(y), mm_to_dots(y + height));
    let bars = row(&without, top + 2);
    assert!(bars.contains(&true));

    // Without the value the bars fill the whole height.
    for y in top + 1..bottom - 1 {
        assert_eq!(row(&without, y), bars, "bars are broken at row {y}");
    }
    // With the value the last 4 mm hold something else than bars.
    let text_top = bottom - mm_to_dots(4.0);
    for y in top + 1..text_top - 1 {
        assert_eq!(row(&with_value, y), bars, "bars are broken at row {y}");
    }
    let text_rows: Vec<_> = (text_top + 1..bottom)
        .map(|y| row(&with_value, y))
        .collect();
    assert!(
        text_rows.iter().any(|r| r.contains(&true)),
        "no value under the bars"
    );
    assert!(
        text_rows.iter().all(|r| *r != bars),
        "bars run through the value"
    );
    ink(&with_value).unwrap().assert_inside(BARS);
}

#[test]
fn a_barcode_that_does_not_fit_is_an_error() {
    error_of(code128([0.0, 0.0, 15.0, 20.0], "ABC-123"));
    error_of(code128(BARS, &"X".repeat(200)));
    error_of(qr([0.0, 0.0, 4.0, 4.0], "ABC-123"));
    error_of(qr([0.0, 0.0, 50.0, 4.0], "ABC-123"));
    error_of(qr(SQUARE, &"a".repeat(3000)));
}

#[test]
fn the_narrowest_box_for_code128_has_2_dots_per_module() {
    // "ABC-123" is 112 modules and 10 white ones on each side: 264 dots = 22.35 mm.
    let narrow = |width| {
        with(
            code128([0.0, 0.0, width, 20.0], "ABC-123"),
            "show_text",
            false,
        )
    };
    draw(narrow(22.36)).unwrap();
    error_of(narrow(22.3));
}

#[test]
fn code128_needs_room_for_bars_above_the_value() {
    let low = code128([0.0, 0.0, 80.0, 6.0], "ABC-123"); // 4 mm text leaves only 2 mm
    error_of(low.clone());
    draw(with(low, "show_text", false)).unwrap();
    draw(code128([0.0, 0.0, 80.0, 7.1], "ABC-123")).unwrap();
}

#[test]
fn wrong_barcode_data_is_an_error() {
    error_of(code128(BARS, ""));
    error_of(qr(SQUARE, ""));
    for data in ["سلام", "café", "۱۲۳", "a\u{200c}b"] {
        error_of(code128(BARS, data));
    }
}

#[test]
fn bars_lower_than_3_mm_are_refused_also_when_turned() {
    let low = "is too low to scan. Make the box higher.";
    // The value takes 4 mm below the bars of a Code 128.
    let cases = [
        ("code128", "0123456789", true, 7.0),
        ("code128", "0123456789", false, 3.0),
        ("ean13", "5901234123457", false, 3.0),
    ];
    for (kind, data, show_text, lowest) in cases {
        let heights = [
            (lowest, true),
            (lowest - 0.01, false),
            (lowest - 0.09, false),
            (0.01, false),
        ];
        for (height, accepted) in heights {
            for rotation in [0, 90] {
                // Turned by a quarter, the height of the content is the width of the box.
                let area = match rotation {
                    0 => [10.0, 16.661, 40.0, height],
                    _ => [10.0, 1.0, height, 40.0],
                };
                let object = match kind {
                    "code128" => code128(area, data),
                    _ => ean13(area, data),
                };
                let object = with(with(object, "show_text", show_text), "rotation", rotation);
                let what = format!("{kind}, {height} mm, value {show_text}, turned {rotation}");
                match draw_alone(object) {
                    Ok(_) => assert!(accepted, "accepted: {what}"),
                    Err(message) => assert!(!accepted && message == low, "{message}: {what}"),
                }
            }
        }
    }
}

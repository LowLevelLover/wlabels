//! EAN-13, the barcode of shop products.

use std::fs;

use wlabels::bitmap::Bitmap;

use crate::helpers::*;

const BOX: Box4 = [10.0, 10.0, 50.0, 30.0];
/// Every guard bar: two at the start, two in the middle and two at the end.
const GUARDS: [usize; 6] = [0, 1, 14, 15, 28, 29];

fn bars_only(area: Box4, data: &str) -> serde_json::Value {
    with(ean13(area, data), "show_text", false)
}

/// The bars in one row, each as its first column and its width.
fn bars(bitmap: &Bitmap, y: usize) -> Vec<(usize, usize)> {
    let mut found: Vec<(usize, usize)> = Vec::new();
    for x in (0..bitmap.width).filter(|&x| bitmap.is_black(x, y)) {
        match found.last_mut() {
            Some((first, width)) if *first + *width == x => *width += 1,
            _ => found.push((x, 1)),
        }
    }
    found
}

/// How far down the bar goes without a break from the row `top`.
fn length(bitmap: &Bitmap, x: usize, top: usize) -> usize {
    (top..bitmap.height)
        .take_while(|&y| bitmap.is_black(x, y))
        .count()
}

/// The top row of the bars, the bars and the width of one module.
fn measure(bitmap: &Bitmap) -> (usize, Vec<(usize, usize)>, usize) {
    // The bars are the first thing from the top; the digits are at the bottom.
    let top = ink(bitmap).expect("nothing drawn").top as usize;
    let bars = bars(bitmap, top);
    assert_eq!(bars.len(), 30, "an EAN-13 has 30 bars");
    let span = bars[29].0 + bars[29].1 - bars[0].0;
    assert_eq!(
        span % 95,
        0,
        "95 modules, but the bars are {span} dots wide"
    );
    (top, bars, span / 95)
}

#[test]
fn zbar_reads_12_and_13_digits() {
    for (i, (data, expected)) in [
        ("590123412345", "5901234123457"),
        ("5901234123457", "5901234123457"),
        ("4006381333931", "4006381333931"),
        ("9780306406157", "9780306406157"),
        ("000000000000", "0000000000000"),
        ("012345678901", "0123456789012"),
    ]
    .into_iter()
    .enumerate()
    {
        for show_text in [true, false] {
            let object = with(ean13(BOX, data), "show_text", show_text);
            let file = temp_dir(&format!("ean13-{i}-{show_text}")).join("label.png");
            fs::write(&file, draw(object).unwrap().to_png().unwrap()).unwrap();
            assert_eq!(zbar(&file), format!("{expected}\n"), "{data} {show_text}");
        }
    }
}

#[test]
fn with_12_digits_the_check_digit_is_added() {
    let full = draw_alone(ean13(BOX, "5901234123457")).unwrap();
    let short = draw_alone(ean13(BOX, "590123412345")).unwrap();
    assert_same(&short, &dots(&full), "12 and 13 digits");
}

#[test]
fn wrong_digits_are_clear_errors() {
    let wrong_length = [
        "",
        "5",
        "59012341234",
        "59012341234578",
        "59012341234a",
        "5901234 123457",
        "-90123412345",
        "۵۹۰۱۲۳۴۱۲۳۴۵",
        "سلام",
    ];
    for data in wrong_length {
        let message = draw(ean13(BOX, data)).map(|_| ()).unwrap_err();
        assert_eq!(
            message, "Object 1 (ean13) needs 12 or 13 digits.",
            "{data:?}"
        );
    }
    let message = draw(ean13(BOX, "5901234123450")).map(|_| ()).unwrap_err();
    assert_eq!(
        message,
        "Object 1 (ean13) has a wrong last digit. It should be 7."
    );
}

#[test]
fn guard_bars_reach_5_modules_lower_and_digits_sit_under_the_bars() {
    let bitmap = draw_alone(ean13(BOX, "5901234123457")).unwrap();
    let (top, bars, module) = measure(&bitmap);
    let lengths: Vec<usize> = bars.iter().map(|&(x, _)| length(&bitmap, x, top)).collect();
    let data_length = lengths[2];
    for (i, &this) in lengths.iter().enumerate() {
        let wanted = data_length + if GUARDS.contains(&i) { 5 * module } else { 0 };
        assert_eq!(this, wanted, "bar {i} of {lengths:?}, module {module}");
    }

    // The first digit is left of the bars, the other two groups under their halves.
    let black_in = |columns: std::ops::Range<usize>, rows: std::ops::Range<usize>| {
        rows.clone()
            .any(|y| columns.clone().any(|x| bitmap.is_black(x, y)))
    };
    let under = top + data_length + 1..bitmap.height;
    let (start, middle_left) = (bars[1].0 + bars[1].1, bars[14].0);
    let (middle_right, end) = (bars[15].0 + bars[15].1, bars[28].0);
    assert!(black_in(0..bars[0].0, 0..bitmap.height), "no first digit");
    assert!(black_in(start..middle_left, under.clone()), "no left group");
    assert!(black_in(middle_right..end, under), "no right group");
}

#[test]
fn without_the_digits_all_bars_are_equally_high_and_nothing_else_is_drawn() {
    let bitmap = draw_alone(bars_only(BOX, "5901234123457")).unwrap();
    let (top, bars, _) = measure(&bitmap);
    let height = length(&bitmap, bars[0].0, top);
    for &(x, _) in &bars {
        assert_eq!(length(&bitmap, x, top), height, "bar at {x}");
    }
    let drawn = ink(&bitmap).unwrap();
    assert_eq!(drawn.left as usize, bars[0].0, "something left of the bars");
    assert_eq!(drawn.bottom as usize, top + height - 1, "something below");
}

#[test]
fn the_white_borders_are_11_and_7_modules_and_modules_are_whole() {
    for width in [19.2, 30.0, 50.0, 100.0] {
        let bitmap = draw_alone(bars_only([0.0, 0.0, width, 20.0], "5901234123457")).unwrap();
        let (_, bars, module) = measure(&bitmap);
        assert!(module >= 2, "{width} mm: a module is {module} dot");
        for &(_, bar) in &bars {
            assert_eq!(bar % module, 0, "{width} mm: uneven bars");
        }
        assert!(bars[0].0 >= 11 * module, "{width} mm: left border");
        let right = bitmap.width - bars[29].0 - bars[29].1;
        assert!(right >= 7 * module, "{width} mm: right border");
    }
}

#[test]
fn a_box_that_is_too_small_is_an_error() {
    // 113 modules of 2 dots are 226 dots = 19.14 mm.
    assert!(draw(ean13([0.0, 0.0, 19.0, 30.0], "5901234123457")).is_err());
    assert!(draw(bars_only([0.0, 0.0, 50.0, 2.0], "5901234123457")).is_err());
    assert!(draw(ean13([0.0, 0.0, 50.0, 5.0], "5901234123457")).is_err());
}

#[test]
fn small_and_big_boxes_have_equal_digits_inside_the_box_and_are_read() {
    // From the narrowest box (2 dots per module) to the widest label.
    for width in [19.2, 22.0, 25.5, 30.0, 40.0, 60.0, 108.0] {
        let area = [0.0, 0.0, width, width * 0.6];
        let bitmap = draw_alone(ean13(area, "5901234123457")).unwrap();
        let (top, bars, module) = measure(&bitmap);
        let under = top + length(&bitmap, bars[2].0, top) + 1;

        // The first and last row of the digits between two columns.
        let rows = |from: usize, to: usize| {
            let found: Vec<usize> = (under..bitmap.height)
                .filter(|&y| (from..to).any(|x| bitmap.is_black(x, y)))
                .collect();
            (found[0], found[found.len() - 1])
        };
        let first = rows(0, bars[0].0);
        for half in [
            rows(bars[1].0 + bars[1].1, bars[14].0),
            rows(bars[15].0 + bars[15].1, bars[28].0),
        ] {
            assert!(
                first.0.abs_diff(half.0) <= 1 && first.1.abs_diff(half.1) <= 1,
                "{width} mm, module {module}: first digit in rows {first:?}, others {half:?}"
            );
        }
        assert!(
            first.1 < bitmap.height - 1,
            "{width} mm: digits are cut off"
        );

        let file = temp_dir(&format!("ean13-width-{width}")).join("label.png");
        fs::write(&file, bitmap.to_png().unwrap()).unwrap();
        assert_eq!(zbar(&file), "5901234123457\n", "{width} mm");
    }
}

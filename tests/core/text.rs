//! Text: Persian, placing in the box, shrinking and fonts.

use wlabels::bitmap::{Bitmap, mm_to_dots};

use crate::helpers::*;

const WIDE: Box4 = [10.0, 10.0, 80.0, 40.0];

fn ink_of(value: serde_json::Value) -> Ink {
    ink(&draw(value).unwrap()).expect("nothing was drawn")
}

fn black_count(bitmap: &Bitmap) -> usize {
    (0..bitmap.height)
        .flat_map(|y| (0..bitmap.width).map(move |x| (x, y)))
        .filter(|&(x, y)| bitmap.is_black(x, y))
        .count()
}

/// How many groups of rows with black dots there are (lines of text).
fn line_count(bitmap: &Bitmap) -> usize {
    let used: Vec<bool> = (0..bitmap.height)
        .map(|y| (0..bitmap.width).any(|x| bitmap.is_black(x, y)))
        .collect();
    used.iter()
        .enumerate()
        .filter(|&(y, &black)| black && (y == 0 || !used[y - 1]))
        .count()
}

#[test]
fn persian_letters_are_joined() {
    let joined = ink_of(text(WIDE, "ببب", 40.0));
    // U+200C keeps the letters apart, so they take more room.
    let apart = ink_of(text(WIDE, "ب\u{200c}ب\u{200c}ب", 40.0));
    assert!(
        joined.width() < apart.width(),
        "joined {} dots, apart {} dots",
        joined.width(),
        apart.width()
    );
}

#[test]
fn persian_runs_from_right_to_left() {
    // First tall letters (alef), then a long low line. Right to left, the tall part is on the right.
    let bitmap = draw(text(WIDE, "اااا ــــــــــــ", 30.0)).unwrap();
    let all = ink(&bitmap).unwrap();
    let top_between = |from: i32, to: i32| {
        (all.top..=all.bottom)
            .find(|&y| (from..to).any(|x| bitmap.is_black(x as usize, y as usize)))
            .unwrap()
    };
    let quarter = all.width() / 4;
    let left = top_between(all.left, all.left + quarter);
    let right = top_between(all.right - quarter, all.right + 1);
    assert!(
        right < left,
        "tall letters are not on the right: left top {left}, right top {right}"
    );
}

#[test]
fn without_align_persian_sits_right_and_latin_left() {
    let [x, _, width, _] = WIDE;
    let (start, middle, end) = (
        mm_to_dots(x),
        mm_to_dots(x + width / 2.0),
        mm_to_dots(x + width),
    );
    let near = mm_to_dots(3.0);

    for persian in ["سلام", "سلام ABC 123", "۲۵۰۰۰", "۲۵٬۰۰۰"] {
        let drawn = ink_of(text(WIDE, persian, 20.0));
        assert!(
            end - drawn.right < near && drawn.left > start + near,
            "{persian}: {drawn:?}"
        );
    }
    for latin in ["Hi", "25000", "ABC ۱۲۳"] {
        let drawn = ink_of(text(WIDE, latin, 20.0));
        assert!(
            drawn.left - start < near && drawn.right < middle,
            "{latin}: {drawn:?}"
        );
    }
}

#[test]
fn a_line_of_persian_digits_under_persian_words_sits_right_too() {
    let bitmap = draw(text(WIDE, "قیمت\n۲۵۰۰۰", 20.0)).unwrap();
    let [x, y, width, height] = WIDE;
    let end = mm_to_dots(x + width);
    // The two lines are in the middle of the box: one above its centre, one below.
    let centre = mm_to_dots(y + height / 2.0) as usize;
    for rows in [0..centre, centre..bitmap.height] {
        let right = rows
            .flat_map(|y| (0..bitmap.width).map(move |x| (x, y)))
            .filter(|&(x, y)| bitmap.is_black(x, y))
            .map(|(x, _)| x as i32)
            .max()
            .expect("a line is missing");
        assert!(
            end - right < mm_to_dots(3.0),
            "a line ends {} dots before the edge",
            end - right
        );
    }
}

#[test]
fn align_moves_the_text() {
    for word in ["Hi", "سلام"] {
        let place = |align| ink_of(with(text(WIDE, word, 20.0), "align", align));
        let (left, center, right) = (place("left"), place("center"), place("right"));
        assert!(
            left.right < center.left && center.right < right.left,
            "{word}"
        );

        let [x, _, width, _] = WIDE;
        let off_centre = (center.left + center.right) / 2 - mm_to_dots(x + width / 2.0);
        assert!(
            off_centre.abs() < mm_to_dots(2.0),
            "{word} is {off_centre} dots off centre"
        );
    }
}

#[test]
fn vertical_align_moves_the_text_and_middle_is_the_default() {
    let base = text(WIDE, "Hi", 20.0);
    let place = |vertical| ink_of(with(base.clone(), "vertical_align", vertical));
    let (top, middle, bottom) = (place("top"), place("middle"), place("bottom"));

    assert!(top.bottom < middle.top && middle.bottom < bottom.top);
    let [_, y, _, height] = WIDE;
    assert!(top.top - mm_to_dots(y) < mm_to_dots(5.0), "top: {top:?}");
    assert!(
        mm_to_dots(y + height) - bottom.bottom < mm_to_dots(5.0),
        "bottom: {bottom:?}"
    );
    assert_eq!(ink_of(base).top, middle.top);
    for drawn in [top, middle, bottom] {
        drawn.assert_inside(WIDE);
    }
}

#[test]
fn text_that_is_too_big_shrinks_and_stays_in_its_box() {
    let area = [30.0, 20.0, 40.0, 15.0];
    let sentence = "Fresh roasted coffee beans from the mountains, keep them in a cool dry place";
    let persian = "قهوه تازه برشته شده از کوهستان، در جای خشک و خنک نگه دارید ۱۲۳۴۵";
    let long_word = "Supercalifragilisticexpialidocious";

    for (content, size_pt) in [
        (sentence, 30.0),
        (persian, 30.0),
        (long_word, 40.0),
        ("Ag گچ", 1000.0),
        ("مُحَمَّدٌ ggjy", 200.0),
    ] {
        for vertical in ["top", "middle", "bottom"] {
            let value = with(text(area, content, size_pt), "vertical_align", vertical);
            ink_of(value).assert_inside(area);
        }
    }
}

#[test]
fn every_line_is_shown() {
    // At 40 pt only one line fits in 30 mm, so the text must shrink to show all six.
    let area = [10.0, 10.0, 50.0, 30.0];
    let bitmap = draw(text(area, "1\n2\n3\n4\n5\n6", 40.0)).unwrap();
    assert_eq!(line_count(&bitmap), 6);
    ink(&bitmap).unwrap().assert_inside(area);
}

#[test]
fn text_that_cannot_fit_is_an_error() {
    for value in [
        text([0.0, 0.0, 10.0, 5.0], &"word ".repeat(500), 20.0),
        text([0.0, 0.0, 5.0, 5.0], &"W".repeat(200), 20.0),
        text([0.0, 0.0, 50.0, 1.0], "a", 20.0),
    ] {
        let message = draw(value).map(|_| ()).unwrap_err();
        assert!(!message.is_empty());
    }
}

#[test]
fn empty_text_and_spaces_draw_nothing() {
    for content in ["", " ", "     ", "\n", "  \n  "] {
        let bitmap = draw(text(WIDE, content, 20.0)).unwrap();
        assert!(ink(&bitmap).is_none(), "{content:?} drew something");
    }
}

#[test]
fn bold_is_heavier_than_regular() {
    let regular = draw(text(WIDE, "Hello سلام", 30.0)).unwrap();
    let bold = draw(with(text(WIDE, "Hello سلام", 30.0), "weight", 700)).unwrap();
    assert!(black_count(&bold) > black_count(&regular));
}

#[test]
fn a_font_that_is_not_available_is_an_error_with_its_name() {
    let value = with(text(WIDE, "Hi", 20.0), "font", "No Such Font");
    let message = draw(value).map(|_| ()).unwrap_err();
    assert!(message.contains("No Such Font"), "{message}");
}

#[test]
fn a_size_that_is_not_above_zero_is_an_error() {
    for size_pt in [0.0, -12.0] {
        assert!(
            draw(text(WIDE, "Hi", size_pt)).is_err(),
            "size_pt {size_pt} was accepted"
        );
    }
}

#[test]
fn marks_above_and_below_stay_inside_the_box() {
    // Alef with madda and damma reaches high, kasra and the tail of ye reach low.
    let area = [20.0, 10.0, 60.0, 20.0];
    let [_, y, _, height] = area;
    for content in ["آُ بِ", "آٌ گُلِ مُحَمَّدٍ ي"] {
        // 20 pt fits as it is, 200 pt must shrink until the line is as high as the box.
        for size_pt in [20.0, 200.0] {
            for vertical in ["top", "middle", "bottom"] {
                let value = with(text(area, content, size_pt), "vertical_align", vertical);
                let drawn = ink_of(value);
                assert!(
                    drawn.top >= mm_to_dots(y) - 1 && drawn.bottom <= mm_to_dots(y + height) + 1,
                    "{content} {size_pt} pt {vertical}: {drawn:?}"
                );
            }
        }
    }
}

#[test]
fn a_box_thinner_than_one_dot_is_an_error() {
    // 0.01 mm is above 0, so the label file is accepted, but it is 0 dots.
    for area in [[0.0, 0.0, 50.0, 0.01], [0.0, 0.0, 0.01, 10.0]] {
        assert!(draw(text(area, "a", 10.0)).is_err(), "{area:?}");
    }
}

#[test]
fn text_at_the_label_edge_keeps_all_its_dots() {
    // These glyphs reach sideways, so at the edge of the label they were cut off.
    for content in ["آ", "j", "آب"] {
        for align in ["left", "right"] {
            // The same box in the middle, at the left edge and at the right edge.
            let dots = |x| {
                let value = text([x, 5.0, 50.0, 40.0], content, 60.0);
                black_count(&draw(with(value, "align", align)).unwrap())
            };
            let middle = dots(25.0);
            assert_eq!(dots(0.0), middle, "{content} {align}: cut at the left edge");
            assert_eq!(
                dots(50.0),
                middle,
                "{content} {align}: cut at the right edge"
            );
        }
    }
}

/// The columns that have a black dot.
fn used_columns(bitmap: &Bitmap) -> Vec<usize> {
    (0..bitmap.width)
        .filter(|&x| (0..bitmap.height).any(|y| bitmap.is_black(x, y)))
        .collect()
}

#[test]
fn spaced_groups_of_persian_digits_keep_their_order() {
    // A card or phone number is read from left to right: "۱ ۸۸۸۸۸۸" starts with the short group.
    let used = used_columns(&draw(text(WIDE, "۱ ۸۸۸۸۸۸", 30.0)).unwrap());
    // The space between the groups is the widest gap between used columns.
    let gap = used.windows(2).max_by_key(|p| p[1] - p[0]).unwrap();
    let (left, right) = (gap[0] - used[0], used[used.len() - 1] - gap[1]);
    assert!(
        left < right,
        "the groups are swapped: {left} dots, then {right}"
    );
}

#[test]
fn a_persian_number_is_only_moved_to_the_right() {
    for content in ["۰۹۱۲ ۱۲۳ ۴۵۶۷", "-۵۰۰۰", "+۹۸ ۹۱۲"] {
        let without = draw(text(WIDE, content, 30.0)).unwrap();
        let right = draw(with(text(WIDE, content, 30.0), "align", "right")).unwrap();
        let same = (0..without.height)
            .all(|y| (0..without.width).all(|x| without.is_black(x, y) == right.is_black(x, y)));
        assert!(same, "{content} does not look as with align right");
    }
}

#[test]
fn the_minus_sign_of_a_persian_number_stays_on_the_left() {
    let bitmap = draw(text(WIDE, "-۵۰۰۰", 30.0)).unwrap();
    let all = ink(&bitmap).unwrap();
    // The first shape from the left must be the dash: much lower than the digits.
    let used = used_columns(&bitmap);
    let first_end = used.windows(2).find(|p| p[1] > p[0] + 1).unwrap()[0];
    let rows: Vec<usize> = (0..bitmap.height)
        .filter(|&y| (used[0]..=first_end).any(|x| bitmap.is_black(x, y)))
        .collect();
    let dash_height = (rows[rows.len() - 1] - rows[0] + 1) as i32;
    let number_height = all.bottom - all.top + 1;
    assert!(
        dash_height * 4 < number_height,
        "the left shape is {dash_height} dots high, the number {number_height}"
    );
}

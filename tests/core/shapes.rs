//! Rectangle, ellipse and line.

use wlabels::bitmap::{Bitmap, mm_to_dots};

use crate::helpers::*;

/// 472 x 236 dots.
const BOX: Box4 = [10.0, 10.0, 40.0, 20.0];

fn drawn(object: serde_json::Value) -> Bitmap {
    draw_alone(object.clone()).unwrap_or_else(|error| panic!("{object}: {error}"))
}

fn filled(value: serde_json::Value) -> serde_json::Value {
    with(value, "filled", true)
}

/// How many black dots follow each other from (x, y) in the step (dx, dy).
fn run(bitmap: &Bitmap, mut x: i32, mut y: i32, dx: i32, dy: i32) -> i32 {
    let mut length = 0;
    while x >= 0 && y >= 0 && bitmap.is_black(x as usize, y as usize) {
        (x, y, length) = (x + dx, y + dy, length + 1);
    }
    length
}

/// The thickness of an outline in the middle of the left, right, top and bottom side.
fn sides(bitmap: &Bitmap) -> [i32; 4] {
    let (width, height) = (bitmap.width as i32, bitmap.height as i32);
    [
        run(bitmap, 0, height / 2, 1, 0),
        run(bitmap, width - 1, height / 2, -1, 0),
        run(bitmap, width / 2, 0, 0, 1),
        run(bitmap, width / 2, height - 1, 0, -1),
    ]
}

#[test]
fn a_filled_rectangle_and_a_line_are_black_all_over() {
    for object in [
        filled(rectangle(BOX, 1.0)),
        line(BOX),
        line([10.0, 10.0, 1.0, 40.0]),
    ] {
        let bitmap = drawn(object.clone());
        assert_eq!(black_share(&bitmap), 1.0, "{object}");
    }
}

#[test]
fn an_outline_is_as_thick_as_line_mm() {
    for line_mm in [0.5, 1.0, 3.0] {
        for bitmap in [drawn(rectangle(BOX, line_mm)), drawn(ellipse(BOX, line_mm))] {
            let wanted = mm_to_dots(line_mm);
            for side in sides(&bitmap) {
                assert!(
                    (side - wanted).abs() <= 1,
                    "{line_mm} mm: {side} dots, wanted {wanted}"
                );
            }
            let (x, y) = (bitmap.width / 2, bitmap.height / 2);
            assert!(!bitmap.is_black(x, y), "the middle is not white");
        }
    }
}

#[test]
fn lines_are_at_least_one_dot_thick() {
    for bitmap in [drawn(rectangle(BOX, 0.001)), drawn(ellipse(BOX, 0.001))] {
        assert_eq!(sides(&bitmap), [1; 4]);
    }
    // 0.04 mm is less than half a dot: it must not vanish.
    for area in [[10.0, 10.0, 30.0, 0.04], [10.0, 10.0, 0.04, 30.0]] {
        let bitmap = draw(line(area)).unwrap();
        assert!(ink(&bitmap).is_some(), "the line {area:?} is invisible");
    }
}

#[test]
fn a_line_thicker_than_the_shape_fills_it() {
    for (thick, full) in [
        (rectangle(BOX, 1000.0), filled(rectangle(BOX, 1.0))),
        (rectangle(BOX, 1e30), filled(rectangle(BOX, 1.0))),
        (ellipse(BOX, 1000.0), filled(ellipse(BOX, 1.0))),
        (ellipse(BOX, 1e30), filled(ellipse(BOX, 1.0))),
    ] {
        assert_same(&drawn(thick), &dots(&drawn(full)), "thick line");
    }
}

#[test]
fn corners_are_rounded_and_stop_at_half_the_shorter_side() {
    for base in [rectangle(BOX, 1.0), filled(rectangle(BOX, 1.0))] {
        let sharp = drawn(base.clone());
        let round = drawn(with(base.clone(), "corner_mm", 5.0));
        let (right, bottom) = (round.width - 1, round.height - 1);
        for (x, y) in [(0, 0), (right, 0), (0, bottom), (right, bottom)] {
            assert!(sharp.is_black(x, y), "a sharp corner is white");
            assert!(!round.is_black(x, y), "a round corner is black");
        }
        assert_eq!(sides(&round), sides(&sharp));
        // The box is 20 mm high, so 10 mm is the largest radius.
        let most = drawn(with(base.clone(), "corner_mm", 10.0));
        for radius in [15.0, 1e30] {
            let more = drawn(with(base.clone(), "corner_mm", radius));
            assert_same(&more, &dots(&most), &format!("corner {radius}"));
        }
    }
}

#[test]
fn an_ellipse_fills_pi_quarters_of_its_box_and_is_symmetric() {
    let bitmap = drawn(filled(ellipse(BOX, 1.0)));
    let share = black_share(&bitmap);
    let wanted = std::f32::consts::FRAC_PI_4;
    assert!((share - wanted).abs() < 0.005, "{share}");
    assert!(!bitmap.is_black(0, 0));

    let rows = dots(&bitmap);
    let mirrored: Vec<Vec<bool>> = rows
        .iter()
        .rev()
        .map(|row| row.iter().rev().copied().collect())
        .collect();
    assert_same(&bitmap, &mirrored, "ellipse turned by 180");
}

#[test]
fn very_big_and_one_dot_small_shapes_are_drawn() {
    let whole = [0.0, 0.0, 108.0, 300.0];
    for area in [whole, [1.0, 1.0, 0.1, 0.1]] {
        for object in [rectangle(area, 1.0), ellipse(area, 1.0), line(area)] {
            assert!(ink(&drawn(object.clone())).is_some(), "{object}");
        }
    }
}

#[test]
fn a_halved_bitmap_is_as_grey_as_its_dots() {
    // 5 x 3 dots: `#` is black.
    let mut bitmap = Bitmap::new(5, 3);
    for (y, row) in ["##..#", "#....", "..#.#"].iter().enumerate() {
        for x in row.match_indices('#').map(|(x, _)| x) {
            bitmap.fill_black(x as i32, y as i32, 1, 1);
        }
    }
    let greys =
        |bitmap: &Bitmap| -> Vec<u8> { window_picture(bitmap).pixels().map(|p| p.0[3]).collect() };
    let half = bitmap.halved();
    assert_eq!((half.width, half.height), (3, 2));
    assert_eq!(greys(&half), [191, 0, 127, 0, 127, 255]);
    let quarter = half.halved();
    assert_eq!((quarter.width, quarter.height), (2, 1));

    // A thin line stays black, however small the picture gets.
    let mut line = draw_alone(line([0.0, 0.0, 80.0, 0.05])).unwrap();
    for _ in 0..12 {
        line = line.halved();
        assert_eq!(line.height, 1);
        assert!(greys(&line).iter().all(|&grey| grey == 255));
    }
    assert_eq!(line.width, 1);
}

/// What goes on paper, as it was before the edges got smooth on the screen:
/// a dot is black when its centre lies in the shape and not in the hole.
/// `inside(x, y, inset)` is about the shape made smaller by `inset` dots.
fn on_paper(
    [width, height]: [f32; 2],
    line: Option<f32>,
    inside: impl Fn(f32, f32, f32) -> bool,
) -> Vec<Vec<bool>> {
    let hole = line.map(|line| mm_to_dots(line).max(1) as f32);
    let black = |column: i32, row: i32| {
        let (x, y) = (column as f32 + 0.5, row as f32 + 0.5);
        inside(x, y, 0.0) && !hole.is_some_and(|inset| inside(x, y, inset))
    };
    (0..height as i32)
        .map(|row| (0..width as i32).map(|column| black(column, row)).collect())
        .collect()
}

#[test]
fn on_paper_a_dot_is_black_exactly_when_its_centre_lies_in_the_shape() {
    for size in [
        [40.0, 20.0],
        [17.3, 9.9],
        [5.0, 31.7],
        [0.4, 12.0],
        [3.0, 3.0],
    ] {
        let area = [1.0, 1.0, size[0], size[1]];
        let dots = size.map(|mm| mm_to_dots(mm) as f32);
        let [width, height] = dots;
        for line in [None, Some(0.04), Some(0.5), Some(2.7)] {
            let outlined = |object: serde_json::Value| match line {
                None => filled(object),
                Some(_) => object,
            };
            let what = format!("{size:?} mm, line {line:?}");

            for corner in [0.0, 0.3, 1.5, 4.1, 100.0] {
                let object = with(rectangle(area, line.unwrap_or(1.0)), "corner_mm", corner);
                let radius = (mm_to_dots(corner) as f32).min(width.min(height) / 2.0);
                let expected = on_paper(dots, line, |x, y, inset| {
                    let radius = (radius - inset).max(0.0);
                    let edge = inset + radius;
                    let beside = (edge - x).max(x - (width - edge)).max(0.0);
                    let above = (edge - y).max(y - (height - edge)).max(0.0);
                    beside * beside + above * above <= radius * radius
                });
                let what = format!("rectangle {what}, corner {corner}");
                assert_same(&drawn(outlined(object)), &expected, &what);
            }

            let object = outlined(ellipse(area, line.unwrap_or(1.0)));
            let expected = on_paper(dots, line, |x, y, inset| {
                let (radius_x, radius_y) = (width / 2.0 - inset, height / 2.0 - inset);
                let across = (x - width / 2.0) / radius_x;
                let down = (y - height / 2.0) / radius_y;
                radius_x > 0.0 && radius_y > 0.0 && across * across + down * down <= 1.0
            });
            assert_same(&drawn(object), &expected, &format!("ellipse {what}"));
        }
    }
}

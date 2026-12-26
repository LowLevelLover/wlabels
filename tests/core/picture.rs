//! Image objects. The test pictures are made here.

use std::io::Cursor;

use image::{DynamicImage, GrayImage, ImageFormat, Luma, Rgba, RgbaImage};
use wlabels::bitmap::{Bitmap, mm_to_dots};
use wlabels::image::read_picture;

use crate::helpers::*;

const WIDE: Box4 = [10.0, 10.0, 40.0, 20.0];

fn file_of(picture: DynamicImage, format: ImageFormat) -> Vec<u8> {
    let mut file = Cursor::new(Vec::new());
    picture.write_to(&mut file, format).unwrap();
    file.into_inner()
}

/// A grey picture: `shade` says how light each pixel is.
fn grey(width: u32, height: u32, shade: impl Fn(u32, u32) -> u8) -> DynamicImage {
    GrayImage::from_fn(width, height, |x, y| Luma([shade(x, y)])).into()
}

fn png_of(width: u32, height: u32, shade: impl Fn(u32, u32) -> u8) -> Vec<u8> {
    file_of(grey(width, height, shade), ImageFormat::Png)
}

/// A black letter L on white: it looks different in every direction.
pub fn l_shape(width: u32, height: u32) -> Vec<u8> {
    png_of(width, height, |x, y| {
        if x < width / 4 || y > height * 3 / 4 {
            0
        } else {
            255
        }
    })
}

fn drawn(area: Box4, file: &[u8]) -> Bitmap {
    draw_alone(image(area, file)).unwrap()
}

/// The box as (left half black share, right half black share).
fn halves(bitmap: &Bitmap) -> (f32, f32) {
    let share = |from: usize, to: usize| {
        let rows = dots(bitmap);
        let black = rows.iter().flat_map(|row| &row[from..to]).filter(|&&b| b);
        black.count() as f32 / ((to - from) * bitmap.height) as f32
    };
    let middle = bitmap.width / 2;
    (share(0, middle), share(middle, bitmap.width))
}

#[test]
fn png_and_jpeg_are_drawn() {
    for format in [ImageFormat::Png, ImageFormat::Jpeg] {
        let left_black = grey(80, 40, |x, _| if x < 40 { 0 } else { 255 });
        let bitmap = drawn(WIDE, &file_of(left_black, format));
        assert_eq!(
            (bitmap.width as i32, bitmap.height as i32),
            (mm_to_dots(40.0), mm_to_dots(20.0))
        );
        let (left, right) = halves(&bitmap);
        assert!(left > 0.99 && right < 0.01, "{format:?}: {left} {right}");
    }
}

#[test]
fn a_picture_is_as_big_as_fits_centred_and_not_distorted() {
    // A square, a tall and a flat picture in a box twice as wide as high.
    for (width, height) in [(4, 4), (900, 900), (10, 40), (80, 10), (1, 1)] {
        let bitmap = drawn(WIDE, &png_of(width, height, |_, _| 0));
        let found = ink(&bitmap).unwrap();
        let scale = f64::min(
            bitmap.width as f64 / f64::from(width),
            bitmap.height as f64 / f64::from(height),
        );
        let (w, h) = (f64::from(width) * scale, f64::from(height) * scale);
        let seen = (found.width(), found.bottom - found.top + 1);
        assert!(
            (f64::from(seen.0) - w).abs() <= 1.0 && (f64::from(seen.1) - h).abs() <= 1.0,
            "{width}x{height}: {seen:?}, wanted {w:.0}x{h:.0}"
        );
        let (left, right) = (found.left, bitmap.width as i32 - 1 - found.right);
        let (up, down) = (found.top, bitmap.height as i32 - 1 - found.bottom);
        assert!(
            (left - right).abs() <= 1 && (up - down).abs() <= 1,
            "{width}x{height} is not centred: {found:?}"
        );
    }
}

#[test]
fn transparent_parts_are_white() {
    let of_alpha = |alpha: u8| {
        let picture = RgbaImage::from_pixel(40, 20, Rgba([0, 0, 0, alpha]));
        black_share(&drawn(WIDE, &file_of(picture.into(), ImageFormat::Png)))
    };
    assert_eq!(of_alpha(0), 0.0, "transparent");
    assert_eq!(of_alpha(60), 0.0, "almost transparent black is light grey");
    assert_eq!(of_alpha(255), 1.0, "solid");
    assert_eq!(of_alpha(200), 1.0, "almost solid black is dark grey");
}

#[test]
fn sharp_makes_darker_than_half_black_and_dots_keep_the_shade() {
    for (shade, sharp) in [(0, 1.0), (100, 1.0), (160, 0.0), (255, 0.0)] {
        let file = png_of(40, 20, |_, _| shade);
        assert_eq!(black_share(&drawn(WIDE, &file)), sharp, "sharp {shade}");
        let object = with(image(WIDE, &file), "style", "sharp");
        assert_eq!(black_share(&draw_alone(object).unwrap()), sharp);
    }
    for (shade, wanted) in [(0, 1.0), (64, 0.75), (128, 0.5), (192, 0.25), (255, 0.0)] {
        for size in ["small", "medium", "large"] {
            let object = dotted(WIDE, &png_of(40, 20, |_, _| shade));
            let share = black_share(&draw_alone(with(object, "dot_size", size)).unwrap());
            assert!(
                (share - wanted).abs() < 0.02,
                "{size} dots {shade}: {share} black"
            );
        }
    }
}

fn dotted(area: Box4, file: &[u8]) -> serde_json::Value {
    with(image(area, file), "style", "dots")
}

#[test]
fn lightness_makes_every_style_lighter_or_darker() {
    let slope = png_of(400, 200, |x, _| (x * 255 / 399) as u8);
    for style in ["sharp", "smooth", "dots"] {
        let share = |lightness: i32| {
            let object = with(image(WIDE, &slope), "style", style);
            black_share(&draw_alone(with(object, "lightness", lightness)).unwrap())
        };
        let shares = [-100, -50, 0, 50, 100].map(share);
        assert!((shares[2] - 0.5).abs() < 0.01, "{style}: {shares:?}");
        for pair in shares.windows(2) {
            assert!(pair[0] > pair[1] + 0.05, "{style}: {shares:?}");
        }
        // Full black and white stay as they are.
        for lightness in [-100, 100] {
            for (shade, wanted) in [(0, 1.0), (255, 0.0)] {
                let file = png_of(40, 20, |_, _| shade);
                let object = with(image(WIDE, &file), "style", style);
                let bitmap = draw_alone(with(object, "lightness", lightness)).unwrap();
                assert_eq!(black_share(&bitmap), wanted, "{style} {lightness} {shade}");
            }
        }
    }
}

#[test]
fn dots_leave_edges_and_paper_clean() {
    let area = [10.0, 10.0, 20.0, 20.0];
    // Drawn at 236 dots: from a bigger, an equal and a smaller picture.
    // The edge is about 670 dots long, and four dots wide in the smaller one.
    for (size, most_wrong) in [(1000, 170), (236, 170), (60, 300)] {
        for dot_size in ["small", "medium", "large"] {
            let object = with(dotted(area, &disc(size)), "dot_size", dot_size);
            let bitmap = draw_alone(object).unwrap();
            let side = bitmap.width as f32;
            for (y, row) in dots(&bitmap).iter().enumerate() {
                for (x, &black) in row.iter().enumerate() {
                    let (x, y) = (x as f32 + 0.5 - side / 2.0, y as f32 + 0.5 - side / 2.0);
                    let inside = side * 0.45 - x.hypot(y);
                    assert!(
                        black == (inside > 0.0) || inside.abs() < 1.5,
                        "{size} {dot_size}: a wrong dot {inside} dots inside the edge"
                    );
                }
            }
            let wrong = wrong_dots(&bitmap, |x, y| (x - 0.5).hypot(y - 0.5) < 0.45);
            assert!(wrong < most_wrong, "{size} {dot_size}: {wrong} dots");
        }
    }
    // A white that is not quite white, as in a JPEG file or a scan.
    let paper = png_of(400, 200, |x, y| 251 + ((x * 7 + y * 13) % 5) as u8);
    let bitmap = draw_alone(dotted(WIDE, &paper)).unwrap();
    assert_eq!(black_share(&bitmap), 0.0);
}

#[test]
fn detail_makes_lines_out_of_thin_grey_lines() {
    // One pixel is one dot. Every fifth row is a thin grey line.
    let (width, height) = (mm_to_dots(40.0) as u32, mm_to_dots(20.0) as u32);
    let lines = png_of(width, height, |_, y| if y % 5 == 0 { 140 } else { 255 });
    // How much of the lines is black, and how much of the paper between them.
    let shares = |detail: i32| {
        let bitmap = draw_alone(with(dotted(WIDE, &lines), "detail", detail)).unwrap();
        let share = |on_line: bool| {
            let rows = dots(&bitmap).into_iter().enumerate();
            let some = rows.filter(|(y, _)| (y % 5 == 0) == on_line);
            let all: Vec<bool> = some.flat_map(|(_, row)| row).collect();
            all.iter().filter(|&&black| black).count() as f32 / all.len() as f32
        };
        (share(true), share(false))
    };
    let (usual, between) = shares(50);
    assert!(usual > 0.95 && between == 0.0, "{usual} {between}");
    let (none, _) = shares(0);
    assert!(none < 0.6, "{none}");
}

#[test]
fn bigger_dots_have_fewer_edges() {
    let file = png_of(40, 20, |_, _| 150);
    let changes = ["small", "medium", "large"].map(|size| {
        let bitmap = draw_alone(with(dotted(WIDE, &file), "dot_size", size)).unwrap();
        let rows = dots(&bitmap);
        let changes = |row: &Vec<bool>| row.windows(2).filter(|pair| pair[0] != pair[1]).count();
        rows.iter().map(changes).sum::<usize>()
    });
    assert!(changes[1] * 10 < changes[0] * 9, "{changes:?}");
    assert!(changes[2] * 10 < changes[1] * 9, "{changes:?}");
}

/// A black disc on white, with soft edges as a drawing program makes them.
fn disc(size: u32) -> Vec<u8> {
    let radius = size as f32 / 2.0;
    png_of(size, size, |x, y| {
        let from_centre = (x as f32 + 0.5 - radius).hypot(y as f32 + 0.5 - radius);
        ((from_centre - radius * 0.9 + 0.5).clamp(0.0, 1.0) * 255.0) as u8
    })
}

/// How much of each dot is covered on the screen, row after row.
fn coverage(bitmap: &Bitmap) -> Vec<u8> {
    window_picture(bitmap)
        .pixels()
        .map(|dot| dot.0[3])
        .collect()
}

#[test]
fn a_sharp_picture_has_smooth_edges_on_the_screen_only() {
    // Drawn at 236 dots: from a bigger, an equal and a smaller picture.
    for size in [1000, 236, 60] {
        let bitmap = drawn([10.0, 10.0, 20.0, 20.0], &disc(size));
        let covered = coverage(&bitmap);
        // The edge is about 670 dots long. Only the dots on it are grey.
        let greys = covered.iter().filter(|&&c| c > 0 && c < 255).count();
        assert!((400..1400).contains(&greys), "{size}: {greys} grey dots");
        let kinds: std::collections::BTreeSet<_> = covered.iter().collect();
        assert!(kinds.len() > 50, "{size}: only {} shades", kinds.len());
        // The greys are as much black as the disc really covers.
        let shown = covered.iter().map(|&c| f64::from(c) / 255.0).sum::<f64>();
        let real = std::f64::consts::PI * (118.0f64 * 0.9).powi(2);
        assert!((shown / real - 1.0).abs() < 0.01, "{size}: {shown} {real}");
    }
}

#[test]
fn the_smooth_edges_do_not_change_what_is_printed() {
    // As big as its box in dots, so that no dot is mixed from several pixels.
    let (width, height) = (mm_to_dots(40.0) as u32, mm_to_dots(20.0) as u32);
    let shade = |x: u32, y: u32| ((x * x / 7 + y * 13 + x * y / 5) % 256) as u8;
    let bitmap = drawn(WIDE, &png_of(width, height, shade));
    let printed: Vec<Vec<bool>> = (0..height)
        .map(|y| (0..width).map(|x| shade(x, y) < 128).collect())
        .collect();
    assert_same(&bitmap, &printed, "darker than half");
}

#[test]
fn an_even_grey_and_small_dots_look_as_they_are_printed() {
    let slope = png_of(400, 200, |x, _| (x * 255 / 399) as u8);
    let dotted = with(image(WIDE, &slope), "style", "dots");
    let mut pictures = vec![draw_alone(dotted).unwrap()];
    pictures.extend([1, 100, 127, 128, 160, 254].map(|s| drawn(WIDE, &png_of(40, 20, |_, _| s))));
    for (i, bitmap) in pictures.iter().enumerate() {
        assert!(coverage(bitmap).iter().all(|c| [0, 255].contains(c)), "{i}");
    }
}

fn smooth(area: Box4, file: &[u8]) -> Bitmap {
    draw_alone(with(image(area, file), "style", "smooth")).unwrap()
}

/// How many dots are not as `wanted`, which gets the centre of each dot as a
/// part of the width and of the height.
fn wrong_dots(bitmap: &Bitmap, wanted: impl Fn(f32, f32) -> bool) -> usize {
    let (width, height) = (bitmap.width as f32, bitmap.height as f32);
    dots(bitmap)
        .iter()
        .enumerate()
        .flat_map(|(y, row)| row.iter().enumerate().map(move |(x, &black)| (x, y, black)))
        .filter(|&(x, y, black)| {
            black != wanted((x as f32 + 0.5) / width, (y as f32 + 0.5) / height)
        })
        .count()
}

/// Whether a point of a picture is black, as parts of its width and height.
type Shape = fn(f32, f32) -> bool;

const SHAPES: [(&str, Shape); 4] = [
    ("disc", |x, y| (x - 0.5).hypot(y - 0.5) < 0.4),
    ("ring", |x, y| {
        (0.36..0.4).contains(&(x - 0.5).hypot(y - 0.5))
    }),
    ("flat slope", |x, y| y > 0.45 + x / 13.0),
    ("steep slope", |x, y| x > 0.3 + y / 3.17),
];

/// The shape as a picture of `size` x `size` pixels without soft edges.
fn hard(size: u32, shape: Shape) -> Vec<u8> {
    let part = |pixel: u32| (pixel as f32 + 0.5) / size as f32;
    png_of(
        size,
        size,
        |x, y| if shape(part(x), part(y)) { 0 } else { 255 },
    )
}

#[test]
fn smooth_takes_the_stair_steps_out_of_the_print() {
    let area = [10.0, 10.0, 40.0, 40.0];
    for (name, shape) in SHAPES {
        for size in [60, 100, 200] {
            let file = hard(size, shape);
            let sharp = wrong_dots(&drawn(area, &file), shape);
            let smooth = wrong_dots(&smooth(area, &file), shape);
            assert!(smooth * 2 < sharp, "{name} {size}: {sharp} -> {smooth}");
        }
    }
}

#[test]
fn smooth_sees_the_steps_of_a_picture_that_was_made_bigger() {
    let area = [10.0, 10.0, 40.0, 40.0];
    for (name, shape) in SHAPES {
        let part = |pixel: u32, size: u32| (pixel as f32 + 0.5) / size as f32;
        let bigger = |times: u32| {
            png_of(100 * times, 100 * times, |x, y| {
                let black = shape(part(x / times, 100), part(y / times, 100));
                if black { 0 } else { 255 }
            })
        };
        let small = smooth(area, &bigger(1));
        for times in [2, 5, 9] {
            let big = smooth(area, &bigger(times));
            let differ = dots(&small)
                .concat()
                .iter()
                .zip(dots(&big).concat())
                .filter(|&(&a, b)| a != b)
                .count();
            // The edges are 500 to 2300 dots long, and a pixel is 4.7 dots big.
            assert!(differ < 250, "{name} x{times}: {differ} dots differ");
        }
    }
}

#[test]
fn smooth_keeps_thin_lines_small_dots_and_straight_edges() {
    // 40 x 20 pixels, each 11.8 dots big.
    let picture =
        |black: fn(u32, u32) -> bool| png_of(40, 20, move |x, y| if black(x, y) { 0 } else { 255 });
    let pixel = f32::powi(300.0 / 25.4, 2);
    for (name, black, pixels) in [
        (
            "a dot of one pixel",
            (|x, y| (x, y) == (7, 9)) as fn(u32, u32) -> bool,
            1.0,
        ),
        ("a dot of four", |x, y| x / 2 == 5 && y / 2 == 5, 4.0),
        ("a flat line", |x, y| y == 8 && (5..35).contains(&x), 30.0),
        (
            "a slope one pixel thin",
            |x, y| y == 5 + x / 8 && (4..36).contains(&x),
            32.0,
        ),
    ] {
        let bitmap = smooth(WIDE, &picture(black));
        let area = black_share(&bitmap) * (bitmap.width * bitmap.height) as f32 / pixel;
        assert!((area / pixels - 1.0).abs() < 0.2, "{name}: {area} pixels");
    }
    // The slope has no gap.
    let slope = smooth(WIDE, &picture(|_, y| y == 0));
    assert!(
        dots(&slope)[4].iter().all(|&black| black),
        "a line at the edge"
    );
    let slope = dots(&smooth(WIDE, &picture(|x, y| y == 5 + x / 8)));
    for x in 0..slope[0].len() {
        assert!(slope.iter().any(|row| row[x]), "a gap in column {x}");
    }

    // A box has the same straight sides, and only its corners are a bit round.
    let boxed = smooth(
        WIDE,
        &picture(|x, y| (5..35).contains(&x) && (4..16).contains(&y)),
    );
    let in_box = |x: f32, y: f32| (0.125..0.875).contains(&x) && (0.2..0.8).contains(&y);
    let sides = |x: f32, y: f32| (0.3..0.7).contains(&x) || (0.45..0.55).contains(&y);
    let (width, height) = (boxed.width as f32, boxed.height as f32);
    for (y, row) in dots(&boxed).iter().enumerate() {
        for (x, &black) in row.iter().enumerate() {
            let (across, down) = ((x as f32 + 0.5) / width, (y as f32 + 0.5) / height);
            assert!(
                black == in_box(across, down) || !sides(across, down),
                "dot {x}, {y} of a side"
            );
        }
    }
    // Its edge is 990 dots long.
    let differ = wrong_dots(&boxed, in_box);
    assert!(differ < 495, "{differ} dots of a box");

    // So that a picture without a border still fills its box.
    assert_eq!(black_share(&smooth(WIDE, &picture(|_, _| true))), 1.0);
    assert_eq!(black_share(&smooth(WIDE, &picture(|_, _| false))), 0.0);
}

#[test]
fn smooth_makes_no_dents() {
    // The flat top of an ellipse: each step is as long as the text says.
    for steps in [
        [14, 42, 58, 70],
        [20, 44, 60, 72],
        [6, 30, 50, 66],
        [30, 40, 60, 78],
    ] {
        let file = png_of(80, 40, |x, y| {
            let half = steps.get((y as usize).saturating_sub(4)).unwrap_or(&80) / 2;
            if y >= 4 && (40 - half..40 + half).contains(&x) {
                0
            } else {
                255
            }
        });
        // How far down the first black dot of each column is.
        let rows = dots(&smooth([0.0, 0.0, 80.0, 40.0], &file));
        let tops: Vec<usize> = (0..rows[0].len())
            // The picture may be a dot narrower than its box.
            .filter_map(|x| rows.iter().position(|row| row[x]))
            .collect();
        // From both ends the edge goes up to the middle. A single dot back down
        // comes from rounding to whole dots.
        let half = tops.len() / 2;
        let from_the_left: Vec<usize> = tops[..half].to_vec();
        let from_the_right: Vec<usize> = tops[half..].iter().rev().copied().collect();
        for side in [from_the_left, from_the_right] {
            let mut highest = usize::MAX;
            for &top in &side {
                highest = highest.min(top);
                assert!(top <= highest + 1, "a dent in {steps:?}: {side:?}");
            }
        }
    }
}

#[test]
fn smooth_adds_nothing_that_is_not_in_the_picture() {
    let noise = |x: u32, y: u32| {
        let mixed = (x * 73 + y * 7919).wrapping_mul(2_654_435_761);
        ((mixed ^ (mixed >> 15)).wrapping_mul(2_246_822_519) >> 24) as i32
    };
    let area = [10.0, 10.0, 20.0, 20.0];
    // Full of tiny shapes, as a drawing with thin lines is. The less contrast,
    // the more of them are only just black or white.
    for contrast in [1, 4, 30] {
        for middle in [90, 128, 160] {
            for size in [60, 118, 236] {
                let shade = |x, y| (middle + (noise(x, y) - 128) / contrast).clamp(0, 255) as u8;
                let bitmap = smooth(area, &png_of(size, size, shade));
                let near = |pixel: u32| pixel.saturating_sub(1)..(pixel + 2).min(size);
                for (y, row) in dots(&bitmap).iter().enumerate() {
                    for (x, &black) in row.iter().enumerate() {
                        let [x, y] = [x, y].map(|dot| dot as u32 * size / bitmap.width as u32);
                        let is_there = near(y)
                            .flat_map(|y| near(x).map(move |x| (x, y)))
                            .any(|(x, y)| (shade(x, y) < 128) == black);
                        // Around the picture there is white.
                        let at_edge = [x, y].iter().any(|&p| p == 0 || p == size - 1);
                        assert!(
                            is_there || (at_edge && !black),
                            "{contrast} {middle} {size}: pixel {x}, {y}, black: {black}"
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn smooth_draws_every_size_of_picture_and_box() {
    let noise = |x: u32, y: u32| (x.wrapping_mul(7919) ^ y.wrapping_mul(104_729)) as u8;
    for (width, height) in [(1, 1), (2, 1), (3, 3), (1, 5000), (5000, 1), (300, 200)] {
        for area in [WIDE, [0.0, 0.0, 0.05, 30.0], [0.0, 0.0, 30.0, 0.05]] {
            let bitmap = smooth(area, &png_of(width, height, noise));
            assert_eq!(bitmap.width, mm_to_dots(area[2]).max(1) as usize);
            let black = smooth(area, &png_of(width, height, |_, _| 0));
            assert!(ink(&black).is_some(), "{width}x{height} vanished: {area:?}");
        }
    }
}

/// A PNG file of the given kind with all pixels equal to `pixel`.
fn raw_png(color: png::ColorType, depth: png::BitDepth, pixel_bytes: &[u8]) -> Vec<u8> {
    let (width, height) = (16u32, 8u32);
    let bits = color.samples() * depth as usize;
    let row = (width as usize * bits).div_ceil(8);
    let data: Vec<u8> = pixel_bytes
        .iter()
        .copied()
        .cycle()
        .take(row * height as usize)
        .collect();
    let mut file = Vec::new();
    let mut encoder = png::Encoder::new(&mut file, width, height);
    encoder.set_color(color);
    encoder.set_depth(depth);
    if color == png::ColorType::Indexed {
        // Colour 0 is black, colour 1 is white, colour 2 is see-through black.
        encoder.set_palette(vec![0, 0, 0, 255, 255, 255, 0, 0, 0]);
        encoder.set_trns(vec![255, 255, 0]);
    }
    let mut writer = encoder.write_header().unwrap();
    writer.write_image_data(&data).unwrap();
    writer.finish().unwrap();
    file
}

#[test]
fn every_kind_of_png_is_drawn() {
    use png::BitDepth::{Eight, One, Sixteen};
    use png::ColorType::{Grayscale, GrayscaleAlpha, Indexed, Rgb, Rgba};
    for (color, depth, pixel, black) in [
        (Grayscale, One, &[0x00][..], 1.0),
        (Grayscale, One, &[0xFF], 0.0),
        (Grayscale, Sixteen, &[0, 0], 1.0),
        (Grayscale, Sixteen, &[0xFF, 0xFF], 0.0),
        (GrayscaleAlpha, Eight, &[0, 0], 0.0),
        (Rgb, Eight, &[255, 0, 0], 1.0),
        (Rgb, Eight, &[255, 255, 0], 0.0),
        (Rgba, Sixteen, &[0, 0, 0, 0, 0, 0, 0, 0], 0.0),
        (Indexed, Eight, &[0], 1.0),
        (Indexed, Eight, &[1], 0.0),
        (Indexed, Eight, &[2], 0.0),
    ] {
        let file = raw_png(color, depth, pixel);
        let what = format!("{color:?} {depth:?} {pixel:?}");
        assert_eq!(black_share(&drawn(WIDE, &file)), black, "{what}");
    }
}

#[test]
fn dots_in_a_box_one_dot_wide_or_high_do_not_crash() {
    let file = png_of(40, 400, |_, y| (y % 256) as u8);
    for area in [[0.0, 0.0, 0.05, 30.0], [0.0, 0.0, 30.0, 0.05]] {
        for file in [&file, &l_shape(400, 400), &png_of(1, 1, |_, _| 0)] {
            let object = with(image(area, file), "style", "dots");
            draw_alone(object).unwrap_or_else(|error| panic!("{area:?}: {error}"));
        }
    }
}

#[test]
fn very_long_and_thin_pictures_are_still_visible() {
    for (width, height) in [(1, 5000), (5000, 1)] {
        let bitmap = drawn(WIDE, &png_of(width, height, |_, _| 0));
        assert!(ink(&bitmap).is_some(), "{width}x{height} vanished");
    }
}

/// Puts an EXIF block with the given orientation into a JPEG file.
fn with_orientation(jpeg: &[u8], orientation: u8) -> Vec<u8> {
    let mut exif = b"Exif\0\0MM\0*\0\0\0\x08".to_vec();
    exif.extend([0, 1]); // one entry: tag 0x0112, one 16 bit number
    exif.extend([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0]);
    exif.extend([0, 0, 0, 0]);
    let length = (exif.len() + 2) as u16;
    let mut file = jpeg[..2].to_vec();
    file.extend([0xFF, 0xE1]);
    file.extend(length.to_be_bytes());
    file.extend(exif);
    file.extend(&jpeg[2..]);
    file
}

#[test]
fn a_turned_phone_photo_is_turned_the_right_way_up() {
    // Stored: wide, left half black.
    let stored = file_of(
        grey(80, 40, |x, _| if x < 40 { 0 } else { 255 }),
        ImageFormat::Jpeg,
    );
    let tall = [10.0, 5.0, 20.0, 40.0];
    for (orientation, area, black_at) in [
        (1, WIDE, "left"),
        (3, WIDE, "right"),
        (6, tall, "top"),
        (8, tall, "bottom"),
    ] {
        let bitmap = drawn(area, &with_orientation(&stored, orientation));
        let found = ink(&bitmap).unwrap();
        let (middle_x, middle_y) = (bitmap.width as i32 / 2, bitmap.height as i32 / 2);
        let right_place = match black_at {
            "left" => found.right <= middle_x + 1 && found.left <= 1,
            "right" => found.left >= middle_x - 1,
            "top" => found.bottom <= middle_y + 1 && found.width() > middle_x,
            _ => found.top >= middle_y - 1 && found.width() > middle_x,
        };
        assert!(right_place, "orientation {orientation}: {found:?}");
        assert!((black_share(&bitmap) - 0.5).abs() < 0.02, "{orientation}");
    }
}

#[test]
fn reading_a_picture_file_gives_its_data_and_size_the_right_way_up() {
    let jpeg = file_of(grey(80, 40, |_, _| 0), ImageFormat::Jpeg);
    for (file, size) in [
        (jpeg.clone(), (80, 40)),
        (with_orientation(&jpeg, 6), (40, 80)),
        (l_shape(30, 20), (30, 20)),
    ] {
        let picture = read_picture(&file).unwrap();
        assert_eq!((picture.width, picture.height), size);
        let held = draw_alone(with(image(WIDE, &[]), "data", picture.data));
        assert_same(
            &held.unwrap(),
            &dots(&drawn(WIDE, &file)),
            "the data of read_picture",
        );
    }
    for wrong in [&b""[..], b"text", b"GIF89a\x01\0\x01\0\0\0\0;", &jpeg[..20]] {
        assert!(!read_picture(wrong).unwrap_err().is_empty());
    }
}

fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0u32, |mut crc, &byte| {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            crc = (crc >> 1) ^ (0xEDB8_8320 & (crc & 1).wrapping_neg());
        }
        crc
    })
}

/// A tiny PNG file that says it is `width` x `height` pixels.
fn png_that_claims(width: u32, height: u32) -> Vec<u8> {
    let mut file = b"\x89PNG\r\n\x1a\n".to_vec();
    let mut header = width.to_be_bytes().to_vec();
    header.extend(height.to_be_bytes());
    header.extend([8, 6, 0, 0, 0]);
    for (name, data) in [
        (b"IHDR", header),
        (b"IDAT", vec![0x78, 0x9C]),
        (b"IEND", vec![]),
    ] {
        file.extend((data.len() as u32).to_be_bytes());
        let body = [name.as_slice(), &data].concat();
        file.extend(&body);
        file.extend(crc32(&body).to_be_bytes());
    }
    file
}

#[test]
fn damaged_and_unknown_pictures_are_clear_errors() {
    let png = l_shape(40, 40);
    let jpeg = file_of(grey(40, 40, |_, _| 0), ImageFormat::Jpeg);
    let good = image(WIDE, &png);
    let files: Vec<(&str, Vec<u8>)> = vec![
        ("empty", vec![]),
        ("text", b"this is not a picture".to_vec()),
        ("half a png", png[..png.len() / 2].to_vec()),
        ("only a png start", png[..8].to_vec()),
        ("only a jpeg start", jpeg[..20].to_vec()),
        ("gif", b"GIF89a\x01\0\x01\0\0\0\0;".to_vec()),
        ("no pixels", png_that_claims(0, 0)),
        ("far too big", png_that_claims(100_000, 100_000)),
        ("too big for numbers", png_that_claims(u32::MAX, u32::MAX)),
    ];
    let mut wrong: Vec<(&str, serde_json::Value)> = files
        .into_iter()
        .map(|(name, file)| (name, image(WIDE, &file)))
        .collect();
    wrong.push((
        "not base64",
        with(good.clone(), "data", "%%% not base64 %%%"),
    ));
    wrong.push(("persian", with(good.clone(), "data", "سلام")));

    for (name, object) in wrong {
        let message = draw_json(&label_json(100.0, 60.0, &[good.clone(), object]))
            .map(|_| ())
            .expect_err(name);
        assert!(
            message.starts_with("Object 2 (image) ") && message.len() > 25,
            "{name}: {message}"
        );
        assert!(!message.contains("not a picture"), "{name}: {message}");
    }
}

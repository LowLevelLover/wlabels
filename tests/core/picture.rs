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
        let object = with(image(WIDE, &png_of(40, 20, |_, _| shade)), "style", "dots");
        let share = black_share(&draw_alone(object).unwrap());
        assert!((share - wanted).abs() < 0.02, "dots {shade}: {share} black");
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

//! Picture objects: reading PNG and JPEG files and drawing them.

use std::fmt::Display;
use std::io::Cursor;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use image::imageops::{self, FilterType};
use image::{DynamicImage, GrayImage, ImageDecoder, ImageFormat, ImageReader, Limits, Luma};
use serde::Serialize;

use crate::bitmap::{Bitmap, covered};
use crate::dots::dots;
use crate::label::{Image, ImageStyle};
use crate::smooth::smooth;

/// A picture file, ready to be put into an image object.
#[derive(Debug, Serialize)]
pub struct Picture {
    /// The file as base64, as the label file holds it.
    pub data: String,
    /// The size in pixels, after turning it the right way up.
    pub width: u32,
    pub height: u32,
}

/// Checks the bytes of a PNG or JPEG file.
pub fn read_picture(file: &[u8]) -> Result<Picture, String> {
    let picture = open(file)?;
    Ok(Picture {
        data: STANDARD.encode(file),
        width: picture.width(),
        height: picture.height(),
    })
}

/// Darker than this is black.
const HALF: u8 = 128;

/// Draws the picture as big as fits in the bitmap without distortion, centred.
pub fn draw_image(bitmap: &mut Bitmap, image: &Image) -> Result<(), String> {
    if image.data.is_empty() {
        return Err("has no picture.".to_string());
    }
    let file = STANDARD.decode(&image.data).map_err(damaged)?;
    let grey = grey_on_white(open(&file)?);
    // Keeps the shape of the picture: it becomes as big as fits in the box.
    let bigger = f64::min(
        bitmap.width as f64 / f64::from(grey.width()),
        bitmap.height as f64 / f64::from(grey.height()),
    );
    let side = |pixels: u32| ((f64::from(pixels) * bigger).round() as u32).max(1);
    let (width, height) = (side(grey.width()), side(grey.height()));
    let left = (bitmap.width as i32 - width as i32) / 2;
    let top = (bitmap.height as i32 - height as i32) / 2;

    match image.style {
        ImageStyle::Sharp => {
            let mut small = imageops::resize(&grey, width, height, FilterType::Triangle);
            lighten(&mut small, image);
            for (x, y, &Luma([grey])) in small.enumerate_pixels() {
                let share = covered(distance_inside(&small, x, y));
                bitmap.cover(left + x as i32, top + y as i32, share, grey < HALF);
            }
        }
        ImageStyle::Smooth => {
            let coverage = smooth(grey, width, height, |picture| lighten(picture, image));
            for (y, row) in coverage.chunks(width as usize).enumerate() {
                for (x, &coverage) in row.iter().enumerate() {
                    bitmap.darken(left + x as i32, top + y as i32, coverage);
                }
            }
        }
        // The small dots are what is printed, so they have no soft edges.
        ImageStyle::Dots => {
            let small = imageops::resize(&grey, width, height, FilterType::CatmullRom);
            let black = dots(&small, bigger as f32, image);
            for (y, row) in black.chunks(width as usize).enumerate() {
                for (x, &black) in row.iter().enumerate() {
                    if black {
                        bitmap.fill_black(left + x as i32, top + y as i32, 1, 1);
                    }
                }
            }
        }
    }
    Ok(())
}

/// Makes the greys lighter or darker by the `lightness` of the image.
fn lighten(picture: &mut GrayImage, image: &Image) {
    let greys: [u8; 256] = std::array::from_fn(|grey| {
        let blackness = image.lighten(1.0 - grey as f32 / 255.0);
        (255.0 * (1.0 - blackness)).round() as u8
    });
    for Luma([grey]) in picture.pixels_mut() {
        *grey = greys[usize::from(*grey)];
    }
}

/// About how many dots the centre of a dot lies inside the black part of the
/// picture; below 0 it is outside. It is how far its grey is from the middle,
/// divided by how steeply the grey changes here. So only edges become soft: an
/// even grey is far from every edge, and is all black or all white.
fn distance_inside(picture: &GrayImage, x: u32, y: u32) -> f32 {
    // Beside the border, the dot itself is its own neighbour.
    let grey = |x: u32, y: u32| {
        let (x, y) = (x.min(picture.width() - 1), y.min(picture.height() - 1));
        f32::from(picture.get_pixel(x, y).0[0])
    };
    let here = grey(x, y);
    // The steeper side is the one with the edge. Both sides together would make
    // a sharp edge look half as steep as it is.
    let steeper = |a: f32, b: f32| (a - here).abs().max((b - here).abs());
    let across = steeper(grey(x.saturating_sub(1), y), grey(x + 1, y));
    let along = steeper(grey(x, y.saturating_sub(1)), grey(x, y + 1));
    // Half a shade off, so this is never 0 / 0 and the sign fits `HALF`.
    (f32::from(HALF) - 0.5 - here) / across.hypot(along)
}

/// Reads a PNG or JPEG file and turns a phone photo the right way up.
fn open(file: &[u8]) -> Result<DynamicImage, String> {
    let reader = ImageReader::new(Cursor::new(file))
        .with_guessed_format()
        .map_err(damaged)?;
    if !matches!(reader.format(), Some(ImageFormat::Png | ImageFormat::Jpeg)) {
        return Err("has a picture that is not a PNG or JPEG file.".to_string());
    }
    let mut decoder = reader.into_decoder().map_err(damaged)?;
    // Unlike `ImageReader::decode`, this way does not check the size by itself.
    Limits::default()
        .reserve(decoder.total_bytes())
        .map_err(damaged)?;
    let orientation = decoder.orientation().map_err(damaged)?;
    let mut picture = DynamicImage::from_decoder(decoder).map_err(damaged)?;
    picture.apply_orientation(orientation);
    Ok(picture)
}

/// The one sentence for a picture that cannot be read.
fn damaged(error: impl Display) -> String {
    format!("has a damaged or too big picture. ({error})")
}

/// The picture in grey, with its see-through parts on white.
fn grey_on_white(picture: DynamicImage) -> GrayImage {
    // Photos have no see-through parts, and this is much faster for them.
    if !picture.color().has_alpha() {
        return picture.into_luma8();
    }
    let picture = picture.into_luma_alpha8();
    GrayImage::from_fn(picture.width(), picture.height(), |x, y| {
        let [grey, alpha] = picture.get_pixel(x, y).0.map(u32::from);
        Luma([((grey * alpha + 255 * (255 - alpha)) / 255) as u8])
    })
}

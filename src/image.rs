//! Picture objects: reading PNG and JPEG files and drawing them.

use std::fmt::Display;
use std::io::Cursor;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use image::imageops::{self, BiLevel, FilterType};
use image::{DynamicImage, GrayImage, ImageDecoder, ImageFormat, ImageReader, Limits, Luma};
use serde::Serialize;

use crate::bitmap::Bitmap;
use crate::label::{Image, ImageStyle};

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

/// Draws the picture as big as fits in the bitmap without distortion, centred.
pub fn draw_image(bitmap: &mut Bitmap, image: &Image) -> Result<(), String> {
    if image.data.is_empty() {
        return Err("has no picture.".to_string());
    }
    let file = STANDARD.decode(&image.data).map_err(damaged)?;
    let grey = grey_on_white(open(&file)?);
    // Keeps the shape of the picture: it becomes as big as fits in the box.
    let mut small = DynamicImage::from(grey)
        .resize(
            bitmap.width as u32,
            bitmap.height as u32,
            FilterType::Triangle,
        )
        .into_luma8();
    // The library crashes on a picture one dot wide, so that one stays sharp.
    if image.style == ImageStyle::Dots && small.width() > 1 {
        imageops::dither(&mut small, &BiLevel);
    }

    let left = (bitmap.width as i32 - small.width() as i32) / 2;
    let top = (bitmap.height as i32 - small.height() as i32) / 2;
    for (x, y, &Luma([grey])) in small.enumerate_pixels() {
        if grey < 128 {
            bitmap.fill_black(left + x as i32, top + y as i32, 1, 1);
        }
    }
    Ok(())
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

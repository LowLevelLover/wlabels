//! Code 128 and QR drawing, and what EAN-13 (in `ean13`) shares with them.

use cosmic_text::FontSystem;
use rxing::common::BitMatrix;
use rxing::{BarcodeFormat, EncodeHints, MultiFormatWriter, Writer};

use crate::bitmap::{Bitmap, mm_to_dots};
use crate::label::{Align, Area, Code128, DEFAULT_FONT, Qr, Text, VerticalAlign};
use crate::text::draw_text;

/// Scanners cannot read thinner bars or smaller squares reliably.
pub(crate) const SMALLEST_MODULE_DOTS: i32 = 2;
/// The part at the bottom of a Code 128 area that holds the value.
const VALUE_HEIGHT_MM: f32 = 4.0;
const VALUE_SIZE_PT: f32 = 7.0;
/// Lower bars cannot be scanned.
const LOWEST_BARS_MM: f32 = 3.0;
pub fn draw_code128(
    bitmap: &mut Bitmap,
    barcode: &Code128,
    fonts: &mut FontSystem,
) -> Result<(), String> {
    let data = &barcode.data;
    if data.is_empty() {
        return Err("has no data.".to_string());
    }
    if !data.is_ascii() {
        return Err("has characters that Code 128 cannot hold. \
                    Use only English letters, digits and signs, or a QR code."
            .to_string());
    }

    let value_mm = if barcode.show_text {
        VALUE_HEIGHT_MM
    } else {
        0.0
    };
    check_bar_height(&barcode.area, value_mm)?;
    let value_height = mm_to_dots(value_mm);
    let bar_height = bitmap.height as i32 - value_height;

    // 20 = 10 white modules on each side, as the Code 128 standard asks.
    let hints = EncodeHints {
        Margin: Some("20".to_string()),
        ..EncodeHints::default()
    };
    let bars = encode(data, BarcodeFormat::CODE_128, &hints)?;

    let module_width = bitmap.width as i32 / bars.width() as i32;
    if module_width < SMALLEST_MODULE_DOTS {
        return Err("is too wide for its box. Make the box wider.".to_string());
    }
    // The matrix is one module high, so that module is as high as all the bars.
    draw_modules(bitmap, &bars, module_width, bar_height, 0);

    if barcode.show_text {
        let width = bitmap.width as i32;
        let value = draw_value(data, width, value_height, VALUE_SIZE_PT, fonts)?;
        bitmap.add(&value, 0, bar_height);
    }
    Ok(())
}

/// The bars must stay high enough above what is written below them. Counted in
/// millimetres: rounded to dots, a bar a little too low would pass.
pub(crate) fn check_bar_height(area: &Area, below_mm: f32) -> Result<(), String> {
    let (_, height_mm) = area.content_size_mm();
    if height_mm - below_mm < LOWEST_BARS_MM {
        return Err("is too low to scan. Make the box higher.".to_string());
    }
    Ok(())
}

/// Writes a value in the middle of a bitmap of its own, to be added under bars.
pub(crate) fn draw_value(
    data: &str,
    width: i32,
    height: i32,
    size_pt: f32,
    fonts: &mut FontSystem,
) -> Result<Bitmap, String> {
    let value = Text {
        // `draw_text` fills the whole bitmap and does not use the area.
        area: Area::default(),
        // A line break or tab in the data must not break the value into lines.
        text: data.replace(|c: char| c.is_ascii_control(), " "),
        font: DEFAULT_FONT.to_string(),
        size_pt,
        weight: 400,
        align: Some(Align::Center),
        vertical_align: VerticalAlign::Middle,
    };
    let mut bitmap = Bitmap::new(width as usize, height as usize);
    draw_text(&mut bitmap, &value, fonts)?;
    Ok(bitmap)
}

pub fn draw_qr(bitmap: &mut Bitmap, qr: &Qr) -> Result<(), String> {
    let data = &qr.data;
    if data.is_empty() {
        return Err("has no data.".to_string());
    }

    let hints = EncodeHints {
        ErrorCorrection: Some("M".to_string()),
        // Plain English text needs no header, which some scanners type out. Other text does.
        CharacterSet: (!data.is_ascii()).then(|| "UTF-8".to_string()),
        ..EncodeHints::default()
    };
    let squares = encode(data, BarcodeFormat::QR_CODE, &hints)?;

    let width = bitmap.width as i32;
    let height = bitmap.height as i32;
    let module = (width / squares.width() as i32).min(height / squares.height() as i32);
    if module < SMALLEST_MODULE_DOTS {
        return Err("is too big for its box. Make the box bigger.".to_string());
    }
    let top = (height - squares.height() as i32 * module) / 2;
    draw_modules(bitmap, &squares, module, module, top);
    Ok(())
}

/// The smallest black and white matrix for the data, with its white border.
pub(crate) fn encode(
    data: &str,
    format: BarcodeFormat,
    hints: &EncodeHints,
) -> Result<BitMatrix, String> {
    // A width and height of 0 ask for the smallest matrix.
    MultiFormatWriter
        .encode_with_hints(data, &format, 0, 0, hints)
        .map_err(|error| format!("could not be made. It may have too much data. ({error})"))
}

/// Draws a barcode matrix, each module as a block of dots. It is centred from
/// left to right and starts `top` dots from the top.
fn draw_modules(
    bitmap: &mut Bitmap,
    matrix: &BitMatrix,
    module_width: i32,
    module_height: i32,
    top: i32,
) {
    let width = matrix.width() as i32 * module_width;
    let left = (bitmap.width as i32 - width) / 2;

    for row in 0..matrix.height() {
        for column in 0..matrix.width() {
            if matrix.get(column, row) {
                bitmap.fill_black(
                    left + column as i32 * module_width,
                    top + row as i32 * module_height,
                    module_width,
                    module_height,
                );
            }
        }
    }
}

//! Code 128 and QR drawing.

use cosmic_text::FontSystem;
use rxing::common::BitMatrix;
use rxing::{BarcodeFormat, EncodeHints, MultiFormatWriter, Writer};

use crate::bitmap::{Bitmap, mm_to_dots};
use crate::label::{Align, Area, Code128, DEFAULT_FONT, Qr, Text, VerticalAlign};
use crate::text::draw_text;

/// Scanners cannot read thinner bars or smaller squares reliably.
const SMALLEST_MODULE_DOTS: i32 = 2;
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

    let area = barcode.area;
    let bars_height_mm = if barcode.show_text {
        area.height_mm - VALUE_HEIGHT_MM
    } else {
        area.height_mm
    };
    if bars_height_mm < LOWEST_BARS_MM {
        return Err("is too low to scan. Make the box higher.".to_string());
    }

    // 20 = 10 white modules on each side, as the Code 128 standard asks.
    let hints = EncodeHints {
        Margin: Some("20".to_string()),
        ..EncodeHints::default()
    };
    let bars = encode(data, BarcodeFormat::CODE_128, &hints)?;

    let module_width = mm_to_dots(area.width_mm) / bars.width() as i32;
    if module_width < SMALLEST_MODULE_DOTS {
        return Err("is too wide for its box. Make the box wider.".to_string());
    }
    let bars_area = Area {
        height_mm: bars_height_mm,
        ..area
    };
    // The matrix is one module high, so that module is as high as all the bars.
    let bar_height = mm_to_dots(bars_height_mm);
    draw_modules(bitmap, &bars, &bars_area, module_width, bar_height);

    if barcode.show_text {
        let value_area = Area {
            y_mm: area.y_mm + bars_height_mm,
            height_mm: VALUE_HEIGHT_MM,
            ..area
        };
        draw_value(bitmap, data, value_area, fonts)?;
    }
    Ok(())
}

/// Writes the value of a barcode in the middle of the area.
fn draw_value(
    bitmap: &mut Bitmap,
    data: &str,
    area: Area,
    fonts: &mut FontSystem,
) -> Result<(), String> {
    let value = Text {
        area,
        // A line break or tab in the data must not break the value into lines.
        text: data.replace(|c: char| c.is_ascii_control(), " "),
        font: DEFAULT_FONT.to_string(),
        size_pt: VALUE_SIZE_PT,
        weight: 400,
        align: Some(Align::Center),
        vertical_align: VerticalAlign::Middle,
    };
    draw_text(bitmap, &value, fonts)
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

    let area_width = mm_to_dots(qr.area.width_mm);
    let area_height = mm_to_dots(qr.area.height_mm);
    let module = (area_width / squares.width() as i32).min(area_height / squares.height() as i32);
    if module < SMALLEST_MODULE_DOTS {
        return Err("is too big for its box. Make the box bigger.".to_string());
    }
    draw_modules(bitmap, &squares, &qr.area, module, module);
    Ok(())
}

/// The smallest black and white matrix for the data, with its white border.
fn encode(data: &str, format: BarcodeFormat, hints: &EncodeHints) -> Result<BitMatrix, String> {
    // A width and height of 0 ask for the smallest matrix.
    MultiFormatWriter
        .encode_with_hints(data, &format, 0, 0, hints)
        .map_err(|error| format!("could not be made. It may have too much data. ({error})"))
}

/// Draws a barcode matrix in the middle of the area, each module as a block of dots.
fn draw_modules(
    bitmap: &mut Bitmap,
    matrix: &BitMatrix,
    area: &Area,
    module_width: i32,
    module_height: i32,
) {
    let width = matrix.width() as i32 * module_width;
    let height = matrix.height() as i32 * module_height;
    let left = mm_to_dots(area.x_mm) + (mm_to_dots(area.width_mm) - width) / 2;
    let top = mm_to_dots(area.y_mm) + (mm_to_dots(area.height_mm) - height) / 2;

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

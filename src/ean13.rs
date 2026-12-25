//! EAN-13 drawing, the barcode of shop products. The guard bars at the start,
//! middle and end reach lower than the others, with the digits between them.

use cosmic_text::FontSystem;
use rxing::{BarcodeFormat, EncodeHints};

use crate::barcode::{SMALLEST_MODULE_DOTS, check_bar_height, draw_value, encode};
use crate::bitmap::{Bitmap, DOTS_PER_INCH};
use crate::label::Ean13;

/// The bars of every EAN-13 are this many modules wide together.
const BAR_MODULES: i32 = 95;
/// The white border that the standard asks for on each side.
const LEFT_WHITE_MODULES: i32 = 11;
const RIGHT_WHITE_MODULES: i32 = 7;
const ALL_MODULES: i32 = LEFT_WHITE_MODULES + BAR_MODULES + RIGHT_WHITE_MODULES;
/// How much lower than the others the guard bars reach.
const GUARD_EXTRA_MODULES: i32 = 5;
/// The room under the bars that holds the digits.
const DIGITS_HEIGHT_MODULES: i32 = 10;
/// How far under the bars the middle of the digits is.
const DIGITS_MIDDLE_MODULES: i32 = 6;
/// The font size of the digits.
const DIGIT_SIZE_MODULES: i32 = 11;

pub fn draw_ean13(
    bitmap: &mut Bitmap,
    barcode: &Ean13,
    fonts: &mut FontSystem,
) -> Result<(), String> {
    let data = full_ean13(&barcode.data)?;

    let module_width = bitmap.width as i32 / ALL_MODULES;
    if module_width < SMALLEST_MODULE_DOTS {
        return Err("is too wide for its box. Make the box wider.".to_string());
    }
    // With the digits there is room under the bars for them, and the guard
    // bars reach into it.
    let (digits_height, guard_extra) = if barcode.show_text {
        (
            DIGITS_HEIGHT_MODULES * module_width,
            GUARD_EXTRA_MODULES * module_width,
        )
    } else {
        (0, 0)
    };
    check_bar_height(&barcode.area, digits_height as f32 * 25.4 / DOTS_PER_INCH)?;
    let bar_height = bitmap.height as i32 - digits_height;

    // Where the first bar starts: the white borders and the bars are centred.
    let left =
        (bitmap.width as i32 - ALL_MODULES * module_width) / 2 + LEFT_WHITE_MODULES * module_width;
    draw_bars(bitmap, &data, left, module_width, bar_height, guard_extra)?;
    if barcode.show_text {
        draw_digits(bitmap, &data, left, module_width, bar_height, fonts)?;
    }
    Ok(())
}

/// Draws the bars from `left` on. The guard bars are `guard_extra` dots longer.
fn draw_bars(
    bitmap: &mut Bitmap,
    data: &str,
    left: i32,
    module_width: i32,
    bar_height: i32,
    guard_extra: i32,
) -> Result<(), String> {
    let hints = EncodeHints {
        // The white borders are not equal, so they are not asked for here.
        Margin: Some("0".to_string()),
        ..EncodeHints::default()
    };
    let bars = encode(data, BarcodeFormat::EAN_13, &hints)?;

    for module in 0..BAR_MODULES {
        if bars.get(module as u32, 0) {
            // The guards are modules 0 to 2, 45 to 49 and 92 to 94.
            let is_guard = !(3..92).contains(&module) || (45..50).contains(&module);
            let height = if is_guard {
                bar_height + guard_extra
            } else {
                bar_height
            };
            bitmap.fill_black(left + module * module_width, 0, module_width, height);
        }
    }
    Ok(())
}

/// Writes the first digit left of the bars, then six digits under each half.
fn draw_digits(
    bitmap: &mut Bitmap,
    data: &str,
    left: i32,
    module_width: i32,
    bar_height: i32,
    fonts: &mut FontSystem,
) -> Result<(), String> {
    let size_pt = (DIGIT_SIZE_MODULES * module_width) as f32 * 72.0 / DOTS_PER_INCH;
    // The box of the digits is higher than they are, so part of it lies over
    // the bars. That is fine: white dots cover nothing.
    let height = 2 * DIGIT_SIZE_MODULES * module_width;
    let top = bar_height + DIGITS_MIDDLE_MODULES * module_width - height / 2;

    // Each group: its digits, where it starts and how wide it is, in modules.
    let groups = [
        (&data[..1], -10, 8),
        (&data[1..7], 3, 42),
        (&data[7..], 50, 42),
    ];
    for (digits, start, modules) in groups {
        let text = draw_value(digits, modules * module_width, height, size_pt, fonts)?;
        bitmap.add(&text, left + start * module_width, top);
    }
    Ok(())
}

/// A value from a list must have all 13 digits with the right last one. Excel
/// drops a 0 in front, and adding a last digit to the rest would give a wrong
/// barcode.
pub fn check_13_digits(data: &str) -> Result<(), String> {
    let only_digits = data.bytes().all(|byte| byte.is_ascii_digit());
    if only_digits && data.len() < 13 {
        return Err(format!(
            "needs 13 digits, but the list gives {}. \
             Excel drops a 0 in front: store the column as text.",
            data.len()
        ));
    }
    if !only_digits || data.len() > 13 {
        return Err("needs 13 digits.".to_string());
    }
    full_ean13(data).map(|_| ())
}

/// The 13 digits of an EAN-13. The last one is a check digit: it is added to
/// 12 digits and checked in 13.
fn full_ean13(data: &str) -> Result<String, String> {
    if !(12..=13).contains(&data.len()) || !data.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err("needs 12 or 13 digits.".to_string());
    }
    // From the left, the digits count once and three times in turn.
    let sum: u32 = data
        .bytes()
        .take(12)
        .enumerate()
        .map(|(index, byte)| u32::from(byte - b'0') * if index % 2 == 0 { 1 } else { 3 })
        .sum();
    let check = char::from(b'0' + ((10 - sum % 10) % 10) as u8);
    if data.len() == 13 && !data.ends_with(check) {
        return Err(format!("has a wrong last digit. It should be {check}."));
    }
    Ok(format!("{}{check}", &data[..12]))
}

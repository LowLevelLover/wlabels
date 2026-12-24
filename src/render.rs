//! Draws a whole label.

use cosmic_text::FontSystem;

use crate::barcode::{draw_code128, draw_qr};
use crate::bitmap::{Bitmap, DOTS_PER_INCH};
use crate::label::{Label, Object};
use crate::text::draw_text;

/// Draws every object of the label, in the order of the file.
pub fn render(label: &Label, fonts: &mut FontSystem) -> Result<Bitmap, String> {
    let width = label_dots(label.width_mm);
    let height = label_dots(label.height_mm);
    if width == 0 || height == 0 {
        return Err("The label is smaller than one dot. Make it wider or higher.".to_string());
    }
    let mut bitmap = Bitmap::new(width, height);
    for (index, object) in label.objects.iter().enumerate() {
        let drawn = match object {
            Object::Text(text) => draw_text(&mut bitmap, text, fonts),
            Object::Code128(barcode) => draw_code128(&mut bitmap, barcode, fonts),
            Object::Qr(qr) => draw_qr(&mut bitmap, qr),
        };
        drawn.map_err(|problem| object.error(index, &problem))?;
    }
    Ok(bitmap)
}

/// Unlike other sizes, the label size is rounded down: part of a dot cannot be
/// printed, and the printer's own driver does the same.
fn label_dots(mm: f32) -> usize {
    (mm * DOTS_PER_INCH / 25.4) as usize
}

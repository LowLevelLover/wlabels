//! Draws a whole label, or one object of it.

use cosmic_text::FontSystem;

use crate::barcode::{draw_code128, draw_qr};
use crate::bitmap::{Bitmap, DOTS_PER_INCH, mm_to_dots};
use crate::ean13::draw_ean13;
use crate::image::draw_image;
use crate::label::{Label, Object};
use crate::shapes::{draw_ellipse, draw_line, draw_rectangle};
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
        let drawn = draw_object(object, fonts).map_err(|problem| object.error(index, &problem))?;
        let area = object.area();
        bitmap.add(&drawn, mm_to_dots(area.x_mm), mm_to_dots(area.y_mm));
    }
    Ok(bitmap)
}

/// Draws one object into a bitmap that is exactly as big as its box. The
/// window shows this bitmap: a dot is black on paper where it is covered at
/// least half, and the greys only smooth the edges on the screen.
pub fn draw_object(object: &Object, fonts: &mut FontSystem) -> Result<Bitmap, String> {
    object.check()?;
    let area = object.area();
    let (width_mm, height_mm) = area.content_size_mm();
    let mut bitmap = Bitmap::new(box_dots(width_mm), box_dots(height_mm));
    match object {
        Object::Text(text) => draw_text(&mut bitmap, text, fonts)?,
        Object::Code128(barcode) => draw_code128(&mut bitmap, barcode, fonts)?,
        Object::Qr(qr) => draw_qr(&mut bitmap, qr)?,
        Object::Ean13(barcode) => draw_ean13(&mut bitmap, barcode, fonts)?,
        Object::Rectangle(rectangle) => draw_rectangle(&mut bitmap, rectangle),
        Object::Ellipse(ellipse) => draw_ellipse(&mut bitmap, ellipse),
        Object::Line(_) => draw_line(&mut bitmap),
        Object::Image(image) => draw_image(&mut bitmap, image)?,
    }
    Ok(bitmap.turned(area.rotation))
}

/// The size of a box side in dots, never less than one dot.
fn box_dots(mm: f32) -> usize {
    mm_to_dots(mm).max(1) as usize
}

/// Unlike other sizes, the label size is rounded down: part of a dot cannot be
/// printed, and the printer's own driver does the same.
fn label_dots(mm: f32) -> usize {
    (mm * DOTS_PER_INCH / 25.4) as usize
}

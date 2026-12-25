//! Fonts and text drawing.

use std::collections::BTreeSet;

use cosmic_text::{
    Attrs, Buffer, Color, Family, FontSystem, Metrics, Shaping, SwashCache, Wrap, fontdb,
};

use crate::bitmap::{Bitmap, DOTS_PER_INCH};
use crate::label::{Align, Text, VerticalAlign};
use crate::numbers::{is_persian_number, keep_numbers_in_order};

/// The smallest size text is shrunk to.
const SMALLEST_SIZE_PT: f32 = 4.0;
/// Each try to make text fit keeps this much of the font size.
const SHRINK: f32 = 0.95;
/// Line height as a multiple of the font size. Dastkhat's letters and accents
/// are 1.56 times the font size high, so a smaller value lets them leave the box.
const LINE_HEIGHT: f32 = 1.6;
/// Empty space at the left and right of the box, as a multiple of the font size.
/// Some letters, such as "آ" and "j", reach past their own width.
const SIDE_SPACE: f32 = 0.1;

/// The built-in fonts and the installed fonts. Slow, so call it once.
pub fn load_fonts() -> FontSystem {
    // The built-in fonts go first, so they win over installed copies.
    let mut db = fontdb::Database::new();
    db.load_font_data(include_bytes!("../assets/fonts/Dastkhat-Regular.ttf").to_vec());
    db.load_font_data(include_bytes!("../assets/fonts/Dastkhat-Bold.ttf").to_vec());
    db.load_system_fonts();
    // A fixed language, so every computer draws the same label.
    FontSystem::new_with_locale_and_db("en-US".to_string(), db)
}

/// The names of all fonts that a text can use, sorted, each once.
pub fn font_names(fonts: &FontSystem) -> Vec<String> {
    let names: BTreeSet<String> = fonts
        .db()
        .faces()
        .filter_map(|face| face.families.first())
        .map(|(name, _language)| name.clone())
        .collect();
    names.into_iter().collect()
}

/// Draws the text so that it fills the bitmap, smaller if needed to fit. Then
/// the size that was used is given back, in points.
pub fn draw_text(
    bitmap: &mut Bitmap,
    text: &Text,
    fonts: &mut FontSystem,
) -> Result<Option<f32>, String> {
    let attrs = font_attrs(text, fonts)?;
    if text.text.is_empty() {
        return Ok(None);
    }
    let width = bitmap.width as f32;
    let height = bitmap.height as f32;

    let buffer = fit_text(text, &attrs, width, height, fonts)?;
    let size = buffer.metrics().font_size;

    let free_height = height - text_height(&buffer);
    let shift_down = match text.vertical_align {
        VerticalAlign::Top => 0.0,
        VerticalAlign::Middle => free_height / 2.0,
        VerticalAlign::Bottom => free_height,
    };

    let mut cache = SwashCache::new();
    for line in buffer.layout_runs() {
        let origin = (size * SIDE_SPACE, shift_down + line.line_y);
        for glyph in line.glyphs {
            let glyph = glyph.physical(origin, 1.0);
            cache.with_pixels(
                fonts,
                glyph.cache_key,
                Color::rgb(0, 0, 0),
                |x, y, color| {
                    // The alpha says how much of the dot the letter covers.
                    bitmap.darken(glyph.x + x, glyph.y + y, color.a());
                },
            );
        }
    }
    let smaller = size < points_to_dots(text.size_pt);
    Ok(smaller.then_some(size * 72.0 / DOTS_PER_INCH))
}

/// Finds the wanted font, or says that it is not there.
fn font_attrs<'a>(text: &'a Text, fonts: &FontSystem) -> Result<Attrs<'a>, String> {
    let family = Family::Name(&text.font);
    let query = fontdb::Query {
        families: &[family],
        weight: fontdb::Weight(text.weight),
        ..Default::default()
    };
    let face = fonts
        .db()
        .query(&query)
        .and_then(|id| fonts.db().face(id))
        .ok_or_else(|| format!("needs the font \"{}\", which is not available.", text.font))?;

    // cosmic-text silently takes another font if the family does not have the
    // weight asked for. So ask for the nearest one it has.
    Ok(Attrs::new()
        .family(family)
        .weight(face.weight)
        .stretch(face.stretch)
        .style(face.style))
}

/// Breaks the text into lines, at the largest size that fits the box.
fn fit_text(
    text: &Text,
    attrs: &Attrs,
    width: f32,
    height: f32,
    fonts: &mut FontSystem,
) -> Result<Buffer, String> {
    let smallest = points_to_dots(SMALLEST_SIZE_PT);
    // Never below 1 dot: cosmic-text crashes on a size of 0.
    let mut size = points_to_dots(text.size_pt).min(height).max(1.0);
    loop {
        let line_width = width - 2.0 * size * SIDE_SPACE;
        let buffer = lay_out(text, attrs, size, line_width, fonts);
        if fits(&buffer, line_width, height) {
            return Ok(buffer);
        }
        if size <= smallest {
            return Err(format!(
                "does not fit in its box, even at {SMALLEST_SIZE_PT} pt. Make the box bigger."
            ));
        }
        size = (size * SHRINK).max(smallest);
    }
}

/// Breaks the text into lines for one font size.
fn lay_out(text: &Text, attrs: &Attrs, size: f32, width: f32, fonts: &mut FontSystem) -> Buffer {
    let align = text.align.map(|align| match align {
        Align::Left => cosmic_text::Align::Left,
        Align::Center => cosmic_text::Align::Center,
        Align::Right => cosmic_text::Align::Right,
    });
    let mut buffer = Buffer::new(fonts, Metrics::new(size, size * LINE_HEIGHT));
    buffer.set_wrap(Wrap::Word);
    buffer.set_size(Some(width), None);
    let content = keep_numbers_in_order(&text.text);
    buffer.set_text(&content, attrs, Shaping::Advanced, align);
    // cosmic-text puts a line without letters on the left. A Persian number
    // belongs on the right. Only its place changes, not the order of its parts.
    if align.is_none() {
        for line in &mut buffer.lines {
            if is_persian_number(line.text()) {
                line.set_align(Some(cosmic_text::Align::Right));
            }
        }
    }
    buffer.shape_until_scroll(fonts, false);
    buffer
}

fn fits(buffer: &Buffer, width: f32, height: f32) -> bool {
    buffer.layout_runs().all(|line| line.line_w <= width) && text_height(buffer) <= height
}

fn text_height(buffer: &Buffer) -> f32 {
    buffer.layout_runs().map(|line| line.line_height).sum()
}

fn points_to_dots(points: f32) -> f32 {
    points * DOTS_PER_INCH / 72.0
}

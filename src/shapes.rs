//! Rectangle, ellipse and line drawing. On paper a dot is black when its centre
//! lies in the shape. For the screen, a dot at an edge also keeps how much of
//! it the shape covers.

use crate::bitmap::{BLACK_FROM, Bitmap, mm_to_dots};
use crate::label::{Ellipse, Rectangle};

pub fn draw_rectangle(bitmap: &mut Bitmap, rectangle: &Rectangle) {
    let width = bitmap.width as f32;
    let height = bitmap.height as f32;
    let radius = (mm_to_dots(rectangle.corner_mm) as f32).min(width.min(height) / 2.0);
    let line = (!rectangle.filled).then(|| line_dots(rectangle.line_mm));

    fill_shape(bitmap, line, |x, y, inset| {
        // The corner circles have their centres on a smaller rectangle. A
        // point is inside when it is at most one radius away from that one.
        let radius = (radius - inset).max(0.0);
        let edge = inset + radius;
        let beside = (edge - x).max(x - (width - edge)).max(0.0);
        let above_or_below = (edge - y).max(y - (height - edge)).max(0.0);
        if beside > 0.0 || above_or_below > 0.0 {
            radius - (beside * beside + above_or_below * above_or_below).sqrt()
        } else {
            // Inside the smaller rectangle: how far the nearest side is.
            (x - inset)
                .min(width - inset - x)
                .min(y - inset)
                .min(height - inset - y)
        }
    });
}

pub fn draw_ellipse(bitmap: &mut Bitmap, ellipse: &Ellipse) {
    let half_width = bitmap.width as f32 / 2.0;
    let half_height = bitmap.height as f32 / 2.0;
    let line = (!ellipse.filled).then(|| line_dots(ellipse.line_mm));

    fill_shape(bitmap, line, |x, y, inset| {
        let (radius_x, radius_y) = (half_width - inset, half_height - inset);
        if radius_x <= 0.0 || radius_y <= 0.0 {
            return f32::NEG_INFINITY;
        }
        let across = (x - half_width) / radius_x;
        let down = (y - half_height) / radius_y;
        // `1 - value` is 0 on the edge and above 0 inside. Divided by how
        // steeply it changes here, it is about the distance to the edge in dots.
        let value = across * across + down * down;
        let steepness = 2.0 * ((across / radius_x).powi(2) + (down / radius_y).powi(2)).sqrt();
        (1.0 - value) / steepness
    });
}

/// A straight line: the whole bitmap is black.
pub fn draw_line(bitmap: &mut Bitmap) {
    bitmap.fill_black(0, 0, bitmap.width as i32, bitmap.height as i32);
}

/// The thickness of an outline, never less than one dot.
fn line_dots(line_mm: f32) -> f32 {
    mm_to_dots(line_mm).max(1) as f32
}

/// Draws a shape. `distance(x, y, inset)` says how far a point lies inside the
/// shape made smaller by `inset` dots on each side; below 0 it is outside.
/// `line` is the thickness of the outline; not set means filled.
fn fill_shape(bitmap: &mut Bitmap, line: Option<f32>, distance: impl Fn(f32, f32, f32) -> f32) {
    // How much of a dot is covered, from the distance of its centre to the edge.
    let covered = |distance: f32| (distance + 0.5).clamp(0.0, 1.0);

    for row in 0..bitmap.height {
        for column in 0..bitmap.width {
            let (x, y) = (column as f32 + 0.5, row as f32 + 0.5);
            let outer = distance(x, y, 0.0);
            let hole = line.map_or(f32::NEG_INFINITY, |line| distance(x, y, line));
            // Most dots are far from every edge and stay white.
            if outer <= -0.5 || hole >= 0.5 {
                continue;
            }
            let grey = ((covered(outer) - covered(hole)) * 255.0) as u8;
            // The greys never move a dot to the other side: the print only asks
            // whether the centre of the dot is in the shape.
            let coverage = if outer >= 0.0 && hole < 0.0 {
                grey.max(BLACK_FROM)
            } else {
                grey.min(BLACK_FROM - 1)
            };
            bitmap.darken(column as i32, row as i32, coverage);
        }
    }
}

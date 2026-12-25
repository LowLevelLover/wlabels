//! Draws a label for the rows of a list, and says what is wrong with a row.

use cosmic_text::FontSystem;
use serde::Serialize;

use crate::bitmap::{Bitmap, DOTS_PER_INCH, mm_to_dots};
use crate::columns::Cell;
use crate::fill::{fill, names_in};
use crate::label::{Label, Object};
use crate::render::draw_with_size;

/// Something that is wrong with the label for one row. `object` and `other` are
/// indexes in the objects of the label.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Problem {
    /// The object cannot be drawn, so the row cannot be printed.
    Broken { object: usize, message: String },
    /// The text was made smaller to fit its box.
    Smaller {
        object: usize,
        from_pt: f32,
        to_pt: f32,
    },
    /// A value lies on another object, or another object lies on it.
    Overlaps { object: usize, other: usize },
    /// The object takes a value from a cell that is empty.
    Empty { object: usize, column: String },
}

/// One object, drawn.
#[derive(Clone)]
struct Drawn {
    bitmap: Bitmap,
    /// The size of a text that had to be made smaller.
    smaller_pt: Option<f32>,
}

/// A drawn object on the label, for the objects after it that may touch it.
struct Placed {
    /// The index in the objects of the label.
    object: usize,
    takes_values: bool,
    /// The dots that no other object may make black.
    dots: Bitmap,
    /// The dot of the label where `dots` begins.
    at: (i32, i32),
}

/// Draws the label for many rows. Objects without values are drawn only once.
pub struct Painter<'a> {
    label: &'a Label,
    /// For each object without a {name}, its drawing. It is the same for every
    /// row.
    fixed: Vec<Option<Result<Drawn, String>>>,
}

impl<'a> Painter<'a> {
    pub fn new(label: &'a Label, fonts: &mut FontSystem) -> Painter<'a> {
        let fixed = label
            .objects
            .iter()
            .map(|object| {
                let takes_values = object
                    .content()
                    .is_some_and(|content| !names_in(content).is_empty());
                (!takes_values).then(|| draw(object, fonts))
            })
            .collect();
        Painter { label, fixed }
    }

    /// The whole label with the values of one row.
    pub fn paint(
        &self,
        names: &[String],
        cells: &[Cell],
        fonts: &mut FontSystem,
    ) -> Result<Bitmap, String> {
        let width = label_dots(self.label.width_mm);
        let height = label_dots(self.label.height_mm);
        if width == 0 || height == 0 {
            return Err("The label is smaller than one dot. Make it wider or higher.".to_string());
        }
        let mut bitmap = Bitmap::new(width, height);
        let drawn = self.draw_row(names, cells, fonts);
        for (index, (object, drawn)) in self.label.objects.iter().zip(drawn).enumerate() {
            let drawn = drawn.map_err(|problem| object.error(index, &problem))?;
            let (left, top) = corner(object);
            bitmap.add(&drawn.bitmap, left, top);
        }
        Ok(bitmap)
    }

    /// What is wrong with the label for one row. An object without a value can
    /// only be broken.
    pub fn check(&self, names: &[String], cells: &[Cell], fonts: &mut FontSystem) -> Vec<Problem> {
        let mut problems = Vec::new();
        let mut placed = Vec::new();
        let drawn = self.draw_row(names, cells, fonts);
        for (index, (object, drawn)) in self.label.objects.iter().zip(drawn).enumerate() {
            let drawn = match drawn {
                Ok(drawn) => drawn,
                Err(message) => {
                    problems.push(Problem::Broken {
                        object: index,
                        message,
                    });
                    continue;
                }
            };
            let values = values_of(object, names, cells);
            problems.extend(value_problems(index, object, drawn.smaller_pt, &values));
            let this = Placed {
                object: index,
                takes_values: !values.is_empty(),
                dots: dots_to_keep_free(object, drawn.bitmap),
                at: corner(object),
            };
            problems.extend(overlaps(&this, &placed));
            placed.push(this);
        }
        problems
    }

    fn draw_row(
        &self,
        names: &[String],
        cells: &[Cell],
        fonts: &mut FontSystem,
    ) -> Vec<Result<Drawn, String>> {
        let has_list = self.label.list.is_some();
        self.label
            .objects
            .iter()
            .zip(&self.fixed)
            .map(|(object, fixed)| match fixed {
                Some(drawn) => drawn.clone(),
                None => {
                    fill(object, names, cells, has_list).and_then(|filled| draw(&filled, fonts))
                }
            })
            .collect()
    }
}

fn draw(object: &Object, fonts: &mut FontSystem) -> Result<Drawn, String> {
    let (bitmap, smaller_pt) = draw_with_size(object, fonts)?;
    Ok(Drawn { bitmap, smaller_pt })
}

/// The columns that the object takes values from, each with its cell.
fn values_of<'a>(
    object: &Object,
    names: &'a [String],
    cells: &'a [Cell],
) -> Vec<(&'a String, &'a Cell)> {
    let used = object.content().map(names_in).unwrap_or_default();
    names
        .iter()
        .zip(cells)
        .filter(|(name, _)| used.contains(&name.as_str()))
        .collect()
}

/// What is wrong with the values of an object that could be drawn.
fn value_problems(
    index: usize,
    object: &Object,
    smaller_pt: Option<f32>,
    values: &[(&String, &Cell)],
) -> Vec<Problem> {
    let mut problems = Vec::new();
    // A text without a value is the same on every label, so it is not said.
    if let (Object::Text(text), Some(to_pt), false) = (object, smaller_pt, values.is_empty()) {
        problems.push(Problem::Smaller {
            object: index,
            from_pt: text.size_pt,
            to_pt,
        });
    }
    for (name, cell) in values {
        if cell.shown.trim().is_empty() {
            problems.push(Problem::Empty {
                object: index,
                column: name.to_string(),
            });
        }
    }
    problems
}

/// The objects before this one that it touches. Two objects without values may
/// lie on each other.
fn overlaps(this: &Placed, earlier: &[Placed]) -> Vec<Problem> {
    earlier
        .iter()
        .filter(|other| {
            (this.takes_values || other.takes_values)
                && other.dots.black_meets(other.at, &this.dots, this.at)
        })
        .map(|other| {
            // The problem is named after the object with the value.
            let (object, other) = if other.takes_values {
                (other.object, this.object)
            } else {
                (this.object, other.object)
            };
            Problem::Overlaps { object, other }
        })
        .collect()
}

/// The dot of the label where the top left corner of the object lies.
fn corner(object: &Object) -> (i32, i32) {
    let area = object.area();
    (mm_to_dots(area.x_mm), mm_to_dots(area.y_mm))
}

/// The dots of an object that no other object may make black. A barcode or QR
/// code needs its white border, so there it is the whole box.
fn dots_to_keep_free(object: &Object, mut drawn: Bitmap) -> Bitmap {
    if matches!(
        object,
        Object::Code128(_) | Object::Qr(_) | Object::Ean13(_)
    ) {
        drawn.fill_black(0, 0, drawn.width as i32, drawn.height as i32);
    }
    drawn
}

/// Unlike other sizes, the label size is rounded down: part of a dot cannot be
/// printed, and the printer's own driver does the same.
fn label_dots(mm: f32) -> usize {
    (mm * DOTS_PER_INCH / 25.4) as usize
}

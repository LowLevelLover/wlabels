//! The label model: what a label file holds, and the checks on it.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::fill::names_in;

/// The widest the printer can print, across the roll.
const MAX_ACROSS_MM: f32 = 108.0;
/// The longest the printer can print, along the roll.
const MAX_ALONG_MM: f32 = 2286.0;
/// How far an object may stick out of the label because of rounding.
const ROUNDING_MM: f32 = 0.01;
/// The most digits a number is shown with after the point.
const MOST_DECIMALS: u8 = 6;
/// The font of a text that names no other. It is built into the program.
pub const DEFAULT_FONT: &str = "Dastkhat";

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Label {
    /// The width and height are those of the label as it is read.
    pub width_mm: f32,
    pub height_mm: f32,
    pub gap_mm: f32,
    /// How far the label is turned clockwise when it is put on the roll: 0, 90,
    /// 180 or 270 degrees.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub rotation: i32,
    /// The list that the label takes its values from.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub list: Option<ListFile>,
    /// How the columns are shown, and the formulas, by the name of the column.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub columns: BTreeMap<String, Column>,
    pub objects: Vec<Object>,
}

/// A CSV or Excel file with one label in each row.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ListFile {
    /// In a label file: relative to the folder of the label when the list lies
    /// in it or below it, else the full path.
    pub file: String,
    /// Only for Excel files.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sheet: Option<String>,
}

/// How one column is put on the label. Fields that do not belong to `show` are
/// ignored.
#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub struct Column {
    #[serde(skip_serializing_if = "is_default")]
    pub show: Show,
    /// For text and numbers.
    #[serde(skip_serializing_if = "is_default")]
    pub persian_digits: bool,
    /// For numbers: 1,250,000.
    #[serde(skip_serializing_if = "is_default")]
    pub thousands: bool,
    /// For numbers: the digits after the point, 0 to 6. Not set: as in the list.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub decimals: Option<u8>,
    /// For dates.
    #[serde(skip_serializing_if = "is_default")]
    pub style: DateStyle,
    /// Empty: the value from the list.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub formula: String,
}

/// What a value of a column is.
#[derive(Debug, Clone, Copy, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Show {
    #[default]
    Text,
    Number,
    Date,
    Barcode,
}

/// How a date is written.
#[derive(Debug, Clone, Copy, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DateStyle {
    /// ۱۴۰۵/۱۰/۰۴
    #[default]
    Persian,
    /// ۴ دی ۱۴۰۵
    PersianMonth,
    /// 2026-12-25
    Gregorian,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Object {
    Text(Text),
    Code128(Code128),
    Qr(Qr),
    Ean13(Ean13),
    Rectangle(Rectangle),
    Ellipse(Ellipse),
    Line(Line),
    Image(Image),
}

/// The box on the label that an object is drawn in.
#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize)]
pub struct Area {
    pub x_mm: f32,
    pub y_mm: f32,
    pub width_mm: f32,
    pub height_mm: f32,
    /// Degrees clockwise: 0, 90, 180 or 270. The box is the box as seen on the
    /// label; only the content turns inside it.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub rotation: i32,
    /// Only for the window: a new size keeps the width and height in proportion.
    #[serde(default, skip_serializing_if = "is_default")]
    pub lock_aspect: bool,
    /// Only for the window: objects with the same number belong together.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group: Option<u32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Text {
    #[serde(flatten)]
    pub area: Area,
    pub text: String,
    #[serde(default = "default_font")]
    pub font: String,
    pub size_pt: f32,
    #[serde(default = "default_weight")]
    pub weight: u16,
    /// Not set: follows the text direction, so Persian goes right.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<Align>,
    #[serde(default)]
    pub vertical_align: VerticalAlign,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Code128 {
    #[serde(flatten)]
    pub area: Area,
    pub data: String,
    /// Print the value under the bars.
    #[serde(default = "default_show_text")]
    pub show_text: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Qr {
    #[serde(flatten)]
    pub area: Area,
    pub data: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Ean13 {
    #[serde(flatten)]
    pub area: Area,
    /// 12 digits, or 13 with the right last digit.
    pub data: String,
    /// Print the digits under the bars.
    #[serde(default = "default_show_text")]
    pub show_text: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Rectangle {
    #[serde(flatten)]
    pub area: Area,
    /// The thickness of the outline.
    pub line_mm: f32,
    #[serde(default)]
    pub filled: bool,
    /// The radius of the rounded corners. 0 gives sharp corners.
    #[serde(default)]
    pub corner_mm: f32,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Ellipse {
    #[serde(flatten)]
    pub area: Area,
    /// The thickness of the outline.
    pub line_mm: f32,
    #[serde(default)]
    pub filled: bool,
}

/// A straight line: its whole box is black.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Line {
    #[serde(flatten)]
    pub area: Area,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Image {
    #[serde(flatten)]
    pub area: Area,
    /// A PNG or JPEG file as base64.
    pub data: String,
    #[serde(default)]
    pub style: ImageStyle,
    /// From -100 to 100: above 0, fewer greys become black.
    #[serde(default)]
    pub lightness: i32,
    /// Only for `Dots`, from 0 to 100: how much thin lines and edges stand out.
    #[serde(default = "usual_detail")]
    pub detail: i32,
    /// Only for `Dots`.
    #[serde(default)]
    pub dot_size: DotSize,
}

fn usual_detail() -> i32 {
    50
}

impl Image {
    /// How black, from 0 to 1, a part of the picture becomes with the
    /// `lightness`. Full black and full white stay as they are.
    pub(crate) fn lighten(&self, blackness: f32) -> f32 {
        let blackness = blackness.clamp(0.0, 1.0);
        blackness.powf((self.lightness as f32 / 50.0).exp2())
    }
}

/// How a picture is made black and white.
#[derive(Debug, Clone, Copy, PartialEq, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageStyle {
    /// Darker than half is black. For logos and drawings.
    #[default]
    Sharp,
    /// Like `Sharp`, with the stair steps of its edges made smooth. For logos
    /// with too few pixels.
    Smooth,
    /// Many small dots that look like grey. For photos, and for drawings with
    /// shading.
    Dots,
}

/// How big the dots of a picture in dots are.
#[derive(Debug, Clone, Copy, PartialEq, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DotSize {
    /// Single dots of the printer, for the finest picture.
    #[default]
    Small,
    Medium,
    Large,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Align {
    Left,
    Center,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum VerticalAlign {
    Top,
    #[default]
    Middle,
    Bottom,
}

impl Area {
    /// The width and height that the content is drawn in: turned by a quarter,
    /// it is as wide as the box is high.
    pub(crate) fn content_size_mm(&self) -> (f32, f32) {
        turned_size(self.rotation, self.width_mm, self.height_mm)
    }
}

/// A width and height after turning by `rotation` degrees: after a quarter turn
/// they have changed places.
pub(crate) fn turned_size(rotation: i32, width: f32, height: f32) -> (f32, f32) {
    match rotation {
        90 | 270 => (height, width),
        _ => (width, height),
    }
}

fn is_zero(rotation: &i32) -> bool {
    *rotation == 0
}

/// For the settings that are not written when nothing was chosen.
fn is_default<T: Default + PartialEq>(value: &T) -> bool {
    *value == T::default()
}

fn default_font() -> String {
    DEFAULT_FONT.to_string()
}

fn default_weight() -> u16 {
    400
}

fn default_show_text() -> bool {
    true
}

impl Label {
    /// Reads a label from the text of a JSON file and checks it.
    pub fn from_json(json: &str) -> Result<Label, String> {
        let label: Label = serde_json::from_str(json)
            .map_err(|error| format!("The label file is not valid: {error}"))?;
        label.check()?;
        Ok(label)
    }

    /// The label as the text of a label file. Check it first: a label that
    /// does not pass `check` cannot be read back.
    pub fn to_json(&self) -> Result<String, String> {
        let json = serde_json::to_string_pretty(self)
            .map_err(|error| format!("Could not write the label: {error}"))?;
        Ok(json + "\n")
    }

    /// Whether the label has values that only the window can fill in: from a
    /// list, `{today}` or a formula.
    pub fn needs_values(&self) -> bool {
        // Without a list, a column exists only when it has a formula.
        let is_value = |name: &str| {
            name == "today"
                || self
                    .columns
                    .get(name)
                    .is_some_and(|column| !column.formula.is_empty())
        };
        self.list.is_some()
            || self
                .objects
                .iter()
                .filter_map(Object::content)
                .flat_map(names_in)
                .any(is_value)
    }

    /// The checks on a label that is read or saved.
    pub fn check(&self) -> Result<(), String> {
        if ![0, 90, 180, 270].contains(&self.rotation) {
            return Err("The label rotation must be 0, 90, 180 or 270.".to_string());
        }
        // Turned by a quarter, the height of the label lies across the roll.
        let (widest, highest) = turned_size(self.rotation, MAX_ACROSS_MM, MAX_ALONG_MM);
        if !(self.width_mm > 0.0 && self.width_mm <= widest) {
            return Err(format!(
                "The label width must be more than 0 and at most {widest} mm."
            ));
        }
        if !(self.height_mm > 0.0 && self.height_mm <= highest) {
            return Err(format!(
                "The label height must be more than 0 and at most {highest} mm."
            ));
        }
        if !(self.gap_mm >= 0.0 && self.gap_mm.is_finite()) {
            return Err("The gap must be 0 mm or more.".to_string());
        }
        for (name, column) in &self.columns {
            if column
                .decimals
                .is_some_and(|decimals| decimals > MOST_DECIMALS)
            {
                return Err(format!(
                    "The column \"{name}\" must have decimals from 0 to {MOST_DECIMALS}."
                ));
            }
        }
        for (index, object) in self.objects.iter().enumerate() {
            self.check_object(object)
                .map_err(|problem| object.error(index, &problem))?;
        }
        Ok(())
    }

    fn check_object(&self, object: &Object) -> Result<(), String> {
        object.check()?;
        let area = object.area();
        let inside = area.x_mm >= -ROUNDING_MM
            && area.y_mm >= -ROUNDING_MM
            && area.x_mm + area.width_mm <= self.width_mm + ROUNDING_MM
            && area.y_mm + area.height_mm <= self.height_mm + ROUNDING_MM;
        if !inside {
            return Err("is partly outside the label.".to_string());
        }
        Ok(())
    }
}

impl Object {
    /// An error message about this object, such as "Object 1 (qr) ...". The
    /// first object of a label has the index 0.
    pub fn error(&self, index: usize, problem: &str) -> String {
        format!("Object {} ({}) {problem}", index + 1, self.kind())
    }

    /// Checks the object by itself, without a label around it.
    pub(crate) fn check(&self) -> Result<(), String> {
        let area = self.area();
        if !(area.width_mm > 0.0 && area.height_mm > 0.0) {
            return Err("must have a width and a height above 0.".to_string());
        }
        // The label around it can lie either way on the roll. This also keeps a
        // huge box from filling the memory.
        let short_side = area.width_mm.min(area.height_mm);
        let long_side = area.width_mm.max(area.height_mm);
        if short_side > MAX_ACROSS_MM + ROUNDING_MM || long_side > MAX_ALONG_MM + ROUNDING_MM {
            return Err("is bigger than the biggest label.".to_string());
        }
        if ![0, 90, 180, 270].contains(&area.rotation) {
            return Err("must have a rotation of 0, 90, 180 or 270.".to_string());
        }
        match self {
            Object::Text(text) => {
                if !(text.size_pt > 0.0 && text.size_pt.is_finite()) {
                    return Err("must have a size_pt above 0.".to_string());
                }
                if !(100..=900).contains(&text.weight) {
                    return Err("must have a weight from 100 to 900.".to_string());
                }
            }
            Object::Rectangle(rectangle) => {
                check_line(rectangle.line_mm)?;
                if !(rectangle.corner_mm >= 0.0 && rectangle.corner_mm.is_finite()) {
                    return Err("must have a corner_mm of 0 or more.".to_string());
                }
            }
            Object::Ellipse(ellipse) => check_line(ellipse.line_mm)?,
            Object::Image(image) => {
                if !(-100..=100).contains(&image.lightness) {
                    return Err("must have a lightness from -100 to 100.".to_string());
                }
                if !(0..=100).contains(&image.detail) {
                    return Err("must have a detail from 0 to 100.".to_string());
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// What a value can be put into: a text, or the data of a barcode or QR
    /// code.
    pub(crate) fn content(&self) -> Option<&str> {
        match self {
            Object::Text(text) => Some(&text.text),
            Object::Code128(barcode) => Some(&barcode.data),
            Object::Qr(qr) => Some(&qr.data),
            Object::Ean13(barcode) => Some(&barcode.data),
            _ => None,
        }
    }

    pub(crate) fn area(&self) -> &Area {
        match self {
            Object::Text(text) => &text.area,
            Object::Code128(barcode) => &barcode.area,
            Object::Qr(qr) => &qr.area,
            Object::Ean13(barcode) => &barcode.area,
            Object::Rectangle(rectangle) => &rectangle.area,
            Object::Ellipse(ellipse) => &ellipse.area,
            Object::Line(line) => &line.area,
            Object::Image(image) => &image.area,
        }
    }

    /// The name of the object's type, as written in the label file.
    fn kind(&self) -> &'static str {
        match self {
            Object::Text(_) => "text",
            Object::Code128(_) => "code128",
            Object::Qr(_) => "qr",
            Object::Ean13(_) => "ean13",
            Object::Rectangle(_) => "rectangle",
            Object::Ellipse(_) => "ellipse",
            Object::Line(_) => "line",
            Object::Image(_) => "image",
        }
    }
}

/// The outline of a shape must have a thickness.
fn check_line(line_mm: f32) -> Result<(), String> {
    if !(line_mm > 0.0 && line_mm.is_finite()) {
        return Err("must have a line_mm above 0.".to_string());
    }
    Ok(())
}

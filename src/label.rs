//! The label model: what a label file holds, and the checks on it.

use serde::{Deserialize, Serialize};

/// The widest the printer can print, across the roll.
const MAX_ACROSS_MM: f32 = 108.0;
/// The longest the printer can print, along the roll.
const MAX_ALONG_MM: f32 = 2286.0;
/// How far an object may stick out of the label because of rounding.
const ROUNDING_MM: f32 = 0.01;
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
    pub objects: Vec<Object>,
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
}

/// How a picture is made black and white.
#[derive(Debug, Clone, Copy, PartialEq, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageStyle {
    /// Darker than half is black. For logos and drawings.
    #[default]
    Sharp,
    /// Many small dots that look like grey. For photos.
    Dots,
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
            _ => {}
        }
        Ok(())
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

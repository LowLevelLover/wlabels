//! The label model: what a label file holds, and the checks on it.

use serde::Deserialize;

/// The widest label the printer can print.
const MAX_WIDTH_MM: f32 = 108.0;
/// The longest label the printer can print.
const MAX_HEIGHT_MM: f32 = 2286.0;
/// How far an object may stick out of the label because of rounding.
const ROUNDING_MM: f32 = 0.01;
/// The font of a text that names no other. It is built into the program.
pub const DEFAULT_FONT: &str = "Dastkhat";

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Label {
    pub width_mm: f32,
    pub height_mm: f32,
    pub gap_mm: f32,
    pub objects: Vec<Object>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Object {
    Text(Text),
    Code128(Code128),
    Qr(Qr),
}

/// The box on the label that an object is drawn in.
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Area {
    pub x_mm: f32,
    pub y_mm: f32,
    pub width_mm: f32,
    pub height_mm: f32,
}

#[derive(Debug, Clone, Deserialize)]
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
    pub align: Option<Align>,
    #[serde(default)]
    pub vertical_align: VerticalAlign,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Code128 {
    #[serde(flatten)]
    pub area: Area,
    pub data: String,
    /// Print the value under the bars.
    #[serde(default = "default_show_text")]
    pub show_text: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Qr {
    #[serde(flatten)]
    pub area: Area,
    pub data: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Align {
    Left,
    Center,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VerticalAlign {
    Top,
    #[default]
    Middle,
    Bottom,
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

    fn check(&self) -> Result<(), String> {
        if !(self.width_mm > 0.0 && self.width_mm <= MAX_WIDTH_MM) {
            return Err(format!(
                "The label width must be more than 0 and at most {MAX_WIDTH_MM} mm."
            ));
        }
        if !(self.height_mm > 0.0 && self.height_mm <= MAX_HEIGHT_MM) {
            return Err(format!(
                "The label height must be more than 0 and at most {MAX_HEIGHT_MM} mm."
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
        let area = object.area();
        if !(area.width_mm > 0.0 && area.height_mm > 0.0) {
            return Err("must have a width and a height above 0.".to_string());
        }
        let inside = area.x_mm >= -ROUNDING_MM
            && area.y_mm >= -ROUNDING_MM
            && area.x_mm + area.width_mm <= self.width_mm + ROUNDING_MM
            && area.y_mm + area.height_mm <= self.height_mm + ROUNDING_MM;
        if !inside {
            return Err("is partly outside the label.".to_string());
        }
        if let Object::Text(text) = object {
            if text.size_pt <= 0.0 {
                return Err("must have a size_pt above 0.".to_string());
            }
            if !(100..=900).contains(&text.weight) {
                return Err("must have a weight from 100 to 900.".to_string());
            }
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

    fn area(&self) -> &Area {
        match self {
            Object::Text(text) => &text.area,
            Object::Code128(barcode) => &barcode.area,
            Object::Qr(qr) => &qr.area,
        }
    }

    /// The name of the object's type, as written in the label file.
    fn kind(&self) -> &'static str {
        match self {
            Object::Text(_) => "text",
            Object::Code128(_) => "code128",
            Object::Qr(_) => "qr",
        }
    }
}

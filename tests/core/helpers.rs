use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::{Value, json};
use wlabels::bitmap::{Bitmap, mm_to_dots};
use wlabels::label::Label;
use wlabels::render::render;
use wlabels::text::load_fonts;

/// A label file with a 2 mm gap.
pub fn label_json(width_mm: f32, height_mm: f32, objects: &[Value]) -> String {
    json!({ "width_mm": width_mm, "height_mm": height_mm, "gap_mm": 2, "objects": objects })
        .to_string()
}

/// A box: x, y, width and height in mm.
pub type Box4 = [f32; 4];

fn object(kind: &str, [x, y, width, height]: Box4) -> Value {
    json!({ "type": kind, "x_mm": x, "y_mm": y, "width_mm": width, "height_mm": height })
}

pub fn text(area: Box4, text: &str, size_pt: f32) -> Value {
    let mut value = object("text", area);
    value["text"] = json!(text);
    value["size_pt"] = json!(size_pt);
    value
}

pub fn code128(area: Box4, data: &str) -> Value {
    let mut value = object("code128", area);
    value["data"] = json!(data);
    value
}

pub fn qr(area: Box4, data: &str) -> Value {
    let mut value = object("qr", area);
    value["data"] = json!(data);
    value
}

/// Returns `value` with one more field (or a changed one).
pub fn with(mut value: Value, field: &str, new: impl Into<Value>) -> Value {
    value[field] = new.into();
    value
}

/// Draws one object on a 100 x 60 mm label.
pub fn draw(object: Value) -> Result<Bitmap, String> {
    draw_json(&label_json(100.0, 60.0, &[object]))
}

pub fn draw_json(json: &str) -> Result<Bitmap, String> {
    let label = Label::from_json(json)?;
    render(&label, &mut load_fonts())
}

/// The smallest rectangle (in dots, both ends included) that holds all black dots.
#[derive(Debug)]
pub struct Ink {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Ink {
    pub fn width(&self) -> i32 {
        self.right - self.left + 1
    }

    /// Fails if any black dot is outside the box (one dot is allowed for rounding).
    pub fn assert_inside(&self, [x, y, width, height]: Box4) {
        let inside = self.left >= mm_to_dots(x) - 1
            && self.top >= mm_to_dots(y) - 1
            && self.right <= mm_to_dots(x + width) + 1
            && self.bottom <= mm_to_dots(y + height) + 1;
        assert!(
            inside,
            "black dots {self:?} go outside the box {x},{y} {width}x{height} mm = dots {}..{} x {}..{}",
            mm_to_dots(x),
            mm_to_dots(x + width),
            mm_to_dots(y),
            mm_to_dots(y + height),
        );
    }
}

pub fn ink(bitmap: &Bitmap) -> Option<Ink> {
    let mut found: Option<Ink> = None;
    for y in 0..bitmap.height {
        for x in 0..bitmap.width {
            if bitmap.is_black(x, y) {
                let (x, y) = (x as i32, y as i32);
                let ink = found.get_or_insert(Ink {
                    left: x,
                    top: y,
                    right: x,
                    bottom: y,
                });
                ink.left = ink.left.min(x);
                ink.right = ink.right.max(x);
                ink.bottom = y;
            }
        }
    }
    found
}

/// An empty folder for one test. `name` must be different in every test.
pub fn temp_dir(name: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

/// Reads all barcodes in a picture with the separate program `zbarimg`, one per line.
pub fn zbar(picture: &Path) -> String {
    let output = Command::new("zbarimg")
        .args(["--raw", "--quiet"])
        .arg(picture)
        .output()
        .expect("zbarimg is not installed. Run the tests inside `nix develop`.");
    assert!(
        output.status.success(),
        "zbarimg found no barcode in {}: {}",
        picture.display(),
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8_lossy(&output.stdout).into_owned()
}

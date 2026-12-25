use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, PoisonError};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use cosmic_text::FontSystem;
use serde_json::{Value, json};
use wlabels::bitmap::{Bitmap, mm_to_dots};
use wlabels::label::Label;
use wlabels::list::Table;
use wlabels::render::{draw_object, render};
use wlabels::text::load_fonts;

/// The folder with the fake `lp` and `lpstat`. Tests that run one of the two
/// use it as their only PATH and set `CUPS_SERVER` to `NO_SERVER`, so nothing
/// can reach a real printer.
pub const FAKE_LP: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/data/fake-lp");
pub const NO_SERVER: &str = "127.0.0.1:1";

/// A label file with a 2 mm gap.
pub fn label_json(width_mm: f32, height_mm: f32, objects: &[Value]) -> String {
    json!({ "width_mm": width_mm, "height_mm": height_mm, "gap_mm": 2, "objects": objects })
        .to_string()
}

/// A label file for a label that is turned on the roll.
pub fn turned_label_json(
    width_mm: f32,
    height_mm: f32,
    rotation: impl Into<Value>,
    objects: &[Value],
) -> String {
    let label = serde_json::from_str(&label_json(width_mm, height_mm, objects)).unwrap();
    with(label, "rotation", rotation).to_string()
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

pub fn ean13(area: Box4, data: &str) -> Value {
    let mut value = object("ean13", area);
    value["data"] = json!(data);
    value
}

pub fn rectangle(area: Box4, line_mm: f32) -> Value {
    with(object("rectangle", area), "line_mm", line_mm)
}

pub fn ellipse(area: Box4, line_mm: f32) -> Value {
    with(object("ellipse", area), "line_mm", line_mm)
}

pub fn line(area: Box4) -> Value {
    object("line", area)
}

/// An image object that holds `file`, the bytes of a PNG or JPEG file.
pub fn image(area: Box4, file: &[u8]) -> Value {
    with(object("image", area), "data", STANDARD.encode(file))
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
    with_fonts(|fonts| render(&label, fonts))
}

/// The bitmap of one object alone: as big as its box.
pub fn draw_alone(object: Value) -> Result<Bitmap, String> {
    let label = Label::from_json(&label_json(108.0, 2000.0, &[object]))?;
    with_fonts(|fonts| draw_object(&label.objects[0], fonts))
}

/// Loading the fonts is slow, so the tests hand them on to each other. Each of
/// the tests that run at the same time gets its own.
pub fn with_fonts<T>(use_them: impl FnOnce(&mut FontSystem) -> T) -> T {
    static SPARE: Mutex<Vec<FontSystem>> = Mutex::new(Vec::new());
    let spare = SPARE.lock().unwrap_or_else(PoisonError::into_inner).pop();
    let mut fonts = spare.unwrap_or_else(load_fonts);
    let result = use_them(&mut fonts);
    SPARE
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .push(fonts);
    result
}

/// All dots, row after row, true = black.
pub fn dots(bitmap: &Bitmap) -> Vec<Vec<bool>> {
    (0..bitmap.height)
        .map(|y| (0..bitmap.width).map(|x| bitmap.is_black(x, y)).collect())
        .collect()
}

/// The picture that the window gets: black, and see-through where uncovered.
pub fn window_picture(bitmap: &Bitmap) -> image::RgbaImage {
    let png = bitmap.to_transparent_png().unwrap();
    image::load_from_memory(&png).unwrap().into_rgba8()
}

/// Fails if the two bitmaps differ in size or in any dot.
pub fn assert_same(actual: &Bitmap, expected: &[Vec<bool>], what: &str) {
    let size = (actual.width, actual.height);
    let wanted = (expected.first().map_or(0, Vec::len), expected.len());
    assert_eq!(size, wanted, "{what}: the size differs");
    let wrong = dots(actual)
        .concat()
        .iter()
        .zip(expected.concat())
        .filter(|&(&a, b)| a != b)
        .count();
    assert_eq!(wrong, 0, "{what}: {wrong} dots differ");
}

/// How many dots of the bitmap are black, from 0.0 to 1.0.
pub fn black_share(bitmap: &Bitmap) -> f32 {
    let black = dots(bitmap).concat().iter().filter(|&&b| b).count();
    black as f32 / (bitmap.width * bitmap.height) as f32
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

/// A list as its file holds it: the names and the rows.
pub fn table(names: &[&str], rows: &[&[&str]]) -> Table {
    let cells = |row: &[&str]| row.iter().map(|cell| cell.to_string()).collect();
    Table {
        names: cells(names),
        rows: rows.iter().map(|row| cells(row)).collect(),
    }
}

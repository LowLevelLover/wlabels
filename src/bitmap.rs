//! The grid of black and white dots that a label is drawn on.

pub const DOTS_PER_INCH: f32 = 300.0;

pub struct Bitmap {
    pub width: usize,
    pub height: usize,
    /// Row after row, true = black.
    dots: Vec<bool>,
}

impl Bitmap {
    /// A white bitmap.
    pub fn new(width: usize, height: usize) -> Bitmap {
        Bitmap {
            width,
            height,
            dots: vec![false; width * height],
        }
    }

    /// Dots outside the bitmap are white.
    pub fn is_black(&self, x: usize, y: usize) -> bool {
        x < self.width && y < self.height && self.dots[y * self.width + x]
    }

    /// Makes a rectangle black. The parts outside the bitmap are ignored.
    pub fn fill_black(&mut self, x: i32, y: i32, width: i32, height: i32) {
        let right = x.saturating_add(width).min(self.width as i32);
        let bottom = y.saturating_add(height).min(self.height as i32);
        for row in y.max(0)..bottom {
            for column in x.max(0)..right {
                self.dots[row as usize * self.width + column as usize] = true;
            }
        }
    }

    /// The bitmap as a grey PNG picture.
    pub fn to_png(&self) -> Result<Vec<u8>, String> {
        let pixels: Vec<u8> = self
            .dots
            .iter()
            .map(|&black| if black { 0 } else { 255 })
            .collect();

        let mut picture = Vec::new();
        let mut encoder = png::Encoder::new(&mut picture, self.width as u32, self.height as u32);
        encoder.set_color(png::ColorType::Grayscale);
        encoder.set_depth(png::BitDepth::Eight);
        encoder
            .write_header()
            .and_then(|mut writer| {
                writer.write_image_data(&pixels)?;
                writer.finish()
            })
            .map_err(|error| format!("Could not make the PNG picture: {error}"))?;
        Ok(picture)
    }
}

pub fn mm_to_dots(mm: f32) -> i32 {
    (mm * DOTS_PER_INCH / 25.4).round() as i32
}

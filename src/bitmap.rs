//! The grid of dots that a label is drawn on. A printer dot is black or white;
//! the grid also keeps how much of each dot is covered, for smooth edges on the
//! screen.

pub const DOTS_PER_INCH: f32 = 300.0;
/// A dot that is covered this much or more is black on paper.
pub(crate) const BLACK_FROM: u8 = 128;

#[derive(Clone, Debug)]
pub struct Bitmap {
    pub width: usize,
    pub height: usize,
    /// Row after row, how much of each dot is covered: 0 = white, 255 = black.
    dots: Vec<u8>,
}

impl Bitmap {
    /// A white bitmap.
    pub fn new(width: usize, height: usize) -> Bitmap {
        Bitmap {
            width,
            height,
            dots: vec![0; width * height],
        }
    }

    /// Dots outside the bitmap are white.
    pub fn is_black(&self, x: usize, y: usize) -> bool {
        x < self.width && y < self.height && self.dots[y * self.width + x] >= BLACK_FROM
    }

    /// Makes a rectangle black. The parts outside the bitmap are ignored.
    pub fn fill_black(&mut self, x: i32, y: i32, width: i32, height: i32) {
        let right = x.saturating_add(width).min(self.width as i32);
        let bottom = y.saturating_add(height).min(self.height as i32);
        for row in y.max(0)..bottom {
            for column in x.max(0)..right {
                self.dots[row as usize * self.width + column as usize] = 255;
            }
        }
    }

    /// Covers a dot at least this much. A dot outside the bitmap is ignored.
    pub fn darken(&mut self, x: i32, y: i32, coverage: u8) {
        let (Ok(x), Ok(y)) = (usize::try_from(x), usize::try_from(y)) else {
            return;
        };
        if x < self.width && y < self.height {
            let dot = &mut self.dots[y * self.width + x];
            *dot = (*dot).max(coverage);
        }
    }

    /// Copies the dots of `other` onto this bitmap, with its top left corner at
    /// `left`, `top`. Its white dots cover nothing.
    pub fn add(&mut self, other: &Bitmap, left: i32, top: i32) {
        for y in 0..other.height {
            for x in 0..other.width {
                let coverage = other.dots[y * other.width + x];
                self.darken(left + x as i32, top + y as i32, coverage);
            }
        }
    }

    /// Whether a black dot of this bitmap lies on a black dot of `other`, when
    /// the top left corner of each is at the given dot.
    pub fn black_meets(&self, at: (i32, i32), other: &Bitmap, other_at: (i32, i32)) -> bool {
        // Only the part where the two boxes meet has to be looked at.
        let left = at.0.max(other_at.0);
        let top = at.1.max(other_at.1);
        let right = (at.0 + self.width as i32).min(other_at.0 + other.width as i32);
        let bottom = (at.1 + self.height as i32).min(other_at.1 + other.height as i32);
        (top..bottom).any(|y| {
            (left..right).any(|x| {
                self.is_black((x - at.0) as usize, (y - at.1) as usize)
                    && other.is_black((x - other_at.0) as usize, (y - other_at.1) as usize)
            })
        })
    }

    /// A copy turned clockwise by 0, 90, 180 or 270 degrees.
    pub fn turned(&self, degrees: i32) -> Bitmap {
        let mut bitmap = self.clone();
        for _ in 0..degrees / 90 {
            bitmap = bitmap.turned_a_quarter();
        }
        bitmap
    }

    /// A copy turned by a quarter clockwise, so width and height swap.
    fn turned_a_quarter(&self) -> Bitmap {
        let mut turned = Bitmap::new(self.height, self.width);
        for y in 0..self.height {
            for x in 0..self.width {
                let coverage = self.dots[y * self.width + x];
                turned.darken((self.height - 1 - y) as i32, x as i32, coverage);
            }
        }
        turned
    }

    /// The bitmap as a PNG picture, black and white as it is printed.
    pub fn to_png(&self) -> Result<Vec<u8>, String> {
        let pixels: Vec<u8> = self
            .dots
            .iter()
            .map(|&coverage| if coverage >= BLACK_FROM { 0 } else { 255 })
            .collect();
        self.encode_png(
            png::ColorType::Grayscale,
            png::Compression::Balanced,
            &pixels,
        )
    }

    /// The picture for the window: black, and as see-through as the dot is
    /// uncovered.
    pub fn to_transparent_png(&self) -> Result<Vec<u8>, String> {
        // Two bytes for each dot: black, then how much it hides.
        let pixels: Vec<u8> = self
            .dots
            .iter()
            .flat_map(|&coverage| [0, coverage])
            .collect();
        // It is made while the user resizes, so speed matters more than size.
        self.encode_png(
            png::ColorType::GrayscaleAlpha,
            png::Compression::Fast,
            &pixels,
        )
    }

    fn encode_png(
        &self,
        color: png::ColorType,
        compression: png::Compression,
        pixels: &[u8],
    ) -> Result<Vec<u8>, String> {
        let mut picture = Vec::new();
        let mut encoder = png::Encoder::new(&mut picture, self.width as u32, self.height as u32);
        encoder.set_color(color);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(compression);
        encoder
            .write_header()
            .and_then(|mut writer| {
                writer.write_image_data(pixels)?;
                writer.finish()
            })
            .map_err(|error| format!("Could not make the PNG picture: {error}"))?;
        Ok(picture)
    }
}

pub fn mm_to_dots(mm: f32) -> i32 {
    (mm * DOTS_PER_INCH / 25.4).round() as i32
}

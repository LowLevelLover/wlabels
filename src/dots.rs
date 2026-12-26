//! Makes the greys of a picture out of small black dots.
//!
//! Each dot becomes black or white, and what is wrong with it then is made up
//! for by the dots after it. So every part of the picture is as dark as it
//! should be. By itself that also frays the lines, because the soft edge of a
//! line is grey too. So the picture is sharpened first: that makes the edges
//! black and white, and only the real greys are left for the dots.

use image::GrayImage;
use image::imageops;

use crate::label::{DotSize, Image};

/// How much sharper the picture gets with a `detail` of 100.
const MOST_SHARPENING: f32 = 4.0;
/// Paper and ink that are lighter or darker than this are not meant to be grey.
/// Else a white that is not quite white gets a black dot here and there.
const CLEAN: f32 = 0.02;
/// Softer edges than this, in dots, take too long to sharpen.
const SOFTEST_EDGE: f32 = 8.0;

/// Which dots are black, row after row. The picture has one pixel for each dot.
/// One pixel of the picture file was made `bigger` times as big for it.
pub(crate) fn dots(picture: &GrayImage, bigger: f32, image: &Image) -> Vec<bool> {
    let sharpening = MOST_SHARPENING * image.detail as f32 / 100.0;
    // The edges in a picture that was made bigger are just as much softer.
    let blurred = imageops::blur(picture, bigger.clamp(1.0, SOFTEST_EDGE));
    let blackness: Vec<f32> = (picture.as_raw().iter())
        .zip(blurred.as_raw())
        .map(|(&grey, &around)| {
            let sharp = f32::from(grey) + sharpening * (f32::from(grey) - f32::from(around));
            let black = 1.0 - sharp / 255.0;
            image.lighten((black - CLEAN) / (1.0 - 2.0 * CLEAN))
        })
        .collect();
    spread(
        &blackness,
        picture.width() as usize,
        clumping(image.dot_size),
    )
}

/// How much a dot wants to be like the dots beside it. From 2 on, the greys
/// become stripes.
fn clumping(size: DotSize) -> f32 {
    match size {
        DotSize::Small => 0.0,
        DotSize::Medium => 0.5,
        DotSize::Large => 1.0,
    }
}

/// Makes each dot black or white, by the method of Floyd and Steinberg, with
/// the clumping of Levien. `blackness` is from 0 to 1 for each dot.
fn spread(blackness: &[f32], width: usize, clumping: f32) -> Vec<bool> {
    let mut black = vec![false; blackness.len()];
    // How much blackness the dots of this row and of the next one still have to
    // make up for. With a place more at both ends, which nobody reads.
    let mut missing = vec![0.0; width + 2];
    let mut missing_below = vec![0.0; width + 2];
    for (y, row) in blackness.chunks(width).enumerate() {
        // Every other row goes back from the right. Else the dots of an even
        // grey line up in slanting rows.
        let forwards = y % 2 == 0;
        let mut last = false;
        for i in 0..width {
            let x = if forwards { i } else { width - 1 - i };
            let wanted = row[x];
            let now = wanted + missing[x + 1];
            let above = y > 0 && black[(y - 1) * width + x];
            let like_both = (f32::from(u8::from(last)) + f32::from(u8::from(above))) / 2.0;
            // Full black and white stay as they are, so edges stay clean. The
            // nearer to them, the less the dots clump.
            let pull = clumping * 4.0 * wanted * (1.0 - wanted) * (like_both - wanted);
            last = wanted >= 1.0 || (wanted > 0.0 && now + pull >= 0.5);
            black[y * width + x] = last;

            let rest = (now - f32::from(u8::from(last))).clamp(-1.0, 1.0) / 16.0;
            let (before, after) = if forwards { (x, x + 2) } else { (x + 2, x) };
            missing[after] += rest * 7.0;
            missing_below[before] += rest * 3.0;
            missing_below[x + 1] += rest * 5.0;
            missing_below[after] += rest;
        }
        std::mem::swap(&mut missing, &mut missing_below);
        missing_below.fill(0.0);
    }
    black
}

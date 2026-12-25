//! Turns a bitmap into TSPL printer commands.

use crate::bitmap::Bitmap;
use crate::label::{Label, turned_size};

/// The same commands the printer's own driver sends, for one label.
pub fn to_tspl(label: &Label, bitmap: &Bitmap, copies: u32) -> Vec<u8> {
    let mut job = job_start(label);
    add_label(&mut job, &picture(label, bitmap), copies);
    job
}

/// The start of a job. It is sent once, also when the job has many labels.
pub fn job_start(label: &Label) -> Vec<u8> {
    let (width_mm, height_mm) = turned_size(label.rotation, label.width_mm, label.height_mm);
    let start = format!(
        "SIZE {:.1} mm, {:.1} mm\r\n\
         GAP {} mm, 0 mm\r\n\
         SET TEAR ON\r\n\
         SET CUTTER OFF\r\n\
         SET PEEL OFF\r\n",
        width_mm, height_mm, label.gap_mm
    );
    start.into_bytes()
}

/// The commands that put one label into the printer's memory. The bitmap shows
/// the label as it is read. Here it is turned the way the label lies on the
/// roll.
pub fn picture(label: &Label, bitmap: &Bitmap) -> Vec<u8> {
    let bitmap = bitmap.turned(label.rotation);
    let bytes_per_row = bitmap.width.div_ceil(8);
    let mut commands =
        format!("CLS\r\nBITMAP 0,0,{bytes_per_row},{},1,", bitmap.height).into_bytes();
    for y in 0..bitmap.height {
        for first_x in (0..bitmap.width).step_by(8) {
            commands.push(tspl_byte(&bitmap, first_x, y));
        }
    }
    commands.extend_from_slice(b"\r\n");
    commands
}

/// Adds one label to a job: its `picture` and how often it is printed.
pub fn add_label(job: &mut Vec<u8>, picture: &[u8], copies: u32) {
    job.extend_from_slice(picture);
    job.extend_from_slice(format!("PRINT 1,{copies}\r\n").as_bytes());
}

/// Eight dots of one row, the first dot in the highest bit.
/// The printer wants 0 for a black dot and 1 for a white one.
fn tspl_byte(bitmap: &Bitmap, first_x: usize, y: usize) -> u8 {
    let mut byte = 0;
    for bit in 0..8 {
        // Dots after the end of the row count as white.
        if !bitmap.is_black(first_x + bit, y) {
            byte |= 0b1000_0000 >> bit;
        }
    }
    byte
}

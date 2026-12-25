//! The bytes for the printer.

use wlabels::bitmap::Bitmap;
use wlabels::label::Label;
use wlabels::tspl::{add_label, job_start, picture, to_tspl};

use crate::helpers::*;

#[test]
fn tspl_has_the_header_the_dots_and_the_copies() {
    let label = Label::from_json(&label_json(100.0, 60.0, &[])).unwrap();
    let mut bitmap = Bitmap::new(1181, 708);
    for (x, y) in [(0, 0), (7, 0), (8, 1), (1180, 707)] {
        bitmap.fill_black(x, y, 1, 1);
    }

    // 1 is white. 148 bytes hold 1181 dots and 3 unused (white) bits.
    let mut dots = vec![0xFF_u8; 148 * 708];
    dots[0] = 0b0111_1110;
    dots[148 + 1] = 0b0111_1111;
    dots[148 * 708 - 1] = 0b1111_0111;

    let mut expected = b"SIZE 100.0 mm, 60.0 mm\r\n\
        GAP 2 mm, 0 mm\r\n\
        SET TEAR ON\r\n\
        SET CUTTER OFF\r\n\
        SET PEEL OFF\r\n\
        CLS\r\n\
        BITMAP 0,0,148,708,1,"
        .to_vec();
    expected.extend(&dots);
    expected.extend(b"\r\nPRINT 1,3\r\n");

    let bytes = to_tspl(&label, &bitmap, 3);
    assert_eq!(bytes.len(), expected.len());
    let first_difference = bytes.iter().zip(&expected).position(|(a, b)| a != b);
    assert_eq!(
        first_difference, None,
        "the bytes differ from this position on"
    );
}

#[test]
fn a_turned_label_is_turned_onto_the_roll() {
    let one_dot = |width, height, x, y| {
        let mut bitmap = Bitmap::new(width, height);
        bitmap.fill_black(x, y, 1, 1);
        bitmap
    };
    let roll = Label::from_json(&label_json(100.0, 60.0, &[])).unwrap();
    // Where the top left dot of the label, as it is read, comes out on the roll.
    for (rotation, x, y) in [(0, 0, 0), (90, 1180, 0), (180, 1180, 707), (270, 0, 707)] {
        let sideways = rotation % 180 == 90;
        let (width_mm, height_mm) = if sideways {
            (60.0, 100.0)
        } else {
            (100.0, 60.0)
        };
        let json = turned_label_json(width_mm, height_mm, rotation, &[]);
        let label = Label::from_json(&json).unwrap();
        let (width, height) = if sideways { (708, 1181) } else { (1181, 708) };
        let sent = to_tspl(&label, &one_dot(width, height, 0, 0), 2);
        let expected = to_tspl(&roll, &one_dot(1181, 708, x, y), 2);
        assert!(sent == expected, "rotation {rotation}");
    }
}

#[test]
fn fill_black_ignores_dots_outside_the_bitmap() {
    let mut bitmap = Bitmap::new(10, 10);
    bitmap.fill_black(-5, -5, 7, 7);
    bitmap.fill_black(8, 8, 100, 100);
    bitmap.fill_black(20, 0, 5, 5);
    bitmap.fill_black(i32::MAX - 1, 0, 5, 5);
    bitmap.fill_black(0, 5, -3, 2);

    let drawn = ink(&bitmap).unwrap();
    assert_eq!(
        (drawn.left, drawn.top, drawn.right, drawn.bottom),
        (0, 0, 9, 9)
    );
    assert!(bitmap.is_black(1, 1) && !bitmap.is_black(2, 2));
    assert!(bitmap.is_black(9, 9) && !bitmap.is_black(7, 7));
}

/// The same as the printer's own driver sends for three pages: the start once,
/// then `CLS`, `BITMAP` and `PRINT` for each label.
#[test]
fn several_labels_go_into_one_job_with_one_start() {
    let label = Label::from_json(&label_json(100.0, 60.0, &[])).unwrap();
    let copies = [1, 3, 2];
    let mut expected = b"SIZE 100.0 mm, 60.0 mm\r\n\
        GAP 2 mm, 0 mm\r\n\
        SET TEAR ON\r\n\
        SET CUTTER OFF\r\n\
        SET PEEL OFF\r\n"
        .to_vec();
    let mut job = job_start(&label);
    for (number, copies) in copies.into_iter().enumerate() {
        // Each label has another dot, so the order shows.
        let mut bitmap = Bitmap::new(1181, 708);
        bitmap.fill_black(number as i32, 0, 1, 1);
        let mut dots = vec![0xFF_u8; 148 * 708];
        dots[0] = !(0b1000_0000 >> number);
        expected.extend(b"CLS\r\nBITMAP 0,0,148,708,1,");
        expected.extend(&dots);
        expected.extend(format!("\r\nPRINT 1,{copies}\r\n").as_bytes());
        add_label(&mut job, &picture(&label, &bitmap), copies);
    }
    assert!(
        job == expected,
        "the job differs: {} bytes, expected {}",
        job.len(),
        expected.len()
    );
}

#[test]
fn a_job_of_one_label_is_what_it_was_before() {
    for rotation in [0, 90, 180, 270] {
        let (width, height) = if rotation % 180 == 90 {
            (60.0, 100.0)
        } else {
            (100.0, 60.0)
        };
        let label = Label::from_json(&turned_label_json(width, height, rotation, &[])).unwrap();
        let mut bitmap = Bitmap::new((width * 11.81) as usize, (height * 11.81) as usize);
        bitmap.fill_black(3, 5, 40, 20);
        let mut job = job_start(&label);
        add_label(&mut job, &picture(&label, &bitmap), 7);
        assert!(job == to_tspl(&label, &bitmap, 7), "rotation {rotation}");
    }
}

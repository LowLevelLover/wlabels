//! The bytes for the printer.

use wlabels::bitmap::Bitmap;
use wlabels::label::Label;
use wlabels::tspl::to_tspl;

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

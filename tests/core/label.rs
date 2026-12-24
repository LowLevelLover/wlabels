//! Reading the JSON file and the size of the picture.

use serde_json::{Value, json};
use wlabels::bitmap::mm_to_dots;
use wlabels::label::{Label, Object, VerticalAlign};

use crate::helpers::*;

fn error_of(json: &str) -> String {
    match Label::from_json(json) {
        Ok(_) => panic!("accepted a wrong label: {json}"),
        Err(message) => {
            assert!(!message.trim().is_empty(), "empty error for {json}");
            message
        }
    }
}

#[test]
fn fields_that_are_not_set_get_their_defaults() {
    let area = [0.0, 0.0, 50.0, 20.0];
    let json = label_json(100.0, 60.0, &[text(area, "a", 10.0), code128(area, "a")]);
    let label = Label::from_json(&json).unwrap();

    let [Object::Text(text), Object::Code128(barcode)] = &label.objects[..] else {
        panic!("expected a text and a barcode");
    };
    assert_eq!(text.font, "Dastkhat");
    assert_eq!(text.weight, 400);
    assert!(text.align.is_none());
    assert!(matches!(text.vertical_align, VerticalAlign::Middle));
    assert!(barcode.show_text);
}

#[test]
fn label_sizes_up_to_the_printer_limits_are_accepted() {
    for (width, height) in [(108.0, 2286.0), (108.0, 60.0), (10.0, 2286.0), (0.5, 0.5)] {
        if let Err(message) = Label::from_json(&label_json(width, height, &[])) {
            panic!("{width} x {height} mm was refused: {message}");
        }
    }
}

#[test]
fn wrong_label_sizes_are_errors() {
    for (width, height) in [
        (0.0, 60.0),
        (100.0, 0.0),
        (-1.0, 60.0),
        (100.0, -1.0),
        (108.1, 60.0),
        (100.0, 2286.1),
    ] {
        error_of(&label_json(width, height, &[]));
    }
    error_of(r#"{"width_mm": 100, "height_mm": 60, "gap_mm": -1, "objects": []}"#);
}

#[test]
fn a_wrong_object_is_an_error_that_names_it() {
    let good = text([0.0, 0.0, 10.0, 10.0], "a", 10.0);
    for area in [
        [0.0, 0.0, 0.0, 10.0],
        [0.0, 0.0, 10.0, 0.0],
        [0.0, 0.0, -5.0, 10.0],
        [0.0, 0.0, 10.0, -5.0],
        [-1.0, 0.0, 10.0, 10.0],
        [0.0, -1.0, 10.0, 10.0],
        [90.1, 0.0, 10.0, 10.0],
        [0.0, 50.1, 10.0, 10.0],
        [200.0, 200.0, 10.0, 10.0],
    ] {
        let message = error_of(&label_json(100.0, 60.0, &[good.clone(), qr(area, "a")]));
        assert!(
            message.contains('2') && message.to_lowercase().contains("qr"),
            "the error for {area:?} does not name object 2 (qr): {message}"
        );
    }
}

#[test]
fn an_object_that_touches_the_edges_is_accepted() {
    for area in [[0.0, 0.0, 100.0, 60.0], [33.3, 10.1, 66.7, 49.9]] {
        Label::from_json(&label_json(100.0, 60.0, &[qr(area, "a")])).unwrap();
    }
}

#[test]
fn unknown_missing_and_wrong_fields_are_errors() {
    let area = [0.0, 0.0, 10.0, 10.0];
    let one = |object: Value| label_json(100.0, 60.0, &[object]);
    let mut no_data = qr(area, "a");
    no_data.as_object_mut().unwrap().remove("data");

    for json in [
        String::new(),
        "not json".to_string(),
        "{".to_string(),
        "[]".to_string(),
        "{}".to_string(),
        json!({"width_mm": 100, "height_mm": 60, "gap_mm": 2}).to_string(),
        json!({"width_mm": "wide", "height_mm": 60, "gap_mm": 2, "objects": []}).to_string(),
        json!({"width_mm": 100, "height_mm": 60, "gap_mm": 2, "objects": [], "colour": 1})
            .to_string(),
        one(no_data),
        one(with(qr(area, "a"), "type", "ean13")),
        one(with(qr(area, "a"), "colour", "red")),
        one(with(text(area, "a", 10.0), "algin", "left")),
        one(with(text(area, "a", 10.0), "align", "middle")),
        one(with(text(area, "a", 10.0), "vertical_align", "center")),
        one(with(text(area, "a", 10.0), "weight", "bold")),
    ] {
        error_of(&json);
    }
}

#[test]
fn mm_become_dots_at_300_per_inch() {
    assert_eq!(mm_to_dots(0.0), 0);
    assert_eq!(mm_to_dots(25.4), 300);
    assert_eq!(mm_to_dots(60.0), 709); // 708.66 is rounded up
    assert_eq!(mm_to_dots(100.0), 1181); // 1181.1 is rounded down
}

#[test]
fn the_picture_size_is_the_label_size_rounded_down() {
    for ((width_mm, height_mm), dots) in [
        ((100.0, 60.0), (1181, 708)),
        // Whole inches must not lose a dot to rounding errors.
        ((25.4, 50.8), (300, 600)),
        ((101.6, 127.0), (1200, 1500)),
        ((12.7, 76.2), (150, 900)),
    ] {
        let bitmap = draw_json(&label_json(width_mm, height_mm, &[])).unwrap();
        assert_eq!(
            (bitmap.width, bitmap.height),
            dots,
            "{width_mm} x {height_mm} mm"
        );
        assert!(ink(&bitmap).is_none(), "an empty label must be white");
    }
}

#[test]
fn an_error_while_drawing_starts_with_the_object_and_does_not_quote_it() {
    let area = [0.0, 0.0, 30.0, 20.0];
    let secret = "PRIVATE ".repeat(20);
    let good = text(area, "a", 10.0);
    for (wrong, start) in [
        (qr([0.0, 0.0, 5.0, 5.0], &secret), "Object 2 (qr) "),
        (code128(area, &secret), "Object 2 (code128) "),
        (code128(area, "PRIVATE سلام"), "Object 2 (code128) "),
        (
            text([0.0, 0.0, 10.0, 5.0], &secret, 10.0),
            "Object 2 (text) ",
        ),
        (
            with(good.clone(), "font", "No Such Font"),
            "Object 2 (text) ",
        ),
    ] {
        let message = draw_json(&label_json(100.0, 60.0, &[good.clone(), wrong]))
            .map(|_| ())
            .unwrap_err();
        assert!(message.starts_with(start), "{message}");
        assert!(!message.contains("PRIVATE"), "{message}");
    }
}

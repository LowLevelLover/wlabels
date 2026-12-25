//! The sample list in `examples/`: what its three labels show.

use std::fs;
use std::path::Path;

use wlabels::columns::calculate;
use wlabels::dates::parse_day;
use wlabels::fill::fill;
use wlabels::label::{Label, Object};
use wlabels::list::read_list;
use wlabels::painter::Painter;

use crate::helpers::*;

const EXAMPLES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/examples");

#[test]
fn the_sample_list_gives_three_labels_without_a_problem() {
    let folder = Path::new(EXAMPLES);
    let json = fs::read_to_string(folder.join("products.json")).unwrap();
    let label = Label::from_json(&json).unwrap();
    let list_file = folder.join(&label.list.as_ref().unwrap().file);
    let table = read_list(&list_file, None).unwrap().table;
    let day = parse_day("2026-12-25").unwrap();
    let values = calculate(&table, &label.columns, day);

    let products = [
        ("زعفران قائنات", "۱٬۲۵۰٬۰۰۰", "۴٫۶", "2000000000015"),
        ("پسته اکبری", "۷۸۰٬۰۰۰", "۵۰۰", "2000000000022"),
        ("چای لاهیجان", "۳۲۰٬۰۰۰", "۴۵۰", "2000000000039"),
    ];
    assert_eq!(values.rows.len(), products.len());
    let pictures = temp_dir("examples-products");
    with_fonts(|fonts| {
        let painter = Painter::new(&label, fonts);
        for (cells, (name, price, weight, barcode)) in values.rows.iter().zip(products) {
            assert_eq!(painter.check(&values.names, cells, fonts), [], "{name}");

            let texts: Vec<String> = label
                .objects
                .iter()
                .filter_map(
                    |object| match fill(object, &values.names, cells, true).unwrap() {
                        Object::Text(text) => Some(text.text),
                        _ => None,
                    },
                )
                .collect();
            let expected = [
                name.to_string(),
                format!("{price} تومان"),
                format!("وزن: {weight} گرم"),
                "تاریخ: ۱۴۰۵/۱۰/۰۴".to_string(),
            ];
            assert_eq!(texts, expected);

            let picture = pictures.join(format!("{barcode}.png"));
            let bitmap = painter.paint(&values.names, cells, fonts).unwrap();
            fs::write(&picture, bitmap.to_png().unwrap()).unwrap();
            assert_eq!(zbar(&picture), format!("{barcode}\n"), "{name}");
        }
    });
}

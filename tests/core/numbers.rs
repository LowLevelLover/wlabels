//! Phone and card numbers inside a Persian line keep their groups in the typed order.

use wlabels::numbers::keep_numbers_in_order;

use crate::helpers::*;

/// `text` with "[" and "]" turned into the invisible marks around a number.
fn marked(text: &str) -> String {
    text.replace('[', "\u{2066}").replace(']', "\u{2069}")
}

#[test]
fn numbers_that_need_it_are_marked_and_nothing_else() {
    // In the second column "[...]" is what gets the marks.
    for (text, expected) in [
        ("تلفن: ۰۹۱۲ ۳۴۵ ۶۷۸۹", "تلفن: [۰۹۱۲ ۳۴۵ ۶۷۸۹]"),
        ("تلفن: ۰۹۱۲-۳۴۵-۶۷۸۹", "تلفن: [۰۹۱۲-۳۴۵-۶۷۸۹]"),
        ("تلفن: 0912 345 6789", "تلفن: [0912 345 6789]"),
        ("دمای -۵ درجه", "دمای [-۵] درجه"),
        // A price with the Persian thousands and decimal signs is one number.
        ("قیمت: -۱٬۲۵۰٬۰۰۰ تومان", "قیمت: [-۱٬۲۵۰٬۰۰۰] تومان"),
        ("-۱٬۲۵۰٫۵", "[-۱٬۲۵۰٫۵]"),
        ("دمای -۴٫۶", "دمای [-۴٫۶]"),
        ("قیمت ۱٬۲۵۰٫۵ تومان", "قیمت ۱٬۲۵۰٫۵ تومان"),
        ("تلفن +۹۸ ۹۱۲ ۳۴۵", "تلفن [+۹۸ ۹۱۲ ۳۴۵]"),
        ("۰۹۱۲ ۳۴۵ تلفن", "[۰۹۱۲ ۳۴۵] تلفن"),
        // The English letters of one line say nothing about the next.
        ("کد AB\nتلفن ۰۹۱۲ ۳۴۵", "کد AB\nتلفن [۰۹۱۲ ۳۴۵]"),
        // No space, dash or sign.
        ("۲۵,۰۰۰ تومان", "۲۵,۰۰۰ تومان"),
        ("تاریخ ۱۴۰۵/۰۹/۲۷", "تاریخ ۱۴۰۵/۰۹/۲۷"),
        ("۱۰٪ تخفیف", "۱۰٪ تخفیف"),
        // Two numbers, and a dash that is not a sign.
        ("۱۰ - ۲۰ عدد", "۱۰ - ۲۰ عدد"),
        ("کد-۵", "کد-۵"),
        // After English letters, or with a letter right behind.
        ("کد AB 12-34", "کد AB 12-34"),
        ("کد AB-12-34", "کد AB-12-34"),
        ("سایز 10-15cm", "سایز 10-15cm"),
        ("", ""),
    ] {
        assert_eq!(keep_numbers_in_order(text), marked(expected), "{text:?}");
    }
}

#[test]
fn a_number_in_a_persian_line_is_drawn_in_the_typed_order() {
    let area = [5.0, 5.0, 90.0, 30.0];
    let eight = ink(&draw(text(area, "۸", 30.0)).unwrap()).unwrap();
    for content in ["تلفن: ۱۱۱ ۸۸۸", "تلفن: ۱۱۱-۸۸۸", "تلفن: 111 888888"] {
        let bitmap = draw(text(area, content, 30.0)).unwrap();
        let used: Vec<usize> = (0..bitmap.width)
            .filter(|&x| (0..bitmap.height).any(|y| bitmap.is_black(x, y)))
            .collect();
        // Typed order: the leftmost shape is a narrow "1", not a wide "8".
        let first_end = used.windows(2).find(|p| p[1] > p[0] + 1).unwrap()[0];
        let first_width = (first_end - used[0] + 1) as i32;
        assert!(
            first_width * 2 < eight.width(),
            "{content}: the leftmost shape is {first_width} dots wide"
        );
    }
}

#[test]
fn a_negative_price_is_drawn_as_one_number() {
    let area = [5.0, 5.0, 90.0, 30.0];
    for price in ["-۱٬۲۵۰٬۰۰۰", "-۱٬۲۵۰٫۵"] {
        let drawn = draw(text(area, &format!("قیمت: {price} تومان"), 20.0)).unwrap();
        // The same line with the whole price marked by hand.
        let marked = format!("قیمت: \u{2066}{price}\u{2069} تومان");
        let expected = draw(text(area, &marked, 20.0)).unwrap();
        assert_same(&drawn, &dots(&expected), price);
    }
}

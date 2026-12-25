//! Numbers and digits, Persian and English: how they are read, rounded and
//! written, and kept in order inside a Persian text.

/// Starts and ends a part that runs left to right. Both are invisible.
const START_LEFT_TO_RIGHT: char = '\u{2066}';
const END_LEFT_TO_RIGHT: char = '\u{2069}';

/// Has Persian or Arabic digits and no letters.
pub fn is_persian_number(line: &str) -> bool {
    line.chars().any(is_persian_digit) && !line.chars().any(char::is_alphabetic)
}

/// A Persian or an Arabic digit.
fn is_persian_digit(character: char) -> bool {
    normal_digit(character).is_some()
}

/// The digit 0 to 9 that a Persian or an Arabic digit stands for.
fn normal_digit(character: char) -> Option<char> {
    let zero = match character {
        '۰'..='۹' => '۰',
        '٠'..='٩' => '٠',
        _ => return None,
    };
    char::from_digit(u32::from(character) - u32::from(zero), 10)
}

/// Persian and Arabic digits become 0 to 9.
pub(crate) fn to_normal_digits(text: &str) -> String {
    text.chars()
        .map(|character| normal_digit(character).unwrap_or(character))
        .collect()
}

/// The digits 0 to 9 become Persian ones, and a point between two digits
/// becomes the Persian one.
pub(crate) fn to_persian_digits(text: &str) -> String {
    let mut result = String::new();
    let mut after_digit = false;
    let mut characters = text.chars().peekable();
    while let Some(character) = characters.next() {
        let before_digit = characters.peek().is_some_and(char::is_ascii_digit);
        let persian = character
            .to_digit(10)
            .and_then(|digit| char::from_u32(u32::from('۰') + digit));
        result.push(match persian {
            Some(persian) => persian,
            None if character == '.' && after_digit && before_digit => '٫',
            None => character,
        });
        after_digit = character.is_ascii_digit();
    }
    result
}

/// Whether there is nothing but 0 to 9 in the text.
pub(crate) fn all_digits(text: &str) -> bool {
    text.bytes().all(|byte| byte.is_ascii_digit())
}

/// A text that looks like a number, written the plain way: "۱٬۲۵۰٫۵" and
/// "1,250.5" give "1250.5". Gives `None` for other texts, such as "1,5".
pub fn plain_number(text: &str) -> Option<String> {
    let text = to_normal_digits(text.trim())
        .replace('٬', ",")
        .replace('٫', ".");
    let (sign, unsigned) = match text.strip_prefix('-') {
        Some(rest) => ("-", rest),
        None => ("", text.as_str()),
    };
    let (whole, fraction) = match unsigned.split_once('.') {
        Some((whole, fraction)) => (whole, Some(fraction)),
        None => (unsigned, None),
    };
    if fraction.is_some_and(|fraction| fraction.is_empty() || !all_digits(fraction)) {
        return None;
    }

    // A comma may only stand between groups of three digits.
    let groups: Vec<&str> = whole.split(',').collect();
    let grouped_right = groups.len() == 1
        || groups.iter().enumerate().all(|(index, group)| match index {
            0 => (1..=3).contains(&group.len()),
            _ => group.len() == 3,
        });
    let has_digits = !whole.is_empty() || fraction.is_some();
    if !has_digits || !grouped_right || !groups.iter().all(|group| all_digits(group)) {
        return None;
    }

    let digits = groups.concat();
    let whole = match digits.trim_start_matches('0') {
        "" => "0",
        digits => digits,
    };
    let number = match fraction {
        Some(fraction) => format!("{whole}.{fraction}"),
        None => whole.to_string(),
    };
    let zero = number.bytes().all(|byte| byte == b'0' || byte == b'.');
    Some(format!("{}{number}", if zero { "" } else { sign }))
}

/// The number in a text that looks like one.
pub(crate) fn number_in(text: &str) -> Option<f64> {
    plain_number(text)?.parse().ok()
}

/// Rounds to some digits after the point, half away from zero. Negative
/// `digits` round before the point, as in Excel.
pub(crate) fn round(number: f64, digits: i32) -> f64 {
    let power = 10_f64.powi(digits.clamp(-300, 300).abs());
    let rounded = if digits >= 0 {
        let shifted = cut(number * power);
        if !shifted.is_finite() {
            return number;
        }
        shifted.round() / power
    } else {
        cut(number / power).round() * power
    };
    // Not -0.
    if rounded == 0.0 { 0.0 } else { rounded }
}

/// Cuts to 15 digits, as Excel does, so that 1250000 * 1.1 is 1375000.
pub(crate) fn cut(number: f64) -> f64 {
    format!("{number:.14e}").parse().unwrap_or(number)
}

/// In right-to-left text, Unicode puts the groups of "۰۹۱۲ ۳۴۵ ۶۷۸۹" from right
/// to left. This marks such numbers, so their groups stay in the typed order.
/// Numbers after English text are left alone: they are in order already.
pub fn keep_numbers_in_order(text: &str) -> String {
    let characters: Vec<char> = text.chars().collect();
    let mut result = String::new();
    // Whether the last letter on this line is an English one.
    let mut after_english = false;
    let mut start = 0;
    while start < characters.len() {
        let end = number_end(&characters, start);
        if end == start {
            // No number starts here.
            let character = characters[start];
            if character == '\n' {
                after_english = false;
            } else if character.is_alphabetic() {
                after_english = character.is_ascii_alphabetic();
            }
            result.push(character);
            start += 1;
            continue;
        }

        let number: String = characters[start..end].iter().collect();
        let letter_follows = characters.get(end).is_some_and(|next| next.is_alphabetic());
        // A number with no space, dash or sign is drawn right without marks.
        if number.contains([' ', '-', '+']) && !after_english && !letter_follows {
            result.push(START_LEFT_TO_RIGHT);
            result.push_str(&number);
            result.push(END_LEFT_TO_RIGHT);
        } else {
            result.push_str(&number);
        }
        start = end;
    }
    result
}

/// Where the number that starts at `start` ends. Gives `start` when no number
/// starts there. A number is an optional sign, then groups of digits with one
/// separator between them.
fn number_end(characters: &[char], start: usize) -> usize {
    let is_digit = |at: usize| {
        characters
            .get(at)
            .is_some_and(|&c| c.is_ascii_digit() || is_persian_digit(c))
    };

    let mut end = start;
    let has_sign = matches!(characters[start], '+' | '-')
        && (start == 0 || matches!(characters[start - 1], ' ' | '\n'));
    if has_sign {
        end += 1;
    }
    if !is_digit(end) {
        return start;
    }
    while is_digit(end)
        // '٬' and '٫' are the Persian thousands and decimal signs.
        || (matches!(
            characters.get(end),
            Some(' ' | '-' | '/' | '.' | ',' | ':' | '٬' | '٫')
        ) && is_digit(end + 1))
    {
        end += 1;
    }
    end
}

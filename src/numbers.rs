//! Rules for numbers in Persian text.

/// Starts and ends a part that runs left to right. Both are invisible.
const START_LEFT_TO_RIGHT: char = '\u{2066}';
const END_LEFT_TO_RIGHT: char = '\u{2069}';

/// Has Persian or Arabic digits and no letters.
pub fn is_persian_number(line: &str) -> bool {
    line.chars().any(is_persian_digit) && !line.chars().any(char::is_alphabetic)
}

/// A Persian or an Arabic digit.
fn is_persian_digit(character: char) -> bool {
    matches!(character, '۰'..='۹' | '٠'..='٩')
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
        || (matches!(characters.get(end), Some(' ' | '-' | '/' | '.' | ',' | ':'))
            && is_digit(end + 1))
    {
        end += 1;
    }
    end
}

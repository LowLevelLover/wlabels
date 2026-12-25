//! The formulas of columns, such as `round({price} * 1.1, -3)`. A formula is
//! calculated while it is read.

use crate::dates::{Day, add_months, in_range, parse_day, show_day};
use crate::label::DateStyle;
use crate::numbers::{cut, number_in, round};

/// The deepest that brackets and minus signs may go inside each other.
const DEEPEST: u32 = 50;

/// What a formula calculates with.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Number(f64),
    Text(String),
    Day(Day),
}

impl Value {
    /// The value as text without format: a date is written 2026-12-25.
    pub fn plain(&self) -> String {
        match self {
            // Not "-0".
            Value::Number(number) if *number == 0.0 => "0".to_string(),
            Value::Number(number) => number.to_string(),
            Value::Text(text) => text.clone(),
            Value::Day(day) => show_day(*day, DateStyle::Gregorian),
        }
    }
}

/// Gives the value of a column by its name, and the text that is shown for it on
/// the label.
pub type ValueOf<'a> = dyn Fn(&str) -> Result<(Value, String), String> + 'a;

/// Calculates a formula.
pub fn calculate_formula(formula: &str, value_of: &ValueOf) -> Result<Value, String> {
    let mut reader = Reader {
        rest: formula,
        depth: 0,
        value_of,
    };
    let result = reader.joined()?;
    if reader.eat(')') {
        return Err("a ( is missing".to_string());
    }
    if !reader.rest.is_empty() {
        return Err(not_understood(reader.rest));
    }
    Ok(result.value)
}

fn not_understood(rest: &str) -> String {
    format!("\"{rest}\" in the formula is not understood")
}

/// A value inside a formula. One that is a column has its name, for error
/// messages, and the text that the label shows for it, for `&`.
struct Part {
    value: Value,
    column: Option<String>,
    shown: Option<String>,
}

impl Part {
    fn new(value: Value) -> Part {
        Part {
            value,
            column: None,
            shown: None,
        }
    }

    /// The text that `&` joins: a column as the label shows it, a calculated
    /// date in the usual style of dates.
    fn shown(&self) -> String {
        match (&self.shown, &self.value) {
            (Some(shown), _) => shown.clone(),
            (None, Value::Day(day)) => show_day(*day, DateStyle::default()),
            (None, value) => value.plain(),
        }
    }

    /// A calculated number.
    fn number_result(number: f64) -> Result<Part, String> {
        if !number.is_finite() {
            return Err("a number is too big".to_string());
        }
        Ok(Part::new(Value::Number(cut(number))))
    }

    /// A calculated date.
    fn day_result(day: Day) -> Result<Part, String> {
        if !in_range(day) {
            return Err("a date is not in the years 1300 to 1500".to_string());
        }
        Ok(Part::new(Value::Day(day)))
    }

    /// Why this value is not what is needed.
    fn is_not(&self, wanted: &str) -> String {
        let text = self.value.plain();
        match &self.column {
            Some(column) if text.trim().is_empty() => format!("{column} is empty"),
            Some(column) => format!("\"{text}\" in {column} is not {wanted}"),
            None => format!("\"{text}\" is not {wanted}"),
        }
    }

    fn number(&self) -> Result<f64, String> {
        let number = match &self.value {
            Value::Number(number) => Some(*number),
            Value::Text(text) => number_in(text),
            Value::Day(_) => None,
        };
        match number {
            Some(number) if number.is_finite() => Ok(number),
            _ => Err(self.is_not("a number")),
        }
    }

    fn day(&self) -> Result<Day, String> {
        let day = match &self.value {
            Value::Day(day) => Some(*day),
            Value::Text(text) => parse_day(text),
            Value::Number(_) => None,
        };
        day.ok_or_else(|| self.is_not("a date"))
    }

    /// `+` takes dates and numbers.
    fn plus(&self, other: &Part) -> Result<Part, String> {
        match (self.day().ok(), other.day().ok()) {
            (Some(_), Some(_)) => Err("two dates cannot be added".to_string()),
            (Some(day), None) => Part::day_result(later(day, other.number()?)),
            (None, Some(day)) => Part::day_result(later(day, self.number()?)),
            (None, None) => Part::number_result(self.number()? + other.number()?),
        }
    }

    /// `-` takes dates and numbers too.
    fn minus(&self, other: &Part) -> Result<Part, String> {
        match (self.day().ok(), other.day().ok()) {
            (Some(day), Some(other)) => Part::number_result((day.0 - other.0) as f64),
            (Some(day), None) => Part::day_result(later(day, -other.number()?)),
            (None, Some(_)) => Err("a date cannot be taken from a number".to_string()),
            (None, None) => Part::number_result(self.number()? - other.number()?),
        }
    }
}

/// The day some days later. A part of a day is left out.
fn later(day: Day, days: f64) -> Day {
    Day(day.0.saturating_add(days as i64))
}

struct Reader<'a> {
    /// The part of the formula that is not read yet.
    rest: &'a str,
    depth: u32,
    value_of: &'a ValueOf<'a>,
}

impl<'a> Reader<'a> {
    /// Reads `wanted` if it comes next.
    fn eat(&mut self, wanted: char) -> bool {
        self.rest = self.rest.trim_start();
        match self.rest.strip_prefix(wanted) {
            Some(rest) => {
                self.rest = rest;
                true
            }
            None => false,
        }
    }

    fn expect(&mut self, wanted: char) -> Result<(), String> {
        if self.eat(wanted) {
            Ok(())
        } else {
            Err(format!("a {wanted} is missing"))
        }
    }

    /// Reads everything up to `end`, and `end` itself.
    fn up_to(&mut self, end: char) -> Result<&'a str, String> {
        let (text, rest) = self
            .rest
            .split_once(end)
            .ok_or_else(|| format!("a {end} is missing"))?;
        self.rest = rest;
        Ok(text)
    }

    /// Reads the characters that pass the test.
    fn word(&mut self, test: impl Fn(char) -> bool) -> &'a str {
        let end = self.rest.find(|c| !test(c)).unwrap_or(self.rest.len());
        let (word, rest) = self.rest.split_at(end);
        self.rest = rest;
        word
    }

    /// Texts joined with `&`, which binds weakest.
    fn joined(&mut self) -> Result<Part, String> {
        let mut result = self.sum()?;
        while self.eat('&') {
            let text = result.shown() + &self.sum()?.shown();
            result = Part::new(Value::Text(text));
        }
        Ok(result)
    }

    fn sum(&mut self) -> Result<Part, String> {
        let mut result = self.product()?;
        loop {
            if self.eat('+') {
                result = result.plus(&self.product()?)?;
            } else if self.eat('-') {
                result = result.minus(&self.product()?)?;
            } else {
                return Ok(result);
            }
        }
    }

    fn product(&mut self) -> Result<Part, String> {
        let mut result = self.single()?;
        loop {
            if self.eat('*') {
                let other = self.single()?;
                result = Part::number_result(result.number()? * other.number()?)?;
            } else if self.eat('/') {
                let other = self.single()?.number()?;
                if other == 0.0 {
                    return Err("a number is divided by 0".to_string());
                }
                result = Part::number_result(result.number()? / other)?;
            } else {
                return Ok(result);
            }
        }
    }

    /// One value: a number, a text, a column, a function, or any of these
    /// behind a minus sign or in brackets.
    fn single(&mut self) -> Result<Part, String> {
        // Everything that goes deeper comes through here, so this limit keeps
        // a long formula from filling the stack.
        if self.depth == DEEPEST {
            return Err("the formula has too many brackets".to_string());
        }
        self.depth += 1;
        let result = self.single_inside();
        self.depth -= 1;
        result
    }

    fn single_inside(&mut self) -> Result<Part, String> {
        if self.eat('-') {
            return Part::number_result(-self.single()?.number()?);
        }
        if self.eat('(') {
            let result = self.joined()?;
            self.expect(')')?;
            return Ok(result);
        }
        if self.eat('"') {
            let text = self.up_to('"')?;
            return Ok(Part::new(Value::Text(text.to_string())));
        }
        if self.eat('{') {
            let name = self.up_to('}')?;
            let (value, shown) = (self.value_of)(name)?;
            return Ok(Part {
                value,
                column: Some(name.to_string()),
                shown: Some(shown),
            });
        }

        match self.rest.chars().next() {
            None => Err("the formula is not complete".to_string()),
            Some(c) if c.is_alphabetic() => self.function(),
            Some(_) => self.number(),
        }
    }

    fn number(&mut self) -> Result<Part, String> {
        let word = self.word(|c| c.is_numeric() || matches!(c, '.' | '٫' | '٬'));
        if word.is_empty() {
            return Err(not_understood(self.rest));
        }
        match number_in(word) {
            Some(number) => Part::number_result(number),
            None => Err(format!("\"{word}\" is not a number")),
        }
    }

    fn function(&mut self) -> Result<Part, String> {
        let name = self.word(char::is_alphanumeric);
        if !matches!(name, "round" | "months") {
            return Err(format!(
                "there is no function \"{name}\". A column is written as {{name}}"
            ));
        }
        self.expect('(')?;
        let first = self.joined()?;
        self.expect(',')?;
        let second = self.joined()?.number()?;
        self.expect(')')?;
        if name == "round" {
            Part::number_result(round(first.number()?, second as i32))
        } else {
            Part::day_result(add_months(first.day()?, second as i64))
        }
    }
}

//! What each cell of a list becomes on the label: its formula and its format.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::dates::{Day, parse_day, show_day};
use crate::ean13::check_13_digits;
use crate::formula::{Value, calculate_formula};
use crate::label::{Column, DateStyle, Show};
use crate::list::Table;
use crate::numbers::{plain_number, round, to_normal_digits, to_persian_digits};

/// The column that the program adds itself, unless the list has one.
const TODAY: &str = "today";
/// The values that Excel shows for a cell it could not calculate. Rare ones are
/// here too: a missed one would be printed on a label. "#GETTING_DATA" is what a
/// CSV file saved by Excel can hold, an Excel file is read as "#DATA!".
const EXCEL_ERRORS: [&str; 17] = [
    "#NULL!",
    "#DIV/0!",
    "#VALUE!",
    "#REF!",
    "#NAME?",
    "#NUM!",
    "#N/A",
    "#GETTING_DATA",
    "#DATA!",
    "#SPILL!",
    "#CALC!",
    "#BLOCKED!",
    "#UNKNOWN!",
    "#FIELD!",
    "#CONNECT!",
    "#BUSY!",
    "#PYTHON!",
];

/// One value, ready for the label.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct Cell {
    /// Without format, for barcodes and QR codes.
    pub plain: String,
    /// With format, for texts.
    pub shown: String,
    /// Why the value cannot be printed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// The names of the columns and the cells of each row.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct Values {
    pub names: Vec<String>,
    pub rows: Vec<Vec<Cell>>,
}

/// The values of every row: the columns of the list, then the calculated ones,
/// then `today`.
pub fn calculate(table: &Table, columns: &BTreeMap<String, Column>, today: Day) -> Values {
    let mut names = table.names.clone();
    let calculated = columns.iter().filter(|(name, column)| {
        !column.formula.is_empty() && !table.names.contains(name) && *name != TODAY
    });
    names.extend(calculated.map(|(name, _column)| name.clone()));
    let mut settings: Vec<Column> = names
        .iter()
        .map(|name| columns.get(name).cloned().unwrap_or_default())
        .collect();

    let add_today = !names.iter().any(|name| name == TODAY);
    // Only the style of the date can be chosen for it.
    let today_style = columns
        .get(TODAY)
        .map_or_else(Default::default, |c| c.style);
    if add_today {
        names.push(TODAY.to_string());
        settings.push(Column {
            show: Show::Date,
            style: today_style,
            ..Column::default()
        });
    }

    let calculation = Calculation {
        names: &names,
        settings: &settings,
        from_list: table.names.len(),
        add_today,
        today,
        today_style,
    };
    let rows = table.rows.iter().map(|row| calculation.row(row)).collect();
    Values { names, rows }
}

/// What all rows have in common.
struct Calculation<'a> {
    names: &'a [String],
    settings: &'a [Column],
    /// How many of the columns are in the list.
    from_list: usize,
    add_today: bool,
    today: Day,
    today_style: DateStyle,
}

impl Calculation<'_> {
    /// The cells of one row, from left to right: a formula can use the cells
    /// before it.
    fn row(&self, row: &[String]) -> Vec<Cell> {
        let mut cells = Vec::new();
        for (name, column) in self.names.iter().zip(self.settings) {
            // A calculated column has nothing in the file.
            let from_file = row.get(cells.len()).map_or("", String::as_str);
            let result = self
                .value(name, column, from_file, &cells)
                .and_then(|value| format_value(&value, name, column));
            cells.push(match result {
                Ok((plain, shown)) => Cell {
                    plain,
                    shown,
                    error: None,
                },
                Err(error) => Cell {
                    plain: from_file.to_string(),
                    shown: from_file.to_string(),
                    error: Some(error),
                },
            });
        }
        cells
    }

    /// The value of a column before its format: from its formula, or else from
    /// the file.
    fn value(
        &self,
        name: &str,
        column: &Column,
        from_file: &str,
        before: &[Cell],
    ) -> Result<Value, String> {
        if self.add_today && name == TODAY {
            return Ok(Value::Day(self.today));
        }
        if column.formula.is_empty() {
            return usable(name, Value::Text(from_file.to_string()));
        }
        let value_of = |wanted: &str| self.value_in_formula(wanted, name, from_file, before);
        usable(name, calculate_formula(&column.formula, &value_of)?)
    }

    /// What `{wanted}` stands for in the formula of the column `name`: its value
    /// to calculate with, and its text to join with `&`.
    fn value_in_formula(
        &self,
        wanted: &str,
        name: &str,
        from_file: &str,
        before: &[Cell],
    ) -> Result<(Value, String), String> {
        // Its own name stands for the value from the file.
        if wanted == name {
            if before.len() >= self.from_list {
                return Err(format!("{name} cannot use itself"));
            }
            let value = usable(name, Value::Text(from_file.to_string()))?;
            return Ok((value, from_file.to_string()));
        }
        let mut calculated = self.names.iter().zip(before);
        if let Some((_, cell)) = calculated.find(|(column, _)| *column == wanted) {
            return match &cell.error {
                Some(error) => Err(error.clone()),
                None => Ok((Value::Text(cell.plain.clone()), cell.shown.clone())),
            };
        }
        if wanted == TODAY && self.add_today {
            let shown = show_day(self.today, self.today_style);
            return Ok((Value::Day(self.today), shown));
        }
        if self.names.iter().any(|column| column == wanted) {
            return Err(format!(
                "\"{wanted}\" comes after this column, so it cannot be used"
            ));
        }
        Err(format!("there is no column \"{wanted}\""))
    }
}

/// Refuses a value that Excel could not calculate.
fn usable(name: &str, value: Value) -> Result<Value, String> {
    match &value {
        Value::Text(text) if EXCEL_ERRORS.contains(&text.trim()) => {
            Err(format!("{name} has the Excel error {}", text.trim()))
        }
        _ => Ok(value),
    }
}

/// The plain and the shown form of a value.
fn format_value(value: &Value, name: &str, column: &Column) -> Result<(String, String), String> {
    let text = value.plain();
    if column.show != Show::Text && text.trim().is_empty() {
        return Ok((String::new(), String::new()));
    }
    let is_not = |wanted: &str| format!("\"{text}\" in {name} is not {wanted}");

    match column.show {
        Show::Text => {
            let shown = if column.persian_digits {
                to_persian_digits(&text)
            } else {
                text.clone()
            };
            Ok((to_normal_digits(&text), shown))
        }
        Show::Number => {
            let plain = plain_number(&text).ok_or_else(|| is_not("a number"))?;
            let shown = format_number(&plain, column).ok_or_else(|| is_not("a number"))?;
            Ok((plain, shown))
        }
        Show::Date => {
            let day = match value {
                Value::Day(day) => *day,
                _ => parse_day(&text).ok_or_else(|| is_not("a date"))?,
            };
            let plain = show_day(day, DateStyle::Gregorian);
            Ok((plain, show_day(day, column.style)))
        }
        Show::Barcode => {
            let digits = to_normal_digits(text.trim());
            check_13_digits(&digits).map_err(|problem| {
                let problem = problem.trim_end_matches('.');
                format!("\"{text}\" in {name} {problem}")
            })?;
            Ok((digits.clone(), digits))
        }
    }
}

/// A number from `plain_number` with the decimals, separators and digits of its
/// column. Gives `None` when it is too big.
fn format_number(plain: &str, column: &Column) -> Option<String> {
    let number = match column.decimals {
        // As in the list.
        None => plain.to_string(),
        Some(decimals) => {
            let number: f64 = plain.parse().ok().filter(|n: &f64| n.is_finite())?;
            let rounded = round(number, decimals.into());
            format!("{rounded:.*}", usize::from(decimals))
        }
    };
    let number = if column.thousands {
        let separator = if column.persian_digits { '٬' } else { ',' };
        separate_thousands(&number, separator)
    } else {
        number
    };
    Some(if column.persian_digits {
        to_persian_digits(&number)
    } else {
        number
    })
}

/// "-1250000.5" becomes "-1,250,000.5".
fn separate_thousands(number: &str, separator: char) -> String {
    let (sign, unsigned) = match number.strip_prefix('-') {
        Some(rest) => ("-", rest),
        None => ("", number),
    };
    let whole_length = unsigned.find('.').unwrap_or(unsigned.len());
    let mut result = sign.to_string();
    for (index, character) in unsigned.chars().enumerate() {
        if index > 0 && index < whole_length && (whole_length - index) % 3 == 0 {
            result.push(separator);
        }
        result.push(character);
    }
    result
}

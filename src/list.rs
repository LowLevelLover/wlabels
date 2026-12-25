//! The list of products that labels are printed from: a CSV or Excel file.

use std::fmt::Display;
use std::path::Path;

use calamine::{Data, ExcelDateTime, Reader, open_workbook_auto};
use csv::QuoteStyle;
use serde::{Deserialize, Serialize};

use crate::formula::Value;
use crate::numbers::cut;

const BOM: &[u8] = b"\xef\xbb\xbf";
const SEPARATORS: [u8; 3] = *b",;\t";

/// The names of the columns, then one row for each product. Every row has as
/// many cells as there are names.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct Table {
    pub names: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

/// A list that was read from a file.
#[derive(Debug, Clone, Serialize)]
pub struct OpenList {
    pub table: Table,
    /// The sheets of an Excel file. Empty for a CSV file.
    pub sheets: Vec<String>,
    /// The sheet that was read. Not set for a CSV file.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sheet: Option<String>,
}

/// Reads a CSV or Excel file. Without `sheet`, the first sheet of an Excel file
/// is read.
pub fn read_list(path: &Path, sheet: Option<&str>) -> Result<OpenList, String> {
    let extension = path.extension().and_then(|extension| extension.to_str());
    match extension.unwrap_or_default().to_lowercase().as_str() {
        "csv" | "tsv" | "txt" => read_csv(path),
        // The library that reads Excel files can stop the program on a broken
        // one. This turns that into an error.
        "xlsx" | "xlsm" | "xls" | "ods" => std::panic::catch_unwind(|| read_excel(path, sheet))
            .unwrap_or_else(|_| Err("Could not read the list: the file is broken.".to_string())),
        _ => Err("The list must be a CSV or Excel file.".to_string()),
    }
}

fn read_csv(path: &Path) -> Result<OpenList, String> {
    let bytes = std::fs::read(path).map_err(read_error)?;
    let bytes = without_bom(&bytes);
    if std::str::from_utf8(bytes).is_err() {
        return Err("The list is not UTF-8 text. Save it as \"CSV UTF-8\".".to_string());
    }

    let separator = separator(bytes);
    check_quotes(bytes, separator)?;
    let mut reader = csv::ReaderBuilder::new()
        .delimiter(separator)
        .has_headers(false)
        .flexible(true)
        .from_reader(bytes);
    let mut rows = Vec::new();
    for record in reader.records() {
        let record = record.map_err(read_error)?;
        rows.push(record.iter().map(str::to_string).collect());
    }
    Ok(OpenList {
        table: to_table(rows),
        sheets: Vec::new(),
        sheet: None,
    })
}

fn read_error(error: impl Display) -> String {
    format!("Could not read the list: {error}")
}

fn without_bom(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(BOM).unwrap_or(bytes)
}

/// The comma, semicolon or tab that the first line has most of, outside quotes.
fn separator(bytes: &[u8]) -> u8 {
    let mut counts = [0; SEPARATORS.len()];
    let mut in_quotes = false;
    // Quotes only open where a cell can begin: the one of 5" does not.
    let mut cell_start = true;
    let first_line = bytes
        .iter()
        .skip_while(|&&byte| matches!(byte, b'\r' | b'\n'));
    for &byte in first_line {
        if byte == b'"' && (in_quotes || cell_start) {
            in_quotes = !in_quotes;
            // A second quote right behind this one belongs to the same cell.
            cell_start = true;
            continue;
        }
        cell_start = matches!(byte, b'\r' | b'\n') || SEPARATORS.contains(&byte);
        if !in_quotes {
            if matches!(byte, b'\r' | b'\n') {
                break;
            }
            if let Some(index) = SEPARATORS.iter().position(|&s| s == byte) {
                counts[index] += 1;
            }
        }
    }
    // A comma when there is none, or as many of another.
    let mut best = 0;
    for index in 1..SEPARATORS.len() {
        if counts[index] > counts[best] {
            best = index;
        }
    }
    SEPARATORS[best]
}

/// Refuses a file with a quoted cell that does not end where it should: the
/// reader would put the rows after it into that one cell. A cell that begins
/// with a quote ends at the next quote, and only the separator, a line end or
/// the end of the file may follow that. Two quotes are one quote of the text.
fn check_quotes(bytes: &[u8], separator: u8) -> Result<(), String> {
    let ends_cell = |byte: u8| byte == separator || byte == b'\r' || byte == b'\n';
    let wrong_quotes = |line: usize| {
        read_error(format!(
            "the quotes (\") on line {line} are wrong, so rows could get lost."
        ))
    };
    let mut line = 1;
    // The line on which the quoted cell that we are in begins.
    let mut quoted_from = None;
    let mut cell_start = true;
    let mut bytes = bytes.iter().copied().peekable();
    while let Some(byte) = bytes.next() {
        if byte == b'\n' {
            line += 1;
        }
        if let Some(first_line) = quoted_from {
            if byte == b'"' {
                if bytes.next_if_eq(&b'"').is_some() {
                    continue;
                }
                // This quote closes the cell, so the cell must end here.
                if bytes.peek().is_some_and(|&next| !ends_cell(next)) {
                    return Err(wrong_quotes(first_line));
                }
                quoted_from = None;
            }
        } else if byte == b'"' && cell_start {
            quoted_from = Some(line);
        }
        cell_start = ends_cell(byte);
    }
    match quoted_from {
        Some(first_line) => Err(wrong_quotes(first_line)),
        None => Ok(()),
    }
}

fn read_excel(path: &Path, sheet: Option<&str>) -> Result<OpenList, String> {
    let mut workbook = open_workbook_auto(path).map_err(read_error)?;
    let sheets = workbook.sheet_names();
    let sheet = match sheet {
        Some(name) if sheets.iter().any(|sheet| sheet == name) => name.to_string(),
        Some(name) => return Err(format!("The list has no sheet \"{name}\".")),
        None => sheets.first().ok_or("The list has no sheet.")?.clone(),
    };
    let range = workbook.worksheet_range(&sheet).map_err(read_error)?;
    let rows = range
        .rows()
        .map(|row| row.iter().map(cell_text).collect())
        .collect();
    Ok(OpenList {
        table: to_table(rows),
        sheets,
        sheet: Some(sheet),
    })
}

/// An Excel cell as text.
fn cell_text(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        Data::String(text) => text.clone(),
        Data::Int(number) => number.to_string(),
        Data::Float(number) => Value::Number(cut(*number)).plain(),
        Data::Bool(true) => "TRUE".to_string(),
        Data::Bool(false) => "FALSE".to_string(),
        Data::DateTime(time) => excel_time(time),
        Data::DateTimeIso(text) => iso_date_time(text),
        Data::DurationIso(text) => iso_time(text),
        Data::Error(error) => error.to_string(),
    }
}

/// A date as 2026-12-25, a time as 14:30, or both.
fn excel_time(time: &ExcelDateTime) -> String {
    // A length of time, such as 26:30 hours.
    if time.is_duration() {
        let minutes = (time.as_f64() * 24.0 * 60.0).round() as i64;
        return format!("{}:{:02}", minutes / 60, minutes % 60);
    }
    let (year, month, day, hour, minute, _, _) = time.to_ymd_hms_milli();
    let clock = format!("{hour:02}:{minute:02}");
    // A time without a date is a part of one day.
    if (0.0..1.0).contains(&time.as_f64()) {
        clock
    } else if (hour, minute) == (0, 0) {
        format!("{year}-{month:02}-{day:02}")
    } else {
        format!("{year}-{month:02}-{day:02} {clock}")
    }
}

/// "2026-12-25T14:30:00", as ODS files write it, becomes "2026-12-25 14:30".
fn iso_date_time(text: &str) -> String {
    let Some((date, time)) = text.split_once('T') else {
        return text.to_string();
    };
    match time.get(..5) {
        Some("00:00") | None => date.to_string(),
        Some(clock) => format!("{date} {clock}"),
    }
}

/// "PT14H30M00S", as ODS files write a time, becomes "14:30".
fn iso_time(text: &str) -> String {
    let parts = text
        .strip_prefix("PT")
        .and_then(|rest| rest.split_once('H'))
        .and_then(|(hours, rest)| Some((hours, rest.split_once('M')?.0)));
    match parts {
        Some((hours, minutes)) => format!("{hours}:{minutes:0>2}"),
        None => text.to_string(),
    }
}

/// The first row holds the names, the others are the products. Empty rows are
/// left out.
fn to_table(mut rows: Vec<Vec<String>>) -> Table {
    let used = |row: &Vec<String>| {
        row.iter()
            .rposition(|cell| !cell.trim().is_empty())
            .map_or(0, |last| last + 1)
    };
    rows.retain(|row| used(row) > 0);
    let width = rows.iter().map(used).max().unwrap_or(0);
    // Now every row has as many cells as there are columns.
    for row in &mut rows {
        row.resize(width, String::new());
    }

    let mut rows = rows.into_iter();
    let names = column_names(&rows.next().unwrap_or_default());
    Table {
        names,
        rows: rows.collect(),
    }
}

/// Names that are not empty, all different, and can be written in {braces}.
fn column_names(header: &[String]) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for (index, cell) in header.iter().enumerate() {
        let cell = cell.replace(['{', '}', '"', '\r', '\n'], "");
        let base = match cell.trim() {
            "" => format!("Column {}", index + 1),
            name => name.to_string(),
        };
        let mut name = base.clone();
        let mut number = 2;
        while names.contains(&name) {
            name = format!("{base} {number}");
            number += 1;
        }
        names.push(name);
    }
    names
}

/// The table as a CSV file. It gets the separator and the BOM of `old_file`. A
/// new file has commas and a BOM, which Excel needs for Persian.
pub fn to_csv(table: &Table, old_file: Option<&[u8]>) -> Result<Vec<u8>, String> {
    let bom = old_file.is_none_or(|old| old.starts_with(BOM));
    let delimiter = old_file.map_or(b',', |old| separator(without_bom(old)));
    let mut text = write_csv(table, delimiter, QuoteStyle::Necessary)?;
    // A separator of another kind in a name could be taken for the separator of
    // the file. Quotes stop that.
    if separator(&text) != delimiter {
        text = write_csv(table, delimiter, QuoteStyle::Always)?;
    }
    let start: &[u8] = if bom { BOM } else { b"" };
    Ok([start, &text].concat())
}

fn write_csv(table: &Table, delimiter: u8, style: QuoteStyle) -> Result<Vec<u8>, String> {
    let mut writer = csv::WriterBuilder::new()
        .delimiter(delimiter)
        .quote_style(style)
        .from_writer(Vec::new());
    writer.write_record(&table.names).map_err(write_error)?;
    for row in &table.rows {
        writer.write_record(row).map_err(write_error)?;
    }
    writer.into_inner().map_err(write_error)
}

fn write_error(error: impl Display) -> String {
    format!("Could not write the list: {error}")
}

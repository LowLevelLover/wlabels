//! Reading CSV and Excel files, and writing CSV files.
//!
//! `tests/data/lists` holds the files. `make.py` there wrote them.

use std::fs;
use std::path::{Path, PathBuf};

use wlabels::list::{OpenList, Table, read_list, to_csv};

use crate::helpers::*;

const LISTS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/data/lists");

fn file(name: &str) -> PathBuf {
    Path::new(LISTS).join(name)
}

fn read(name: &str) -> OpenList {
    read_list(&file(name), None).unwrap_or_else(|message| panic!("{name}: {message}"))
}

/// The message of a file that cannot be read.
fn error_of(path: &Path, sheet: Option<&str>) -> String {
    match read_list(path, sheet) {
        Ok(list) => panic!("{} was read: {:?}", path.display(), list.table),
        Err(message) => {
            assert!(!message.trim().is_empty(), "{}", path.display());
            message
        }
    }
}

/// The sample list.
fn products() -> Table {
    table(
        &["name", "price", "barcode", "weight", "copies"],
        &[
            &["زعفران قائنات", "1250000", "2000000000015", "4.6 گرم", "1"],
            &["پسته اکبری", "780000", "2000000000022", "500 گرم", "1"],
            &["چای لاهیجان", "320000", "2000000000039", "450 گرم", "1"],
        ],
    )
}

#[test]
fn every_separator_with_and_without_bom_gives_the_same_list() {
    for name in [
        "products.csv",
        "semicolon.csv",
        "tab.tsv",
        "bom.csv",
        "unix.txt",
    ] {
        let list = read(name);
        assert_eq!(list.table, products(), "{name}");
        assert_eq!((list.sheets.len(), list.sheet), (0, None), "{name}");
    }
}

#[test]
fn the_kind_of_a_file_is_found_by_its_ending_in_any_case() {
    let folder = temp_dir("list-endings");
    for (from, to) in [("products.csv", "A.CSV"), ("products.xlsx", "B.XLSX")] {
        fs::copy(file(from), folder.join(to)).unwrap();
        let list = read_list(&folder.join(to), None).unwrap();
        assert_eq!(list.table, products(), "{to}");
    }
    fs::copy(file("products.xlsx"), folder.join("c.xlsm")).unwrap();
    assert_eq!(
        read_list(&folder.join("c.xlsm"), None).unwrap().table,
        products()
    );
    for name in ["list.pdf", "list.json", "list"] {
        fs::copy(file("products.csv"), folder.join(name)).unwrap();
        error_of(&folder.join(name), None);
    }
}

#[test]
fn quotes_separators_and_line_ends_stay_inside_their_cells() {
    let table = read("quotes.csv").table;
    assert_eq!(table.names, ["name", "note", "price"]);
    assert_eq!(table.rows.len(), 3, "{:?}", table.rows);
    assert_eq!(table.rows[0], ["Saffron, best", "say \"hello\"", "10"]);
    let two = &table.rows[1];
    assert_eq!(two[0].lines().collect::<Vec<_>>(), ["two", "lines"]);
    assert_eq!((two[1].as_str(), two[2].as_str()), ("a;b\tc", "20"));
    assert_eq!(table.rows[2], ["", "in the middle \" is just a sign", "30"]);

    let comma_name = read("semicolon-comma-name.csv").table;
    assert_eq!(
        comma_name,
        crate::helpers::table(&["price, net", "name"], &[&["1,5", "a"]])
    );
}

#[test]
fn short_rows_are_filled_and_long_rows_get_more_names() {
    assert_eq!(
        read("short-rows.csv").table,
        table(
            &["a", "b", "c", "Column 4", "Column 5"],
            &[
                &["1", "", "", "", ""],
                &["1", "2", "", "", ""],
                &["1", "2", "3", "", ""],
                &["1", "2", "3", "4", "5"],
            ],
        )
    );
}

#[test]
fn empty_rows_are_skipped() {
    assert_eq!(
        read("empty-rows.csv").table,
        table(&["name", "price"], &[&["a", "1"], &["b", "2"], &["c", "3"]])
    );
}

#[test]
fn every_column_gets_its_own_usable_name() {
    let table = read("names.csv").table;
    let names = &table.names;
    assert_eq!(
        names[..4],
        ["name", "Column 2", "price", "price 2"],
        "{names:?}"
    );
    assert_eq!(names[4..6], ["ab", "line"], "{names:?}");
    assert_eq!(names.len(), 8, "{names:?}");
    for (at, name) in names.iter().enumerate() {
        assert!(!name.is_empty(), "{names:?}");
        assert!(!name.contains(['{', '}', '"', '\n', '\r']), "{names:?}");
        assert!(!names[..at].contains(name), "a name comes twice: {names:?}");
    }
    assert_eq!(table.rows, [["1", "2", "3", "4", "5", "6", "7", "8"]]);
}

#[test]
fn files_without_products_give_no_rows() {
    assert_eq!(
        read("header-only.csv").table,
        table(&["name", "price"], &[])
    );
    assert_eq!(
        read("one-column.csv").table,
        table(&["name"], &[&["a"], &["b"]])
    );
    // Nothing at all: an error or an empty list, but no product and no crash.
    for name in ["empty.csv", "only-empty-rows.csv"] {
        if let Ok(list) = read_list(&file(name), None) {
            assert!(list.table.rows.is_empty(), "{name}: {:?}", list.table);
        }
    }
}

#[test]
fn a_csv_file_that_is_not_utf8_says_how_to_save_it() {
    for name in ["cp1256.csv", "utf16.txt", "binary.csv"] {
        let message = error_of(&file(name), None);
        assert!(message.contains("CSV UTF-8"), "{name}: {message}");
    }
}

#[test]
fn a_broken_file_is_an_error_and_no_crash() {
    for name in [
        "broken.xlsx",
        "broken.xls",
        "broken.ods",
        "text.xlsx",
        "empty.xlsx",
        "no-such-file.csv",
        "no-such-file.xlsx",
    ] {
        error_of(&file(name), None);
    }
    // A folder with the name of a list, and a CSV file with the ending of Excel.
    let folder = temp_dir("list-folder").join("folder.csv");
    fs::create_dir(&folder).unwrap();
    error_of(&folder, None);
}

/// Reads a CSV file with this content.
fn read_text(folder: &str, text: &str) -> Result<OpenList, String> {
    let path = temp_dir(folder).join("list.csv");
    fs::write(&path, text).unwrap();
    read_list(&path, None)
}

/// Read leniently, all that follows would become one cell and its products
/// would be gone.
#[test]
fn a_quote_that_is_never_closed_is_an_error_that_says_so() {
    let message = error_of(&file("unclosed-quote.csv"), None);
    assert!(
        message.contains("quote") && message.contains("line 2"),
        "{message}"
    );
    let texts = [
        "name,price\napple,10\n\"pear,20\nplum,30\n",
        "name,price\napple,\"10",
        "name,price\napple,\"",
        "name;price\r\n\"say \"\"hi\"\";1\r\n",
        "\"name,price\r\na,1\r\n",
    ];
    for (i, text) in texts.into_iter().enumerate() {
        match read_text(&format!("csv-unclosed-{i}"), text) {
            Ok(list) => panic!("{text:?} was read: {:?}", list.table),
            Err(message) => assert!(message.contains("quote"), "{text:?}: {message}"),
        }
    }
}

/// The content of a file, and the names and rows that are in it.
type Case = (
    &'static str,
    &'static [&'static str],
    &'static [&'static [&'static str]],
);

#[test]
fn quotes_that_are_fine_and_any_end_of_the_file_are_read() {
    let two: &'static [&'static str] = &["name", "price"];
    let cases: [Case; 8] = [
        // A quote for inches, in a cell without quotes around it.
        (
            "name,price\r\n5\" pipe,10\r\nplum,30\r\n",
            two,
            &[&["5\" pipe", "10"], &["plum", "30"]],
        ),
        (
            "name,price\nplum,30\n10,5\"",
            two,
            &[&["plum", "30"], &["10", "5\""]],
        ),
        // No line end at the end of the file.
        ("name,price\na,1\nb,2", two, &[&["a", "1"], &["b", "2"]]),
        ("name,price\na,\"1\"", two, &[&["a", "1"]]),
        (
            "name,price\na,\"say \"\"hi\"\"\"",
            two,
            &[&["a", "say \"hi\""]],
        ),
        ("name,price\na,\"\"", two, &[&["a", ""]]),
        // Empty lines at the end.
        ("name,price\r\na,1\r\n\r\n\r\n", two, &[&["a", "1"]]),
        // One column.
        (
            "name\r\n\"a\"\r\n5\" pipe",
            &["name"],
            &[&["a"], &["5\" pipe"]],
        ),
    ];
    for (i, (text, names, rows)) in cases.into_iter().enumerate() {
        let read = read_text(&format!("csv-ends-{i}"), text).map(|list| list.table);
        assert_eq!(read, Ok(table(names, rows)), "{text:?}");
    }
}

/// A stray quote that a later quote closes takes the rows between them into
/// one cell. So only the separator or the end of the line may follow a quote
/// that closes a cell.
#[test]
fn text_after_the_quote_that_closes_a_cell_is_an_error() {
    let texts = [
        // The quote before `pear` is closed by the one for inches.
        "name,price\n\"pear,20\n5\" pipe,30\nplum,40\n",
        "name,price\r\n\"pear\" x,1\r\n",
        "name,price\n\"a\" ,1\n",
        "name,price\napple,\"10\"0",
        "name;price\n\"a\"b;1\n",
        // The comma is not the separator of this file.
        "name;price\n\"a\",b;1\n",
        "name\tprice\n\"a\"b\t1\n",
        "\"name\"s,price\na,1\n",
    ];
    for (i, text) in texts.into_iter().enumerate() {
        match read_text(&format!("csv-stray-{i}"), text) {
            Ok(list) => panic!("{text:?} was read: {:?}", list.table),
            Err(message) => assert!(message.contains("quote"), "{text:?}: {message}"),
        }
    }
}

#[test]
fn quotes_around_cells_and_inside_them_are_read() {
    let two: &'static [&'static str] = &["name", "price"];
    let cases: [Case; 8] = [
        // Two quotes inside a quoted cell are one quote.
        (
            "name,price\n\"say \"\"hi\"\"\",\"\"\"\"\n",
            two,
            &[&["say \"hi\"", "\""]],
        ),
        // A cell with several lines, and what follows its closing quote.
        (
            "name,price\r\n\"two\r\nlines\",\"1\"\r\n\"a\nb\",\"2\"\r\n",
            two,
            &[&["two\r\nlines", "1"], &["a\nb", "2"]],
        ),
        // The separator of the file inside quotes.
        ("name,price\n\"a,b\",1\n", two, &[&["a,b", "1"]]),
        ("name;price\n\"a;b\";\"1\"\n", two, &[&["a;b", "1"]]),
        ("name\tprice\n\"a\tb\"\t\"1\"\n", two, &[&["a\tb", "1"]]),
        // Empty cells written as "".
        ("name,price\n\"\",1\na,\"\"", two, &[&["", "1"], &["a", ""]]),
        // Quotes for inches in cells without quotes around them.
        (
            "name,price\n5\" pipe,1\n12\" x 5\",2\n",
            two,
            &[&["5\" pipe", "1"], &["12\" x 5\"", "2"]],
        ),
        // A quoted name behind the mark of UTF-8.
        ("\u{feff}\"name\",\"price\"\r\n\"a\",1", two, &[&["a", "1"]]),
    ];
    for (i, (text, names, rows)) in cases.into_iter().enumerate() {
        let read = read_text(&format!("csv-quotes-{i}"), text).map(|list| list.table);
        assert_eq!(read, Ok(table(names, rows)), "{text:?}");
    }
}

/// The quote for inches opens no quoted cell: the separators behind it count.
#[test]
fn a_quote_inside_a_name_does_not_hide_the_separator() {
    let texts = ["size 5\";price\n1;2\n", "size 5\"\tprice\n1\t2\n"];
    for (i, text) in texts.into_iter().enumerate() {
        let read = read_text(&format!("csv-inch-{i}"), text).map(|list| list.table);
        // A quote is dropped from a name.
        let expected = table(&["size 5", "price"], &[&["1", "2"]]);
        assert_eq!(read, Ok(expected), "{text:?}");
    }
    // A separator inside a quoted name does not count.
    let quoted = [
        ("\"a;b;c\",price\n1,2\n", "a;b;c"),
        ("\"a,b,c\";price\n1;2\n", "a,b,c"),
    ];
    for (i, (text, name)) in quoted.into_iter().enumerate() {
        let read = read_text(&format!("csv-quoted-name-{i}"), text).map(|list| list.table);
        assert_eq!(
            read,
            Ok(table(&[name, "price"], &[&["1", "2"]])),
            "{text:?}"
        );
    }
}

#[test]
fn excel_files_give_the_same_list_and_are_not_changed() {
    for name in ["products.xlsx", "products.xls", "products.ods"] {
        let before = fs::read(file(name)).unwrap();
        let list = read(name);
        assert_eq!(list.table, products(), "{name}");
        assert_eq!(list.sheets, ["Products", "Second sheet", "Empty"], "{name}");
        assert_eq!(list.sheet.as_deref(), Some("Products"), "{name}");

        let second = read_list(&file(name), Some("Second sheet")).unwrap();
        assert_eq!(second.sheet.as_deref(), Some("Second sheet"), "{name}");
        assert_eq!(
            second.table,
            table(&["name", "price"], &[&["other", "5"], &["more", "6"]]),
            "{name}"
        );
        if let Ok(empty) = read_list(&file(name), Some("Empty")) {
            assert!(empty.table.rows.is_empty(), "{name}: {:?}", empty.table);
        }
        let message = error_of(&file(name), Some("Gone sheet"));
        assert!(message.contains("Gone sheet"), "{name}: {message}");
        assert_eq!(fs::read(file(name)).unwrap(), before, "{name} was changed");
    }
}

#[test]
fn excel_cells_are_read_as_they_look_in_excel() {
    for kind in ["xlsx", "xls", "ods"] {
        let table = read(&format!("types.{kind}")).table;
        assert_eq!(table.names, ["what", "value"], "{kind}");
        let value = |what: &str| {
            let row = table.rows.iter().find(|row| row[0] == what);
            row.unwrap_or_else(|| panic!("{kind}: no row {what}"))[1].as_str()
        };
        // Only the xlsx file has real TRUE and FALSE cells: see `make.py`.
        let (yes, no) = if kind == "xlsx" {
            ("TRUE", "FALSE")
        } else {
            ("1", "0")
        };
        for (what, expected) in [
            ("integer", "1250000"),
            ("fraction", "4.6"),
            ("negative", "-12.5"),
            ("barcode number", "2000000000015"),
            ("barcode text", "2000000000015"),
            ("zero dropped", "123456789012"),
            ("zero formatted", "123456789012"),
            ("zero text", "0123456789012"),
            ("date", "2026-12-25"),
            ("date and time", "2026-12-25 14:30"),
            ("time", "14:30"),
            ("yes", yes),
            ("no", no),
            ("sum", "3"),
            ("price with tax", "1375000"),
            // Excel shows 15 digits of a result such as 0.30000000000000004.
            ("tenth", "0.3"),
            ("float noise", "110000"),
            ("joined", "ab"),
            ("nothing", ""),
            ("not there", "#N/A"),
            ("by zero", "#DIV/0!"),
            ("not a number", "#VALUE!"),
            ("persian", "زعفران"),
        ] {
            assert_eq!(value(what), expected, "{kind}: {what}");
        }
        assert_eq!(
            value("two lines").lines().collect::<Vec<_>>(),
            ["first", "second"]
        );
        assert_eq!(value("spaces").trim(), "kept", "{kind}");
    }
}

/// Writes the table as a new CSV file or over `old`, and reads it again.
fn written(folder: &str, to_write: &Table, old: Option<&[u8]>) -> (Vec<u8>, Table) {
    let bytes = to_csv(to_write, old).unwrap();
    let path = temp_dir(folder).join("list.csv");
    fs::write(&path, &bytes).unwrap();
    let back = read_list(&path, None).unwrap_or_else(|message| panic!("{message}: {to_write:?}"));
    (bytes, back.table)
}

/// Cells that are hard to write into a CSV file.
fn hard_table() -> Table {
    table(
        &["name", "a,b;c", "price"],
        &[
            &["x, y; z\tw", "say \"hi\"", "1"],
            &["two\nlines", "  spaces  ", ""],
            &["", "", "3"],
            &["پسته", "#N/A", "\"quoted\""],
        ],
    )
}

#[test]
fn a_new_csv_file_has_commas_and_a_bom_and_reads_back_the_same() {
    let (bytes, back) = written("csv-new", &hard_table(), None);
    assert!(
        bytes.starts_with("\u{feff}name,".as_bytes()),
        "no BOM or comma"
    );
    assert_eq!(back, hard_table());
}

#[test]
fn saving_in_place_keeps_the_separator_and_the_bom_of_the_old_file() {
    for (i, separator) in [",", ";", "\t"].into_iter().enumerate() {
        for bom in ["", "\u{feff}"] {
            let old = format!("{bom}a{separator}b\r\n1{separator}2\r\n");
            let (bytes, back) = written(
                &format!("csv-old-{i}-{}", bom.len()),
                &hard_table(),
                Some(old.as_bytes()),
            );
            let text = String::from_utf8(bytes).unwrap();
            assert_eq!(text.starts_with('\u{feff}'), !bom.is_empty(), "{old:?}");
            let start = text.trim_start_matches('\u{feff}');
            assert!(
                start.starts_with(&format!("name{separator}")),
                "{old:?}: {start:?}"
            );
            assert_eq!(back, hard_table(), "{old:?}");
        }
    }
}

#[test]
fn a_list_with_one_column_reads_back_the_same() {
    let one = table(&["name"], &[&["a;b"], &["c,d"], &["e"]]);
    assert_eq!(written("csv-one", &one, None).1, one);
    assert_eq!(written("csv-one-old", &one, Some(b"name\r\nx\r\n")).1, one);
}

/// Without quotes around it, the first name alone would make `;` look like the
/// separator of the file.
#[test]
fn names_with_more_of_another_separator_than_the_file_has_read_back_the_same() {
    let semicolons = table(&["a;b;c", "d"], &[&["1", "2"]]);
    assert_eq!(written("csv-semicolons", &semicolons, None).1, semicolons);
    let commas = table(&["a,b,c", "d"], &[&["1", "2"]]);
    let old = Some(b"x;y\r\n".as_slice());
    assert_eq!(written("csv-commas", &commas, old).1, commas);
    let tabbed = Some(b"x\ty\r\n".as_slice());
    assert_eq!(written("csv-tabs", &semicolons, tabbed).1, semicolons);
}

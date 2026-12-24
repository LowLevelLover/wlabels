//! The `wlabels` program.
//!
//! No test may reach the real printer. Every run of the program has:
//! a PATH that holds only the fake `lp` (or nothing),
//! a printer name that does not exist, and a print server that nobody listens on.

use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::Value;
use wlabels::label::Label;
use wlabels::render::render;
use wlabels::text::load_fonts;
use wlabels::tspl::to_tspl;

use crate::helpers::*;

const PRINTER: &str = "wlabels-test-no-such-printer";
const EXAMPLE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/examples/test-label.json");
const FAKE_LP: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/data/fake-lp");

/// The program, sealed off from the real printer. The fake `lp` saves into `dir`.
fn wlabels(dir: &Path) -> Command {
    let cat = std::env::split_paths(&std::env::var_os("PATH").unwrap())
        .map(|folder| folder.join("cat"))
        .find(|file| file.is_file())
        .expect("`cat` is not installed");
    let mut command = Command::new(env!("CARGO_BIN_EXE_wlabels"));
    command
        .current_dir(dir)
        .env("PATH", FAKE_LP)
        .env("CUPS_SERVER", "127.0.0.1:9")
        .env("FAKE_LP_DIR", dir)
        .env("FAKE_LP_CAT", cat)
        .env_remove("FAKE_LP_FAIL")
        .env_remove("FAKE_LP_READ");
    command
}

/// The program must fail in a clean way: exit code 1 and a message. Returns the message.
fn assert_fails(command: &mut Command) -> String {
    let output: Output = command.output().unwrap();
    let message = String::from_utf8_lossy(&output.stderr).into_owned();
    let what = format!("{command:?}\n{message}");
    assert_eq!(output.status.code(), Some(1), "{what}");
    assert!(
        !message.trim().is_empty() && !message.contains("panicked"),
        "{what}"
    );
    message
}

fn assert_succeeds(command: &mut Command) {
    let output = command.output().unwrap();
    assert!(
        output.status.success(),
        "{command:?}\n{}",
        String::from_utf8_lossy(&output.stderr)
    );
}

fn write_label(dir: &Path, json: &str) -> PathBuf {
    let file = dir.join("label.json");
    fs::write(&file, json).unwrap();
    file
}

fn png_size(file: &Path) -> (u32, u32) {
    let decoder = png::Decoder::new(Cursor::new(fs::read(file).unwrap()));
    let reader = decoder.read_info().unwrap();
    (reader.info().width, reader.info().height)
}

#[test]
fn preview_of_the_example_has_the_right_size_and_readable_barcodes() {
    let dir = temp_dir("preview-example");
    assert_succeeds(wlabels(&dir).args(["preview", EXAMPLE, "a.png"]));
    assert_succeeds(wlabels(&dir).args(["preview", EXAMPLE, "b.png"]));

    assert_eq!(png_size(&dir.join("a.png")), (1181, 708));
    assert_eq!(
        fs::read(dir.join("a.png")).unwrap(),
        fs::read(dir.join("b.png")).unwrap()
    );
    assert!(!dir.join("args").exists(), "preview must not call lp");

    let example: Value = serde_json::from_str(&fs::read_to_string(EXAMPLE).unwrap()).unwrap();
    let read = zbar(&dir.join("a.png"));
    let barcodes: Vec<&str> = example["objects"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|object| object["data"].as_str())
        .collect();
    assert!(!barcodes.is_empty(), "the example has no barcode");
    for data in barcodes {
        assert!(
            read.lines().any(|line| line == data),
            "{data:?} not read, only {read:?}"
        );
    }
}

#[test]
fn wrong_arguments_show_how_to_use_the_command() {
    let dir = temp_dir("usage");
    for args in [
        &[][..],
        &["help"],
        &["preview"],
        &["preview", EXAMPLE],
        &["preview", EXAMPLE, "a.png", "more"],
        &["print"],
        &["print", EXAMPLE],
        &["print", EXAMPLE, PRINTER],
        &["print", EXAMPLE, PRINTER, "1", "more"],
        &["show", EXAMPLE, "a.png"],
    ] {
        let message = assert_fails(wlabels(&dir).args(args));
        assert!(
            message.contains("wlabels preview <label.json> <picture.png>")
                && message.contains("wlabels print <label.json> <printer> <copies>"),
            "{args:?}: {message}"
        );
    }
    assert!(!dir.join("args").exists(), "lp was called");
}

#[test]
fn wrong_input_is_an_error_and_nothing_is_printed() {
    let dir = temp_dir("wrong-input");
    let area = [0.0, 0.0, 40.0, 20.0];
    let one = |object| label_json(100.0, 60.0, &[object]);
    let bad_labels = [
        "{ broken".to_string(),
        one(qr([0.0, 0.0, 0.0, 20.0], "a")),
        one(qr([90.0, 0.0, 40.0, 20.0], "a")),
        one(with(text(area, "a", 10.0), "font", "No Such Font")),
        one(code128(area, "")),
        one(code128(area, "سلام")),
        one(code128([0.0, 0.0, 10.0, 20.0], "ABC-123")),
        // Smaller than one dot: there is nothing to print.
        label_json(0.01, 0.01, &[]),
    ];
    for json in bad_labels {
        let file = write_label(&dir, &json);
        assert_fails(wlabels(&dir).arg("preview").arg(&file).arg("a.png"));
        assert_fails(wlabels(&dir).arg("print").arg(&file).args([PRINTER, "1"]));
        assert!(
            !dir.join("a.png").exists(),
            "a picture was saved for {json}"
        );
    }
    assert_fails(wlabels(&dir).args(["preview", "no-such-file.json", "a.png"]));
    assert_fails(wlabels(&dir).args(["print", "no-such-file.json", PRINTER, "1"]));
    assert_fails(wlabels(&dir).args(["preview", EXAMPLE, "no-such-folder/a.png"]));
    for copies in ["0", "-1", "1.5", "two", "", "99999999999999999999"] {
        assert_fails(wlabels(&dir).args(["print", EXAMPLE, PRINTER, copies]));
    }
    // lp could take an empty name as "the default printer".
    for printer in ["", "  "] {
        assert_fails(wlabels(&dir).args(["print", EXAMPLE, printer, "1"]));
    }
    assert!(!dir.join("args").exists(), "lp was called");
}

#[test]
fn preview_only_writes_png_names_so_the_label_is_not_overwritten() {
    let dir = temp_dir("preview-not-png");
    let json = fs::read_to_string(EXAMPLE).unwrap();
    write_label(&dir, &json);
    for picture in ["label.json", "picture.jpg", "picture"] {
        assert_fails(wlabels(&dir).args(["preview", "label.json", picture]));
    }
    assert_eq!(fs::read_to_string(dir.join("label.json")).unwrap(), json);
    assert!(!dir.join("picture.jpg").exists() && !dir.join("picture").exists());
}

#[test]
fn print_gives_lp_the_printer_and_the_exact_tspl_bytes() {
    let label = Label::from_json(&fs::read_to_string(EXAMPLE).unwrap()).unwrap();
    let bitmap = render(&label, &mut load_fonts()).unwrap();

    // The second name would run a command if a shell were used.
    for (i, printer) in [PRINTER, "no such printer; echo $HOME > hacked"]
        .iter()
        .enumerate()
    {
        let dir = temp_dir(&format!("print-{i}"));
        assert_succeeds(wlabels(&dir).args(["print", EXAMPLE, printer, "2"]));

        let args = fs::read_to_string(dir.join("args")).unwrap();
        assert_eq!(args, format!("-d\n{printer}\n-o\nraw\n"));
        let sent = fs::read(dir.join("stdin")).unwrap();
        assert!(
            sent == to_tspl(&label, &bitmap, 2),
            "lp got other bytes ({})",
            sent.len()
        );
        assert!(!dir.join("hacked").exists());
    }
}

#[test]
fn a_missing_lp_is_an_error() {
    let dir = temp_dir("lp-missing");
    let empty = temp_dir("lp-missing-path");
    let message = assert_fails(
        wlabels(&dir)
            .env("PATH", &empty)
            .args(["print", EXAMPLE, PRINTER, "1"]),
    );
    assert!(message.contains("lp"), "{message}");
}

#[test]
fn the_message_of_a_failing_lp_is_shown() {
    // The second time lp stops before it has read the bytes, as a real one can.
    for read in ["yes", "no"] {
        let dir = temp_dir(&format!("lp-fails-{read}"));
        let message = assert_fails(
            wlabels(&dir)
                .env("FAKE_LP_FAIL", "lp: The printer or class does not exist.")
                .env("FAKE_LP_READ", read)
                .args(["print", EXAMPLE, PRINTER, "1"]),
        );
        assert!(message.contains("does not exist"), "read={read}: {message}");
    }
}

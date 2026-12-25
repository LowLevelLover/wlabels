//! The names of the fonts and printers that the window offers.

use std::process::Command;

use wlabels::printer;
use wlabels::text::{font_names, load_fonts};

use crate::helpers::*;

/// Set in the extra run of this test program that asks for the printers.
const ASK: &str = "WLABELS_TEST_ASK_PRINTERS";

#[test]
fn font_names_are_sorted_each_once_and_every_one_can_be_used() {
    let names = font_names(&load_fonts());
    assert!(names.iter().any(|name| name == "Dastkhat"), "{names:?}");
    assert!(
        names.windows(2).all(|pair| pair[0] < pair[1]),
        "not sorted or a name twice: {names:?}"
    );
    // An empty text only looks for its font.
    let objects: Vec<_> = names
        .iter()
        .map(|name| {
            with(
                text([0.0, 0.0, 10.0, 10.0], "", 10.0),
                "font",
                name.as_str(),
            )
        })
        .collect();
    draw_json(&label_json(100.0, 60.0, &objects)).unwrap();
}

/// Not a test by itself: it runs in a new process with the fake `lpstat`.
#[test]
fn ask_for_the_printers() {
    if std::env::var_os(ASK).is_some() {
        println!(
            "ANSWER {}",
            serde_json::to_string(&printer::names()).unwrap()
        );
    }
}

/// What `printer::names` answers with the fake `lpstat`.
fn names_with(path: &str, printers: &str, problem: &str) -> Result<Vec<String>, String> {
    let output = Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "names::ask_for_the_printers", "--nocapture"])
        .env(ASK, "yes")
        .env("PATH", path)
        .env("CUPS_SERVER", NO_SERVER)
        .env("FAKE_LPSTAT_PRINTERS", printers)
        .env("FAKE_LPSTAT_FAIL", problem)
        .output()
        .unwrap();
    let text = String::from_utf8_lossy(&output.stdout).into_owned();
    let answer = text
        .split("ANSWER ")
        .nth(1)
        .and_then(|rest| rest.lines().next())
        .unwrap_or_else(|| panic!("no answer: {text}"));
    serde_json::from_str(answer).unwrap()
}

#[test]
fn printer_names_are_the_lines_of_lpstat() {
    let names = names_with(FAKE_LP, "Office\nLabel_printer-2\n", "").unwrap();
    assert_eq!(names, ["Office", "Label_printer-2"]);
    assert_eq!(names_with(FAKE_LP, "", "").unwrap(), [] as [&str; 0]);
}

#[test]
fn a_failing_or_missing_lpstat_is_a_clear_error() {
    let message = names_with(FAKE_LP, "", "lpstat: Bad file descriptor").unwrap_err();
    assert!(message.contains("Bad file descriptor"), "{message}");
    let empty = temp_dir("no-lpstat");
    let message = names_with(empty.to_str().unwrap(), "", "").unwrap_err();
    assert!(message.contains("lpstat"), "{message}");
}

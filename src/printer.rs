//! Lists the printers and hands bytes to the print queue.

use std::io::Write;
use std::process::{Command, Stdio};

/// The names of the printers, as `lp` knows them.
pub fn names() -> Result<Vec<String>, String> {
    let output = Command::new("lpstat")
        .arg("-e")
        .output()
        .map_err(|error| format!("Could not run the lpstat program: {error}"))?;
    if !output.status.success() {
        let message = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "Could not list the printers ({}): {}",
            output.status,
            message.trim()
        ));
    }
    let names = String::from_utf8_lossy(&output.stdout);
    Ok(names.lines().map(str::to_string).collect())
}

/// Sends the bytes to the printer unchanged, with the `lp` program.
pub fn send(printer: &str, data: &[u8]) -> Result<(), String> {
    // Without a name, the label could end up on an office printer.
    if printer.trim().is_empty() {
        return Err("The printer name is empty.".to_string());
    }
    let mut lp = Command::new("lp")
        .args(["-d", printer, "-o", "raw"])
        .stdin(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not run the lp program: {error}"))?;

    // The input is closed at the end of this line, so lp knows the job is complete.
    let written = lp
        .stdin
        .take()
        .expect("lp was started with a pipe as its input")
        .write_all(data);

    // Look at how lp ended first: its message says more than a failed write.
    let result = lp
        .wait_with_output()
        .map_err(|error| format!("Could not run the lp program: {error}"))?;
    if !result.status.success() {
        let message = String::from_utf8_lossy(&result.stderr);
        return Err(format!(
            "Printing failed ({}): {}",
            result.status,
            message.trim()
        ));
    }
    written.map_err(|error| format!("Could not send the label to lp: {error}"))
}

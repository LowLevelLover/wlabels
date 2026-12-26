//! What the window can ask the program to do. All errors are ready sentences
//! for the user.
//!
//! The commands are `async`, so a slow one never blocks the window.

use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use cosmic_text::FontSystem;
use serde::{Deserialize, Serialize};
use tauri::State;
use tauri::ipc::{Channel, Response};
use wlabels::columns::{self, Cell, Values};
use wlabels::dates::parse_day;
use wlabels::fill::fill;
use wlabels::image::Picture;
use wlabels::label::{Column, Label, Object};
use wlabels::list::{self, OpenList, Table};
use wlabels::painter::{Painter, Problem};
use wlabels::{image, printer, render, text, tspl};

type Fonts<'a> = State<'a, Mutex<FontSystem>>;

/// Enough for a big order of several rolls; more is a mistake.
const MOST_LABELS: u64 = 9999;

/// How many checks of the rows were started. An older one stops when a newer
/// one begins.
#[derive(Default)]
pub struct Checks(AtomicU64);

/// What `check_rows` found in one row. Rows count from 0.
#[derive(Clone, Serialize)]
pub struct Checked {
    row: usize,
    problems: Vec<Problem>,
}

/// One row to print, with its number of copies. Rows count from 0.
#[derive(Deserialize)]
pub struct Wanted {
    row: usize,
    copies: u32,
}

#[tauri::command]
pub async fn open_label(path: String) -> Result<Label, String> {
    let json =
        fs::read_to_string(&path).map_err(|error| format!("Could not read {path}: {error}"))?;
    let mut label = Label::from_json(&json)?;
    // In the window, the path of the list is the full one.
    if let Some(list) = &mut label.list {
        let file = folder_of(&path).join(&list.file);
        list.file = file.to_string_lossy().into_owned();
    }
    Ok(label)
}

#[tauri::command]
pub async fn save_label(path: String, mut label: Label) -> Result<(), String> {
    // A list in the folder of the label, or below it, moves with the label.
    if let Some(list) = &mut label.list
        && let Ok(inside) = Path::new(&list.file).strip_prefix(folder_of(&path))
    {
        list.file = inside.to_string_lossy().into_owned();
    }
    // Never write a file that we cannot open again.
    label.check()?;
    let json = label.to_json()?;
    write_safely(Path::new(&path), json.as_bytes())
        .map_err(|error| format!("Could not save {path}: {error}"))
}

#[tauri::command]
pub async fn read_picture(path: String) -> Result<Picture, String> {
    let file = fs::read(&path).map_err(|error| format!("Could not read {path}: {error}"))?;
    image::read_picture(&file).map_err(|problem| format!("The file {path} {problem}"))
}

/// The PNG picture of one object, with see-through white, filled with the
/// values of one row. It is made half as big `halvings` times.
#[tauri::command]
pub async fn draw_object(
    object: Object,
    names: Vec<String>,
    cells: Vec<Cell>,
    has_list: bool,
    halvings: u8,
    fonts: Fonts<'_>,
) -> Result<Response, String> {
    let object = fill(&object, &names, &cells, has_list)?;
    let mut bitmap = render::draw_object(&object, &mut lock(&fonts))?;
    for _ in 0..halvings {
        bitmap = bitmap.halved();
    }
    Ok(Response::new(bitmap.to_transparent_png()?))
}

#[tauri::command]
pub async fn read_list(path: String, sheet: Option<String>) -> Result<OpenList, String> {
    list::read_list(Path::new(&path), sheet.as_deref())
}

/// Writes the list as a CSV file. `old` is the table that was read from this
/// file: if the file holds something else now, nothing is written.
#[tauri::command]
pub async fn save_list(path: String, table: Table, old: Option<Table>) -> Result<(), String> {
    let file = Path::new(&path);
    // An Excel file is never written, also not through a link.
    let real = fs::canonicalize(file).unwrap_or_else(|_| file.to_path_buf());
    let is_text = real.extension().is_some_and(|extension| {
        ["csv", "tsv", "txt"]
            .iter()
            .any(|text| extension.eq_ignore_ascii_case(text))
    });
    if !is_text {
        return Err("A list can only be saved as a .csv, .tsv or .txt file.".to_string());
    }

    let mut old_file = None;
    if let Some(old) = old {
        match fs::read(file) {
            Ok(bytes) => {
                if list::read_list(file, None)?.table != old {
                    return Err(
                        "The list was changed by another program. Nothing was saved. \
                         Read the list again."
                            .to_string(),
                    );
                }
                old_file = Some(bytes);
            }
            // A file that was deleted has nothing that could be overwritten.
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => return Err(format!("Could not read {path}: {error}")),
        }
    }
    let csv = list::to_csv(&table, old_file.as_deref())?;
    write_safely(file, &csv).map_err(|error| format!("Could not save {path}: {error}"))
}

/// The values of all rows. `today` is the date of the computer, as "2026-12-25".
#[tauri::command]
pub async fn calculate(
    table: Table,
    columns: BTreeMap<String, Column>,
    today: String,
) -> Result<Values, String> {
    let day = parse_day(&today).ok_or_else(|| format!("{today} is not a date."))?;
    Ok(columns::calculate(&table, &columns, day))
}

/// Checks the label with every row and tells the window about each one.
#[tauri::command]
pub async fn check_rows(
    label: Label,
    values: Values,
    onrow: Channel<Checked>,
    checks: State<'_, Checks>,
    fonts: Fonts<'_>,
) -> Result<(), String> {
    let this_check = checks.0.fetch_add(1, Ordering::SeqCst) + 1;
    let painter = Painter::new(&label, &mut lock(&fonts));
    for (row, cells) in values.rows.iter().enumerate() {
        if checks.0.load(Ordering::SeqCst) != this_check {
            break;
        }
        // The fonts are locked for one row, so drawing the label can go on.
        let problems = painter.check(&values.names, cells, &mut lock(&fonts));
        onrow
            .send(Checked { row, problems })
            .map_err(|error| format!("Could not tell the window: {error}"))?;
        // The lock is not fair: without this pause the next row would take it
        // again, and a drawing that waits for it would wait for the whole check.
        thread::sleep(Duration::from_micros(100));
    }
    Ok(())
}

/// Prints the rows in the given order as one job. If one of them is wrong,
/// nothing at all is sent to the printer.
#[tauri::command]
pub async fn print_labels(
    label: Label,
    values: Values,
    labels: Vec<Wanted>,
    printer: String,
    fonts: Fonts<'_>,
) -> Result<(), String> {
    if labels.is_empty() || labels.iter().any(|wanted| wanted.copies == 0) {
        return Err("The number of copies must be a whole number of 1 or more.".to_string());
    }
    let total: u64 = labels.iter().map(|wanted| u64::from(wanted.copies)).sum();
    if total > MOST_LABELS {
        return Err(format!(
            "At most {MOST_LABELS} labels can be printed at once, not {total}."
        ));
    }
    label.check()?;

    // Every row is drawn before the first byte goes to the printer. A row that
    // comes several times is drawn once.
    let painter = Painter::new(&label, &mut lock(&fonts));
    let mut pictures = HashMap::new();
    for row in labels.iter().map(|wanted| wanted.row) {
        if pictures.contains_key(&row) {
            continue;
        }
        let cells = values
            .rows
            .get(row)
            .ok_or_else(|| format!("The list has no row {}.", row + 1))?;
        let bitmap = painter
            .paint(&values.names, cells, &mut lock(&fonts))
            .map_err(|problem| match label.list {
                Some(_) => format!("Row {}: {problem}", row + 1),
                None => problem,
            })?;
        pictures.insert(row, tspl::picture(&label, &bitmap));
    }

    let mut job = tspl::job_start(&label);
    for wanted in &labels {
        tspl::add_label(&mut job, &pictures[&wanted.row], wanted.copies);
    }
    printer::send(&printer, &job)
}

#[tauri::command]
pub async fn printer_names() -> Result<Vec<String>, String> {
    printer::names()
}

#[tauri::command]
pub async fn font_names(fonts: Fonts<'_>) -> Result<Vec<String>, String> {
    Ok(text::font_names(&lock(&fonts)))
}

fn folder_of(path: &str) -> &Path {
    Path::new(path).parent().unwrap_or(Path::new(""))
}

fn lock<'a>(fonts: &'a Fonts) -> MutexGuard<'a, FontSystem> {
    // A crash while drawing does not harm the fonts, so later drawings go on.
    fonts.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Writes a new file next to the old one and then renames it over the old one,
/// so a crash never destroys the old file.
fn write_safely(path: &Path, content: &[u8]) -> std::io::Result<()> {
    // A link stays a link: the file that it points to is replaced. A new file
    // has no real path yet.
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut temporary = path.as_os_str().to_owned();
    // A name that is clearly ours, so no file of the user is written over.
    temporary.push(".wlabels-tmp");
    let temporary = PathBuf::from(temporary);

    let mut file = fs::File::create(&temporary)?;
    let replaced = file
        .write_all(content)
        // The content must be on the disk before the old file is replaced.
        .and_then(|()| file.sync_all())
        .and_then(|()| fs::rename(&temporary, &path));
    if replaced.is_err() {
        // The first error is the one to report, not a failed clean-up.
        let _ = fs::remove_file(&temporary);
    }
    replaced
}

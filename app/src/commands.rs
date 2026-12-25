//! What the window can ask the program to do. All errors are ready sentences
//! for the user.
//!
//! The commands are `async`, so a slow one never blocks the window.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use cosmic_text::FontSystem;
use tauri::State;
use tauri::ipc::Response;
use wlabels::image::Picture;
use wlabels::label::{Label, Object};
use wlabels::tspl::to_tspl;
use wlabels::{image, printer, render, text};

type Fonts<'a> = State<'a, Mutex<FontSystem>>;

#[tauri::command]
pub async fn open_label(path: String) -> Result<Label, String> {
    let json =
        fs::read_to_string(&path).map_err(|error| format!("Could not read {path}: {error}"))?;
    Label::from_json(&json)
}

#[tauri::command]
pub async fn save_label(path: String, label: Label) -> Result<(), String> {
    // Never write a file that we cannot open again.
    label.check()?;
    let json = label.to_json()?;
    write_safely(Path::new(&path), &json).map_err(|error| format!("Could not save {path}: {error}"))
}

#[tauri::command]
pub async fn read_picture(path: String) -> Result<Picture, String> {
    let file = fs::read(&path).map_err(|error| format!("Could not read {path}: {error}"))?;
    image::read_picture(&file).map_err(|problem| format!("The file {path} {problem}"))
}

/// The PNG picture of one object, with see-through white.
#[tauri::command]
pub async fn draw_object(object: Object, fonts: Fonts<'_>) -> Result<Response, String> {
    let bitmap = render::draw_object(&object, &mut lock(&fonts))?;
    Ok(Response::new(bitmap.to_transparent_png()?))
}

#[tauri::command]
pub async fn print_label(
    label: Label,
    printer: String,
    copies: u32,
    fonts: Fonts<'_>,
) -> Result<(), String> {
    if copies == 0 {
        return Err("The number of copies must be a whole number of 1 or more.".to_string());
    }
    label.check()?;
    let bitmap = render::render(&label, &mut lock(&fonts))?;
    printer::send(&printer, &to_tspl(&label, &bitmap, copies))
}

#[tauri::command]
pub async fn printer_names() -> Result<Vec<String>, String> {
    printer::names()
}

#[tauri::command]
pub async fn font_names(fonts: Fonts<'_>) -> Result<Vec<String>, String> {
    Ok(text::font_names(&lock(&fonts)))
}

fn lock<'a>(fonts: &'a Fonts) -> MutexGuard<'a, FontSystem> {
    // A crash while drawing does not harm the fonts, so later drawings go on.
    fonts.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Writes a new file next to the old one and then renames it over the old one,
/// so a crash never destroys the old file.
fn write_safely(path: &Path, content: &str) -> std::io::Result<()> {
    // A link stays a link: the file that it points to is replaced. A new file
    // has no real path yet.
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut temporary = path.as_os_str().to_owned();
    // A name that is clearly ours, so no file of the user is written over.
    temporary.push(".wlabels-tmp");
    let temporary = PathBuf::from(temporary);

    let mut file = fs::File::create(&temporary)?;
    let replaced = file
        .write_all(content.as_bytes())
        // The content must be on the disk before the old file is replaced.
        .and_then(|()| file.sync_all())
        .and_then(|()| fs::rename(&temporary, &path));
    if replaced.is_err() {
        // The first error is the one to report, not a failed clean-up.
        let _ = fs::remove_file(&temporary);
    }
    replaced
}

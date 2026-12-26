//! The designer window. It draws with the `wlabels` library and shows the
//! result in a web view.

mod commands;

use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread;
use std::time::Duration;

use tauri::webview::PageLoadEvent;
use tauri::{Window, WindowEvent, window::Color};
use wlabels::text::load_fonts;

/// Counts how often the window got its background back.
static BACKGROUNDS: AtomicU32 = AtomicU32::new(0);

/// GTK fills the background of the window again for every picture that the page
/// draws, though the page covers all of it. On a big screen that takes most of the
/// time of a picture. So the window only has a background while it needs one: for
/// the second in which the page draws itself in a new size.
fn background_for_a_second(window: &Window) {
    let _ = window.set_background_color(None);
    let background = BACKGROUNDS.fetch_add(1, Ordering::SeqCst) + 1;
    let window = window.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(1));
        // Not if the size has changed again since.
        if BACKGROUNDS.load(Ordering::SeqCst) == background {
            let _ = window.set_background_color(Some(Color(0, 0, 0, 0)));
        }
    });
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Loading the fonts is slow, so it happens once.
        .manage(Mutex::new(load_fonts()))
        .manage(commands::Checks::default())
        .invoke_handler(tauri::generate_handler![
            commands::open_label,
            commands::save_label,
            commands::read_picture,
            commands::draw_object,
            commands::read_list,
            commands::save_list,
            commands::calculate,
            commands::check_rows,
            commands::print_labels,
            commands::printer_names,
            commands::font_names,
        ])
        .on_page_load(|page, load| {
            // Before that, the window has a background anyway.
            if load.event() == PageLoadEvent::Finished {
                let window = page.window();
                background_for_a_second(&window);
                window.clone().on_window_event(move |event| {
                    if matches!(event, WindowEvent::Resized(_)) {
                        background_for_a_second(&window);
                    }
                });
            }
        })
        .run(tauri::generate_context!())
        .expect("could not start the window");
}

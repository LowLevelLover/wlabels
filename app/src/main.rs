//! The designer window. It draws with the `wlabels` library and shows the
//! result in a web view.

mod commands;

use std::sync::Mutex;

use wlabels::text::load_fonts;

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
        .run(tauri::generate_context!())
        .expect("could not start the window");
}

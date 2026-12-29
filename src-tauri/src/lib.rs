mod commands;
mod discovery;
mod error;
mod files;
mod git;
mod login_item;
mod menu;
mod shell_env;
mod store;
mod terminal;
#[cfg(test)]
mod tests;
mod update;
mod watcher;

use store::Store;
use tauri::{Emitter, Manager, RunEvent};
use terminal::Terminals;
use watcher::RepoWatcher;

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // Lets a test run use its own data instead of the user's.
            let dir = match std::env::var_os("NEXUS_DATA_DIR") {
                Some(dir) => dir.into(),
                None => app.path().app_data_dir()?,
            };
            app.manage(Store::new(&dir));
            app.manage(Terminals::default());
            app.manage(update::Pending::default());
            let handle = app.handle().clone();
            app.manage(RepoWatcher::new(move |repos| {
                let _ = handle.emit("repos-changed", repos);
            })?);
            app.set_menu(menu::build(app.handle(), false)?)?;
            // The login shell can be slow to start, so it is read ahead.
            std::thread::spawn(shell_env::login_env);
            Ok(())
        })
        .on_menu_event(|app, event| {
            let _ = app.emit("menu", event.id().as_ref());
        })
        .invoke_handler(tauri::generate_handler![
            commands::load_state,
            commands::save_state,
            commands::discover,
            commands::repo_status,
            commands::repo_log,
            commands::commit_detail,
            commands::file_diff,
            commands::load_conflict,
            commands::take_version,
            commands::list_folders,
            commands::find_files,
            commands::read_file,
            commands::save_file,
            commands::format_file,
            commands::open_in_code,
            commands::stage,
            commands::unstage,
            commands::discard,
            commands::commit,
            commands::undo_commit,
            commands::copy_text,
            commands::fetch,
            commands::pull,
            commands::push,
            commands::create_on_github,
            commands::branches,
            commands::switch_branch,
            commands::create_branch,
            commands::watch,
            commands::reveal,
            commands::terminal_open,
            commands::terminal_write,
            commands::terminal_resize,
            commands::terminal_drawn,
            commands::terminals_busy,
            commands::terminals_close,
            commands::login_item,
            commands::set_login_item,
            update::check_update,
            update::download_update,
            update::install_update,
            menu::set_menu_language,
        ])
        .build(tauri::generate_context!())
        .expect("failed to start the app");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            app.state::<Terminals>().close_all();
        }
    });
}

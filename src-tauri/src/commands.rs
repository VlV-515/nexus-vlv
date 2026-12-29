//! Thin layer between the interface and the modules that do the work.

use crate::discovery::{self, FoundRepo};
use crate::error::{AppError, Result};
use crate::files;
use crate::git::{actions, branch, conflict, diff, github, log, status};
use crate::login_item::{self, LoginItem};
use crate::store::Store;
use crate::terminal::Terminals;
use crate::watcher::RepoWatcher;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager, State};

/// Runs blocking work outside the interface thread.
async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| AppError::new("io", e.to_string()))?
}

async fn in_repo<T: Send + 'static>(repo: PathBuf, work: impl FnOnce(&Path) -> Result<T> + Send + 'static) -> Result<T> {
    blocking(move || {
        if !repo.is_absolute() || discovery::repo_kind(&repo).is_none() {
            return Err(AppError::new("missing_folder", repo.to_string_lossy()));
        }
        work(&repo)
    })
    .await
}

#[tauri::command]
pub fn load_state(store: State<Store>) -> Result<Option<Value>> {
    store.load()
}

#[tauri::command]
pub fn save_state(store: State<Store>, state: Value) -> Result<()> {
    store.save(&state)
}

#[tauri::command]
pub async fn discover(root: PathBuf, worktrees: bool) -> Result<Vec<FoundRepo>> {
    blocking(move || {
        if !root.is_dir() {
            return Err(AppError::new("missing_folder", root.to_string_lossy()));
        }
        Ok(discovery::discover(&root, worktrees))
    })
    .await
}

#[tauri::command]
pub async fn repo_status(repo: PathBuf) -> Result<status::Status> {
    in_repo(repo, status::status).await
}

#[tauri::command]
pub async fn repo_log(repo: PathBuf, scope: log::Scope, skip: u32, limit: u32) -> Result<log::Page> {
    in_repo(repo, move |r| log::page(r, scope, skip, limit.min(200))).await
}

#[tauri::command]
pub async fn commit_detail(repo: PathBuf, id: String) -> Result<log::CommitDetail> {
    in_repo(repo, move |r| log::detail(r, &id)).await
}

#[tauri::command]
pub async fn file_diff(repo: PathBuf, source: diff::Source, path: String, from: Option<String>) -> Result<diff::Diff> {
    in_repo(repo, move |r| diff::load(r, &source, &path, from.as_deref())).await
}

#[tauri::command]
pub async fn load_conflict(repo: PathBuf, path: String) -> Result<conflict::Conflict> {
    in_repo(repo, move |r| conflict::load(r, &path)).await
}

#[tauri::command]
pub async fn take_version(repo: PathBuf, path: String, version: conflict::Version) -> Result<()> {
    in_repo(repo, move |r| conflict::take(r, &path, version)).await
}

#[tauri::command]
pub async fn list_folders(repo: PathBuf, folders: Vec<String>) -> Result<BTreeMap<String, Vec<files::Entry>>> {
    in_repo(repo, move |r| files::list(r, &folders)).await
}

#[tauri::command]
pub async fn find_files(repo: PathBuf) -> Result<Vec<String>> {
    in_repo(repo, files::find).await
}

#[tauri::command]
pub async fn read_file(repo: PathBuf, path: String) -> Result<files::FileText> {
    in_repo(repo, move |r| files::read(r, &path)).await
}

#[tauri::command]
pub async fn save_file(repo: PathBuf, path: String, text: String, expected: Option<String>) -> Result<String> {
    in_repo(repo, move |r| files::save(r, &path, &text, expected.as_deref())).await
}

#[tauri::command]
pub async fn format_file(repo: PathBuf, path: String, text: String, range: Option<(usize, usize)>) -> Result<String> {
    in_repo(repo, move |r| files::format(r, &path, &text, range)).await
}

#[tauri::command]
pub async fn open_in_code(repo: PathBuf, path: String) -> Result<()> {
    in_repo(repo, move |r| files::open_in_code(r, &path)).await
}

#[tauri::command]
pub async fn stage(repo: PathBuf, paths: Vec<String>) -> Result<()> {
    in_repo(repo, move |r| actions::stage(r, &paths)).await
}

#[tauri::command]
pub async fn unstage(repo: PathBuf, paths: Vec<String>) -> Result<()> {
    in_repo(repo, move |r| actions::unstage(r, &paths)).await
}

#[tauri::command]
pub async fn discard(repo: PathBuf, paths: Vec<String>) -> Result<()> {
    in_repo(repo, move |r| actions::discard(r, &paths)).await
}

#[tauri::command]
pub async fn commit(repo: PathBuf, message: String) -> Result<()> {
    in_repo(repo, move |r| actions::commit(r, &message)).await
}

#[tauri::command]
pub async fn undo_commit(repo: PathBuf, id: String) -> Result<()> {
    in_repo(repo, move |r| actions::undo_commit(r, &id)).await
}

/// The WebView only allows copying right after a click, not once data has loaded.
#[tauri::command]
pub async fn copy_text(text: String) -> Result<()> {
    blocking(move || {
        use std::io::Write;
        use std::process::{Command, Stdio};
        let mut copy = Command::new("/usr/bin/pbcopy").env("LC_CTYPE", "UTF-8").stdin(Stdio::piped()).spawn()?;
        // Dropping the pipe tells pbcopy that the text is complete.
        copy.stdin.take().unwrap().write_all(text.as_bytes())?;
        copy.wait()?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn fetch(repo: PathBuf) -> Result<()> {
    in_repo(repo, actions::fetch).await
}

#[tauri::command]
pub async fn pull(repo: PathBuf) -> Result<()> {
    in_repo(repo, actions::pull).await
}

#[tauri::command]
pub async fn push(repo: PathBuf) -> Result<()> {
    in_repo(repo, actions::push).await
}

#[tauri::command]
pub async fn create_on_github(repo: PathBuf, name: String, private: bool) -> Result<String> {
    in_repo(repo, move |r| github::create(r, &name, private)).await
}

#[tauri::command]
pub async fn branches(repo: PathBuf) -> Result<Vec<branch::Branch>> {
    in_repo(repo, branch::list).await
}

#[tauri::command]
pub async fn switch_branch(repo: PathBuf, name: String, remote: bool) -> Result<()> {
    in_repo(repo, move |r| branch::switch(r, &name, remote)).await
}

#[tauri::command]
pub async fn create_branch(repo: PathBuf, name: String, from: Option<String>) -> Result<()> {
    in_repo(repo, move |r| branch::create(r, &name, from.as_deref())).await
}

#[tauri::command]
pub async fn watch(app: AppHandle, repos: Vec<PathBuf>) -> Result<()> {
    blocking(move || app.state::<RepoWatcher>().set(&repos)).await
}

#[tauri::command]
pub async fn reveal(repo: PathBuf) -> Result<()> {
    in_repo(repo, |r| {
        std::process::Command::new("/usr/bin/open").arg("-R").arg(r).status()?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn login_item() -> Result<LoginItem> {
    blocking(|| Ok(login_item::status())).await
}

#[tauri::command]
pub async fn set_login_item(on: bool) -> Result<LoginItem> {
    blocking(move || login_item::set(on)).await
}

#[tauri::command]
pub async fn terminal_open(
    app: AppHandle,
    terminals: State<'_, Terminals>,
    id: String,
    repo: Option<PathBuf>,
    cols: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
) -> Result<()> {
    let (terminals, exit_id) = (terminals.inner().clone(), id.clone());
    let home = app.path().home_dir();
    let open = move |folder: &Path| {
        terminals.open(
            &id,
            folder,
            (cols, rows),
            move |bytes| {
                let _ = output.send(InvokeResponseBody::Raw(bytes));
            },
            move || {
                let _ = app.emit("terminal-exit", exit_id);
            },
        )
    };
    match repo {
        Some(repo) => in_repo(repo, open).await,
        // Without a repository, it is a plain terminal in the user's folder.
        None => blocking(move || open(&home.map_err(|e| AppError::new("terminal", e.to_string()))?)).await,
    }
}

#[tauri::command]
pub async fn terminal_write(terminals: State<'_, Terminals>, id: String, data: String) -> Result<()> {
    let terminals = terminals.inner().clone();
    blocking(move || terminals.write(&id, &data)).await
}

#[tauri::command]
pub fn terminal_resize(terminals: State<Terminals>, id: String, cols: u16, rows: u16) -> Result<()> {
    terminals.resize(&id, cols, rows)
}

#[tauri::command]
pub fn terminal_drawn(terminals: State<Terminals>, id: String, bytes: usize) {
    terminals.drawn(&id, bytes);
}

#[tauri::command]
pub fn terminals_busy(terminals: State<Terminals>) -> Vec<String> {
    terminals.busy()
}

#[tauri::command]
pub async fn terminals_close(terminals: State<'_, Terminals>, ids: Vec<String>) -> Result<()> {
    let terminals = terminals.inner().clone();
    blocking(move || {
        terminals.close(&ids);
        Ok(())
    })
    .await
}

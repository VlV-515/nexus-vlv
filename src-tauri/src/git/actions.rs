use super::status::{self, Kind};
use super::{diff, log, runner};
use crate::error::{AppError, Result};
use objc2_foundation::{NSFileManager, NSString, NSURL};
use std::collections::HashSet;
use std::path::Path;

fn with_paths(repo: &Path, command: &[&str], paths: &[String]) -> Result<()> {
    if paths.is_empty() {
        return Ok(());
    }
    // Sent through stdin: thousands of paths do not fit in the arguments.
    let args = [command, &["--pathspec-from-file=-", "--pathspec-file-nul"]].concat();
    runner::write(repo, &args, Some(paths.join("\0").as_bytes())).map(drop)
}

pub fn stage(repo: &Path, paths: &[String]) -> Result<()> {
    with_paths(repo, &["add", "-A"], paths)
}

pub fn unstage(repo: &Path, paths: &[String]) -> Result<()> {
    if runner::read(repo, &["rev-parse", "--verify", "--quiet", "HEAD"])?.ok {
        with_paths(repo, &["restore", "--staged"], paths)
    } else {
        with_paths(repo, &["rm", "--cached", "-r", "--quiet", "--force"], paths)
    }
}

/// Discards unstaged changes. Tracked files go back to their staged version,
/// which cannot be undone; new files are moved to the Trash.
///
/// The current status decides what each path is, so a stale interface can
/// never discard something else.
pub fn discard(repo: &Path, paths: &[String]) -> Result<()> {
    let wanted: HashSet<&str> = paths.iter().map(String::as_str).collect();
    let (mut restore, mut trash) = (Vec::new(), Vec::new());
    for change in status::status(repo)?.changes {
        if wanted.contains(change.path.as_str()) {
            match change.kind {
                Kind::Untracked => trash.push(change.path),
                Kind::Added | Kind::Renamed | Kind::Copied => return Err(AppError::new("discard_new", change.path)),
                _ => restore.push(change.path),
            }
        }
    }
    for path in &trash {
        move_to_trash(&diff::inside(repo, path)?)?;
    }
    with_paths(repo, &["restore", "--worktree"], &restore)
}

pub fn move_to_trash(path: &Path) -> Result<()> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, None)
        .map_err(|e| AppError::new("trash", e.localizedDescription().to_string()))
}

pub fn commit(repo: &Path, message: &str) -> Result<()> {
    if message.trim().is_empty() {
        return Err(AppError::new("empty_message", ""));
    }
    runner::write(repo, &["commit", "--quiet", "-F", "-"], Some(message.as_bytes())).map(drop)
}

/// Takes the branch back to the parent of its last commit. The files stay as they
/// are and what the commit had becomes staged.
///
/// `id` is the commit on screen: if the branch moved since then, nothing happens.
pub fn undo_commit(repo: &Path, id: &str) -> Result<()> {
    log::valid_id(id)?;
    let status = status::status(repo)?;
    if let Some(operation) = status.operation {
        return Err(AppError::new("in_progress", operation));
    }
    if status.head.as_deref() != Some(id) {
        return Err(AppError::new("head_moved", ""));
    }
    // Read from the commit itself: in a shallow clone the history hides the
    // parent, and the commit would look like the first one.
    let raw = runner::read_ok(repo, &["cat-file", "commit", id])?.text();
    let parent = raw.lines().take_while(|l| !l.is_empty()).find_map(|l| l.strip_prefix("parent "));
    // Git moves the branch only if it still points to `id`.
    let args = match parent {
        Some(parent) => vec!["update-ref", "-m", "undo commit", "HEAD", parent, id],
        None => vec!["update-ref", "-m", "undo commit", "-d", "HEAD", id],
    };
    runner::write(repo, &args, None).map(drop)
}

pub fn fetch(repo: &Path) -> Result<()> {
    runner::write(repo, &["fetch", "--quiet"], None).map(drop)
}

pub fn pull(repo: &Path) -> Result<()> {
    runner::write(repo, &["pull", "--quiet"], None).map(drop)
}

/// Pushes the current branch, publishing it when it has no upstream.
pub fn push(repo: &Path) -> Result<()> {
    let status = status::status(repo)?;
    if status.branch.is_none() {
        return Err(AppError::new("detached", ""));
    }
    if status.upstream.is_some() {
        return runner::write(repo, &["push", "--quiet"], None).map(drop);
    }
    let remotes = runner::read_ok(repo, &["remote"])?.text();
    let remote = remotes
        .lines()
        .find(|r| *r == "origin")
        .or_else(|| remotes.lines().next())
        .ok_or_else(|| AppError::new("no_remote", ""))?;
    runner::write(repo, &["push", "--quiet", "--set-upstream", remote, "HEAD"], None).map(drop)
}

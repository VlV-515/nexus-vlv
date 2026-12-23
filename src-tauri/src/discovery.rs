//! Finds Git repositories inside a project folder.
//!
//! `.gitignore` is deliberately not honored: workspace repositories usually
//! ignore the repositories cloned inside them.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

const MAX_DEPTH: usize = 5;
const SKIP: [&str; 4] = ["node_modules", "vendor", "target", "dist"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RepoKind {
    Repo,
    Worktree,
    Submodule,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FoundRepo {
    pub path: String,
    pub name: String,
    pub kind: RepoKind,
    /// Repository a worktree was made from.
    pub main: Option<String>,
}

pub fn discover(root: &Path, include_worktrees: bool) -> Vec<FoundRepo> {
    let mut found = Vec::new();
    walk(root, 0, include_worktrees, &mut found);
    // The root repository goes first, the rest by name.
    let root = root.to_string_lossy().to_string();
    found.sort_by_key(|r| (r.path != root, r.name.to_lowercase(), r.path.clone()));
    found
}

pub fn repo_kind(dir: &Path) -> Option<RepoKind> {
    let git = dir.join(".git");
    let meta = fs::symlink_metadata(&git).ok()?;
    if meta.is_dir() {
        return git.join("HEAD").exists().then_some(RepoKind::Repo);
    }
    let text = fs::read_to_string(&git).ok()?;
    let target = text.strip_prefix("gitdir:")?.trim();
    Some(if target.contains("/worktrees/") {
        RepoKind::Worktree
    } else if target.contains("/modules/") {
        RepoKind::Submodule
    } else {
        RepoKind::Repo
    })
}

/// The `.git` file of a worktree points to `<repository>/.git/worktrees/<name>`.
fn main_repo(dir: &Path) -> Option<PathBuf> {
    let text = fs::read_to_string(dir.join(".git")).ok()?;
    let (git, _) = text.strip_prefix("gitdir:")?.trim().rsplit_once("/worktrees/")?;
    // Git can be told to write relative paths.
    let git = if Path::new(git).is_absolute() { git.into() } else { fs::canonicalize(dir.join(git)).ok()? };
    // A bare repository has no `.git` folder: it is the repository.
    if git.file_name()? == ".git" { git.parent().map(Path::to_path_buf) } else { Some(git) }
}

fn walk(dir: &Path, depth: usize, worktrees: bool, found: &mut Vec<FoundRepo>) {
    if let Some(kind) = repo_kind(dir)
        // A project folder that is itself a worktree was chosen on purpose.
        && (kind != RepoKind::Worktree || worktrees || depth == 0)
    {
        found.push(FoundRepo {
            path: dir.to_string_lossy().into(),
            name: dir.file_name().unwrap_or(dir.as_os_str()).to_string_lossy().into(),
            kind,
            main: (kind == RepoKind::Worktree).then(|| main_repo(dir)).flatten().map(|p| p.to_string_lossy().into()),
        });
    }
    if depth == MAX_DEPTH {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        // `file_type` does not follow symlinks, so cycles are impossible.
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let name = entry.file_name();
        let name = name.to_string_lossy();
        // Worktrees often live in hidden folders such as `.claude/worktrees`.
        if name == ".git" || SKIP.contains(&name.as_ref()) || (name.starts_with('.') && !worktrees) {
            continue;
        }
        walk(&entry.path(), depth + 1, worktrees, found);
    }
}

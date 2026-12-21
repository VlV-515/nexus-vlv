//! Loads both sides of a file comparison. The interface computes the diff.

use super::{log, runner};
use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};

const MAX_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Source {
    /// HEAD against the index.
    Staged,
    /// Index against the file on disk.
    Worktree,
    /// Our version against the file on disk, with its conflict markers.
    Conflict,
    /// First parent against the commit.
    Commit { id: String, parent: Option<String> },
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Side {
    pub exists: bool,
    pub binary: bool,
    pub large: bool,
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct Diff {
    pub old: Side,
    pub new: Side,
}

pub fn load(repo: &Path, source: &Source, path: &str, from: Option<&str>) -> Result<Diff> {
    let old_path = from.unwrap_or(path);
    let (old, new) = match source {
        Source::Staged => (blob(repo, &format!("HEAD:{old_path}"))?, blob(repo, &format!(":0:{path}"))?),
        Source::Worktree => (blob(repo, &format!(":0:{old_path}"))?, disk(repo, path)?),
        Source::Conflict => (blob(repo, &format!(":2:{path}"))?, disk(repo, path)?),
        Source::Commit { id, parent } => {
            log::valid_id(id)?;
            let old = match parent {
                Some(parent) => {
                    log::valid_id(parent)?;
                    blob(repo, &format!("{parent}:{old_path}"))?
                }
                None => Side::default(),
            };
            (old, blob(repo, &format!("{id}:{path}"))?)
        }
    };
    Ok(Diff { old, new })
}

fn blob(repo: &Path, object: &str) -> Result<Side> {
    let id = runner::read(repo, &["rev-parse", "--verify", "--quiet", object])?;
    if !id.ok {
        return Ok(Side::default());
    }
    let id = id.text().trim().to_string();
    // A submodule entry points to a commit that lives in another repository.
    let kind = runner::read(repo, &["cat-file", "-t", &id])?;
    if !kind.ok || kind.text().trim() != "blob" {
        return Ok(submodule(&id));
    }
    let size = runner::read_ok(repo, &["cat-file", "-s", &id])?.text();
    if size.trim().parse::<u64>().unwrap_or(0) > MAX_BYTES {
        return Ok(Side { exists: true, large: true, ..Side::default() });
    }
    Ok(side(runner::read_ok(repo, &["cat-file", "blob", &id])?.stdout))
}

fn disk(repo: &Path, path: &str) -> Result<Side> {
    let file = inside(repo, path)?;
    let Ok(meta) = fs::symlink_metadata(&file) else { return Ok(Side::default()) };
    if meta.is_symlink() {
        // Git stores the link target, not the file it points to.
        return Ok(side(fs::read_link(&file)?.to_string_lossy().as_bytes().to_vec()));
    }
    if meta.is_dir() {
        return Ok(submodule(runner::read(&file, &["rev-parse", "HEAD"])?.text().trim()));
    }
    if !meta.is_file() {
        return Ok(Side { exists: true, binary: true, ..Side::default() });
    }
    if meta.len() > MAX_BYTES {
        return Ok(Side { exists: true, large: true, ..Side::default() });
    }
    Ok(side(fs::read(&file)?))
}

fn submodule(id: &str) -> Side {
    Side { exists: true, text: format!("Subproject commit {id}\n"), ..Side::default() }
}

fn side(bytes: Vec<u8>) -> Side {
    let binary = bytes.iter().take(8000).any(|b| *b == 0);
    let text = if binary { String::new() } else { String::from_utf8_lossy(&bytes).into_owned() };
    Side { exists: true, binary, large: false, text }
}

/// Joins a repository path, refusing anything that would leave the repository.
pub fn inside(repo: &Path, path: &str) -> Result<PathBuf> {
    let relative = Path::new(path);
    if path.is_empty() || !relative.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(AppError::new("invalid", path));
    }
    Ok(repo.join(relative))
}

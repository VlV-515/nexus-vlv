//! The versions of a file that Git could not merge on its own.

use super::diff::{self, Side};
use super::{actions, runner};
use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Version {
    /// The branch the changes arrive to.
    Current,
    /// What is being merged, picked or reverted.
    Incoming,
}

#[derive(Debug, Serialize)]
pub struct Conflict {
    pub current: Side,
    pub incoming: Side,
    /// A link: its text is where it points, not a content to edit.
    pub link: bool,
    /// Its versions live in another repository.
    pub submodule: bool,
}

/// Mode, object and version of each entry of a file in conflict.
fn stages(repo: &Path, path: &str) -> Result<Vec<(String, String, Option<Version>)>> {
    let out = runner::read_ok(repo, &["ls-files", "--unmerged", "-z", "--", path])?.text();
    let found: Vec<_> = out
        .split('\0')
        .filter_map(|entry| {
            let (fields, name) = entry.split_once('\t')?;
            let mut fields = fields.split(' ').map(str::to_string);
            let (mode, id, stage) = (fields.next()?, fields.next()?, fields.next()?);
            let version = match stage.as_str() {
                "2" => Some(Version::Current),
                "3" => Some(Version::Incoming),
                _ => None,
            };
            (name == path).then_some((mode, id, version))
        })
        .collect();
    if found.is_empty() {
        return Err(AppError::new("no_conflict", path));
    }
    Ok(found)
}

pub fn load(repo: &Path, path: &str) -> Result<Conflict> {
    let stages = stages(repo, path)?;
    let side = |version| match stages.iter().find(|s| s.2 == Some(version)) {
        Some((_, id, _)) => diff::blob(repo, id),
        None => Ok(Side::default()),
    };
    let mode = |mode: &str| stages.iter().any(|s| s.0 == mode);
    Ok(Conflict { current: side(Version::Current)?, incoming: side(Version::Incoming)?, link: mode("120000"), submodule: mode("160000") })
}

/// Resolves a file with one whole version, or without the file if that version deleted it.
/// What is on disk goes to the Trash, because it may have work that is in neither.
pub fn take(repo: &Path, path: &str, version: Version) -> Result<()> {
    let stages = stages(repo, path)?;
    let file = diff::inside(repo, path)?;
    let on_disk = fs::symlink_metadata(&file).ok();
    if stages.iter().any(|s| s.0 == "160000") || on_disk.as_ref().is_some_and(|m| m.is_dir()) {
        return Err(AppError::new("submodule_conflict", path));
    }
    if on_disk.is_some() {
        actions::move_to_trash(&file)?;
    }
    if stages.iter().any(|s| s.2 == Some(version)) {
        let side = if version == Version::Current { "--ours" } else { "--theirs" };
        runner::write(repo, &["restore", side, "--", path], None)?;
    }
    actions::stage(repo, &[path.to_string()])
}

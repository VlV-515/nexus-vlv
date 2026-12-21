use super::runner;
use crate::error::{AppError, Result};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
pub struct Branch {
    /// `develop` or `origin/develop`.
    pub name: String,
    pub remote: bool,
    pub current: bool,
    /// Checked out in another worktree, so it cannot be switched to here.
    pub busy: bool,
    pub time: i64,
    pub author: String,
    pub subject: String,
}

pub fn list(repo: &Path) -> Result<Vec<Branch>> {
    let format =
        "--format=%(refname)%1f%(symref)%1f%(HEAD)%1f%(worktreepath)%1f%(committerdate:unix)%1f%(authorname)%1f%(subject)%1e";
    let text = runner::read_ok(repo, &["for-each-ref", "--sort=-committerdate", format, "refs/heads", "refs/remotes"])?.text();
    Ok(text.split('\x1e').filter_map(parse).collect())
}

fn parse(record: &str) -> Option<Branch> {
    let mut f = record.trim_start_matches('\n').splitn(7, '\x1f');
    let name = f.next()?;
    if !f.next()?.is_empty() {
        return None; // origin/HEAD
    }
    let (name, remote) = match name.strip_prefix("refs/heads/") {
        Some(name) => (name, false),
        None => (name.strip_prefix("refs/remotes/")?, true),
    };
    let current = f.next()? == "*";
    let worktree = f.next()?;
    Some(Branch {
        name: name.into(),
        remote,
        current,
        busy: !current && !worktree.is_empty(),
        time: f.next()?.parse().unwrap_or(0),
        author: f.next()?.into(),
        subject: f.next()?.into(),
    })
}

fn exists(repo: &Path, reference: &str) -> Result<bool> {
    Ok(runner::read(repo, &["show-ref", "--verify", "--quiet", reference])?.ok)
}

/// Switches to a branch. A remote branch switches to its local counterpart,
/// creating it with tracking the first time.
pub fn switch(repo: &Path, name: &str, remote: bool) -> Result<()> {
    let prefix = if remote { "refs/remotes" } else { "refs/heads" };
    if !exists(repo, &format!("{prefix}/{name}"))? {
        return Err(AppError::new("invalid", name));
    }
    let mut local = name;
    if remote {
        let remotes = runner::read_ok(repo, &["remote"])?.text();
        local = remotes
            .lines()
            .filter_map(|r| name.strip_prefix(r)?.strip_prefix('/'))
            .min_by_key(|rest| rest.len())
            .ok_or_else(|| AppError::new("invalid", name))?;
        if !exists(repo, &format!("refs/heads/{local}"))? {
            return runner::write(repo, &["switch", "--track", "-c", local, name], None).map(drop);
        }
    }
    runner::write(repo, &["switch", "--no-guess", local], None).map(drop)
}

/// Creates a branch and switches to it. It never tracks the starting branch,
/// so a later push cannot land on it by accident.
pub fn create(repo: &Path, name: &str, from: Option<&str>) -> Result<()> {
    if name.starts_with('-') || !runner::read(repo, &["check-ref-format", "--branch", name])?.ok {
        return Err(AppError::new("branch_name", name));
    }
    let mut args = vec!["switch", "--no-track", "-c", name];
    if let Some(from) = from {
        if from.starts_with('-') {
            return Err(AppError::new("invalid", from));
        }
        args.push(from);
    }
    runner::write(repo, &args, None).map(drop)
}

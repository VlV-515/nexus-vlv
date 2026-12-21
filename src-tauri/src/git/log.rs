use super::runner;
use super::status::{self, FileChange, Kind};
use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    Unpushed,
    Pushed,
}

#[derive(Debug, Clone, Serialize)]
pub struct Commit {
    pub id: String,
    pub short: String,
    pub author: String,
    pub time: i64,
    pub parents: Vec<String>,
    pub refs: String,
    pub subject: String,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub commits: Vec<Commit>,
    pub has_more: bool,
}

#[derive(Debug, Serialize)]
pub struct CommitDetail {
    pub message: String,
    pub parent: Option<String>,
    pub files: Vec<FileChange>,
}

const FORMAT: &str = "--format=%H%x1f%h%x1f%an%x1f%ct%x1f%P%x1f%D%x1f%s%x1e";

/// Revisions that select the commits not pushed yet.
fn unpushed(repo: &Path) -> Result<[&'static str; 3]> {
    let upstream = runner::read(repo, &["rev-parse", "--verify", "--quiet", "@{upstream}^{commit}"])?.ok;
    Ok(["HEAD", "--not", if upstream { "@{upstream}" } else { "--remotes" }])
}

pub fn page(repo: &Path, scope: Scope, skip: u32, limit: u32) -> Result<Page> {
    if !runner::read(repo, &["rev-parse", "--verify", "--quiet", "HEAD^{commit}"])?.ok {
        return Ok(Page::default());
    }
    let range = unpushed(repo)?;
    let starts: Vec<String> = match scope {
        Scope::Unpushed => range.iter().map(|s| s.to_string()).collect(),
        Scope::Pushed => {
            // Boundary commits are where the local-only history meets the remote.
            let list = runner::read_ok(repo, &[&["rev-list", "--boundary"][..], &range].concat())?.text();
            if list.lines().all(|l| l.starts_with('-')) {
                vec!["HEAD".into()]
            } else {
                list.lines().filter_map(|l| l.strip_prefix('-')).map(str::to_string).collect()
            }
        }
    };
    if starts.is_empty() {
        return Ok(Page::default());
    }
    let (skip, count) = (format!("--skip={skip}"), format!("--max-count={}", limit + 1));
    let mut args = vec!["log", "--no-show-signature", FORMAT, &skip, &count];
    args.extend(starts.iter().map(String::as_str));
    args.push("--");
    let text = runner::read_ok(repo, &args)?.text();
    let mut commits: Vec<Commit> = text.split('\x1e').filter_map(parse).collect();
    let has_more = commits.len() > limit as usize;
    commits.truncate(limit as usize);
    Ok(Page { commits, has_more })
}

fn parse(record: &str) -> Option<Commit> {
    let mut f = record.trim_start_matches('\n').splitn(7, '\x1f');
    Some(Commit {
        id: f.next().filter(|s| !s.is_empty())?.into(),
        short: f.next()?.into(),
        author: f.next()?.into(),
        time: f.next()?.parse().ok()?,
        parents: f.next()?.split_whitespace().map(str::to_string).collect(),
        refs: f.next()?.into(),
        subject: f.next()?.into(),
    })
}

pub fn valid_id(id: &str) -> Result<()> {
    if (7..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(AppError::new("invalid", id))
    }
}

/// Files changed by a commit compared with its first parent.
pub fn detail(repo: &Path, id: &str) -> Result<CommitDetail> {
    valid_id(id)?;
    let text = runner::read_ok(repo, &["show", "-s", "--no-show-signature", "--format=%P%x1f%B", id])?.text();
    let (parents, message) = text.split_once('\x1f').unwrap_or(("", &text));
    let parent = parents.split_whitespace().next().map(str::to_string);
    let mut args = vec!["diff-tree", "-r", "-M", "--no-commit-id", "--name-status", "-z"];
    match &parent {
        Some(parent) => args.extend([parent.as_str(), id]),
        None => args.extend(["--root", id]),
    }
    let names = runner::read_ok(repo, &args)?.text();
    Ok(CommitDetail { message: message.trim().into(), parent: parent.clone(), files: parse_names(&names) })
}

fn parse_names(text: &str) -> Vec<FileChange> {
    let mut parts = text.split('\0').filter(|p| !p.is_empty());
    let mut files = Vec::new();
    while let (Some(code), Some(first)) = (parts.next(), parts.next()) {
        let kind = status::kind(code.as_bytes()[0]);
        if matches!(kind, Kind::Renamed | Kind::Copied) {
            let Some(path) = parts.next() else { break };
            files.push(FileChange { path: path.into(), from: Some(first.into()), kind });
        } else {
            files.push(FileChange { path: first.into(), from: None, kind });
        }
    }
    files
}

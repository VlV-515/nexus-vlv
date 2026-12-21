use super::runner;
use crate::error::Result;
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Modified,
    Added,
    Deleted,
    Renamed,
    Copied,
    Type,
    Untracked,
    Conflict,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FileChange {
    pub path: String,
    /// Previous path of a rename or copy.
    pub from: Option<String>,
    pub kind: Kind,
}

#[derive(Debug, Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// `None` when HEAD is detached.
    pub branch: Option<String>,
    /// `None` before the first commit.
    pub head: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub has_remote: bool,
    /// merge, rebase, cherry-pick or revert in progress.
    pub operation: Option<&'static str>,
    pub last_commit: i64,
    pub staged: Vec<FileChange>,
    pub changes: Vec<FileChange>,
    pub conflicts: Vec<FileChange>,
    #[serde(skip)]
    tracked: bool,
}

pub fn status(repo: &Path) -> Result<Status> {
    let out = runner::read_ok(repo, &["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"])?;
    let mut status = parse(&out.text());
    status.has_remote = !runner::read_ok(repo, &["remote"])?.stdout.is_empty();
    if status.head.is_some() {
        // Without an upstream, "not pushed" means not present in any remote.
        if status.upstream.is_none() {
            let count = runner::read(repo, &["rev-list", "--count", "HEAD", "--not", "--remotes"])?;
            status.ahead = count.text().trim().parse().unwrap_or(0);
        }
        let time = runner::read(repo, &["log", "-1", "--no-show-signature", "--format=%ct"])?;
        status.last_commit = time.text().trim().parse().unwrap_or(0);
    }
    status.operation = operation(repo)?;
    Ok(status)
}

fn operation(repo: &Path) -> Result<Option<&'static str>> {
    let git_dir = runner::read_ok(repo, &["rev-parse", "--absolute-git-dir"])?.text();
    let git_dir = Path::new(git_dir.trim_end_matches('\n'));
    Ok([
        ("rebase-merge", "rebase"),
        ("rebase-apply", "rebase"),
        ("MERGE_HEAD", "merge"),
        ("CHERRY_PICK_HEAD", "cherry-pick"),
        ("REVERT_HEAD", "revert"),
    ]
    .into_iter()
    .find(|(file, _)| git_dir.join(file).exists())
    .map(|(_, name)| name))
}

pub fn kind(code: u8) -> Kind {
    match code {
        b'A' => Kind::Added,
        b'D' => Kind::Deleted,
        b'R' => Kind::Renamed,
        b'C' => Kind::Copied,
        b'T' => Kind::Type,
        _ => Kind::Modified,
    }
}

pub fn parse(text: &str) -> Status {
    let mut status = Status::default();
    let mut records = text.split('\0');
    while let Some(record) = records.next() {
        let Some((tag, rest)) = record.split_once(' ') else { continue };
        match tag {
            "#" => parse_header(rest, &mut status),
            "?" => {
                // A trailing slash is a nested repository, listed on its own.
                if !rest.ends_with('/') {
                    status.changes.push(FileChange { path: rest.into(), from: None, kind: Kind::Untracked });
                }
            }
            "u" => {
                if let Some(path) = rest.splitn(10, ' ').nth(9) {
                    status.conflicts.push(FileChange { path: path.into(), from: None, kind: Kind::Conflict });
                }
            }
            "1" | "2" => {
                let renamed = tag == "2";
                let fields = if renamed { 9 } else { 8 };
                let Some(path) = rest.splitn(fields, ' ').nth(fields - 1) else { continue };
                let from = if renamed { records.next().map(str::to_string) } else { None };
                let code = rest.as_bytes();
                for (code, list) in [(code[0], &mut status.staged), (code[1], &mut status.changes)] {
                    if code != b'.' {
                        let kind = kind(code);
                        let from = if matches!(kind, Kind::Renamed | Kind::Copied) { from.clone() } else { None };
                        list.push(FileChange { path: path.into(), from, kind });
                    }
                }
            }
            _ => {}
        }
    }
    // A configured upstream whose branch was deleted counts as not published.
    if !status.tracked {
        status.upstream = None;
    }
    status
}

fn parse_header(text: &str, status: &mut Status) {
    let Some((key, value)) = text.split_once(' ') else { return };
    match key {
        "branch.oid" if value != "(initial)" => status.head = Some(value.into()),
        "branch.head" if value != "(detached)" => status.branch = Some(value.into()),
        "branch.ab" => {
            // Only printed when the upstream branch still exists.
            for part in value.split(' ') {
                match part.split_at(1) {
                    ("+", n) => status.ahead = n.parse().unwrap_or(0),
                    ("-", n) => status.behind = n.parse().unwrap_or(0),
                    _ => {}
                }
            }
            status.tracked = true;
        }
        "branch.upstream" => status.upstream = Some(value.into()),
        _ => {}
    }
}

//! Creates a repository on GitHub with the user's own GitHub CLI, which keeps
//! the session. The app never sees a credential.

use super::{runner, status};
use crate::error::{AppError, Result};
use std::path::Path;

/// Creates the repository and adds it as `origin`. Nothing is pushed.
/// Returns its address.
pub fn create(repo: &Path, name: &str, private: bool) -> Result<String> {
    create_with(Path::new("gh"), repo, name, private)
}

pub fn create_with(gh: &Path, repo: &Path, name: &str, private: bool) -> Result<String> {
    if !valid_name(name) {
        return Err(AppError::new("repo_name", name));
    }
    let status = status::status(repo)?;
    if status.has_remote {
        return Err(AppError::new("has_remote", ""));
    }
    if status.head.is_none() {
        return Err(AppError::new("no_commits", ""));
    }
    if status.branch.is_none() {
        return Err(AppError::new("detached", ""));
    }
    let visibility = if private { "--private" } else { "--public" };
    // The name goes after `--`, so it is never read as an option.
    let args = ["repo", "create", visibility, "--source=.", "--remote=origin", "--", name];
    let output = runner::github(gh, repo, &args)?;
    if output.ok {
        return Ok(output.text().lines().find(|l| l.starts_with("https://")).unwrap_or_default().trim().into());
    }
    let code = if output.stderr.contains("gh auth login") { "gh_login" } else { "github" };
    Err(AppError::new(code, output.stderr.trim()))
}

/// `name` or `owner/name`, with what GitHub accepts.
fn valid_name(text: &str) -> bool {
    let plain = |s: &str| s.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b));
    let (owner, name) = text.split_once('/').map_or((None, text), |(o, n)| (Some(o), n));
    owner.is_none_or(|o| !o.is_empty() && plain(o))
        && (1..=100).contains(&name.len())
        && plain(name)
        && name != "."
        && name != ".."
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::actions;
    use crate::git::testing::{Sandbox, git};
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::path::PathBuf;

    /// Stands in for the GitHub CLI: nothing leaves the Mac.
    fn fake(s: &Sandbox, script: &str) -> PathBuf {
        let path = s.root.join("gh");
        fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    #[test]
    fn creates_the_repository_and_leaves_it_ready_to_push() {
        let s = Sandbox::empty();
        s.commit("a.txt", "one\n", "first");
        git(&s.root, &["init", "-q", "--bare", "-b", "main", "remote.git"]);
        let gh =
            fake(&s, "printf '%s\\n' \"$@\" > ../args\ngit remote add origin ../remote.git\necho https://github.com/ana/shop");
        assert_eq!(create_with(&gh, &s.repo, "ana/shop", true).unwrap(), "https://github.com/ana/shop");
        assert_eq!(
            fs::read_to_string(s.root.join("args")).unwrap(),
            "repo\ncreate\n--private\n--source=.\n--remote=origin\n--\nana/shop\n"
        );

        actions::push(&s.repo).unwrap();
        let after = status::status(&s.repo).unwrap();
        assert_eq!((after.upstream.as_deref(), after.ahead), (Some("origin/main"), 0));
        assert_eq!(create_with(&gh, &s.repo, "shop", true).unwrap_err().code, "has_remote");
    }

    #[test]
    fn public_only_when_asked() {
        let s = Sandbox::empty();
        s.commit("a.txt", "one\n", "first");
        let gh = fake(&s, "echo \"$3\" > ../args");
        create_with(&gh, &s.repo, "shop", false).unwrap();
        assert_eq!(fs::read_to_string(s.root.join("args")).unwrap(), "--public\n");
    }

    #[test]
    fn says_why_it_could_not() {
        let s = Sandbox::empty();
        let code = |gh: &Path, name: &str| create_with(gh, &s.repo, name, true).unwrap_err().code;
        let taken = fake(&s, "echo 'Name already exists on this account' >&2; exit 1");
        assert_eq!(code(&taken, "shop"), "no_commits");
        s.commit("a.txt", "one\n", "first");
        let error = create_with(&taken, &s.repo, "shop", true).unwrap_err();
        assert_eq!((error.code, error.detail.as_str()), ("github", "Name already exists on this account"));
        assert_eq!(code(&s.root.join("missing"), "shop"), "gh_missing");
        let signed_out = fake(&s, "echo 'please run:  gh auth login' >&2; exit 4");
        assert_eq!(code(&signed_out, "shop"), "gh_login");
        for name in ["", "mi tienda", "a/b/c", "/shop", "ana/", "..", "ñ"] {
            assert_eq!(code(&signed_out, name), "repo_name", "{name}");
        }
    }
}

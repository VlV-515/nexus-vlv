//! Throwaway repositories for tests.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tempfile::TempDir;

pub struct Sandbox {
    _dir: TempDir,
    pub root: PathBuf,
    pub repo: PathBuf,
}

pub fn git(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git").args(args).current_dir(dir).output().unwrap();
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8(out.stdout).unwrap().trim().to_string()
}

fn configure(dir: &Path) {
    for (key, value) in [
        ("user.name", "Test"),
        ("user.email", "test@example.com"),
        ("commit.gpgsign", "false"),
        ("core.hooksPath", "/dev/null"),
        ("pull.rebase", "false"),
    ] {
        git(dir, &["config", key, value]);
    }
}

pub fn init(dir: &Path) {
    fs::create_dir_all(dir).unwrap();
    git(dir, &["init", "-q", "-b", "main"]);
    configure(dir);
}

impl Sandbox {
    /// Empty repository, no commits, no remote.
    pub fn empty() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let repo = root.join("mi repo ñ");
        init(&repo);
        Self { _dir: dir, root, repo }
    }

    /// Repository with one commit pushed to a local bare remote.
    pub fn with_remote() -> Self {
        let s = Self::empty();
        s.commit("a.txt", "one\n", "first");
        git(&s.root, &["init", "-q", "--bare", "-b", "main", "remote.git"]);
        git(&s.repo, &["remote", "add", "origin", s.root.join("remote.git").to_str().unwrap()]);
        git(&s.repo, &["push", "-q", "-u", "origin", "main"]);
        s
    }

    pub fn write(&self, path: &str, text: &str) {
        let file = self.repo.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    pub fn read(&self, path: &str) -> String {
        fs::read_to_string(self.repo.join(path)).unwrap()
    }

    pub fn commit(&self, path: &str, text: &str, message: &str) {
        self.write(path, text);
        git(&self.repo, &["add", "-A"]);
        git(&self.repo, &["commit", "-q", "-m", message]);
    }

    /// Second clone of the same remote, to create incoming commits.
    pub fn second_clone(&self) -> PathBuf {
        let other = self.root.join("other");
        git(&self.root, &["clone", "-q", "remote.git", "other"]);
        configure(&other);
        other
    }
}

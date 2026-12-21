//! Tells the interface which visible repositories changed on disk.

use crate::error::{AppError, Result};
use crate::git::runner;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError, channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const QUIET: Duration = Duration::from_millis(250);
const MAX_WAIT: Duration = Duration::from_millis(1500);

/// Watched folder and the repository it belongs to.
type Roots = Arc<Mutex<Vec<(PathBuf, PathBuf)>>>;

pub struct RepoWatcher {
    watcher: Mutex<RecommendedWatcher>,
    roots: Roots,
}

impl RepoWatcher {
    pub fn new(notify_changes: impl Fn(Vec<String>) + Send + 'static) -> Result<Self> {
        let (tx, rx) = channel::<Event>();
        let watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
            if let Ok(event) = event {
                let _ = tx.send(event);
            }
        })
        .map_err(|e| AppError::new("watch", e.to_string()))?;
        let roots = Roots::default();
        let shared = roots.clone();
        std::thread::spawn(move || collect(rx, shared, notify_changes));
        Ok(Self { watcher: Mutex::new(watcher), roots })
    }

    /// Replaces the set of watched repositories.
    pub fn set(&self, repos: &[PathBuf]) -> Result<()> {
        let mut wanted: HashMap<PathBuf, PathBuf> = HashMap::new();
        for repo in repos.iter().filter(|r| r.is_dir()) {
            wanted.insert(repo.clone(), repo.clone());
            // The Git folder of a worktree or submodule lives elsewhere.
            let dirs = runner::read(repo, &["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"])?.text();
            for dir in dirs.lines().map(PathBuf::from).filter(|d| !d.starts_with(repo) && d.is_dir()) {
                wanted.entry(dir).or_insert_with(|| repo.clone());
            }
        }
        let mut watcher = self.watcher.lock().unwrap();
        let mut roots = self.roots.lock().unwrap();
        for (path, _) in roots.iter().filter(|(p, _)| !wanted.contains_key(p)) {
            let _ = watcher.unwatch(path);
        }
        for path in wanted.keys().filter(|p| !roots.iter().any(|(r, _)| r == *p)) {
            watcher.watch(path, RecursiveMode::Recursive).map_err(|e| AppError::new("watch", e.to_string()))?;
        }
        *roots = wanted.into_iter().collect();
        Ok(())
    }
}

fn collect(rx: Receiver<Event>, roots: Roots, notify_changes: impl Fn(Vec<String>)) {
    while let Ok(first) = rx.recv() {
        let started = Instant::now();
        let mut changed = HashSet::new();
        let mut next = Some(first);
        loop {
            if let Some(event) = next.take() {
                let roots = roots.lock().unwrap();
                changed.extend(event.paths.iter().filter_map(|p| owner(p, &roots)));
            }
            if started.elapsed() > MAX_WAIT {
                break;
            }
            match rx.recv_timeout(QUIET) {
                Ok(event) => next = Some(event),
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
        if !changed.is_empty() {
            notify_changes(changed.into_iter().map(|p| p.to_string_lossy().into_owned()).collect());
        }
    }
}

/// Repository a changed file belongs to, or `None` when it is just noise.
fn owner(path: &Path, roots: &[(PathBuf, PathBuf)]) -> Option<PathBuf> {
    let (root, repo) = roots.iter().filter(|(r, _)| path.starts_with(r)).max_by_key(|(r, _)| r.as_os_str().len())?;
    let relative = path.strip_prefix(root).ok()?;
    let mut parts = relative.components().map(|c| c.as_os_str().to_string_lossy());
    let noise = path.extension().is_some_and(|e| e == "lock") && path.components().any(|c| c.as_os_str() == ".git")
        || parts.clone().any(|p| p == "node_modules")
        || parts.any(|p| p == "objects") && path.components().any(|c| c.as_os_str() == ".git");
    (!noise).then(|| repo.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::testing::Sandbox;

    #[test]
    fn noise_is_ignored_and_the_closest_repository_wins() {
        let roots: Vec<_> = ["/w", "/w/api"].iter().map(|p| (PathBuf::from(p), PathBuf::from(p))).collect();
        let owner = |p: &str| owner(Path::new(p), &roots).map(|p| p.to_string_lossy().into_owned());
        assert_eq!(owner("/w/api/main.go").as_deref(), Some("/w/api"));
        assert_eq!(owner("/w/.git/HEAD").as_deref(), Some("/w"));
        assert_eq!(owner("/w/src/objects/a.ts").as_deref(), Some("/w"));
        for noise in ["/w/.git/index.lock", "/w/.git/objects/ab/cd", "/w/node_modules/x/a.js", "/other/a"] {
            assert_eq!(owner(noise), None, "{noise}");
        }
    }

    #[test]
    fn reports_edits() {
        let s = Sandbox::with_remote();
        let (tx, rx) = channel();
        let watcher = RepoWatcher::new(move |repos| tx.send(repos).unwrap()).unwrap();
        watcher.set(std::slice::from_ref(&s.repo)).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        s.write("a.txt", "changed");
        let repos = rx.recv_timeout(Duration::from_secs(10)).unwrap();
        assert_eq!(repos, [s.repo.to_string_lossy()]);
    }
}

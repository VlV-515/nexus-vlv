//! Runs the system Git, so hooks, SSH, credentials and user configuration
//! behave exactly as in a terminal.

use crate::error::{AppError, Result};
use crate::shell_env;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

const READ_TIMEOUT: Duration = Duration::from_secs(60);
const WRITE_TIMEOUT: Duration = Duration::from_secs(600);

pub struct Output {
    pub ok: bool,
    pub stdout: Vec<u8>,
    pub stderr: String,
}

impl Output {
    pub fn text(&self) -> String {
        String::from_utf8_lossy(&self.stdout).into_owned()
    }
}

/// Read-only command; never takes `index.lock`.
pub fn read(repo: &Path, args: &[&str]) -> Result<Output> {
    exec(repo, args, None, true, READ_TIMEOUT)
}

/// Read-only command that takes its input from `stdin`.
pub fn read_with(repo: &Path, args: &[&str], stdin: &[u8]) -> Result<Output> {
    exec(repo, args, Some(stdin), true, READ_TIMEOUT)
}

/// Read-only command that must succeed.
pub fn read_ok(repo: &Path, args: &[&str]) -> Result<Output> {
    check(read(repo, args)?)
}

/// Command that changes the repository. One at a time per repository.
pub fn write(repo: &Path, args: &[&str], stdin: Option<&[u8]>) -> Result<Output> {
    let lock = repo_lock(repo);
    let _guard = lock.lock().unwrap_or_else(|e| e.into_inner());
    check(exec(repo, args, stdin, false, WRITE_TIMEOUT)?)
}

/// Runs the GitHub CLI in a repository. It never asks anything, looks for
/// updates or sends telemetry.
pub fn github(gh: &Path, repo: &Path, args: &[&str]) -> Result<Output> {
    let lock = repo_lock(repo);
    let _guard = lock.lock().unwrap_or_else(|e| e.into_inner());
    let mut command = Command::new(gh);
    command.args(args).current_dir(repo);
    set_environment(&mut command);
    command.env("GH_PROMPT_DISABLED", "1").env("GH_NO_UPDATE_NOTIFIER", "1").env("GH_TELEMETRY", "false").env("NO_COLOR", "1");
    finish(&mut command, None, READ_TIMEOUT).map_err(|e| match e.code {
        "start" if !repo.is_dir() => AppError::new("missing_folder", e.detail),
        "start" => AppError::new("gh_missing", e.detail),
        _ => e,
    })
}

fn check(output: Output) -> Result<Output> {
    if output.ok {
        return Ok(output);
    }
    let detail = if output.stderr.trim().is_empty() { output.text() } else { output.stderr.clone() };
    Err(AppError::new("git", detail.trim()))
}

fn repo_lock(repo: &Path) -> Arc<Mutex<()>> {
    static LOCKS: OnceLock<Mutex<HashMap<PathBuf, Arc<Mutex<()>>>>> = OnceLock::new();
    LOCKS.get_or_init(Default::default).lock().unwrap().entry(repo.to_path_buf()).or_default().clone()
}

/// The user's environment, always about the repository of the current folder.
fn set_environment(command: &mut Command) {
    command.envs(shell_env::login_env());
    for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX", "GIT_COMMON_DIR"] {
        command.env_remove(name);
    }
    command.env("GIT_TERMINAL_PROMPT", "0");
}

fn exec(repo: &Path, args: &[&str], stdin: Option<&[u8]>, read_only: bool, timeout: Duration) -> Result<Output> {
    let mut command = Command::new("git");
    command.args(["-c", "core.quotepath=false", "-c", "color.ui=false"]).args(args).current_dir(repo);
    set_environment(&mut command);
    command
        // Paths are file names, never patterns: `[id].ts` must stay literal.
        .env("GIT_LITERAL_PATHSPECS", "1")
        .env("GIT_EDITOR", "true")
        .env("GIT_MERGE_AUTOEDIT", "no")
        .env("GIT_PAGER", "cat");
    if read_only {
        command.env("GIT_OPTIONAL_LOCKS", "0");
    }
    finish(&mut command, stdin, timeout).map_err(|e| match e.code {
        "start" if !repo.is_dir() => AppError::new("missing_folder", e.detail),
        "start" => AppError::new("git_missing", e.detail),
        "timeout" => AppError::new("timeout", args.first().copied().unwrap_or_default()),
        _ => e,
    })
}

/// Runs a command until it ends or its time is over, and collects what it prints.
pub fn finish(command: &mut Command, stdin: Option<&[u8]>, timeout: Duration) -> Result<Output> {
    command.stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() }).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|e| AppError::new("start", e.to_string()))?;

    let mut out = child.stdout.take().unwrap();
    let mut err = child.stderr.take().unwrap();
    let input = child.stdin.take().zip(stdin.map(<[u8]>::to_vec));
    std::thread::spawn(move || {
        if let Some((mut pipe, bytes)) = input {
            let _ = pipe.write_all(&bytes);
        }
    });
    // Collected through channels: a background process started by a hook can
    // keep the pipes open after Git has finished.
    let (out_tx, out_rx) = std::sync::mpsc::channel();
    let (err_tx, err_rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = out.read_to_end(&mut bytes);
        let _ = out_tx.send(bytes);
    });
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = err.read_to_end(&mut bytes);
        let _ = err_tx.send(bytes);
    });

    let started = Instant::now();
    let mut pause = Duration::from_millis(1);
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if started.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            return Err(AppError::new("timeout", "timeout"));
        }
        std::thread::sleep(pause);
        pause = (pause * 2).min(Duration::from_millis(20));
    };
    let stdout = out_rx.recv_timeout(Duration::from_secs(10)).map_err(|_| AppError::new("timeout", "output"))?;
    let stderr = err_rx.recv_timeout(Duration::from_secs(2)).unwrap_or_default();
    Ok(Output { ok: status.success(), stdout, stderr: String::from_utf8_lossy(&stderr).into_owned() })
}

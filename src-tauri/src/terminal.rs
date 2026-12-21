//! Interactive shells, one per tab and repository.

use crate::error::{AppError, Result};
use crate::shell_env;
use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

/// Output sent but not drawn yet. Reading stops above this limit, so a
/// command that prints without end cannot fill the memory.
const MAX_PENDING: usize = 1024 * 1024;

#[derive(Default)]
struct Flow {
    state: Mutex<(usize, bool)>,
    changed: Condvar,
}

impl Flow {
    fn sent(&self, bytes: usize) {
        let mut state = self.state.lock().unwrap();
        state.0 += bytes;
        while state.0 > MAX_PENDING && !state.1 {
            state = self.changed.wait(state).unwrap();
        }
    }

    fn drawn(&self, bytes: usize) {
        let mut state = self.state.lock().unwrap();
        state.0 = state.0.saturating_sub(bytes);
        self.changed.notify_all();
    }

    fn close(&self) {
        self.state.lock().unwrap().1 = true;
        self.changed.notify_all();
    }
}

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    shell: i32,
    flow: Arc<Flow>,
}

impl Session {
    /// Process group of the command in the foreground, if it is not the shell.
    fn foreground(&self) -> Option<i32> {
        self.master.process_group_leader().filter(|group| *group > 0 && *group != self.shell)
    }
}

#[derive(Default, Clone)]
pub struct Terminals(Arc<Mutex<HashMap<String, Session>>>);

fn failed(error: impl std::fmt::Display) -> AppError {
    AppError::new("terminal", error.to_string())
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { cols: cols.max(2), rows: rows.max(1), pixel_width: 0, pixel_height: 0 }
}

impl Terminals {
    pub fn open(
        &self,
        id: &str,
        cwd: &Path,
        (cols, rows): (u16, u16),
        output: impl Fn(Vec<u8>) + Send + 'static,
        exited: impl FnOnce() + Send + 'static,
    ) -> Result<()> {
        if !cwd.is_dir() {
            return Err(AppError::new("missing_folder", cwd.to_string_lossy()));
        }
        let mut sessions = self.0.lock().unwrap();
        if sessions.contains_key(id) {
            return Err(AppError::new("terminal", "already open"));
        }
        let pair = native_pty_system().openpty(size(cols, rows)).map_err(failed)?;
        let mut command = CommandBuilder::new(if cfg!(test) { "/bin/sh".into() } else { shell_env::shell() });
        command.arg("-l");
        command.cwd(cwd);
        command.env("TERM", "xterm-256color");
        command.env("COLORTERM", "truecolor");
        command.env("TERM_PROGRAM", "nexus-vlv");
        if std::env::var_os("LANG").is_none() {
            command.env("LANG", "en_US.UTF-8");
        }
        let mut child = pair.slave.spawn_command(command).map_err(failed)?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(failed)?;
        let writer = Arc::new(Mutex::new(pair.master.take_writer().map_err(failed)?));
        let flow = Arc::new(Flow::default());
        let shell = child.process_id().unwrap_or(0) as i32;
        sessions.insert(id.into(), Session { master: pair.master, writer, shell, flow: flow.clone() });
        drop(sessions);

        let (sessions, id) = (self.0.clone(), id.to_string());
        std::thread::spawn(move || {
            let mut buffer = vec![0; 32 * 1024];
            while let Ok(count) = reader.read(&mut buffer) {
                if count == 0 {
                    break;
                }
                output(buffer[..count].to_vec());
                flow.sent(count);
            }
            let _ = child.wait();
            // The same id may already belong to a newer shell.
            let mut sessions = sessions.lock().unwrap();
            if sessions.get(&id).is_some_and(|s| s.shell == shell) {
                sessions.remove(&id);
                drop(sessions);
                exited();
            }
        });
        Ok(())
    }

    pub fn write(&self, id: &str, data: &str) -> Result<()> {
        // Written outside the map lock: a busy program can block the pipe.
        let writer = self.0.lock().unwrap().get(id).map(|s| s.writer.clone());
        if let Some(writer) = writer {
            writer.lock().unwrap().write_all(data.as_bytes())?;
        }
        Ok(())
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<()> {
        match self.0.lock().unwrap().get(id) {
            Some(session) => session.master.resize(size(cols, rows)).map_err(failed),
            None => Ok(()),
        }
    }

    pub fn drawn(&self, id: &str, bytes: usize) {
        if let Some(session) = self.0.lock().unwrap().get(id) {
            session.flow.drawn(bytes);
        }
    }

    /// Terminals running something other than an idle shell.
    pub fn busy(&self) -> Vec<String> {
        self.0.lock().unwrap().iter().filter(|(_, s)| s.foreground().is_some()).map(|(id, _)| id.clone()).collect()
    }

    /// Ends the shells and everything started from them.
    pub fn close(&self, ids: &[String]) {
        let closing: Vec<Session> = {
            let mut sessions = self.0.lock().unwrap();
            ids.iter().filter_map(|id| sessions.remove(id)).collect()
        };
        let groups: Vec<i32> =
            closing.iter().flat_map(|s| s.foreground().into_iter().chain([s.shell])).filter(|g| *g > 1).collect();
        signal(&groups, libc::SIGHUP);
        signal(&groups, libc::SIGTERM);
        for session in &closing {
            session.flow.close();
        }
        // Closing the terminal also hangs up the foreground group.
        drop(closing);
        let started = Instant::now();
        while started.elapsed() < Duration::from_millis(1500) && groups.iter().any(|g| alive(*g)) {
            std::thread::sleep(Duration::from_millis(30));
        }
        signal(&groups, libc::SIGKILL);
    }

    pub fn close_all(&self) {
        let ids: Vec<String> = self.0.lock().unwrap().keys().cloned().collect();
        self.close(&ids);
    }
}

fn signal(groups: &[i32], signal: i32) {
    for group in groups {
        // SAFETY: plain system call; groups are greater than 1.
        unsafe { libc::killpg(*group, signal) };
    }
}

fn alive(group: i32) -> bool {
    // SAFETY: signal 0 only checks that the group exists.
    unsafe { libc::killpg(group, 0) == 0 }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;

    fn wait_for(what: impl Fn() -> bool) {
        let started = Instant::now();
        while !what() {
            assert!(started.elapsed() < Duration::from_secs(15), "timed out");
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    #[test]
    fn runs_in_the_folder_reports_busy_and_ends_the_process_group() {
        let dir = tempfile::tempdir().unwrap();
        let dir = dir.path().canonicalize().unwrap();
        let terminals = Terminals::default();
        let text = Arc::new(Mutex::new(String::new()));
        let copy = text.clone();
        terminals.open("t", &dir, (80, 24), move |b| copy.lock().unwrap().push_str(&String::from_utf8_lossy(&b)), || {}).unwrap();
        terminals.write("t", "pwd > where; sh -c 'echo $$ > pid; sleep 300'\n").unwrap();
        wait_for(|| std::fs::read_to_string(dir.join("pid")).is_ok_and(|p| p.ends_with('\n')));
        assert_eq!(std::fs::read_to_string(dir.join("where")).unwrap().trim(), dir.to_string_lossy());
        assert_eq!(terminals.busy(), ["t"]);
        let pid: i32 = std::fs::read_to_string(dir.join("pid")).unwrap().trim().parse().unwrap();
        terminals.close_all();
        // SAFETY: signal 0 only checks that the process exists.
        wait_for(|| unsafe { libc::kill(pid, 0) } != 0);
        assert!(terminals.busy().is_empty());
        assert!(!text.lock().unwrap().is_empty());
    }

    #[test]
    fn exit_is_reported() {
        let dir = tempfile::tempdir().unwrap();
        let terminals = Terminals::default();
        let (tx, rx) = channel();
        terminals.open("t", dir.path(), (80, 24), |_| {}, move || tx.send(()).unwrap()).unwrap();
        terminals.write("t", "exit\n").unwrap();
        rx.recv_timeout(Duration::from_secs(15)).unwrap();
        assert!(terminals.open("t", Path::new("/missing"), (80, 24), |_| {}, || {}).is_err());
    }
}

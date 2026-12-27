//! Apps opened from Finder get a minimal environment. Git hooks and
//! credential helpers need the PATH the user has in a terminal, so it is read
//! once from the login shell.

use std::collections::HashMap;
use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

const MARK: &str = "__NEXUS_ENV__";

pub fn shell() -> String {
    std::env::var("SHELL").ok().filter(|s| s.starts_with('/')).unwrap_or_else(|| "/bin/zsh".into())
}

pub fn login_env() -> &'static HashMap<String, String> {
    static ENV: OnceLock<HashMap<String, String>> = OnceLock::new();
    ENV.get_or_init(|| {
        let mut env = read_login_env().unwrap_or_default();
        env.retain(|k, _| {
            matches!(
                k.as_str(),
                "PATH"
                    | "SSH_AUTH_SOCK"
                    | "LANG"
                    | "LC_ALL"
                    | "GNUPGHOME"
                    | "NVM_DIR"
                    | "GIT_SSH"
                    | "GIT_SSH_COMMAND"
                    | "GH_CONFIG_DIR"
            )
        });
        let path = env.entry("PATH".into()).or_insert_with(|| std::env::var("PATH").unwrap_or_default());
        for dir in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"] {
            if !path.split(':').any(|p| p == dir) {
                path.push(':');
                path.push_str(dir);
            }
        }
        if std::env::var_os("LANG").is_none() {
            env.entry("LANG".into()).or_insert_with(|| "en_US.UTF-8".into());
        }
        env
    })
}

fn read_login_env() -> Option<HashMap<String, String>> {
    let mut child = Command::new(shell())
        .args(["-ilc", &format!("printf {MARK}; /usr/bin/env -0; printf {MARK}")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = stdout.read_to_end(&mut bytes);
        let _ = tx.send(bytes);
    });
    let started = Instant::now();
    let bytes = rx.recv_timeout(Duration::from_secs(6)).ok();
    if bytes.is_none() || started.elapsed() > Duration::from_secs(6) {
        let _ = child.kill();
    }
    let _ = child.wait();
    parse_env(&String::from_utf8_lossy(&bytes?))
}

fn parse_env(text: &str) -> Option<HashMap<String, String>> {
    let body = text.split(MARK).nth(1)?;
    Some(body.split('\0').filter_map(|line| line.split_once('=')).map(|(k, v)| (k.to_string(), v.to_string())).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_noise_printed_by_shell_startup() {
        let env = parse_env(&format!("Welcome!\n{MARK}PATH=/a:/b\0X=1=2\0{MARK}bye")).unwrap();
        assert_eq!(env["PATH"], "/a:/b");
        assert_eq!(env["X"], "1=2");
    }
}

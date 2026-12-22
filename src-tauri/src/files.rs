//! Browses and edits the files of a repository on disk.

use crate::error::{AppError, Result};
use crate::git::{diff, runner};
use crate::shell_env;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

const MAX_BYTES: u64 = 2 * 1024 * 1024;
const BOM: &str = "\u{feff}";
const FORMAT_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Serialize)]
pub struct Entry {
    pub name: String,
    pub folder: bool,
    pub ignored: bool,
}

#[derive(Debug, Default, Serialize)]
pub struct FileText {
    pub text: String,
    pub binary: bool,
    pub large: bool,
    /// Not UTF-8 or with old Mac line endings: saving it would change bytes nobody touched.
    pub locked: bool,
    /// Identifies the content on disk, to notice changes made by others.
    pub stamp: String,
    pub formatter: Option<&'static str>,
}

/// Real location of a path, refusing anything outside the repository or inside `.git`.
fn resolve(repo: &Path, path: &str) -> Result<PathBuf> {
    let file = diff::inside(repo, path)?;
    let real = file.canonicalize().map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => AppError::new("missing_file", path),
        _ => e.into(),
    })?;
    let root = repo.canonicalize()?;
    let private = |p: &Path| p.components().any(|c| c.as_os_str().eq_ignore_ascii_case(".git"));
    match real.strip_prefix(&root) {
        Ok(relative) if !private(relative) && !private(Path::new(path)) => Ok(real),
        _ => Err(AppError::new("outside", path)),
    }
}

/// Content of several folders. `""` is the repository itself; folders that are gone are left out.
pub fn list(repo: &Path, folders: &[String]) -> Result<BTreeMap<String, Vec<Entry>>> {
    let mut found = BTreeMap::new();
    for folder in folders {
        let real = if folder.is_empty() { Ok(repo.to_path_buf()) } else { resolve(repo, folder) };
        let Some(items) = real.ok().and_then(|p| fs::read_dir(p).ok()) else { continue };
        let entries: Vec<Entry> = items
            .flatten()
            .filter_map(|item| {
                let name = item.file_name().into_string().ok()?;
                // Follows links, so a linked folder can be opened too.
                let kind = fs::metadata(item.path()).ok()?;
                let shown = name != ".git" && (kind.is_dir() || kind.is_file());
                shown.then_some(Entry { name, folder: kind.is_dir(), ignored: false })
            })
            .collect();
        found.insert(folder.clone(), entries);
    }
    let full = |folder: &str, name: &str| if folder.is_empty() { name.to_string() } else { format!("{folder}/{name}") };
    let names = |folder: &str, entries: &[Entry]| entries.iter().map(|e| full(folder, &e.name)).collect::<Vec<_>>();
    let all: Vec<String> = found.iter().flat_map(|(folder, entries)| names(folder, entries)).collect();
    let ignored = match ignored(repo, &all)? {
        Some(ignored) => ignored,
        // Git refuses the whole list when one folder is a link or a submodule.
        None => {
            let mut some = HashSet::new();
            for (folder, entries) in &found {
                some.extend(ignored(repo, &names(folder, entries))?.unwrap_or_default());
            }
            some
        }
    };
    for (folder, entries) in &mut found {
        for entry in entries {
            entry.ignored = ignored.contains(&full(folder, &entry.name));
        }
    }
    Ok(found)
}

/// Which paths Git ignores, or `None` when it rejects the list.
fn ignored(repo: &Path, paths: &[String]) -> Result<Option<HashSet<String>>> {
    let input: Vec<u8> = paths.iter().flat_map(|p| p.bytes().chain([0])).collect();
    // It does not accept the literal paths that every other command here uses.
    let output = runner::read_with(repo, &["--no-literal-pathspecs", "check-ignore", "-z", "--stdin"], &input)?;
    // Finding nothing also counts as a failure, but says nothing.
    let rejected = !output.ok && !output.stderr.trim().is_empty();
    Ok((!rejected).then(|| output.text().split('\0').map(str::to_string).collect()))
}

/// Every file worth finding by name: tracked, new and loose ignored ones such as `.env`,
/// but not the content of ignored folders.
pub fn find(repo: &Path) -> Result<Vec<String>> {
    let known = runner::read_ok(repo, &["ls-files", "-z", "--cached", "--others", "--exclude-standard"])?.text();
    let ignored =
        runner::read_ok(repo, &["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"])?.text();
    let names: BTreeSet<&str> =
        known.split('\0').chain(ignored.split('\0')).filter(|p| !p.is_empty() && !p.ends_with('/')).collect();
    Ok(names.into_iter().filter(|p| repo.join(p).is_file()).map(str::to_string).collect())
}

fn stamp(bytes: &[u8]) -> String {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    format!("{:x}-{:x}", bytes.len(), hasher.finish())
}

fn editable(bytes: &[u8]) -> bool {
    let lonely = bytes.iter().enumerate().any(|(i, b)| *b == b'\r' && bytes.get(i + 1) != Some(&b'\n'));
    !lonely && std::str::from_utf8(bytes).is_ok()
}

pub fn read(repo: &Path, path: &str) -> Result<FileText> {
    let file = resolve(repo, path)?;
    let meta = fs::metadata(&file)?;
    if !meta.is_file() {
        return Err(AppError::new("missing_file", path));
    }
    if meta.len() > MAX_BYTES {
        return Ok(FileText { large: true, ..FileText::default() });
    }
    let bytes = fs::read(&file)?;
    let stamp = stamp(&bytes);
    if bytes.iter().take(8000).any(|b| *b == 0) {
        return Ok(FileText { binary: true, stamp, ..FileText::default() });
    }
    let locked = !editable(&bytes);
    let text = String::from_utf8_lossy(&bytes);
    let text = text.strip_prefix(BOM).unwrap_or(&text).to_string();
    let formatter = formatter(repo, path).map(|f| f.name());
    Ok(FileText { text, locked, stamp, formatter, ..FileText::default() })
}

/// Writes a file that already exists. With `expected`, only if nobody changed it since it was read.
/// Returns its new stamp.
pub fn save(repo: &Path, path: &str, text: &str, expected: Option<&str>) -> Result<String> {
    let file = resolve(repo, path)?;
    let old = fs::read(&file)?;
    if expected.is_some_and(|s| s != stamp(&old)) {
        return Err(AppError::new("file_changed", path));
    }
    let (true, Ok(before)) = (editable(&old), std::str::from_utf8(&old)) else { return Err(AppError::new("not_text", path)) };
    let (bom, before) = before.strip_prefix(BOM).map_or(("", before), |rest| (BOM, rest));
    let new = format!("{bom}{}", keep_line_endings(before, text));
    // Written in place: replacing the file would lose its links, attributes and bind mounts.
    if let Err(error) = fs::write(&file, &new) {
        let _ = fs::write(&file, &old);
        return Err(error.into());
    }
    Ok(stamp(new.as_bytes()))
}

/// The editor uses one line ending for the whole file. In files that mix them, the lines
/// before and after the edit get their own back, so that only the edit shows in Git.
fn keep_line_endings(old: &str, new: &str) -> String {
    let crlf = old.matches("\r\n").count();
    if crlf == 0 || crlf == old.matches('\n').count() {
        return new.to_string();
    }
    let bare = |line: &str| line.trim_end_matches(['\r', '\n']).to_string();
    let before: Vec<&str> = old.split_inclusive('\n').collect();
    let after: Vec<&str> = new.split_inclusive('\n').collect();
    let same = |(a, b): &(&&str, &&str)| bare(a) == bare(b) && a.ends_with('\n') == b.ends_with('\n');
    let head = before.iter().zip(&after).take_while(same).count();
    let most = before.len().min(after.len()) - head;
    let tail = before.iter().rev().zip(after.iter().rev()).take(most).take_while(same).count();
    [&before[..head], &after[head..after.len() - tail], &before[before.len() - tail..]].concat().concat()
}

enum Formatter {
    Gofmt(PathBuf),
    Prettier(PathBuf),
}

impl Formatter {
    fn name(&self) -> &'static str {
        match self {
            Self::Gofmt(_) => "gofmt",
            Self::Prettier(_) => "Prettier",
        }
    }
}

/// The formatter the project already uses. Prettier must be installed in the repository.
fn formatter(repo: &Path, path: &str) -> Option<Formatter> {
    match Path::new(path).extension()?.to_str()?.to_lowercase().as_str() {
        "go" => {
            let folders = shell_env::login_env().get("PATH")?;
            folders.split(':').map(|d| Path::new(d).join("gofmt")).find(|p| p.is_file()).map(Formatter::Gofmt)
        }
        "ts" | "tsx" | "mts" | "cts" | "js" | "jsx" | "mjs" | "cjs" | "json" | "jsonc" | "json5" | "css" | "scss" | "less"
        | "html" | "vue" | "md" | "mdx" | "yaml" | "yml" | "graphql" => {
            let folder = repo.join(path);
            let mut parents = folder.ancestors().skip(1).take_while(|p| p.starts_with(repo));
            parents.find_map(|p| Some(p.join("node_modules/.bin/prettier")).filter(|p| p.is_file())).map(Formatter::Prettier)
        }
        _ => None,
    }
}

/// Returns the text formatted, without touching the file. `range` is in UTF-16 units.
pub fn format(repo: &Path, path: &str, text: &str, range: Option<(usize, usize)>) -> Result<String> {
    let file = resolve(repo, path)?;
    let mut command = match formatter(repo, path) {
        Some(Formatter::Gofmt(program)) => Command::new(program),
        Some(Formatter::Prettier(program)) => {
            let mut command = Command::new(program);
            command.arg("--stdin-filepath").arg(&file);
            if let Some((start, end)) = range {
                command.arg(format!("--range-start={start}")).arg(format!("--range-end={end}"));
            }
            command
        }
        None => return Err(AppError::new("no_formatter", path)),
    };
    command.current_dir(file.parent().unwrap_or(repo)).envs(shell_env::login_env());
    let output =
        runner::finish(&mut command, Some(text.as_bytes()), FORMAT_TIMEOUT).map_err(|e| AppError::new("format", e.detail))?;
    if !output.ok {
        return Err(AppError::new("format", output.stderr.trim()));
    }
    String::from_utf8(output.stdout).map_err(|_| AppError::new("format", "UTF-8"))
}

/// Opens the file in VS Code, for anything beyond a quick edit.
pub fn open_in_code(repo: &Path, path: &str) -> Result<()> {
    let file = resolve(repo, path)?;
    let output = Command::new("/usr/bin/open").args(["-b", "com.microsoft.VSCode"]).arg(file).output()?;
    if output.status.success() {
        return Ok(());
    }
    Err(AppError::new("no_vscode", String::from_utf8_lossy(&output.stderr).trim()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::testing::{Sandbox, git};
    use std::os::unix::fs::{PermissionsExt, symlink};

    #[test]
    fn lists_folders_and_finds_files() {
        let s = Sandbox::with_remote();
        s.commit(".gitignore", "/build/\n.env\n", "ignore");
        for path in ["build/out.js", ".env", "src/ñandú.ts", "src/deep/[id].ts"] {
            s.write(path, "x");
        }
        let found = list(&s.repo, &["".into(), "src".into(), "build".into(), "gone".into(), "../".into()]).unwrap();
        symlink("src", s.repo.join("linked")).unwrap();
        let linked = list(&s.repo, &["".into(), "linked".into()]).unwrap();
        assert!(linked[""].iter().any(|e| e.name == "build" && e.ignored));
        assert_eq!(linked["linked"].len(), 2);
        let show = |folder: &str| {
            let mut names: Vec<_> = found[folder]
                .iter()
                .map(|e| format!("{}{}{}", e.name, if e.folder { "/" } else { "" }, if e.ignored { "!" } else { "" }))
                .collect();
            names.sort();
            names
        };
        assert_eq!(found.len(), 3);
        assert_eq!(show(""), [".env!", ".gitignore", "a.txt", "build/!", "src/"]);
        assert_eq!(show("build"), ["out.js!"]);
        assert_eq!(show("src").len(), 2);
        assert_eq!(find(&s.repo).unwrap(), [".env", ".gitignore", "a.txt", "src/deep/[id].ts", "src/ñandú.ts"]);
    }

    #[test]
    fn saves_only_what_nobody_else_changed() {
        let s = Sandbox::with_remote();
        fs::set_permissions(s.repo.join("a.txt"), fs::Permissions::from_mode(0o755)).unwrap();
        let first = read(&s.repo, "a.txt").unwrap().stamp;
        let second = save(&s.repo, "a.txt", "two\n", Some(&first)).unwrap();
        assert_eq!((s.read("a.txt").as_str(), second.clone()), ("two\n", read(&s.repo, "a.txt").unwrap().stamp));
        assert_eq!(fs::metadata(s.repo.join("a.txt")).unwrap().permissions().mode() & 0o777, 0o755);

        s.write("a.txt", "someone else\n");
        assert_eq!(save(&s.repo, "a.txt", "mine\n", Some(&second)).unwrap_err().code, "file_changed");
        assert_eq!(s.read("a.txt"), "someone else\n");
        save(&s.repo, "a.txt", "mine\n", None).unwrap();
        assert_eq!(s.read("a.txt"), "mine\n");
    }

    #[test]
    fn never_leaves_the_repository_or_enters_git() {
        let s = Sandbox::with_remote();
        fs::write(s.root.join("secret"), "secret").unwrap();
        symlink(s.root.join("secret"), s.repo.join("link")).unwrap();
        symlink(s.repo.join(".git"), s.repo.join("dot")).unwrap();
        for (path, code) in [
            ("link", "outside"),
            ("../secret", "invalid"),
            (".git/config", "outside"),
            (".GIT/config", "outside"),
            ("dot/config", "outside"),
            ("gone", "missing_file"),
        ] {
            assert_eq!(read(&s.repo, path).unwrap_err().code, code, "{path}");
            assert_eq!(save(&s.repo, path, "x", None).unwrap_err().code, code, "{path}");
        }
        assert_eq!(fs::read_to_string(s.root.join("secret")).unwrap(), "secret");
    }

    #[test]
    fn keeps_what_the_editor_cannot_show() {
        let s = Sandbox::with_remote();
        s.write("bom.txt", "\u{feff}one\r\ntwo\r\n");
        assert_eq!(read(&s.repo, "bom.txt").unwrap().text, "one\r\ntwo\r\n");
        save(&s.repo, "bom.txt", "one\r\n2\r\n", None).unwrap();
        assert_eq!(s.read("bom.txt"), "\u{feff}one\r\n2\r\n");

        fs::write(s.repo.join("latin.txt"), b"a\xf1o").unwrap();
        assert!(read(&s.repo, "latin.txt").unwrap().locked);
        assert_eq!(save(&s.repo, "latin.txt", "x", None).unwrap_err().code, "not_text");
        s.write("mac.txt", "one\rtwo\n");
        assert!(read(&s.repo, "mac.txt").unwrap().locked);
        fs::write(s.repo.join("image"), b"\x89\0\0").unwrap();
        assert!(read(&s.repo, "image").unwrap().binary);
    }

    #[test]
    fn mixed_line_endings_only_change_where_edited() {
        let old = "a\r\nb\nc\r\nd\n";
        assert_eq!(keep_line_endings(old, "a\nb\nX\nd\n"), "a\r\nb\nX\nd\n");
        assert_eq!(keep_line_endings(old, "a\nb\nc\nd\n"), old);
        assert_eq!(keep_line_endings(old, "a\nd\n"), "a\r\nd\n");
        assert_eq!(keep_line_endings(old, ""), "");
        assert_eq!(keep_line_endings(old, "a\nb\nc\nd\nd\n"), "a\r\nb\nc\r\nd\nd\n");
        assert_eq!(keep_line_endings("a\nb\n", "a\r\nb\n"), "a\r\nb\n");
    }

    #[test]
    fn formats_with_the_tool_of_the_repository() {
        let s = Sandbox::with_remote();
        s.write("web/app.ts", "x");
        assert_eq!(read(&s.repo, "web/app.ts").unwrap().formatter, None);
        assert_eq!(format(&s.repo, "web/app.ts", "x", None).unwrap_err().code, "no_formatter");

        s.write("node_modules/.bin/prettier", "#!/bin/sh\necho \"$@\" >&2\ngrep -q bad && exit 2\nprintf formatted\n");
        fs::set_permissions(s.repo.join("node_modules/.bin/prettier"), fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(read(&s.repo, "web/app.ts").unwrap().formatter, Some("Prettier"));
        assert_eq!(format(&s.repo, "web/app.ts", "x", None).unwrap(), "formatted");
        let failed = format(&s.repo, "web/app.ts", "bad", Some((1, 2))).unwrap_err();
        assert_eq!(failed.code, "format");
        assert!(failed.detail.contains("web/app.ts --range-start=1 --range-end=2"), "{}", failed.detail);
        assert_eq!(s.read("web/app.ts"), "x");
        assert!(git(&s.repo, &["status", "--short"]).contains("web/"));
    }
}

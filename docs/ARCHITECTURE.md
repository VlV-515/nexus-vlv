# Architecture

Nexus vlv is a Tauri 2 app. Rust does everything that touches the Mac: Git,
folders, terminals and saved data. A Svelte 5 interface runs in the system
WebView and calls Rust through commands.

```text
Svelte components ── lib/app.svelte.ts ── lib/api.ts
                                             │ commands      ▲ events
                                             ▼               │
                       commands.rs ── git/ files discovery store terminal watcher
```

## Rust: `src-tauri/src`

| File | Responsibility |
| --- | --- |
| `lib.rs` | Starts the app and registers commands |
| `commands.rs` | Thin commands: validate, call a module, return |
| `git/runner.rs` | Runs the system `git`, with time limits and one write at a time per repository |
| `git/{status,log,diff,branch,actions}.rs` | Read and change repositories |
| `git/conflict.rs` | Reads both versions of a file in conflict, and resolves it with one of them |
| `git/github.rs` | Creates a repository on GitHub with the user's GitHub CLI |
| `files.rs` | Lists, reads, saves and formats the files of a repository |
| `discovery.rs` | Finds repositories inside a project |
| `watcher.rs` | Reports changes on disk for the repositories on screen |
| `terminal.rs` | Shells in pseudo-terminals: output, size, running commands and shutdown |
| `shell_env.rs` | Reads the environment of the login shell once |
| `store.rs` | Saves the state |
| `login_item.rs` | Opens the app with the Mac, through `SMAppService`. macOS keeps the setting. |
| `update.rs` | Finds, downloads and installs signed new versions of the app |
| `menu.rs` | Native menu in both languages |

## Interface: `src`

| File | Responsibility |
| --- | --- |
| `lib/app.svelte.ts` | All shared state and every action |
| `lib/workspace.ts` | Pure rules: order, tabs and saved state. Tested. |
| `lib/batch.ts` | Pure rules for actions over several repositories. Tested. |
| `lib/conflicts.ts` | Pure rules to find and resolve conflict markers. Tested. |
| `lib/api.ts` | The only door to Rust |
| `lib/demo.ts` | Fictional data for the browser. Not part of a release. |
| `lib/i18n.svelte.ts` | Texts in English and Spanish |
| `lib/theme.ts`, `app.css` | Ayu colors of the interface and the terminal |
| `lib/{monaco,code-themes}.ts` | The editor, and the colors of the code |
| `lib/file-icons.ts` | Which icon each file has. Only those listed there are packaged. |
| `lib/terminals.svelte.ts` | Keeps terminals alive while their cards come and go |
| `components/` | What is on screen |

## Decisions

**The system Git instead of a library.** Hooks, SSH, credential helpers and
configuration work exactly as in the terminal. Arguments are passed as a list,
never as shell text, and Git is told not to prompt for credentials.

**The GitHub CLI to publish.** `gh` already keeps the user's session, so the app needs no
sign-in and sees no token. It only creates the repository and adds the remote; the push is
the same as any other, so if it fails the push button repeats it.

**Reading never locks.** Status runs with `GIT_OPTIONAL_LOCKS=0`, so watching a
repository does not get in the way of a command in the terminal. Actions on the
same repository wait for each other.

**Actions over several repositories say what they will do.** Each one gets a plan or a
reason to be left out, and Git still has the last word. A failure does not stop the rest,
and nothing is rolled back. Worktrees of one repository take turns, because they share
its branches.

**Discovery ignores `.gitignore`.** A workspace repository often ignores the
repositories nested in it, and those are the ones people want to see.

**Only what is on screen is watched.** Other repositories refresh when the window
gets focus.

**The login shell's environment.** An app opened from Finder does not get the
user's `PATH`. Without it, hooks and tools such as `nvm` would fail.

**Terminals belong to a tab and a repository**, or to no tab: those live in the
bottom panel and open in the home folder or in a repository. Output waits when the interface
falls behind, so a noisy command cannot fill the memory. Closing a terminal ends
its whole process group.

**Monaco loads on demand.** It is most of the interface's size, and it is only
needed when a diff or a file opens. Monaco's `features/suggest` does not include the
list of suggestions, so `lib/monaco.ts` imports its controller directly.

**The files view hides instead of closing.** It owns the text of the open files, so it
stays mounted: unsaved changes, cursor and undo survive. Quitting asks about them, and only
the paths are saved.

**Terminal blocks need no shell setup.** The line where Enter was pressed is marked in
xterm, so any shell works and nothing is added to its configuration.

**Editing stays small.** The tree reads a folder when it is opened and draws only the
rows on screen. A file is identified by its content: saving names the one it was
opened with, and Rust refuses if the disk has another. The file is written in place,
to keep its permissions and links, and paths are resolved first so that nothing
outside the repository, or inside `.git`, is touched. What cannot be saved back byte
by byte opens read only.

**The markers on disk are the conflict.** The merge editor reads what Git wrote in the file
instead of merging again, so it agrees with the user's Git settings and with what was already
resolved elsewhere. Both versions come from the index and are only shown: the place of
each conflict in them is found by its text and the lines around it.

**The app updates itself, but only with a signed version.** It reads `latest.json` from the
last GitHub release. The signature is the author's, independent of Apple's, and covers the
package and its version number, so neither a changed file nor an old version passed off as
new is installed. The interface never calls the updater plugin: it uses three commands of
its own. Without a public key in `tauri.conf.json`, or outside a packaged app, it is off.

## Saved data

`~/Library/Application Support/dev.vlv.nexusvlv/state.json` holds projects, tabs,
card layout and settings, with a version number. It is written to a temporary file
and then renamed. A file that cannot be read is set aside with another name, never
overwritten. It holds no credentials, file contents or terminal output.

`NEXUS_DATA_DIR` points the app to another folder, for testing.

## Security

The interface can only call the commands registered in `lib.rs` and the permissions
in `src-tauri/capabilities/default.json`. Its Content Security Policy allows no
remote scripts or connections. Links open in the browser.

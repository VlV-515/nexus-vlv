# Nexus vlv

<p align="center">
  <img src="docs/images/app-icon.png" width="128" height="128" alt="Nexus vlv app icon">
</p>

<p align="center">
  <strong>Every repository your task touches, in one tab.</strong><br>
  A Git workspace for macOS that brings together repositories from different projects.
</p>

<p align="center">
  <a href="#get-nexus-vlv"><strong>Download</strong></a>
  ·
  <a href="https://github.com/VlV-515/nexus-vlv/releases">Releases</a>
  ·
  <a href="https://sourceforge.net/projects/nexus-vlv/">SourceForge</a>
  ·
  <a href="https://github.com/VlV-515/nexus-vlv">View source</a>
  ·
  <a href="docs/usage.md">Usage guide</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-13%2B-000000?logo=apple&logoColor=white" alt="macOS 13 or later">
  <img src="https://img.shields.io/badge/Rust-Tauri%202-DEA584?logo=rust&logoColor=white" alt="Built with Rust and Tauri 2">
  <img src="https://img.shields.io/badge/Telemetry-None-2D7FF9" alt="No telemetry">
  <img src="https://img.shields.io/badge/Price-Free-2DA44E" alt="Free to use">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-8A2BE2" alt="MIT License"></a>
</p>

![Nexus vlv with three repositories of one task, one of them with a running terminal](docs/images/workspace.png)

One feature rarely lives in one repository. The login service, the Docker stack and the web client each have their own branch, their own changes and their own terminal. Editors show every repository in the workspace at once, and cannot mix two workspaces.

Nexus vlv gives each task a tab. Check the repositories the task needs, from any project, and work on just those.

## Why Nexus vlv?

- **A tab per task.** Name it after the ticket. Your tabs, their repositories and their layout come back when you reopen the app.
- **Mix projects freely.** Put a back-end service next to a front-end that lives in another folder.
- **All at once.** Switch or create a branch in every repository of the tab, or fetch, pull and push them together. Before a branch changes or anything is pushed, you see what each repository would do.
- **Know what is what.** Each project has its own color, and worktrees say which repository they come from.
- **It finds everything.** Nested repositories are listed even when their parent ignores them.
- **Git at a glance.** Staged files, changes, commits waiting to be pushed and commits already on the remote, for every repository side by side. Files can be a list or a tree.
- **Real diffs.** Side by side, with syntax colors, for a file or a whole commit.
- **Conflicts, side by side.** The incoming and the current version next to each other, with the result below. Accept one, the other or both, or write your own.
- **Quick edits.** Open the files of any repository, change that one word and save. Go is formatted with `gofmt` and the web with the repository's own Prettier, only when you ask.
- **A terminal in each card.** Start the API, the database and the client in one place, and leave them running while you change tabs. Need one outside any repository? Press `⌘J`. `⌃⌘J` opens the one in the card you are using.
- **Small and private.** The app is about 7 MB. It uses the Git you already have, needs no account and sends no telemetry.
- **Updates itself, if you accept.** Signed versions only, and never without a click.

![Side-by-side diff of a Go file](docs/images/diff.png)

## At a glance

| Nexus vlv does | Nexus vlv leaves to other tools |
| --- | --- |
| Stage, unstage, commit, discard and resolve conflicts | Stash, and starting a merge or rebase |
| Fetch, pull, push, and publish a branch or a new GitHub repository | Pull requests and issue trackers |
| Search, switch and create branches, in one repository or in all | Branch deletion and history graphs |
| Show file and commit diffs | Language servers, debugging and refactoring |
| Browse files and make small edits | Creating, renaming and deleting files |
| Run a terminal per repository | Windows and Linux |

![Files of a repository, with one open in the editor](docs/images/files.png)

![Creating the same branch in three repositories, with what each one would do](docs/images/batch.png)

![Branch picker with local and remote branches](docs/images/branches.png)

## How much it uses

The same folder with three small repositories, open and idle:

| | Nexus vlv 1.0.0 | VS Code 1.151.1, no extensions |
| --- | --- | --- |
| Memory, with all its processes | about 100 MB | about 900 MB |
| CPU, share of one core | 0.2% | 1.1% |
| Size on disk | 7 MB | 939 MB |

In everyday use the gap depends on your extensions. In one real working session, VS Code with extensions and language servers used 5.6 GB and 6 to 10% of a core. Nexus vlv, at the same time and with four repositories on screen, used about 320 MB and less than 1%.

Nexus vlv starts lighter, at about 130 MB with those repositories. The first diff or file you open loads the editor, which stays in memory until you quit.

It is not a contest between equals: VS Code is a full editor and Nexus vlv only does Git, terminals and small edits. What you run inside a terminal adds to these numbers.

<sub>Measured in December 2026 on an Apple M2 with 8 GB and macOS 27.0.1, as the physical footprint that Activity Monitor shows, adding every helper process.</sub>

## Dark, light and your code theme

The app is dark or light, or follows the system. Your code can have its own colors: Ayu by default, or Dracula, Shades of Purple, Tokyo Night, Catppuccin, One Dark, Monokai, Night Owl, Nord, GitHub and Solarized. The interface starts in 🇺🇸 English and also speaks 🇲🇽 Español.

![The same workspace in light and Spanish](docs/images/light-spanish.png)

## Get Nexus vlv

### Download

For Macs with Apple silicon (M1 or later) and macOS 13 or later:

1. **[Download Nexus vlv 1.2.1](https://github.com/VlV-515/nexus-vlv/releases/download/v1.2.1/Nexus-vlv-1.2.1-macos-arm64-unsigned.zip)** and unzip it.
2. Move `Nexus vlv.app` to **Applications**.
3. Open it. The app is not notarized by Apple, so macOS blocks the first launch. Go to **System Settings > Privacy & Security**, scroll down and click **Open Anyway**. On macOS 13 and 14 you can also right-click the app and choose **Open**.

You also need Git, which comes with the Xcode Command Line Tools (`xcode-select --install`).

Every version, with its notes and checksum, is in [GitHub Releases](https://github.com/VlV-515/nexus-vlv/releases), with a mirror in [SourceForge](https://sourceforge.net/projects/nexus-vlv/). On an Intel Mac, build it yourself.

### Updates

On opening, and every 6 hours, the app asks GitHub for the last release. When there is a new one, a button appears at the top right. Nothing is downloaded or installed until you choose **Update and restart**, and only versions signed by the author are accepted. The request has nothing about you or your repositories, though GitHub sees your IP address, like any site. You can turn the automatic check off in **Settings > General**.

Versions before 1.2.0 do not have this: download the new one once.

### Build it yourself

You need macOS 13 or later, the Xcode Command Line Tools, [Node.js](https://nodejs.org) 22 or later and [Rust](https://rustup.rs) (current stable).

```sh
git clone https://github.com/VlV-515/nexus-vlv.git
cd nexus-vlv
npm install
```

Build the app and open it:

```sh
./scripts/package-app.sh && open "dist/Nexus vlv.app"
```

The first build takes a couple of minutes because it compiles every dependency. Later builds reuse that work.

### Run it while you develop

```sh
npm run tauri dev
```

The interface reloads when you save, and the app restarts when you change Rust code.

## First steps

1. Click **Add project**, the folder icon next to the search, and choose a folder. Every Git repository inside it appears in the sidebar.
2. Check the repositories your task needs.
3. Double-click the tab to name it.
4. Click a file to see its diff, a commit to unfold its files, or the branch to change it. The folder icon shows every file of the repository.
5. With several repositories checked, the buttons next to **Sort by** act on all of them.

The [usage guide](docs/usage.md) covers the rest, shortcuts included.

> **One folder, one branch.** A repository can be in several tabs, but it is still the same folder on disk. Changing its branch in one tab changes it in all of them.

## Privacy

Nexus vlv has no server. It only uses the network when Git does: when you fetch, pull or push, or when you turn on automatic fetch. Publishing on GitHub uses your own GitHub CLI. Projects, tabs and settings are saved on your Mac, without credentials or terminal output.

## Learn more

- [Usage guide](docs/usage.md)
- [Commands](docs/commands.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Release guide](docs/release.md)

Ideas and bug reports are welcome in [GitHub Issues](https://github.com/VlV-515/nexus-vlv/issues).

## License

Copyright (c) 2026 VlV. Free and open source under the [MIT License](LICENSE).

File icons come from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), under its own [MIT License](docs/licenses/material-icon-theme.txt).

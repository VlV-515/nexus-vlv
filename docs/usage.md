# Usage guide

## Projects

A project is a folder. **Add project** (`⌘O`, or the folder icon next to the search) looks for Git repositories in it and
up to five levels below, including repositories ignored by their parent. It skips
`node_modules`, `vendor`, `target`, `dist` and hidden folders.

The project menu (`…`) can scan the folder again, show linked worktrees, or
remove the project from the list. Removing it never deletes files.

Each project has its own color, in the sidebar and at the top of its cards. Cards also
say which project they belong to and the folder they are in. Choose another color at the
top of the project menu (`…`).

A worktree is named after the repository it comes from, such as
`shop-backend · brave-otter`, with the folder that holds it below: `.claude/worktrees`
means that Claude made it.

Drag a project by its name, or a repository inside its project, to change their
order. **Move up** and **Move down**, in their menus, do the same.

Drag the right edge of the sidebar to resize it; double-click it to reset it.
Hide or show it with `⌘B` or the button next to the tabs.

Next to each repository, `↓` counts commits to pull, `↑` commits to push and the
pencil files with changes. Git only knows about new commits on the remote after a
fetch.

Click `↓` to pull and `↑` to push. Point at a repository to see two more buttons: fetch,
and the folder icon, which shows its files. Right-click it to
act on it without opening its card: view its files, switch branch,
fetch, pull, push, open a terminal there, refresh, discard, show it in Finder,
copy its path, or add it to the tab.

## Open files

`⌘P` finds a file by name in the repositories of the tab; with nothing typed it lists the
open ones. Every file you open gets its own tab in the files view. `⇧⌘]` and `⇧⌘[` move
between them and `⌘W` closes one.

Closing the files view (`Esc`) only hides it: tabs, unsaved changes, cursor and unfolded
folders stay. Come back with `⇧⌘E` or the button next to **Terminal**. Which files were
open is remembered after quitting, not their text: quitting asks about unsaved files.

## Pins

A pinned tab, card or file cannot be closed or removed until it is unpinned. `⌘K ⌘↩` pins
the tab, or the file while the files view is open; `⌘K ↩` pins the current card. The pin
button and the menu of the card do the same. Pinned tabs and files go to the left. A tab
with pinned cards cannot be closed, and a project with them cannot be removed.

## Terminal blocks

Click a command or its output to select the whole block, then `⌘C`. A block starts where
you pressed Enter and ends before the next one, so with a prompt of two lines the first
line of the next prompt is included.

## Tabs

Each tab holds the repositories of one task. Double-click its name to rename it
and drag it to reorder it. The checkboxes in the sidebar always refer to the tab
that is open.

The same repository can be in several tabs, but it is one folder: its branch and
its changes are the same in all of them.

## Cards

- **Move:** drag the dotted handle, or use **Move earlier** and **Move later** in
  the card menu. Moving a card switches the order to Custom.
- **Remove:** `✕` takes the card out of the tab. Nothing is deleted.
- **Layout:** the icons at the top choose how cards use the window. Each tab
  remembers its own. Clicking an icon, even the current one, discards the sizes set
  by hand.
  - **Grid** puts two cards per row. An odd one at the end takes the whole width.
  - **One** or **three columns**, or fewer if they do not fit.
  - **Free** gives each card its own height, as tall as its content by default.

  All but Free fill the window and widen the last row to leave no hole. When cards
  would be too low to be useful, the grid scrolls.
- **Resize:** drag any edge or corner of a card, or use its menu. Double-click an
  edge to go back to equal sizes. In the layouts that fill the window the card
  next to it gives or takes the space, so the outer edges stay where they are. No
  card gets too low to be useful: past that point the whole panel scrolls.
- **Sort:** custom, name, project, branch, most changes or most recent commit.
  Each tab remembers its own.

## Changes

- `+` stages a file and `−` unstages it. The buttons in the section title act on
  every file.
- Write the message at the top of the card and press `⌘Enter` to commit what is
  staged.
- After a merge with conflicts, `merge --no-commit`, `merge --squash`, `cherry-pick -n` or
  `revert -n` in the terminal, the message Git prepared appears in the box. What you had
  already written there stays.
- The curved arrow discards changes, always after asking:
  - A tracked file goes back to its staged or last committed version. **This
    cannot be undone.**
  - A new file goes to the Trash.

The tree icon in the section title lists the files by folder, and the buttons of a
folder act on everything inside it. Commits have their own tree icon, so each can be
shown in its own way.

The letters are Git's: `M` modified, `A` added, `D` deleted, `R` renamed,
`U` untracked, `!` in conflict.

## Commits and remotes

**Not pushed** lists the commits that exist only on your Mac; **On the remote**
lists the rest. The numbers next to the name count commits to pull (`↓`) and to
push (`↑`).

The three buttons fetch, pull and push. A branch that is not on the remote yet
shows **Publish** instead of push. Pull uses your own Git configuration.

A repository without a remote shows **Publish on GitHub**. Choose the name, which starts
as the folder's, and whether it is private or public. The app creates the repository, adds
it as `origin` and pushes the current branch with its commits. To create it in an
organization, write `organization/name`. It uses the
[GitHub CLI](https://cli.github.com): install it with `brew install gh` and sign in once
with `gh auth login`.

Click a commit to unfold its files, with the lines added and removed in each one.
Click a file to open its diff.

Point at a commit to see its buttons:

- **Undo commit**, only in the last one. The branch goes back one commit, its
  changes become staged and its message returns to the box. Your files do not
  change. If the commit is already on the remote, or is a merge, the app asks
  first.
- **Copy SHA** and **Copy message**.

If Git rejects something, the app shows Git's message as it is.

## Branches

Click the branch to search, switch or create one, from the current branch or from
another. Choosing a remote branch creates the local one that follows it. If your
changes would be overwritten, Git refuses and nothing is lost.

## Several repositories at once

With two or more repositories in the tab, the buttons next to the order act on all of
them. Each one is an independent action: if Git refuses in one, the rest go on, its
message is shown, and nothing is undone.

- **Branch:** switch all to a branch, or create it in all. Before running you see what
  each repository would do, and can uncheck any. Those without that branch, or that
  already have the new one, are left out. A new branch starts at the current branch of
  each repository, or at another you choose. Fetch first to see new remote branches.
- **Fetch** and **pull** run right away.
- **Push** shows first how many commits go up and where.

There is no commit or discard for several repositories.

## Diffs

Click a file to compare it, with the old version on the left. Files of a commit
also show its message and the rest of its files. The arrows jump between changes and `Esc`
closes the window. Binary files and files over 2 MB are not shown.

**Open in files** opens the file on disk in the file tree, at the same place, and the
comparison is updated when you save. The icon next to each file in the list does the
same. From a commit it also opens the file as it is now, not as it was then.

## Conflicts

When a merge, pull, cherry-pick, revert or rebase stops, its files are listed in
**Conflicts**. Click one to resolve it:

- Above are both versions, only to read: **incoming** on the left, what is being brought,
  and **current** on the right, what the branch had. In a rebase, current is the branch you
  are moving onto, and incoming is your commit.
- Below is the **result**, which is the file on disk. Accept the incoming version, the
  current one or both in each conflict, or edit the text by hand. `⌘Z` undoes it.
- **Accept all**, above each version, does it in every conflict left. Changes that Git
  already combined stay.
- **Mark as resolved** saves the result, stages it and opens the next file in conflict. If
  there are markers left, it asks first.

If one version deleted the file, or it is not text, choose a whole version. What was on
disk goes to the Trash.

Commit once no conflicts are left; the message Git prepared is already in the box. A rebase,
or a cherry-pick of several commits, goes on from the terminal with `--continue`. To give up,
use `--abort`.

## Files

The folder icon in a card shows the files of the repository as they are on your Mac.
Files ignored by Git are dimmed, and changed ones have their letter. Search by any
part of the name or folder; several words can go in any order.

Click a file to edit it. It is meant for small changes: there is find and replace,
several cursors, undo, and suggestions with words of the same file.

- **Save** with `⌘S`. Nothing is saved on its own. A dot next to the name means there
  are unsaved changes, and the app asks what to do with them before opening another
  file, closing the window or quitting.
- **If another program changes the file**, the app follows it when you have nothing
  unsaved. Otherwise it tells you, and asks before overwriting.
- **Format** (`⇧⌥F`) uses `gofmt` for Go, and for the web the Prettier installed in the
  repository with its settings. In JavaScript, TypeScript, JSON and GraphQL it can
  format just the selection. It only runs when you ask, the result is not on disk
  until you save it, and `⌘Z` undoes it.
- **Read only:** text that is not UTF-8.
- **Not opened:** links that lead outside the repository, binary files and files over
  2 MB.

For anything bigger, the arrow icon opens the file in VS Code.

## Terminals

Each repository has its own terminal in each tab. It opens your login shell in
the repository folder.

- Hiding the terminal, collapsing the card or changing tabs leaves commands
  running.
- A hidden terminal leaves a bar at the bottom of the card. Click it to go back.
- Drag the top edge of the terminal to resize it; double-click it to reset it.
- `⌃⌘J` shows or hides the terminal of the card used last, which has a brighter border.
- The trash button ends the terminal.
- Closing a tab or the app ends its terminals. If something is running, the app
  asks first.
- Terminals do not survive closing the app.

The **Terminal** button at the top right (`⌘J`) opens a panel with terminals that
belong to no card and are the same in every tab. `+` adds one in your home folder;
**Open a terminal here**, in the sidebar, adds one in that repository. Drag the top edge of the panel to resize it.
Hiding the panel leaves its tabs at the bottom of the window.

## Settings

- **General:** language, and opening the app when the Mac starts (off by default).
  macOS keeps that second one, and may ask you to allow it in **System Settings >
  General > Login Items**. After replacing the app with a new build you may have to
  turn it on again.
- **Look for updates**, also in **General** (on by default): on opening the app and every 6
  hours it asks GitHub for the last release. See [Updates](#updates).
- **Theme:** color of the app, text size and color of the code. The last one changes
  the editor and the comparisons; Ayu, the default, follows the color of the app.
- **Git:** automatic fetch (off by default, and only for the repositories in the open
  tab).

## Updates

When there is a new version, a button appears at the top right. It shows what is new, and
nothing is downloaded or installed until you choose **Update and restart**. Before
restarting, the app asks about unsaved files and running terminals. If you close that window
during the download, the button waits for you.

The app menu has **Check for updates**, which works even if the automatic one is off. Only
updates signed by the author are installed.

The update from 1.2.0 changes the signature of the app, so macOS may ask one last time for
access to your folders, and you may have to turn on again opening the app with the Mac.
Later updates have the same signature. If the app cannot replace itself, move it to
`/Applications` or download the new version by hand.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| Add project | `⌘O` |
| New tab | `⌘T` |
| Close the tab, or the files or the conflict if they are open | `⌘W` |
| Next or previous tab | `⇧⌘]` / `⇧⌘[` |
| Refresh | `⌘R` |
| Show or hide the sidebar | `⌘B` |
| Shared terminals | `⌘J` |
| Terminal of the card used last | `⌃⌘J` |
| Commit | `⌘Enter` in the message |
| Save the open file or the result of a conflict, or format the file | `⌘S` / `⇧⌥F` |
| Settings | `⌘,` |

## Problems

- **"Git is not installed":** run `xcode-select --install`.
- **A remote asks for a password:** the app never asks for credentials. Sign in
  once from a terminal so that your credential helper or SSH agent has them.
- **macOS blocks the app:** open **System Settings > Privacy & Security** and
  choose **Open Anyway**. Builds are not notarized.

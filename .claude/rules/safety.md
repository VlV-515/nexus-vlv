# Safety of the user's repositories

The app works on real code. Losing it is the worst bug it can have.

- Discarding always asks first, says how many files and whether it can be undone.
  New files go to the Trash; they are never deleted.
- Resolving a conflict with a whole version asks first and sends what is on disk to the
  Trash. The merge editor also asks before marking a file that still has markers.
- Undoing a commit only moves the branch: files and index stay as they are.
- Never add `--force`, `reset --hard`, `clean` or `checkout -f`.
- Run Git only through `git/runner.rs`: arguments as a list, paths after `--`,
  never shell text. Reads keep `GIT_OPTIONAL_LOCKS=0`.
- Saving a file goes through `files.rs`: it refuses if the disk changed since the file
  was opened, and never leaves the repository or enters `.git`. Unsaved changes are
  never dropped without asking. Nothing is formatted or saved on its own.
- Show Git's own message when it fails. Do not retry with stronger options.
- Never ask for, store or log credentials, file contents or terminal output.
- No telemetry and no network use apart from Git, the user's GitHub CLI when they
  publish a repository, and looking for new versions in the app's GitHub releases. That
  one can be turned off, sends nothing about the user, and never installs without a click.
- An update is installed only with a valid signature for the version it announces. Never
  weaken that, and never put the private key in the repository or in a log.
- Test over temporary repositories with a local remote and `NEXUS_DATA_DIR`, never
  over the user's repositories.

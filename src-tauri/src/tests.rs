use crate::discovery::{RepoKind, discover};
use crate::git::conflict::{self, Version};
use crate::git::diff::{self, Source};
use crate::git::log::{self, Scope};
use crate::git::status::{Kind, status};
use crate::git::testing::{Sandbox, git, init};
use crate::git::{actions, branch};
use std::fs;

fn paths(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| s.to_string()).collect()
}

fn subjects(s: &Sandbox, scope: Scope) -> Vec<String> {
    log::page(&s.repo, scope, 0, 50).unwrap().commits.into_iter().map(|c| c.subject).collect()
}

#[test]
fn discovery_finds_ignored_repos_and_hides_worktrees() {
    let s = Sandbox::empty();
    s.commit(".gitignore", "/repos/\n/1/\n", "ignore");
    for dir in ["repos/api", "repos/Zeta", "node_modules/lib", "1/2/3/4/5", "1/2/3/4/5/6"] {
        init(&s.repo.join(dir));
    }
    git(&s.repo, &["worktree", "add", "-q", ".claude/worktrees/task"]);
    let names = |all| discover(&s.repo, all).into_iter().map(|r| r.name).collect::<Vec<_>>();
    assert_eq!(names(false), ["mi repo ñ", "5", "api", "Zeta"]);
    let all = discover(&s.repo, true);
    let task = all.iter().find(|r| r.name == "task").unwrap();
    assert_eq!(task.kind, RepoKind::Worktree);
    assert_eq!(task.main.as_ref().map(|m| fs::canonicalize(m).unwrap()), Some(fs::canonicalize(&s.repo).unwrap()));
    assert!(all.iter().all(|r| r.main.is_none() || r.kind == RepoKind::Worktree));
    assert_eq!(discover(&s.repo.join(".claude/worktrees/task"), false).len(), 1);
    // Nested repositories are not reported as changes of the parent.
    assert!(status(&s.repo).unwrap().changes.is_empty());
}

#[test]
fn repository_without_commits() {
    let s = Sandbox::empty();
    s.write("[i].ts", "x");
    s.write("i.ts", "x");
    let st = status(&s.repo).unwrap();
    assert_eq!((st.branch.as_deref(), st.head, st.ahead), (Some("main"), None, 0));
    assert!(log::page(&s.repo, Scope::Pushed, 0, 10).unwrap().commits.is_empty());
    actions::stage(&s.repo, &paths(&["[i].ts"])).unwrap();
    let st = status(&s.repo).unwrap();
    assert_eq!((st.staged.len(), st.staged[0].path.as_str()), (1, "[i].ts"));
    assert_eq!(st.changes[0].path, "i.ts");
    actions::unstage(&s.repo, &paths(&["[i].ts"])).unwrap();
    assert!(status(&s.repo).unwrap().staged.is_empty());
}

#[test]
fn stage_commit_and_push() {
    let s = Sandbox::with_remote();
    s.write("dir con espacio/año.txt", "hola");
    s.write("a.txt", "two\n");
    actions::stage(&s.repo, &paths(&["dir con espacio/año.txt", "a.txt"])).unwrap();
    assert_eq!(status(&s.repo).unwrap().staged.len(), 2);
    assert_eq!(actions::commit(&s.repo, "  ").unwrap_err().code, "empty_message");
    actions::commit(&s.repo, "título\n\n# cuerpo").unwrap();
    let st = status(&s.repo).unwrap();
    assert_eq!((st.ahead, st.behind, st.staged.len()), (1, 0, 0));
    assert_eq!(subjects(&s, Scope::Unpushed), ["título"]);
    assert_eq!(subjects(&s, Scope::Pushed), ["first"]);
    let id = log::page(&s.repo, Scope::Unpushed, 0, 1).unwrap().commits.remove(0).id;
    let detail = log::detail(&s.repo, &id).unwrap();
    assert_eq!(detail.message, "título\n\n# cuerpo");
    assert_eq!(detail.files.len(), 2);
    actions::push(&s.repo).unwrap();
    assert_eq!(status(&s.repo).unwrap().ahead, 0);
    assert!(subjects(&s, Scope::Unpushed).is_empty());
    assert_eq!(subjects(&s, Scope::Pushed), ["título", "first"]);
}

#[test]
fn new_branch_is_published_and_never_tracks_its_origin() {
    let s = Sandbox::with_remote();
    branch::create(&s.repo, "TASK-1", Some("origin/main")).unwrap();
    s.commit("b.txt", "b", "work");
    let st = status(&s.repo).unwrap();
    assert_eq!((st.upstream, st.ahead), (None, 1));
    assert_eq!(subjects(&s, Scope::Unpushed), ["work"]);
    assert_eq!(subjects(&s, Scope::Pushed), ["first"]);
    actions::push(&s.repo).unwrap();
    assert_eq!(status(&s.repo).unwrap().upstream.as_deref(), Some("origin/TASK-1"));
    for bad in ["-x", "a b", "", "a..b"] {
        assert_eq!(branch::create(&s.repo, bad, None).unwrap_err().code, "branch_name", "{bad}");
    }
    // The upstream branch disappears: the branch counts as not published.
    git(&s.repo, &["update-ref", "-d", "refs/remotes/origin/TASK-1"]);
    assert_eq!(status(&s.repo).unwrap().upstream, None);
}

#[test]
fn switches_to_local_and_remote_branches() {
    let s = Sandbox::with_remote();
    let other = s.second_clone();
    git(&other, &["switch", "-q", "-c", "feature/x"]);
    git(&other, &["push", "-q", "-u", "origin", "feature/x"]);
    actions::fetch(&s.repo).unwrap();
    let list = branch::list(&s.repo).unwrap();
    assert!(list.iter().any(|b| b.name == "origin/feature/x" && b.remote));
    assert!(list.iter().any(|b| b.name == "main" && b.current));
    branch::switch(&s.repo, "origin/feature/x", true).unwrap();
    let st = status(&s.repo).unwrap();
    assert_eq!((st.branch.as_deref(), st.upstream.as_deref()), (Some("feature/x"), Some("origin/feature/x")));
    branch::switch(&s.repo, "main", false).unwrap();
    branch::switch(&s.repo, "origin/feature/x", true).unwrap();
    assert_eq!(branch::switch(&s.repo, "--orphan", false).unwrap_err().code, "invalid");
}

#[test]
fn pull_and_rejected_push() {
    let s = Sandbox::with_remote();
    let other = s.second_clone();
    fs::write(other.join("new.txt"), "n").unwrap();
    git(&other, &["add", "-A"]);
    git(&other, &["commit", "-q", "-m", "remote work"]);
    git(&other, &["push", "-q"]);
    s.commit("mine.txt", "m", "local work");
    let error = actions::push(&s.repo).unwrap_err();
    assert_eq!(error.code, "git");
    assert!(error.detail.contains("rejected"), "{}", error.detail);
    actions::fetch(&s.repo).unwrap();
    let st = status(&s.repo).unwrap();
    assert_eq!((st.ahead, st.behind), (1, 1));
    actions::pull(&s.repo).unwrap();
    assert!(s.repo.join("new.txt").exists());
    actions::push(&s.repo).unwrap();
}

#[test]
fn conflict_is_listed_and_resolved_by_staging() {
    let s = Sandbox::with_remote();
    git(&s.repo, &["switch", "-q", "-c", "side"]);
    s.commit("a.txt", "side\n", "side");
    git(&s.repo, &["switch", "-q", "main"]);
    s.commit("a.txt", "main\n", "main");
    let merge = std::process::Command::new("git").args(["merge", "-q", "side"]).current_dir(&s.repo).output().unwrap();
    assert!(!merge.status.success());
    let st = status(&s.repo).unwrap();
    assert_eq!((st.conflicts.len(), st.changes.len(), st.operation), (1, 0, Some("merge")));
    let c = conflict::load(&s.repo, "a.txt").unwrap();
    assert_eq!((c.current.text.as_str(), c.incoming.text.as_str(), c.link, c.submodule), ("main\n", "side\n", false, false));
    assert!(s.read("a.txt").contains("<<<<<<<"));
    s.write("a.txt", "both\n");
    actions::stage(&s.repo, &paths(&["a.txt"])).unwrap();
    assert!(status(&s.repo).unwrap().conflicts.is_empty());
    assert_eq!(conflict::load(&s.repo, "a.txt").unwrap_err().code, "no_conflict");
    assert_eq!(conflict::take(&s.repo, "a.txt", Version::Incoming).unwrap_err().code, "no_conflict");
    assert_eq!(s.read("a.txt"), "both\n");
}

/// One file changed in both branches and another that the incoming one deleted.
/// Both are gone from disk, so that the test does not use the real Trash.
#[test]
fn takes_a_whole_version_of_a_conflict() {
    let s = Sandbox::with_remote();
    s.commit("[id].bin", "\0base", "base");
    git(&s.repo, &["switch", "-q", "-c", "side"]);
    s.commit("[id].bin", "\0side", "side");
    git(&s.repo, &["rm", "-q", "a.txt"]);
    git(&s.repo, &["commit", "-q", "-m", "delete"]);
    git(&s.repo, &["switch", "-q", "main"]);
    s.commit("[id].bin", "\0main", "main");
    s.commit("a.txt", "edited\n", "edit");
    std::process::Command::new("git").args(["merge", "-q", "side"]).current_dir(&s.repo).output().unwrap();
    assert_eq!(status(&s.repo).unwrap().conflicts.len(), 2);
    let c = conflict::load(&s.repo, "a.txt").unwrap();
    assert!(c.current.exists && !c.incoming.exists);
    assert!(conflict::load(&s.repo, "[id].bin").unwrap().incoming.binary);

    fs::remove_file(s.repo.join("[id].bin")).unwrap();
    fs::remove_file(s.repo.join("a.txt")).unwrap();
    conflict::take(&s.repo, "a.txt", Version::Current).unwrap();
    assert_eq!(s.read("a.txt"), "edited\n");
    assert_eq!(status(&s.repo).unwrap().conflicts.len(), 1);
    conflict::take(&s.repo, "[id].bin", Version::Incoming).unwrap();
    assert_eq!(s.read("[id].bin"), "\0side");
    assert!(status(&s.repo).unwrap().conflicts.is_empty());

    git(&s.repo, &["merge", "--abort"]);
    std::process::Command::new("git").args(["merge", "-q", "side"]).current_dir(&s.repo).output().unwrap();
    fs::remove_file(s.repo.join("a.txt")).unwrap();
    conflict::take(&s.repo, "a.txt", Version::Incoming).unwrap();
    assert!(!s.repo.join("a.txt").exists());
    assert_eq!(status(&s.repo).unwrap().staged[0].kind, Kind::Deleted);
}

#[test]
fn keeps_the_message_git_prepared() {
    let s = Sandbox::with_remote();
    let run = |args: &[&str]| std::process::Command::new("git").args(args).current_dir(&s.repo).output().unwrap();
    let message = || status(&s.repo).unwrap().message;
    git(&s.repo, &["switch", "-q", "-c", "side"]);
    s.commit("b.txt", "b\n", "feat: add b\n\n#12 is part of the message");
    git(&s.repo, &["switch", "-q", "main"]);
    assert_eq!(message(), None);

    git(&s.repo, &["cherry-pick", "-n", "side"]);
    let expected = "feat: add b\n\n#12 is part of the message";
    assert_eq!(message().as_deref(), Some(expected));
    actions::commit(&s.repo, expected).unwrap();
    assert_eq!(message(), None);

    git(&s.repo, &["revert", "-n", "HEAD"]);
    let st = status(&s.repo).unwrap();
    assert!(st.message.unwrap().starts_with("Revert \"feat: add b\""));
    git(&s.repo, &["revert", "--abort"]);
    assert_eq!(message(), None);

    s.commit("a.txt", "main\n", "main");
    git(&s.repo, &["switch", "-q", "side"]);
    s.commit("a.txt", "side\n", "side");
    git(&s.repo, &["switch", "-q", "main"]);
    for cleanup in ["default", "scissors"] {
        git(&s.repo, &["config", "commit.cleanup", cleanup]);
        assert!(!run(&["merge", "side"]).status.success());
        assert_eq!(message().as_deref(), Some("Merge branch 'side'"), "{cleanup}");
        git(&s.repo, &["merge", "--abort"]);
    }
    git(&s.repo, &["config", "--unset", "commit.cleanup"]);

    // Resolved as it was on this side: nothing is staged, and the merge is still committed.
    assert!(!run(&["merge", "side"]).status.success());
    s.write("a.txt", "main\n");
    actions::stage(&s.repo, &paths(&["a.txt"])).unwrap();
    let st = status(&s.repo).unwrap();
    assert_eq!((st.staged.len(), st.operation), (0, Some("merge")));
    actions::commit(&s.repo, &st.message.unwrap()).unwrap();
    assert_eq!(git(&s.repo, &["log", "-1", "--format=%s %P"]).split(' ').count(), 5);
    assert_eq!(status(&s.repo).unwrap().operation, None);

    git(&s.repo, &["switch", "-q", "-c", "squash", "main~2"]);
    git(&s.repo, &["merge", "-q", "--squash", "main"]);
    assert!(message().unwrap().starts_with("Squashed commit"));
}

#[test]
fn rename_and_diff_sources() {
    let s = Sandbox::with_remote();
    let first = git(&s.repo, &["rev-parse", "HEAD"]);
    git(&s.repo, &["mv", "a.txt", "b.txt"]);
    let st = status(&s.repo).unwrap();
    assert_eq!((st.staged[0].kind, st.staged[0].from.as_deref()), (Kind::Renamed, Some("a.txt")));
    s.write("b.txt", "one\ntwo\n");
    let staged = diff::load(&s.repo, &Source::Staged, "b.txt", Some("a.txt")).unwrap();
    assert_eq!((staged.old.text.as_str(), staged.new.text.as_str()), ("one\n", "one\n"));
    let work = diff::load(&s.repo, &Source::Worktree, "b.txt", None).unwrap();
    assert_eq!((work.old.text.as_str(), work.new.text.as_str()), ("one\n", "one\ntwo\n"));

    fs::write(s.repo.join("bin"), [1, 0, 2]).unwrap();
    s.write("big.txt", &"x".repeat(3_000_000));
    let bin = diff::load(&s.repo, &Source::Worktree, "bin", None).unwrap();
    assert!(!bin.old.exists && bin.new.binary);
    assert!(diff::load(&s.repo, &Source::Worktree, "big.txt", None).unwrap().new.large);
    assert_eq!(diff::load(&s.repo, &Source::Worktree, "../x", None).unwrap_err().code, "invalid");
    fs::remove_file(s.repo.join("b.txt")).unwrap();
    assert!(!diff::load(&s.repo, &Source::Worktree, "b.txt", None).unwrap().new.exists);

    // The first commit has no parent.
    let detail = log::detail(&s.repo, &first).unwrap();
    assert_eq!((detail.parent, detail.files[0].change.kind), (None, Kind::Added));
    let d = diff::load(&s.repo, &Source::Commit { id: first, parent: None }, "a.txt", None).unwrap();
    assert!(!d.old.exists && d.new.text == "one\n");
}

#[test]
fn undo_commit_keeps_the_work_staged() {
    let s = Sandbox::with_remote();
    let first = status(&s.repo).unwrap().head.unwrap();
    s.commit("b.txt", "b", "second");
    s.write("a.txt", "still editing\n");
    let second = status(&s.repo).unwrap().head.unwrap();
    // Only the last commit, and only the one the user saw.
    assert_eq!(actions::undo_commit(&s.repo, &first).unwrap_err().code, "head_moved");
    actions::undo_commit(&s.repo, &second).unwrap();
    let st = status(&s.repo).unwrap();
    assert_eq!((st.head.as_deref(), st.branch.as_deref()), (Some(first.as_str()), Some("main")));
    assert_eq!((st.staged[0].path.as_str(), st.changes[0].path.as_str()), ("b.txt", "a.txt"));
    assert_eq!(s.read("a.txt"), "still editing\n");
    // The first commit leaves the branch without history, not without files.
    actions::undo_commit(&s.repo, &first).unwrap();
    let st = status(&s.repo).unwrap();
    assert_eq!((st.head, st.branch.as_deref(), st.staged.len()), (None, Some("main"), 2));
}

#[test]
fn undo_commit_refuses_when_it_could_lose_history() {
    let s = Sandbox::with_remote();
    s.commit("a.txt", "two\n", "second");
    git(&s.repo, &["push", "-q"]);
    let url = format!("file://{}", s.root.join("remote.git").display());
    git(&s.root, &["clone", "-q", "--depth", "1", &url, "shallow"]);
    let shallow = s.root.join("shallow");
    let head = status(&shallow).unwrap().head.unwrap();
    assert_eq!(actions::undo_commit(&shallow, &head).unwrap_err().code, "git");
    assert_eq!(status(&shallow).unwrap().head, Some(head));

    branch::create(&s.repo, "side", Some("HEAD~1")).unwrap();
    s.commit("a.txt", "three\n", "side");
    let head = status(&s.repo).unwrap().head.unwrap();
    std::process::Command::new("git").args(["merge", "-q", "main"]).current_dir(&s.repo).output().unwrap();
    assert_eq!(actions::undo_commit(&s.repo, &head).unwrap_err().code, "in_progress");
}

#[test]
fn commit_files_count_their_lines() {
    let s = Sandbox::with_remote();
    s.commit("viejo año.txt", "línea uno\nlínea dos\nlínea tres\nlínea cuatro\nfin\n", "base");
    fs::rename(s.repo.join("viejo año.txt"), s.repo.join("nuevo\taño.txt")).unwrap();
    s.write("nuevo\taño.txt", "línea uno\nlínea dos\nlínea tres\nlínea cuatro\nseis\nsiete\n");
    fs::write(s.repo.join("bin"), [1, 0, 2]).unwrap();
    fs::remove_file(s.repo.join("a.txt")).unwrap();
    actions::stage(&s.repo, &paths(&["viejo año.txt", "nuevo\taño.txt", "bin", "a.txt"])).unwrap();
    actions::commit(&s.repo, "mix").unwrap();
    let id = log::page(&s.repo, Scope::Unpushed, 0, 1).unwrap().commits.remove(0).id;
    let files = log::detail(&s.repo, &id).unwrap().files;
    let found: Vec<_> = files.iter().map(|f| (f.change.path.as_str(), f.change.kind, f.added, f.removed)).collect();
    assert_eq!(
        found,
        [
            ("a.txt", Kind::Deleted, Some(0), Some(1)),
            ("bin", Kind::Added, None, None),
            ("nuevo\taño.txt", Kind::Renamed, Some(2), Some(1)),
        ]
    );
}

#[test]
fn discard_restores_to_the_index_and_only_what_was_asked() {
    let s = Sandbox::with_remote();
    s.commit("keep.txt", "k\n", "keep");
    s.write("a.txt", "staged\n");
    actions::stage(&s.repo, &paths(&["a.txt"])).unwrap();
    s.write("a.txt", "junk\n");
    s.write("keep.txt", "edited\n");
    actions::discard(&s.repo, &paths(&["a.txt"])).unwrap();
    assert_eq!(s.read("a.txt"), "staged\n");
    assert_eq!(s.read("keep.txt"), "edited\n");
    assert_eq!(status(&s.repo).unwrap().staged.len(), 1);
    fs::remove_file(s.repo.join("keep.txt")).unwrap();
    actions::discard(&s.repo, &paths(&["keep.txt"])).unwrap();
    assert_eq!(s.read("keep.txt"), "k\n");
}

/// Puts a small file in the real Trash, so it only runs on request:
/// `cargo test -- --ignored`
#[test]
#[ignore]
fn discard_moves_new_files_to_the_trash() {
    let s = Sandbox::with_remote();
    s.write("nexus-trash-test.txt", "new");
    actions::discard(&s.repo, &paths(&["nexus-trash-test.txt"])).unwrap();
    assert!(!s.repo.join("nexus-trash-test.txt").exists());
}

#[test]
fn detached_head_cannot_push_and_log_pages() {
    let s = Sandbox::with_remote();
    for n in 0..5 {
        s.commit("a.txt", &n.to_string(), &format!("c{n}"));
    }
    let page = log::page(&s.repo, Scope::Unpushed, 2, 2).unwrap();
    assert!(page.has_more);
    assert_eq!(page.commits.iter().map(|c| c.subject.as_str()).collect::<Vec<_>>(), ["c2", "c1"]);
    git(&s.repo, &["switch", "-q", "--detach", "HEAD~1"]);
    let st = status(&s.repo).unwrap();
    assert_eq!((st.branch, st.ahead), (None, 4));
    assert_eq!(actions::push(&s.repo).unwrap_err().code, "detached");
}

# RepoBench

A local-first Git desktop client inspired by Git Tower — built from scratch with Electron, React,
and your system `git`.

It does **not** reimplement Git. Every action shells out to the real `git` binary and parses its
plumbing output, so it works with any repo you already have, including your existing SSH keys,
credential helpers, and `gitconfig`.

## Features

- **Tower-inspired layout** — full-width toolbar, repository sidebar (Workspace / Branches / Tags /
  Remotes), commit composer at the top of the Working Copy, and a dedicated diff pane
- **Repositories home** — add a repository by choosing its actual root folder, clone a remote, then
  open it from a flat repository list with a details pane
- **Working Copy** — one changed-files list with stage checkboxes, status badges, and per-file
  stage/unstage/discard. Shift-click selects a range, ⌘-click toggles individual files, and ⌘A
  selects all files. Right-click a selection (or a single file) to stage/unstage, untrack, discard
  local changes, move to Trash, or stash the selected items.
- **Diffs** — staged/unstaged toggle, hunk stats, line numbers, add/delete highlighting, syntax
  highlighting, renames and binary files handled
- **Hunk staging** — Stage Chunk / Unstage Chunk / Discard Chunk directly from the diff
- **Commit & amend** — subject + description, author identity, amend with automatic message prefill,
  and an optional Sign Off trailer
- **History** — multi-lane commit graph across local branches, remotes, and tags, so fetched commits
  appear immediately with their remote refs; month grouping, avatars, ref badges, full commit
  metadata, collapsible changed files, and commit search
- **Auto-refresh** — external file edits appear in the Working Copy within a couple of seconds
- **History actions** — Shift-click and ⌘-click to select multiple commits; right-click for copy,
  reset HEAD, squash (multi-select only), revert, amend/edit the message, and undo
- **Squash** — collapse any contiguous commit range, including ranges in the middle of history
- **Reset HEAD** — soft, mixed, or hard reset from the commit context menu
- **Edit messages** — amend the HEAD message or rewrite an earlier commit message, with separate
  subject and body fields
- **Revert & undo** — revert one or several commits with an option to commit automatically or leave
  the changes staged, or undo the last commit and keep its changes staged
- **Branches** — the sidebar branch list is selectable; choosing a branch opens its own commit
  history and commit diffs. `Shift`-click or `⌘`-click local branches to select several, then
  right-click to pin/unpin or delete them together (checked-out branches are never deleted).
  Right-click a branch (or use its ••• button) for pin/unpin, check out,
  pull/push/force-push-with-lease, rename, merge/delete, create branch/tag/pull request, copy name,
  and worktree actions. Double-click a branch to check it out, or to switch to the worktree where
  it is already checked out. The same context menu opens from the toolbar branch picker; Check Out
  is only unavailable for the branch that is current in this worktree, and checking out a branch
  owned by another worktree switches the app to that worktree's working copy. If a branch is checked
  out in multiple worktrees (possible with `git worktree add --force`), each worktree gets its own
  switch and new-tab action. Pinned branches appear in a separate section above the branch list.
  Branches checked out in another worktree are marked `WT` instead of `HEAD`, so only the current
  worktree's branch shows `HEAD`.
  Create asks for name, parent, and checkout; merge offers squash, merge-commit, and commit options;
  delete offers tracked-remote and force options.
- **Worktree tabs** — the window tab strip keeps one tab per open repository or linked worktree. The
  sidebar lists every worktree under Remotes; click one to open it in a tab (or focus its existing
  tab). Checking out a worktree branch switches the current tab to that worktree; closing the last
  tab returns to Repositories. Back/Forward are tracked per tab.
- **Tags & remotes** — create/delete tags and add/edit/remove remotes from the sidebar. Each remote
  expands to its fetched branches; right-click a remote branch to pull, track, create a new branch
  or pull request from it, or rename/delete it on the remote.
- **Stashes** — save with a name and optional untracked files; apply with restore-staging-area and
  delete-after-apply options; delete stashes from the list
- **Sync** — fetch, pull, push, and pull-then-push sync. Fetch updates remote-tracking branches and
  incoming commits show up in History with their remote refs. If a normal push is rejected because
  the remote has newer commits, RepoBench offers a force-push-with-lease instead.
- **Keyboard shortcuts** — view switching, staging, discard, fetch/pull/push, and commit search
- **Light / dark appearance** — follows macOS
- **Window state** — opens at a sensible size and remembers size and position

## Requirements

- Node.js 20+ (developed on Node 22)
- Git on your `PATH`
- macOS, Windows, or Linux (developed and tested on macOS)

## Run it

```bash
npm install
npm run dev      # Vite dev server + Electron with hot reload
```

Or build the renderer once and run Electron against the build:

```bash
npm start
```

Type-check the renderer:

```bash
npm run typecheck
```

> The first `electron` launch may download the Electron binary.

## Install as a macOS app

```bash
npm run install:app
```

This builds the renderer, packages `RepoBench.app`, ad-hoc signs it, and copies it to
`/Applications/RepoBench.app`. After that you can launch it from Applications, Launchpad, or
Spotlight like any other app.

The bundle is unsigned and not notarized — it's a local build, so don't hand it to other people
as-is. Re-run `npm run install:app` after code changes to refresh the installed copy.

To only build the bundle without copying it:

```bash
npm run dist
# output: release/mac-arm64/RepoBench.app
```

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘1` / `⌘2` / `⌘3` | Working Copy / History / Stashes |
| `⌘A` | Select all changed files in the Working Copy |
| `Space` | Stage or unstage the selected file(s) |
| `⌘⇧E` | Stage all changes |
| `⌘⇧⌥E` | Unstage all changes |
| `⌘⇧⌫` | Discard the selected file(s) |
| `⌘⇧F` / `⌘⇧P` / `⌘⇧U` | Fetch / Pull / Push |
| `⌘F` | Focus commit search (History and branch views) |
| `⌘↵` | Commit from the composer |
| `Shift-click` / `⌘-click` | Select a range / toggle commits in History, or local branches in the sidebar |

## How it works

```
┌─────────────────────────────┐
│ Renderer (React + Vite)     │  UI, diff parsing/rendering, highlighting
│  window.api.invoke(...)     │
└──────────────┬──────────────┘
               │ contextBridge (preload.js)
┌──────────────▼──────────────┐
│ Main process (Node)         │  IPC allowlist + repo validation
│  electron/git.js            │  execFile('git', [...]) → parse
│  electron/store.js          │  repository roots in userData
└──────────────┬──────────────┘
               │
        system `git` binary
```

- `electron/main.js` — window, menu, IPC channel allowlist; every `repo:*` call is validated as a
  real git repository before running.
- `electron/git.js` — all Git operations. Status uses `git status --porcelain=v2 --branch -z`, which
  gives branch, upstream, ahead/behind, and per-file index/worktree state in one pass. History
  actions use scripted interactive rebases for middle-range squashes and message edits.
- `electron/preload.js` — exposes only `invoke(channel, ...args)` via `contextBridge`.
- `electron/store.js` — repository roots and window state in `repobench.json`.
- `src/diff.ts` — tolerant unified-diff parser (file metadata, hunks, line numbers, renames, binary)
  and single-hunk patch extraction for staging.
- `src/highlight.ts` — highlight.js line highlighting with extension-based language detection.
- `src/components/` — toolbar, repository sidebar, working copy, history, stashes, branch menu,
  diffs, modals, and shared primitives.

Repository paths are stored in Electron's `userData` directory (`repobench.json`). Nothing is sent
over the network by the app; network operations are only the `git` commands you explicitly trigger.

## Deliberate scope

Not included yet:

- File history and blame views
- A full interactive-rebase editor (drag reorder / drop / reword)
- Global undo (`⌘Z`) beyond reverting the last commit
- Hosting-service accounts and Pull Requests (GitHub/GitLab/Bitbucket)
- Git LFS, GPG-signing UI, SSH key management
- Submodules, git-flow, custom themes
- Packaged installers / auto-update beyond the local `.app`

## Test hook

Set `REPOBENCH_USER_DATA` to point the app at a scratch profile (useful for automated runs):

```bash
REPOBENCH_USER_DATA=/tmp/repobench-profile ./node_modules/.bin/electron .
```

# uhd-kanban: a Markdown Kanban board for Claude Code

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](plugins/uhd-kanban/LICENSE)
[![Plugin version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fhwanyong%2Fskill-kanban%2Fmain%2Fplugins%2Fuhd-kanban%2F.claude-plugin%2Fplugin.json&query=%24.version&label=plugin&color=blue)](plugins/uhd-kanban/.claude-plugin/plugin.json)
[![Claude Code 2.1.312+](https://img.shields.io/badge/Claude%20Code-2.1.312%2B-D97757)](https://github.com/anthropics/claude-code)
[![Node.js 21+](https://img.shields.io/badge/node-%3E%3D21-339933?logo=node.js&logoColor=white)](https://nodejs.org)

English | [한국어](README.ko.md)

**uhd-kanban** is a Claude Code plugin that keeps a per-project Kanban board as plain Markdown files in `kanban/`. The main Claude Code session splits a request into cards, starts one background session (`claude --bg`) per card, and reviews each result. A side pane in Claude Code shows the cards of each milestone by column and whether each card session is running.

Nothing is installed besides the plugin: no Docker, no server, no database, no npm packages. The board is Markdown and JSON files in a fixed format that `uk check` verifies, and the commands use only Node.js built-in modules.

<img src="docs/images/board-monitor-hero.en.png" width="640" alt="The uhd-kanban board monitor pane in Claude Code over five days on a board that starts with 82 fictional cards. Below a header line and a legend are 4 chart rows (the finished, created and activity sparklines and in-progress last activity), then the rows k1 Checkout 12/25 ~11d, k2 Search 5/14 ~32d, k3 Monthly reports 0/6 0 finished in 7d and no milestone 20/37 ~30d, each with a bar. In the first frame the finished row reads today 2, 7d 47, the created row reads today 4, 7d 41, net -6, and the in-progress last activity row starts with k430 3d. A line under the pane names each step. Day 1, uk new: 3 cards appear at the end of the k3 bar, which reads 0/9, and created reads today 7. uk run: the 3 cards move to the in-progress place of the k3 bar as green animated cells and the k3 head symbol changes from a hollow circle to a green shade character. 2 sessions stop: 2 cells change to the red restart and resume symbols. uk recover: the 2 cells pass through the yellow pending symbol back to green, and the last bar of the activity row grows. The 3 sessions end as gray check marks, uk move takes the cards through in-review to done, k3 reads 3/9 ~14d and finished reads today 5. uk run k430: the none cell of the no milestone row turns green. Days 2 to 5 are fast-forwarded, one step per day: the sparklines move one cell left each day, k1 goes from 14/25 ~8d to 20/25 ~3d, and net reaches -26. Day 5: k2 reaches 14/14, then uk move k2 done removes the k2 row and the header reads 79 cards, 2 milestones. The image repeats.">

*A sample board with fictional cards. The pane was captured from a Claude Code session with test `board` output, so no card sessions ran. The capture copy was changed to reread the board every 0.3 seconds. Playback is 2x speed, and the session state animation keeps running at the same speed during the 1.2 seconds left for reading each step. The line under the pane names the step and is not part of the pane. The pane shows milestone titles, counts and session states; work card titles are not displayed. GIF version of the same scene: [`board-monitor-hero.en.gif`](docs/images/board-monitor-hero.en.gif).*

> [!NOTE]
> Command output, card session prompts and pane labels are available in English and Korean (see [Language](#language)). The skill documents (`SKILL.md`) are written in Korean and include English trigger phrases.

## Contents

- [Why uhd-kanban](#why-uhd-kanban)
- [What is in the plugin](#what-is-in-the-plugin)
- [Quick start](#quick-start)
- [Language](#language)
- [Board format](#board-format)
- [How the board is stored](#how-the-board-is-stored)
- [Delegating work to card sessions](#delegating-work-to-card-sessions)
- [Running cards on services other than Claude Code](#running-cards-on-services-other-than-claude-code)
- [Commands](#commands)
- [Board monitor pane](#board-monitor-pane)
- [Session flow pane](#session-flow-pane)
- [Requirements](#requirements)
- [Usage notes](#usage-notes)
- [FAQ](#faq)
- [Credits](#credits)
- [License](#license)

## Why uhd-kanban

| Feature | What it does |
|---|---|
| Plain files | One card is one `.md` file. The column is the directory name and the order is the number prefix of the file name, so `ls`, `git diff` and any editor show the board. No Docker, no server, no database, no account, no npm packages: the commands import only Node.js built-in modules (`node:fs`, `node:child_process` and others). |
| Other services | Cards tagged `service:agy`, `service:codex` or `service:claude-peer` run on a service other than Claude Code. An executor (peer-bridge's `pbridge` or `claude-peer`) starts them, and uk judges them from the session state the executor prints. A `service:@<route>` card starts with the first candidate listed in the profile table that `pbridge doctor` judges able to take work. |
| Delegation | The main session does not write code. Each card runs in its own `claude --bg` session that receives only the card body as its prompt, so the main session's context does not fill with implementation details. |
| Edit guard | A hook asks the user before the main session edits a project file with Edit, Write or NotebookEdit. The question appears in every permission mode, including `bypassPermissions`. |
| Dependencies and a parallel limit | `depends_on` keeps a card from starting before the cards it waits for are finished. `run.max_parallel` (default 3) caps the number of card sessions that run at once. |
| Recovery | `uk recover` resumes card sessions that stopped or were respawned by the daemon, and records the new session id on the card. |
| Board monitor | A pane draws one row per milestone with one cell per member card, animates the in-progress cells by session state, and plays a rearrangement when cards are created, deleted or moved. Rows collapse by click or keyboard. Below the legend it charts cards finished and created per day, activity comments per hour and the last activity of each in-progress card, and each milestone shows an estimated number of days. It rereads the board every 60 seconds by default. |
| Session flow | A second pane draws the cards of one milestone group as nodes and lines by `depends_on`, with card session states, node details and messages between sessions. In pane-grid it is placed in its own cell, apart from the board monitor. |

## What is in the plugin

| Component | Path | Purpose |
|---|---|---|
| Skill `uhd-kanban` | [`plugins/uhd-kanban/skills/uhd-kanban/`](plugins/uhd-kanban/skills/uhd-kanban/SKILL.md) | Create, move, reorder, comment on and archive cards. Run a card as a `claude --bg` session or through an executor (`pbridge`, `claude-peer`). Resume stopped sessions. |
| Skill `delegate` | [`plugins/uhd-kanban/skills/delegate/`](plugins/uhd-kanban/skills/delegate/SKILL.md) | Rules for the main session of a project with a board: split work into cards, run them with `uk run`, review results, move cards. |
| Hooks module | [`plugins/uhd-kanban/hooks/register.tsx`](plugins/uhd-kanban/hooks/register.tsx) | Opens the board monitor pane when `uk board --json` finds a board (search order in "Which board does a command use from a subdirectory or from outside the project?"), registers the `/kanban-board` and `/kanban-flow` commands, runs `uk guard` before Edit, Write and NotebookEdit, runs `uk inbox --pull` when a turn ends and every `monitor.interval_seconds` to put the numbers of comments addressed to this session and the command to read them into the next input, and records messages sent with SendMessage through `uk message-log`. |

## Quick start

1. Install the plugin from this repository's marketplace inside Claude Code:

   ```
   /plugin marketplace add hwanyong/skill-kanban
   /plugin install uhd-kanban@skill-kanban
   ```

2. Create a board in the project root. Ask Claude to initialize a uhd-kanban board, or run the command yourself:

   ```sh
   node ~/.claude/plugins/cache/skill-kanban/uhd-kanban/<version>/skills/uhd-kanban/bin/uhd-kanban.mjs init --locale en
   ```

   This creates `.uhd-kanban/config.json`, `.uhd-kanban/profiles.json` and `kanban/`. If they already exist, nothing is changed and the command exits with code 1.

3. Open `claude` once in the project root and accept the workspace trust dialog. `claude --bg` does not inherit trust from parent directories, so `uk run` fails with `Workspace not trusted` until you do.

4. Give the main session a task. With the `delegate` skill, it splits the task into cards, starts them with `uk run`, and reports card ids, results and open decisions back to you.

To install from a local clone instead, run `claude plugin marketplace add <folder>` and then `claude plugin install uhd-kanban@skill-kanban`. Claude Code then reads that folder directly; run `/reload-plugins` after editing it.

## Language

Each board has one language, set by `locale` in `.uhd-kanban/config.json` (`en` or `ko`). It selects the language of command output, of the prompts given to card sessions, and of the board monitor pane. `uk init --locale en|ko` writes it; without `--locale`, `init` takes it from `LC_ALL`, `LC_MESSAGES` or `LANG` at that moment (a value starting with `ko` gives `ko`, anything else `en`). A board without `locale` follows those variables on every run.

Values written into card files do not depend on the language. Statuses, types and comment kinds are English ids such as `progress`, `question` and `result`. A Korean board shows a kind as `progress(진행)`.

Boards created with 0.4.0 or earlier recorded comment kinds as Korean words. `uk check` reports this, and `uk migrate` converts them:

```sh
uk migrate --dry-run   # prints what would change
uk migrate             # rewrites comments.kinds, adds "locale": "ko", and rewrites comment header lines in every card
```

Only the `### c<n> [<kind>]` header lines and two lines of `config.json` change. Running it again changes nothing. `uk comment --kind` and `uk inbox --kind` still accept the 14 old Korean words (`lib/kinds.mjs`) and record the id, so card sessions started before the migration keep working.

## Board format

`format` in `.uhd-kanban/config.json` is the board format. `uk init` from 0.43.0 on writes `"format": 4` and creates the profile table at `.uhd-kanban/profiles.json`. Boards made with 0.42.0 are format 3, boards made with 0.24.0 through 0.41.0 are format 2, and boards made with 0.23.1 or earlier have no `format` and are format 1.

When the format changes, the newest format keeps the existing file name. `profiles.v2.json`, the name with a version in it, is the profile table name of the past formats 2 and 3. What keeps an older uk from reading a newer board is `format` in `config.json`, not a file name.

| Item | Format 1 | Format 2 | Format 3 | Format 4 |
|---|---|---|---|---|
| Profile table | `.uhd-kanban/profiles.json` | `.uhd-kanban/profiles.v2.json` (has a `services` table) | Same as format 2 | `.uhd-kanban/profiles.json` (has a `services` table) |
| `service:` tag | Not accepted. `uk new` does not write the card and exits with code 1 | Accepted | Accepted | Accepted |
| Answered state of a `question` | Inferred from later comments on the same card | Same as format 1 | Answered only when the `re` of a later comment's header on the same card has its number | Same as format 3 |
| `uk comment --re` | Writes the comment without `re` | Same as format 1 | Writes `re` | Same as format 3 |
| uk 0.23.1 or earlier | Reads the board | Exits with code 1 because `profiles.json` is missing | Same as format 2 | Reads the board without looking at `format` and ignores `service:` tags |
| uk 0.24.0 through 0.41.0 | Reads the board | Reads the board | Prints that the format is newer than it reads and exits with code 1 | Same as format 3 |
| uk 0.42.0 | Reads the board | Reads the board | Reads the board | Prints that the format is newer than it reads and exits with code 1 |

```sh
uk migrate --dry-run   # prints what would change
uk migrate             # formats 2 and 3: moves profiles.v2.json to profiles.json. Adds the services table when the profile table has none. Up to format 2: writes the numbers of questions counted as answered into re. Merges the implemented and decided columns into done, and the planned and active columns into open. Writes "format": 4 to config.json
```

`uk migrate` changes the cards, then the profile table, then `config.json`, so a run that stopped halfway finishes when run again. Run again on a converted board, it changes nothing. When it converts a board up to format 2, for every `question` that `uk inbox` 0.41.0 or earlier counted as answered it writes that question's number into `re` of the later comment taken as its answer, so the list of unanswered questions stays the same. On 2026-12-17, on copies of six boards, `uk inbox <name> --kind question` of 0.41.0 before the conversion and of 0.42.0 after it printed the same items for all 18 recipient names. The same held on nine board copies (three each of formats 1, 2 and 3) converted to format 4 with `uk migrate` of 0.43.0. On 2026-12-21, on copies of six boards (2,328 cards), `uk migrate` of 0.46.0 moved 16 cards of the `implemented` column to the `done` column and renamed `implemented` in `status_history` of 12 cards, and `uk check` reported 0 violations afterwards. On the same day, on those six copies, `uk migrate` of 0.47.0 moved 34 cards of the `decided` column to the `done` column and renamed `decided` in `status_history` of 19 cards, and `uk check` reported 0 violations afterwards. On copies that had not run the 0.46.0 migration, it merged both columns in one run without duplicate order numbers in `done`. If profile tables of both names (`profiles.json` and `profiles.v2.json`) exist, uk commands print that the one the board's format does not use should be deleted and exit with code 1, because it cannot tell which is the table, and with `profiles.json` on a format 2 or 3 board uk 0.23.1 or earlier would read the board, ignore `service:` tags and start the cards with `claude --bg`.

## How the board is stored

![Diagram of how uhd-kanban stores a board, drawn from the files of a demo board with 24 cards. Left: the file tree of sample-app. .uhd-kanban/config.json holds the locale, 6 columns and the run, archive and monitor settings; .uhd-kanban/profiles.json maps model: tags to claude --model values. The column directories under kanban/ are 1-to-do (7 cards), 2-in-progress (3), 3-in-review (2), 4-done (10), 6-open (1) and 8-cancelled (1). A column directory exists only while it holds cards. Top right: the path kanban/2-in-progress/0030-k2-Add-login-form-validation.md split into the column directory 2-in-progress (status in-progress), the order in the column 0030, the card id k2 and the title Add-login-form-validation. Bottom right: the 29 lines of that file. Lines 1 to 13 are YAML frontmatter (id, type, title, priority, tags, depends_on, collection, created_at, updated_at, session, session_started_at); only uk commands change it, together with the file name and directory, while holding the .uhd-kanban/lock/ directory. collection holds the ids of the milestones the card belongs to. Line 15 is the body, which uk run puts in the prompt of the card session. Lines 17 to 29 are ## Comments with three blocks: c1 [assign] is the record from uk run, c2 [question] is the question of the card session and c3 [answer] is the answer of the user.](docs/images/board-storage.en.png)

*Generated from the files of a demo board made with `uk` commands. The tree and the file content are the files on disk; lines longer than the view end in …. No card session was started: `uk run` ran against a `claude` stub (a script that replaces the real program and returns fixed values) that only writes a session list to a file, and c2 and c3 were written with `uk comment`. The picture shows a format 1 board from 0.23.1 or earlier, so its profile table is `profiles.json`.*

| Path | Content |
|---|---|
| `.uhd-kanban/config.json` | Columns, the initial column per card type, order numbering, dependency rules, comment kinds, archive rules, `run` settings and `monitor` settings |
| `.uhd-kanban/profiles.json` | Maps `model:` tag profiles to `claude --model` values (`models`), and for each service of `service:` tagged cards the values `model:` and `effort:` accept (`services`). A format 2 or 3 board has `profiles.v2.json` instead ([Board format](#board-format)) |
| `kanban/<n>-<status>/<order>-k<id>-<title>.md` | A card in a column, for example `kanban/1-to-do/0010-k457-fix-login-error.md` |
| `kanban/archived/<YYYY-MM>/<YYYY-MM-DD>-k<id>-<title>.md` | An archived card. The date is the day the card entered its last column (the last `status_history` entry, or `completed_at` for an old card without that key). |

A card is YAML frontmatter, a body, and a `## Comments` section. `uk run` uses the body as the prompt of the card session. `collection` lists the ids of the milestones the card belongs to and decides its rows in the [board monitor pane](#board-monitor-pane).

```markdown
---
id: 457
type: task
title: Fix login error
priority: high
tags: [model:deep, effort:high]
depends_on: [455]
collection: [450]
created_at: 2026-10-29T08:00:00Z
updated_at: 2026-10-29T09:10:00Z
status_history: [2026-10-29T08:00:00Z to-do, 2026-10-29T09:00:00Z in-progress]
---

Goal, files to change, what not to do, and how to verify the result.

## Comments

### c1 [assign] from=user to=k457 at=2026-10-29T09:00:00Z

Started with claude --bg. session=… model=opus(model:deep) effort=high
```

Frontmatter, file names and directories are changed only through commands. The commands take a lock (the `.uhd-kanban/lock/` directory) and update the file name and the frontmatter together. After editing a card body by hand, run `uk check`.

### What `uk check` verifies

The format is fixed, so `uk check` alone verifies every card file. Commands that change the board run the same check first and change nothing while a rule is broken. `uk set` is the one exception: when every violation belongs to that card, it writes only if the card then has fewer violations and no new one, such as removing with `--remove-tag` a `service:` tag whose support was removed. Fix a value violation in a field that `uk set` does not change (the time fields, `session`, `session_*`, `commits`) in the card file.

When a value breaks a frontmatter value rule (the "Frontmatter values" row below), the commands that read a board with violations (`uk board`, `uk flow`, `uk inbox`) leave out that field only. The card still shows on the board. uk does not write a value that breaks these rules either (`lib/card-fields.mjs`). The same commands leave out a comment that breaks a rule of the "Comments" row (`checkComments` in `lib/comments.mjs`).

| Target | Rule |
|---|---|
| File name | `<order>-k<id>-<title>.md`. The order number has `order.width` digits (default 4) and appears once per column |
| File name and frontmatter | `id` equals the `k<id>` of the file name, and the title part equals `title` |
| Directory | Every directory and file under `kanban/` is a column in `columns` of `config.json` or `archive.dir` (default `archived/`) |
| Column and `type` | The card `type` is in `types` of its column |
| Card id | One card id appears in one place on the board |
| Frontmatter values | `id` is an integer. `title` is not empty and has no control characters. `priority` is a known value. `tags` and `commits` are lists of strings without control characters. `depends_on` and `collection` are lists of card ids. `session` is a session id (UUID). `type`, `session_host`, `session_executor`, `session_service`, `session_model` and `session_effort` are strings without control characters. `created_at`, `updated_at`, `completed_at` and `session_started_at` are time strings |
| Comments | Each `### c<n> [kind]` kind is in `comments.kinds` of `config.json`. The names in `from` and `to` are not empty and have no space, comma, `=`, `[`, `]` or control character. `at` is a time string. When the header has `re=c<n>[,c<n>…]`, the numbers are numbers of earlier comments, in increasing order without repeats. The text has no control character other than tab and newline |
| `status_history` | Each entry has the form `<ISO 8601 UTC> <status>`, entries are in time order, and the last entry is the current column (for an archived card, a column of `archive.columns`). A different last entry means the file was moved without a command |

### Default columns

The figure shows the columns a card passes and who moves it to the next column, and when. The three lines in a box are the `status`, its meaning and the directory, and the stripe on the left is the column color of the board monitor pane. `node tools/card-flow-image.mjs` draws it from the columns in `plugins/uhd-kanban/skills/uhd-kanban/templates/config.json` and the column colors in `plugins/uhd-kanban/hooks/frames.ts`.

<img src="docs/images/card-flow.en.png" width="800" alt="Flowchart of the default uhd-kanban columns and card moves. The top half is task, bug and decision, the bottom half is milestone. Each box has three lines: status, meaning and directory. task, bug, decision: uk new creates the card in to-do (not started, 1-to-do). uk run checks depends_on and moves it to in-progress (card session working, 2-in-progress). The card session leaves [result] and moves it to in-review (awaiting review, 3-in-review). The main session reviews it and moves it to done (finished, 4-done). Dashed box: for task and bug after uk merge merges the branch, for decision after creating the task that applies it (its depends_on lists the decision). uk archive moves cards older than 7 days to archived (archived card, kanban/archived). The arrow from in-review back to in-progress is uk recover --force, when changes are needed. From to-do, in-progress and in-review the main session moves a card it will not do to cancelled (will not be done, 8-cancelled). milestone: uk new creates it in open (open milestone, 6-open). Dashed box: progress is computed from member cards; not started means no members or all in to-do, in progress means neither of the others, all finished means all members are done or cancelled. The main session moves it to done (closed milestone, 4-done) when the goal is met. Dashed box: while a member card is unfinished, uk move does not close it, even with --force, and prints a uk set command per card. uk archive moves milestones older than 7 days to archived. The stripe on the left of each box is blue for to-do, yellow for in-progress, purple for in-review, cyan for done, pink for open and green for cancelled; archived has no stripe.">

| Directory | `status` | Card types it accepts | Meaning |
|---|---|---|---|
| `1-to-do` | `to-do` | task, bug, decision | Not started |
| `2-in-progress` | `in-progress` | task, bug, decision | A card session is working on it |
| `3-in-review` | `in-review` | task, bug, decision | The card session left its result, waiting for review by the main session |
| `4-done` | `done` | task, bug, decision, milestone | Finished |
| `6-open` | `open` | milestone | Open milestone. Its progress is computed from the columns of its member cards |
| `8-cancelled` | `cancelled` | task, bug, decision | Will not be done |

Directory numbers 5, 7 and 9 are unused. They were the numbers of `5-decided` up to 0.46.0, `7-implemented` up to 0.45.0 and `9-active` up to 0.47.0, and they stay free so that existing boards keep their `8-cancelled` directory name. `6-open` takes the number of `6-planned`, which existed up to 0.47.0. On a board that still has one of those columns, `uk check` reports it and `uk migrate` merges it (`implemented` and `decided` into `done`, `planned` and `active` into a new `6-open`).

| Card type | Column order |
|---|---|
| task, bug, decision | `to-do` → `in-progress` → `in-review` → `done`, or `cancelled`. The main session reviews a decision in `in-review`, creates the cards that apply it, then moves it to `done`. A card that applies a decision lists it in `depends_on` and can start once the decision is `done` |
| milestone | `open` → `done`. The main session closes a milestone whose goal is met by moving it to `done`. If a member work card is unfinished, `uk move` refuses even with `--force` and prints a `uk set` command per card that removes it from the milestone |

The progress of a milestone is not stored as a column. `uk board` computes `not started` (every member is in its first column), `in progress` or `all finished` from the columns of its member work cards, archived ones included. Up to 0.47.0 it was stored in the `planned` and `active` columns and could disagree with the member cards.

### Adding columns and types

Adding lines to `columns` in `.uhd-kanban/config.json` puts a new column between the default ones, or creates a new type with columns that only it passes. No `uk` command adds a column, so edit `config.json` and check it with `uk check`. The column order (the `uk board` output and the column colors of the board monitor pane) is the order of `columns`. The number in front of a directory name does not set the order; it only sorts the file list.

Example: a `qa` column between `in-review` and `done`.

```json
    { "dir": "3-in-review", "status": "in-review", "types": ["task", "bug", "decision"] },
    { "dir": "35-qa", "status": "qa", "types": ["task", "bug"] },
    { "dir": "4-done", "status": "done", "types": ["task", "bug", "decision", "milestone"] },
```

`uk` moves a card at two points: `uk run` moves it to the `run.status` column (default `in-progress`), and the card session moves it after `[result]` to the column `run.finish` names for its type (default `in-review`). The main session or the user makes every other move with `uk move`. `uk move` does not check the column order (a card can go from `to-do` straight to `done`), so decide when a card passes the new column with the table below.

| What to decide | Where to write it |
|---|---|
| The card session moves the card to the new column after `[result]` | Set the value for that type in `run.finish` to the new `status` (for example `"task": "qa"`) |
| What the main session does in the new column, and when it moves the card on | The project's `CLAUDE.md`. The move rules of the main session (the `## 열 옮기기` section of `plugins/uhd-kanban/skills/delegate/SKILL.md`, written in Korean) cover only the default columns and types |
| A card does not enter the new column before its `depends_on` cards finish | Add the new `status` to `dependencies.gate` |
| The new column counts as finished (cards that list its cards in `depends_on` can enter the `dependencies.gate` columns, and it counts toward "all finished" in milestone progress) | Add it to `dependencies.resolved`. To archive its cards, also add it to `archive.columns` |

For a new type, add its name to `types` of every column it passes and write its first column in `initial`. A type without an `initial` entry needs `--status` in `uk new`. To start it with `uk run`, the `run.status` column must accept the type, and if `run.finish` has no entry for the type, the card session does not move the card after `[result]`.

Example: a `doc` type that passes only `draft` → `published`, apart from the default columns. Add two lines to `columns` and change `initial` and `dependencies`.

```json
    { "dir": "5-draft", "status": "draft", "types": ["doc"] },
    { "dir": "7-published", "status": "published", "types": ["doc"] }
```

```json
  "initial": { "task": "to-do", "bug": "to-do", "decision": "to-do", "milestone": "open", "doc": "draft" },
  "dependencies": { "gate": ["in-progress", "in-review", "done"], "resolved": ["done", "published"], "abandoned": ["cancelled"] },
```

A `doc` card cannot enter the `in-progress` column, so `uk run` does not start it. Like other work cards it can belong to a milestone and shows up as a cell in the bars of the board monitor pane.

| What you cannot do | Why |
|---|---|
| Use the `status` names `implemented`, `decided`, `planned` or `active` | They are the names of columns removed in 0.46.0 to 0.48.0. `uk check` reports a column with one of these names and `uk migrate` merges it into `done` or `open` |
| Add another type that groups cards | `milestone` is the only type that groups cards through `--collection` (`COLLECTION_TYPE` in `plugins/uhd-kanban/skills/uhd-kanban/lib/project.mjs`) |
| Give 10 or more columns different colors | The board monitor pane has 9 column colors (`COLUMN_COLORS` in `plugins/uhd-kanban/hooks/frames.ts`) and starts over from the 10th column |

## Delegating work to card sessions

`uk run k457` does four things:

1. Converts the card's `model:<profile>` tag to `--model` through `models` in `profiles.json`, and passes an `effort:<value>` tag as `--effort`.
2. Moves the card to the `run.status` column (`in-progress`) after the same dependency check as `uk move`.
3. Runs `claude --bg --dangerously-skip-permissions -n k457 --model … <prompt>` in the project root. The prompt is the card body plus the command that prints the card file (`uk show k457`) and instructions for leaving `progress`, `question` and `result` comments and for moving the card after the result. If comments addressed to that card session were left before it started, their numbers and the command to read them (`uk inbox k457 --refs …`) are added too.
4. Writes `session`, `session_started_at` and `session_host` to the card and adds an `assign` comment.

Card sessions run without permission prompts because nobody is present to answer them. They all share the project's working tree, so cards that change the same files, generated files or devices must be ordered with `depends_on`.

| Tag | `--model` |
|---|---|
| `model:top` | `fable` |
| `model:deep` | `opus` |
| `model:standard` | `sonnet` |
| `model:fast` | `haiku` |
| `model:user` | none. The card is for a person and `uk run` does not start it. |

Card sessions report back through comments. `uk comment` appends a comment, and `uk inbox` lists the `question` comments addressed to a session that have not been answered (other kinds are read with `--kind` or `--all`). Only questions have an answered state. A comment that answers a `question` points to it with `uk comment --re c<number>`, and on a board of format 3 or later only questions pointed to this way are answered. `uk comment` sends nothing to the recipient session; the recipient session takes the comments from the board.

`progress`, `question` and `result` go to the main session whatever `--to` says (`user` included). When a recipient session takes comments depends on the kind of session.

| Recipient session | When it takes them | Command it runs |
|---|---|---|
| Claude Code session (the main session, a Claude Code card session, any other named session) | The board monitor mod runs it when a turn ends, and every `monitor.interval_seconds` (60 seconds in a session without a board) while no turn is running | `uk inbox --pull` |
| Executor card session (`service:` tag) | The executor runs it whenever a turn ends | `uk inbox k<id> --turn` |
| Card session not started yet | `uk run` and `uk recover` append them to the prompt when they start it | - |
| Main that is a peer-bridge peer | `uk comment` notifies it right after writing the comment | `pbridge send` |

Only the comment numbers and the command that reads them (`uk inbox <recipient> --refs k<id>:c<n>,…`) go into a session, and the session reads the comment text with that command. Text the board monitor mod puts in is a user message in the user's place (on 2026-12-17 with Claude Code 2.1.351 it began with `The uhd-kanban plugin sent a message:`), so text another session wrote is never put there. For each recipient name the comment numbers already delivered are recorded in `.uhd-kanban/delivered.json`, so the same comment is not put in twice. `user` is not a session and takes nothing; the main session passes those comments to the user. For a recipient name that cannot receive (a name in neither `claude agents --json` nor the board's card session names, or `main` on a board with no registered main session) `uk comment` prints a `# <name>: <reason>` line.

A recipient name other than `k<id>`, `main` and `user` is written by `uk comment`, with the board root, to `<Claude config directory>/uhd-kanban/recipients.json`. So when the session with that name runs in a directory outside the board (for example the home directory), `uk inbox --pull` still reads that board. The read command carries `--board-key <key>`, the first 12 hexadecimal digits of the SHA-256 of the board root, instead of the root itself: a directory name can hold any text, spaces included, so writing the path would put unchecked text in the user's place (0.40.0 did). The read command prints the board root on its first line.

Card sessions report to the role name `main`. The session name that `main` stands for is kept in one place, `.uhd-kanban/main.json`, and the main session takes comments under the recipient name `main`. When the main session's conversation grows long, open a new session under a different name and run `uk main --set` in it. From then on, reports from card sessions that are already running come out addressed to the new session.

## Running cards on services other than Claude Code

A card with a `service:<service>` tag is started by `uk run` on a service other than Claude Code. Starting the session and reporting its state is done by an executor you install separately (executor: a CLI that starts card sessions and prints their state with `cards --json`). uk uses only the executor's CLI and the files that CLI writes; it does not import the executor's modules. If the executor is not on `PATH`, `uk run` for that card exits with code 1 and does not fall back to another executor.

| Tag | Service | Executor | Launch command |
|---|---|---|---|
| `service:agy` | Google Antigravity (`agy`) | peer-bridge | `pbridge card launch --service agy` |
| `service:codex` | Codex CLI | peer-bridge | `pbridge card launch --service codex` |
| `service:claude-peer` | claude-peer (an agent that calls the Anthropic Messages API directly) | claude-peer | `claude-peer card` |

- **Tags.** `model:` and `effort:` tags are checked against the `services.<service>` table of `.uhd-kanban/profiles.json` and passed as `--model` and `--effort`. A codex uk profile (a key of `models`) can also name the codex model provider and a codex profile (`codex exec -p`, a profile file in `$CODEX_HOME`): `{ "model": "<value>", "provider": "<id>", "profile": "<codex profile name>" }`. A board that sets `profile` needs peer-bridge 0.11.0 or later (`pbridge card launch --profile`). uk does not check that the profile file exists; pbridge reports it with exit code 2 before starting the session. In a new board's `services` table, `models` is empty for every service and `effort` has values only for claude-peer and agy. Model names differ per account, so each board fills them in. Without a `model:` tag the service's default model is used.
- **Running on another computer.** An `on:<computer>` tag on a `service:agy` or `service:codex` card starts it on that computer, registered with `pbridge remote add` (`pbridge card launch --on`). It needs a pbridge that supports remote cards (0.11.11 does not). The board folder and uk must be at the same path on both computers. While the connection is down the session is `unknown` and `uk run` does not start the card again.
- **Comment delivery.** After each turn the executor runs `uk inbox k<id> --turn` and passes the numbers of new comments addressed to that card session, with the command to read them, as the input of the next turn. The session reads the comment text with that command. With nothing to pass it waits; when the card has left the `run.status` column it ends the session.
- **Reports.** The card session's `uk comment` appends the comment to the card as for a Claude Code card, and the recipient session takes it (the main session through the board monitor mod's `uk inbox --pull`). Up to 0.39.0 the session's `uk comment` wrote to `.uhd-kanban/outbox/` and the main session's mod took them. When the main is not a Claude Code session but a peer-bridge peer (for example `custom:shooter-main` of `claude-peer serve`), register it in that project with `uk main --set custom:shooter-main --peer-bridge`. That peer has no board monitor mod, so from then on `uk comment` notifies it right away with `pbridge send` for comments addressed to the main (only the comment number and the `inbox main --board <board root>` command are sent). In the other direction, a comment the main session leaves for that card is passed on the next `--turn`.
- **env.** `run.env` is written to a JSON file with mode 0600, passed with `--env-json`, and deleted after launch. `run.settings` and a profile's `settings` (Claude Code settings files) are not used.
- **Resuming.** `uk recover` judges the session from the executor's `cards --json --all` entry and resumes it with `--resume`. A pbridge session that ended before the service created a session (for example a failed authentication in the service's CLI) cannot be resumed, so recover prints `uk run k<id>` to start a new one.

On 2026-12-11 a codex card was started for real with peer-bridge `2f1f697`. The session did the work in the card body, left `progress` and `result` comments, and moved the card to `in-review`, after which the executor ended the session. On that day agy (usage limit) was checked only up to ending in failure. The agreement between the executors and uk (session entries, states, transcripts, between-turns exit codes, env) is in [`docs/executor-contract.md`](docs/executor-contract.md).

### Choosing among listed candidates at launch: routes

List service and model candidates in order under `routes` in `profiles.json` and tag a card `service:@<route name>`. When `uk run` starts the card it asks `pbridge doctor` for each candidate whether that CLI can take work now, and starts the first one that can. Only boards of format 2 or later take routes.

```json
"routes": {
  "fast": [
    { "service": "agy", "model": "flash", "effort": "high" },
    { "service": "codex", "model": "local" },
    { "model": "standard" }
  ]
}
```

- **Candidates.** `service` is `agy` or `codex`; without it the candidate is Claude Code. `claude-peer` is not accepted because `pbridge doctor` has no runtime for it. `model` is required and is a uk profile name in the table of the candidate (`models` for a Claude Code candidate, `services.<service>.models` for a service candidate). `effort` is optional and, when present, is checked against the same table as an `effort:` tag. A route name uses the same characters as a profile name (lowercase letters, digits, `-`) and its candidate list is not empty. Violations make `uk check` and every command that reads the board exit with code 1.
- **Tags.** A route card takes no `model:`, `effort:` or `ultracode` tag; the chosen candidate sets those values. A tag naming a route that is not in the profile table is a violation.
- **Choosing.** A doctor result of `ok` chooses the candidate. `warn` (some agy model groups are blocked) chooses it only when its model is in an unblocked group. `blocked`, `missing` and `error` skip it. When no candidate is chosen, `uk run` prints one line per candidate with the reason and exits with code 1. When doctor itself fails (`pbridge` not on `PATH`, doctor not finishing within its time limit, an exit code other than 0 or 1, output in a format this version does not read), `uk run` exits with code 1 without trying the next candidate. `uk run --dry-run` also runs doctor for each candidate and prints the chosen and skipped candidates and the launch command.
- **Record.** The uk profile and effort of the chosen candidate are written to the card's `session_model` and `session_effort`, and the `[assign]` comment lists the skipped candidates with their reasons. `uk recover` does not choose again; it resumes with that record.
- The `profiles.json` template for new boards has no `routes`; add it on the boards that use it. The doctor arguments, the verdict rules and the limits (codex profiles, the settings precedence of `claude --bg` sessions) are in section 8 of [`docs/executor-contract.md`](docs/executor-contract.md).

## Commands

In the skill documents, `uk` stands for `node <skill folder>/bin/uhd-kanban.mjs`. You usually do not type these commands; Claude runs them through the skills. Cards are referred to as `k457` or `457`.

| Command | What it does |
|---|---|
| `uk init` | Creates `.uhd-kanban/` and `kanban/`. `--locale en\|ko` sets the board language. `--id-start <k id>` sets the first card id (`ids.start` in `config.json`, default 1). Refuses when the board would overlap another |
| `uk check` | Validates the configuration and every card without changing files |
| `uk new` | Creates a card |
| `uk move` | Moves a card to another column, with dependency checks |
| `uk order` | Changes a card's position within its column |
| `uk renumber` | Renumbers the order prefixes of one column |
| `uk set` | Changes title, priority, tags, `depends_on` or `collection` |
| `uk archive` | Moves cards that entered a column of `archive.columns` (default `done`) more than `archive.after_days` (default 7) days ago to `kanban/archived/`. `archive.columns` may include `cancelled`. Such cards still do not count as finished in the graphs, and cards that depend on them stay blocked as before archiving |
| `uk comment` | Appends a comment. Sends nothing to the recipient session, and prints a `#` line for a recipient name that cannot receive. `--re c<number>` writes the `question` this comment answers into the header (format 3 or later) |
| `uk message-log` | Writes one message from stdin to `.uhd-kanban/message-log/`. The board monitor mod's `session.send` hook calls it |
| `uk inbox` | Lists unanswered `question` comments addressed to a session. `--kind` lists comments of those kinds, and `--all` lists comments of every kind, answered questions and archived cards too. `--pull` and `--turn` print the numbers of comments not yet delivered to that recipient name with the command to read them, and record them in that board's `.uhd-kanban/delivered.json`. The board monitor mod runs `--pull`; an executor runs `--turn` between turns. `--board <board root>` and `--board-key <key>` read another board |
| `uk main` | Prints the main session that card sessions report to, or registers one with `--set`. `--peer-bridge` registers a peer-bridge peer as the main |
| `uk run` | Starts a card as a `claude --bg` session. A `service:` tagged card is started by its executor. A route card (`service:@<route>`) is started with the candidate it chooses |
| `uk merge` | Fast-forwards the current branch to the worktree branch of a reviewed card session. For an executor card it finds the worktree by its branch `worktree-k<id>-…`, and `--worktree` picks one when there are several |
| `uk recover` | Resumes stopped card sessions with the executor that started the card (`claude --bg --resume` for Claude Code cards) |
| `uk guard` | Decides whether a session may edit a file (used by the hook) |
| `uk show` | Prints one card file as it is. Card sessions read their card file with this command instead of a path |
| `uk board` | Prints card counts per column, session states, and finished / total per milestone (used by the pane) |
| `uk flow` | Prints milestone groups, cards, `depends_on`, card sessions and messages between sessions (used by the session flow pane) |
| `uk migrate` | Converts an older board to format 4. On a format 2 or 3 board it moves `profiles.v2.json` to `profiles.json`. For a board up to format 2 it writes the numbers of questions counted as answered into `re` of the comments taken as their answers. For a board made with 0.4.0 or earlier it also changes kinds to English ids and adds `locale`. Delivery files written by 0.39.0 or earlier (`outbox/`, `delivered/` and `turns/` in `.uhd-kanban/`) are removed after their records are moved into `delivered.json`. The `implemented` column of 0.45.0 or earlier and the `decided` column of 0.46.0 or earlier are merged into `done`, and the milestone columns `planned` and `active` of 0.47.0 or earlier into a new `open` column (`6-open`): their cards move to the merged column, the status becomes the merged column's status in `status_history` of every card, and `decided` in `run.finish` becomes `in-review` |
| `uk locale` | Prints the language used in the current directory (used by the pane) |
| `uk skill` | Installs, updates or removes the `uhd-kanban` skill that Antigravity and Codex both read (`SKILL.md` and the launcher `scripts/uk.mjs`), by default in `~/.agents/skills/uhd-kanban`. It does not overwrite or remove files it did not write |

Exit codes: `0` success, `1` rule violation or failure (details on stderr), `2` usage error, `3` no board above the current directory. `4` is printed only by `uk inbox --turn`, when the card has left the `run.status` column and the executor ends the session. `5` is printed only by `uk inbox --pull` run without a name, when this session has no name in `claude agents --json`. Flags and arguments a command does not take are refused with `2` before it runs, and nothing is changed. `--help` and `-h` print the usage on any command. Full options are in [`SKILL.md`](plugins/uhd-kanban/skills/uhd-kanban/SKILL.md#명령).

Example output of `uk board` for the demo board in [How the board is stored](#how-the-board-is-stored) (`locale` `en`):

```
1-to-do 7
2-in-progress 3 (sessions: none 2 · resume 1)
3-in-review 2
4-done 10
8-cancelled 1
k1 v1.0 release (in progress) 7/17
no milestone 4/6
```

The counts cover work cards only. `6-open` takes only milestones, so it is not listed. The parentheses on a milestone line hold the progress computed from the columns of its member cards. No session was really started for k2 on this board, so its state is `resume`.

## Board monitor pane

![The board monitor pane for a demo board with 24 work cards and 2 milestones. Below the header line and the legend are 3 rows, each with the collapse symbol ▾. Row k1 has a yellow braille head symbol and reads 2/9 finished of total, and its bar holds from the left 2 done cells, 1 in-review cell, 3 in-progress cells (green shaded block, yellow braille, gray check mark) and 3 to-do cells. Row k2 has a hollow circle, a dim title, reads 0/3 and holds 3 to-do cells. The no milestone row has a red arrow, reads 4/12, and holds 4 done cells, 1 in-review cell, 2 in-progress cells (red arrow, red hatch) and 5 to-do cells.](docs/images/board-monitor-demo.en.png)

*Captured from a test `board` output with 24 fictional work cards. It was made to show several session states and is a different board from the demo board in [How the board is stored](#how-the-board-is-stored).*

The pane opens when `uk board --json` finds a board: first the board above the session directory, then the board that registers this session as its main session, then the board above the directory the session was started in ("Which board does a command use from a subdirectory or from outside the project?", `findCallerRootOrNull` in `plugins/uhd-kanban/skills/uhd-kanban/lib/root.mjs`). Reopen a closed pane with `/kanban-board`; with a card number, as in `/kanban-board k785`, it opens the pane and selects that card. The top line holds the time, the number of work cards, the number of open milestones and the refresh interval, followed by a card number field and a legend of column colors and session states. Entering `k785` or `785` in the field selects that card (ctrl+x tab moves the keyboard to the pane). The selected card's cell on its bar becomes `◆` (on a collapsed row, `◆ k<id>` is added to the end of its head line) and its details open below. A text that is not a card number, the number of a milestone on a bar head (not selected), a number outside the searched cards (work cards and the milestones on the bar heads), and an archived card that has no cell on a bar are reported on one line below the field; an empty text clears the selection. Below it each open milestone has one row (a swimlane: a horizontal row grouped by membership), and cards with an empty `collection` are in the last `no milestone` row. Rows are ordered started milestones (`in progress`, `all finished`), `not started` milestones, then `no milestone`; rows with the same progress keep their order in `6-open`.

| Part of a row | What it shows |
|---|---|
| Head symbol | `●` for `in progress`, `○` for `not started`, `✓` for `all finished`. When a member card has the session state `restart`, `unknown`, `pending`, `live` or `resume`, the symbol becomes the character of the first one in that order |
| Collapse symbol | `▾` for a row with its bar expanded, `▸` for a collapsed row |
| Title | `k<id>` and the milestone title, dimmed for `not started` rows and the `no milestone` row. Work card titles are not displayed |
| Number on the right | Finished member cards / all member cards, counting archived cards. Finished means in a column of `dependencies.resolved` or `dependencies.abandoned`. The `~nd` after it is the estimated number of days ([Chart rows](#chart-rows)) |
| Bar | One cell per member work card, wrapping at the pane width. The cell color is the card's column, ordered from the left: finished columns (`done`, `cancelled`), `in-review`, `in-progress`, `to-do`. Inside `in-progress`, cards whose session has ended come first, then cards whose session is live, then the other cards, so the bar runs in order of progress from `to-do` to `done` |

- A card's milestones are its `collection`. A card in several milestones has a cell in each row.
- A milestone moved to `done` has no row. Cards that belong only to it appear in no row and still count in the per-column numbers of the legend. So `uk move` does not close a milestone with unfinished members, and `uk new --collection` and `uk set --add-collection` take only open milestones. `uk check` reports unfinished cards that belong only to milestones closed up to 0.47.0.
- Click `▾ k<id>` on a head line to collapse the bar of that row, and click it again to expand it. With the keyboard, move the focus to the pane with `ctrl+x tab`, select with `Tab` and press `Enter`. A collapsed row keeps its head symbol animation and the number on the right. The list of collapsed rows is stored per session directory and survives a session restart.
- Pointing at a bar cell shows that card's hover tooltip (full title, first line of the last `progress`, times). Move the pointer onto the tooltip and press `details` to show the card's details at the bottom of the pane; press it again to close them. The details are the node details of the [Session flow pane](#session-flow-pane). The values come from `uk flow --json`, so while the board monitor is open that command runs at the same interval (4.9 s and 2.0 MB on the poieve board, 2026-11-27).
- Why a cell is not pressed directly: `Raster` takes no press per cell, so the bar would have to be drawn as one `Button` per cell. A build drawn that way redrew the whole pane every 250 ms while `live`, `pending` or `restart` cards moved, and the `claude` process CPU measured alternately in one session was 7.55–9.85%, 2.3–3.6 times the current way (2.70–3.35%) (2026-11-27, Claude Code 2.1.332, tmux 120×60, 30 cards, 3 runs of 20 s).
- When every member of an open milestone is finished, `uk check` reports it on stderr and moves nothing. The main session decides whether the goal is met.

| in-progress cell | Legend | Session state | Redraw interval |
|---|---|---|---|
| Green `░▒▓█▓▒`, offset one character per card | `live` | `live`: running | 250 ms |
| Yellow `⠋⠙⠸⠴⠦⠇` | `pending` | `pending`: the daemon is restarting the session | 250 ms |
| Red `↻`, foreground and background swap every frame | `restart` | `restart`: the restarted session is idle and its transcript ends with a user line or with a tool call that has no result. `uk recover` stops it, then resumes it | 250 ms |
| Red `▨` | `resume` | `resume`: the session stopped (including `state failed` after a reboot). `uk recover` resumes it | - |
| Gray `✓` | `done` | `done`: finished. A session with no process and `state blocked` (it ended its turn waiting for a human check) is here too | - |
| Yellow `?` | `unknown` | `unknown`: no process and a `state` uhd-kanban does not know, or a session launched on another computer whose process cannot be checked. `uk recover` prints the value and does not resume it. It still takes a `run.max_parallel` slot | - |
| Column color `▒` | `none` | `none`: the card has no session | - |

The refresh interval is `monitor.interval_seconds` in `config.json` (an integer of at least 10, default 60). Version 0.8.0 removed the `monitor.cell` key. If an existing `config.json` still has it, it is ignored without an error.

Rows that do not fit in the pane height scroll. `uk board` opens every card file including the archive to read membership. On a board with 1,372 card files `uk board --json` took 1.00–1.46 s per run over 5 runs (0.10.0, repository on an SMB share).

![The uhd-kanban board monitor pane in Claude Code. The header reads 552 cards, 6 milestones, every 60s, followed by the card number field and the legend. The per-column counts in the legend are to-do 211, in-progress 2, in-review 0, done 291 and cancelled 48. Below the legend are 4 chart rows. After its sparkline the finished row reads today 29 · 7d 43, the created row today 0 · 7d 0 · net -43, the activity row 1h 0 · last 22d ago, and the fourth row reads in-progress last activity: k844 23d · k1538 22d. The rows are, in order, k594 Goal 1 782/796 · ~7d, k1278 Goal 2 141/168 · ~38d, k1279 Goal 3 29/140 · 0 finished in 7d, k7 Goal 4 130/186 · ~40d, k8 Goal 5 1/2 · 0 finished in 7d, k6 Goal 6 2/3 · 0 finished in 7d and no milestone 1/1. All 6 milestone rows are in progress, so their head symbol is ●, except k594, whose member has the session state resume and shows a red hatch character. The bar of k594 has five lines and holds from the left done cells, cancelled cells, 2 in-progress cells (gray check mark, red hatch) and to-do cells. The no milestone row has no bar, because its only member card is archived.](docs/images/board-monitor-real-board.en.png)

*Captured from Claude Code running in tmux, on a copy of a real project board (552 work cards; the member counts include archived cards) converted with the `uk migrate` of 0.48.0 (2026-12-21). The milestone titles were replaced with fictional ones.*

### Chart rows

Four chart rows sit below the legend and above the rows. A sparkline (a small chart that draws one value per character cell as the height of `▁▂▃▄▅▆▇█`) has the oldest value on the left and draws the most recent values in as many cells as the pane width leaves after the name and the summary. A cell with the value 0 is a dimmed `▁`. `finished` and `created` share one height scale.

| Row | One cell | What it counts | Summary on the right |
|---|---|---|---|
| `finished` | One day (time zone of this Mac) | Work cards whose `completed_at` is that day. `completed_at` is written only when a card enters a column that is in both `archive.columns` and `dependencies.resolved` (`done`), so cards that end in `cancelled` are not counted | Today · sum of the last 7 days |
| `created` | One day | Work cards whose `created_at` is that day | Today · sum of the last 7 days · net (7-day created minus 7-day finished) |
| `activity` | One hour (last 24 hours) | `progress`, `result` and `done-evidence` comments on work cards in the board columns | Last hour · time since the last activity comment |
| `in-progress last activity` | One card | For each card in the `run.status` column, the time since the later of its last activity comment and `session_started_at`, oldest first | - |

The `~nd` on a milestone head line is the remaining member cards × 7 ÷ the member cards whose `completed_at` falls in the last 7 days, rounded up. When no member card finished in those 7 days it shows `0 finished in 7d`. The remaining count uses every finished column while the rate counts only `completed_at`, so a milestone where many cards end in `cancelled` gets a longer estimate than the real one. Cards added later are not part of the estimate.

The values are `metrics` and the per-row `recent_finished` of `uk board --json`. `lib/metrics.mjs` holds the counting rules and `hooks/charts.ts` turns the values into characters.

### Rearrangement

![The demo board while cards change. In row k1 a to-do cell fades out through braille dots and an in-progress cell fades out. The remaining cells move, then new cards fade in at the in-review and to-do cells. The in-progress cells and the cells of the no milestone row keep animating during all of this.](docs/images/board-monitor-transition.en.png)

*In row k1: one card deleted, one created and one moved from in-progress to in-review, captured from a pane every 50 ms.*

When a read of `uk board --json` finds that cards were created, deleted or moved, or that a milestone changed column, the pane plays one rearrangement before it shows the new board. Frames are 100 ms apart and a rearrangement takes at most 23 frames (2.3 seconds).

| Step | Frames | What is drawn |
|---|---|---|
| Fade out | 0 or 8 | The cell of a deleted card changes through `▓▒░⠿⠶⠒⠂` while its color moves toward gray, then becomes blank |
| Shift | 0–8 | Remaining cards move to their new places. Cards moving forward go front first and cards moving back go back first, so cells never overlap and the blank only passes between the old and new places. With more than 8 cards to move, several move in one frame |
| Fade in | 0 or 7 | The new card goes through the same characters in reverse |

- The numbers in a head line change to the new values when the rearrangement starts.
- A moved card is a deletion in the old row and a creation in the new one. A card that only changes its place in a row is played the same way, and only the largest set of cards that keep their relative order shifts.
- When a milestone changes column, its head line is inverted for 8 frames. A row missing from the new board stays in its old place and is removed after its cells fade out.
- A card whose session state alone changed is redrawn with no rearrangement.
- The first read after the session starts plays nothing. A change is seen at the next read, so it can be up to `monitor.interval_seconds` late.
- A change that arrives during a rearrangement starts a new one from the final state of the one that was playing.

### Animation examples

Each image is an APNG (animated PNG, a PNG file with several frames that browsers play) of the rows on a fictional board with the columns `to-do`, `in-progress`, `in-review` and `done`. Frames were captured every 50 ms from the pane of a Claude Code session in a tmux window, with a test copy changed to reread the board every second. The session state examples repeat one cycle. The others show the first frame for 1 second and the last frame for 1.5 seconds. Apart from `animation-start`, the rearrangement examples have no sessions on the `in-progress` cards, so only the rearrangement changes.

#### `live`

8 `in-progress` cards. One cycle is 6 frames of 250 ms.

<img src="docs/images/animation-live.png" width="500" alt="Rows k1 Checkout (7/34) and k2 Search (0/5). The 8 green cells of the k1 bar go through light shade, medium shade, dark shade and full block and back, offset one character per card. The k1 head symbol takes the same characters. The other cells do not change.">

#### `pending`

8 `in-progress` cards. One cycle is 6 frames of 250 ms.

<img src="docs/images/animation-pending.png" width="500" alt="Rows k1 Checkout (7/34) and k2 Search (0/5). The 8 yellow braille characters of the k1 bar and the head symbol rotate together. The other cells do not change.">

#### `restart`

8 `in-progress` cards. One cycle is 2 frames of 250 ms.

<img src="docs/images/animation-restart.png" width="500" alt="Rows k1 Checkout (7/34) and k2 Search (0/5). The 8 red arrow characters of the k1 bar and the head symbol swap foreground and background every frame. The other cells do not change.">

#### All 6 session states

12 `in-progress` cards, 2 per state. `live`, `pending` and `restart` change; `resume`, `done` and `none` stay. The head symbol is `restart`.

<img src="docs/images/animation-mixed.png" width="500" alt="Rows k1 Checkout (7/38) and k2 Search (0/5). The k1 bar holds 2 cells each of live, pending, restart, resume, done and none, 12 in all. The live, pending and restart cells change and the resume, done and none cells do not. The k1 head symbol is a red arrow.">

#### Delete

The 6th `to-do` card of k1 was deleted. The total goes from 34 to 33.

<img src="docs/images/animation-delete.png" width="500" alt="The k1 head number changes from 7/34 to 7/33. A to-do cell fades through shade and braille characters to blank, and the 8 to-do cells behind it move forward one at a time.">

#### Create

A card was created at the 6th `to-do` place of k1. The total goes from 34 to 35.

<img src="docs/images/animation-create.png" width="500" alt="The k1 head number changes from 7/34 to 7/35. 9 to-do cells move back one at a time starting with the last, leaving a blank, and the new card fades in through braille and shade characters.">

#### Move between columns in a row

The 4th `to-do` card of k1 moved to the 2nd place of `in-progress`. The total does not change.

<img src="docs/images/animation-move.png" width="500" alt="A blue to-do cell of the k1 bar fades out. The cells between it and the 2nd in-progress place move back one at a time, and the same card fades in with the in-progress color. The head number stays 7/34.">

#### Move between rows

The 4th `to-do` card of k1 moved to the 2nd `to-do` place of k2, which is what changing a card's `collection` does.

<img src="docs/images/animation-lane-move.png" width="500" alt="The k1 head number changes from 7/34 to 7/33 and the k2 head number from 0/5 to 0/6. A to-do cell of the k1 bar fades out and the cells behind it move forward. The later cells of the k2 bar move back and the card fades in at the 2nd place.">

#### Reorder in a column

The last `to-do` card of k1 moved to the first place.

<img src="docs/images/animation-reorder.png" width="500" alt="The last cell of the k1 bar fades out, the other 13 to-do cells move back to leave the first to-do place blank, and the card fades in there. The head number stays 7/34.">

#### Delete in a long bar

The 3rd of 200 `to-do` cards of k1 was deleted. 197 cards move in 8 frames, so several move in one frame.

<img src="docs/images/animation-long.png" width="500" alt="The k1 bar has 4 lines. The head number changes from 7/220 to 7/219. A to-do cell fades out and the blank moves toward the end of the bar over 8 frames, with several cards moving forward per frame.">

#### Milestone starts

The first card of k2 moved to `in-progress`, so the progress of k2 changed from `not started` to `in progress`. The card has a `live` session.

<img src="docs/images/animation-start.png" width="500" alt="The k2 head line is inverted for 8 frames, the dim title brightens, and the symbol changes from a hollow circle to a green shade character. The first to-do cell of the k2 bar fades out, the cells move, and it fades in as an in-progress cell.">

#### Milestone finishes

The 5 member cards of k2 finished and k2 moved to `done`. Row k2 is removed and the `no milestone` row stays at 3/11.

<img src="docs/images/animation-finish.en.png" width="500" alt="Rows k1 Checkout, k2 Search (5/5) and no milestone (3/11). The 5 done cells of k2 fade out and row k2 is removed. The cells and the 3/11 of the no milestone row stay as they are.">

#### Collapsing a row

Row k1 was collapsed by clicking `▾ k1` and expanded about 2 seconds later by clicking `▸ k1`. The head numbers stay as they are.

<img src="docs/images/animation-collapse.png" width="500" alt="Rows k1 Checkout (7/34) and k2 Search (0/5). The collapse symbol of k1 changes from ▾ to ▸, the k1 bar is removed and row k2 moves into its place. In the next frame the symbol returns to ▾ and the bar is back. The head numbers do not change.">

### When the pane animates

`Raster` is the Claude Code element that draws a grid of cells and redraws it without running the render hook (`$.ui.blit`). It exists only on the terminal surface. In each row the head symbol and the bar are separate `Raster` elements, and a frame redraws only the ones that changed. A collapsed row has only the `Raster` of the head symbol.

| Situation | Element drawn | Timer |
|---|---|---|
| Terminal, pane of at most 512 columns and bars of at most 256 rows | `Raster` | 100 ms during a rearrangement, 250 ms while a `live`, `pending` or `restart` card exists, otherwise none |
| Terminal, pane over 512 columns or a bar over 256 rows | `Text`, fixed at the first frame | None |
| Desktop, VS Code and mobile surfaces | `Text`, fixed at the first frame | None |
| The pane is behind another tab | Not redrawn | Checks every second whether it is shown again |
| The pane is closed | - | None |

The desktop, VS Code and mobile rows were not checked in those apps. Colors are fixed RGB values, so the dark cell backgrounds stay the same on a light theme.

Measured on a Mac Studio (`Mac17,14`) with Claude Code 2.1.312 in a 200×50 tmux window, using the `uk board --json` output of a board with 557 work cards and 9 rows. CPU is the increase in `ps -o cputime=` divided by the measured time, and output is the byte count received by `tmux pipe-pane`. The CPU of the terminal app itself is not included.

| State | Measured for | `claude` process CPU | Output to the terminal |
|---|---|---|---|
| Timer off | 30 s | 0.50% | 10 B/s |
| 250 ms interval (3 `live` cards) | 30 s, twice | 2.10%, 2.20% | 852 B/s, 854 B/s |
| Rearrangements with no pause: test `board` output changed the card order every second, with the interval set to 1 second (the `config.json` minimum is 10) | 30 s | 5.50% | 1672 B/s |

In a 15-minute run of two sessions side by side, the session repainting every 250 ms used 2.05% CPU and its RSS (resident memory) went from 438 MB to 486 MB. The session with the timer off used 0.43% CPU and its RSS went from 426 MB to 449 MB. Runs longer than 15 minutes were not measured.

## Session flow pane

A second pane, opened separately from the board monitor. It draws the cards of one milestone group as nodes joined by their `depends_on`, together with card session states and the messages between sessions. Open it with `/kanban-flow`; it does not open by itself when a session starts. `uk flow --json` provides the values, and the pane rereads them every `monitor.interval_seconds` only while it is open.

| Row | What it shows |
|---|---|
| Header | Refresh time, main session name, running card sessions / `run.max_parallel`, the progress of the selected group, days since its first session started, finished / total. With no group selected, the first `in progress` group is selected. When `depends_on` has a cycle, a `cycle k1 → k6 → k1` line is added |
| Controls | `‹` `›` select the group, `↓` `→` vertical or horizontal layout, `−` `+` one-line or three-line nodes. The selected buttons are inverted |
| Nodes and lines | One node per card. The border takes the column color and the state symbol is the board monitor's. When three-line nodes exceed the pane width the pane uses one-line nodes; a group that does not fit even then is drawn as list rows like `k1 → k2, k3` |
| Node detail | Shown after clicking a node: column, session verdict, commit count, start and last activity times, cards before (`depends_on`) and after, every line of the last `result` comment (or `progress`), and the transcript path. Lines are not cut; they wrap at the pane width. The comment body is the value `uk flow` cut at 1000 characters. `open` opens the card file in the operating system's default app, and `show in folder` opens the file manager with the file selected: `open` and `open -R` on macOS, `explorer.exe <path>` and `explorer.exe /select,<path>` on Windows (no shell), `explorer.exe` with the path converted by `wslpath -w` on WSL, and `xdg-open` and freedesktop `FileManager1.ShowItems` on Linux (a file manager without it gets `xdg-open` on the folder). On failure that command's stderr appears below the details. A session running on the hosted server opens nothing. Checked on macOS only (2026-11-27); Windows, WSL and Linux were not run When the verdict is `resume` or `restart` there is a `uk recover k<id>` button; pressing it shows that command's exit code and last output line below |
| Recent messages | Shown when no node is selected: the last 10 of card comments and messages between sessions, in time order |
| Hover tooltip | Pointing at a node shows the full card title, the first line of the last `progress` and the times |

The selected group, layout direction, node size and selected card are stored per board and survive `/reload-plugins`.

The sending side records messages between sessions. When the model in a session with this plugin sends a message with the SendMessage tool and it is delivered, the `session.send` hook runs `uk message-log`, which appends one `{ at, to, text }` line to `.uhd-kanban/message-log/<sender session id>.jsonl`. Undelivered messages and messages the model did not send (`origin.kind` other than `model`) are not recorded. The receiving side records nothing because `session.receive` carries no sender session id (2026-11-20, Claude Code 2.1.329). When `uk flow` reads the files it turns session ids into session names (`k<id>`, the main session name, or `name` from `claude agents --json`).

### Placing the panes in pane-grid cells

With [pane-grid](https://github.com/hwanyong/pane-grid) 0.6.0 or later, the two panes can be placed in separate cells.

| Pane | Member id | Command |
|---|---|---|
| Board monitor | `uhd-kanban` | `/grid place uhd-kanban <cell>` |
| Session flow | `uhd-kanban.flow` | `/grid place uhd-kanban.flow <cell>` |

Placing a pane in a cell closes its own pane. An empty cell's picker lists the two member ids separately. The session flow cell declares `hovers:`, so its tooltips appear even while another cell is active; meanwhile only that cell's title row is left as the area that activates the cell.

The design and verification notes are in [`docs/session-flow-view.md`](docs/session-flow-view.md).

## Requirements

- Claude Code 2.1.312 or later (the hooks module API was checked against this version)
- Node.js 21 or later on `PATH` (`Object.groupBy`)
- Only to start `service:` tagged cards: the executor. For agy and codex, peer-bridge 0.9.0 or later (`pbridge`, which has `pbridge card`; 0.11.0 or later for a board whose codex profiles set `profile`) and the service's CLI; for claude-peer, a `claude-peer` that has `claude-peer card` (claude-peer 0.2.1 or later; 0.2.1 is the first version on npm with the `card` command)
- Only to start route cards (`service:@<route>`): `pbridge` of peer-bridge 0.11.0 or later on `PATH` (the release whose `pbridge doctor` prints `schema_version` 1). The requirement for service cards stays as in the line above
- Only when a peer-bridge peer is registered as the main (`uk main --set <handle> --peer-bridge`): `pbridge` on the `PATH` of the card sessions and the main session (checked with peer-bridge 0.9.0)
- Nothing else to install: no Docker, no database, no npm packages. `git` is used only when the project is a git repository (moving a card that git tracks also records the rename in the git index).
- Developed on macOS. Windows was checked on 2026-12-17 on Windows 11 ARM64 (Node.js 26.10.0, Git for Windows 2.56.1, peer-bridge 0.11.6) with a test `claude` command installed by npm in place of Claude Code: all 21 `uk` commands (`recover` and `migrate` with `--dry-run` only), eight `uk comment` runs at once on one board and on eight boards, the `uk run` of a Claude Code card, and the `uk run --dry-run` of a route card. Not checked on Windows: the board monitor mod and the session flow pane, real `claude --bg` sessions, service cards (agy, codex, claude-peer), and Windows on x64. Linux has not been checked.
- On Windows, `claude`, `pbridge` and `claude-peer` installed by npm are `<name>.cmd` files. uk reads the script named in the last line of the `.cmd` and runs it with Node.js instead of going through `cmd.exe`, so `& | < > % ^` in a card body reach the program unchanged (`lib/spawn-target.mjs`). A `.cmd` or `.bat` that npm did not make is not run.

## Usage notes

- **A control character in a card title stops board edits.** While the `title` of any card contains a control character, `uk check` reports a violation and commands that change the board refuse to run. When every violation belongs to that card, fix it with `uk set <id> --title <new title>`. When other cards have violations too, edit `title` in that card's frontmatter directly and run `uk check` again. The title part of the file name must still match `title`.
- **The rendered pane has not been tested with such a title.** uk drops a `title` that breaks a value rule when it reads the board, so that card's title is null in `uk board --json` and `uk flow --json`, and the pane leaves the title empty. The JSON output was verified. The pane on screen was not.
- **`.uhd-kanban/main.json` holds a session name on this Mac.** uk creates `.uhd-kanban/.gitignore`, which keeps `main.json`, `lock/`, `lock.new-*`, `lock.old-*`, `lock.break-*`, `outbox/`, `message-log/`, `delivered.json`, `delivered.json.*.tmp`, `delivered/` and `turns/` out of version control (the project's own `.gitignore` is not edited). Any uk command rewrites that file when it is missing or different. A `main.json` pulled from another computer names a session that does not exist on this one, so it is not tracked. Files left in the `outbox/` used up to 0.39.0 are not read by uk 0.40.0.
- **Uncaught exceptions are not filtered.** Control characters are removed from what commands write to stdout and stderr. When a command ends with an uncaught exception, Node.js prints the error to stderr without going through that filter, so control characters in the error message are output as they are.

## FAQ

### What is uhd-kanban?

A Claude Code plugin that stores a Kanban board as Markdown files inside the project and lets the main Claude Code session hand each card to its own background session. It contains two skills (`uhd-kanban` and `delegate`) and a hooks module that draws the board monitor pane.

### Does it need Docker, a server, a database or an account?

No. The board is the `kanban/` directory and `.uhd-kanban/` configuration. Commands are a Node.js script that reads and writes these files and imports only Node.js built-in modules, so there is no `npm install` and no container.

### How is it different from a hosted issue tracker?

The board is part of the repository, so cards are versioned with the code and Claude sessions read and write them with file commands. A hosted tracker keeps cards outside the repository and needs an API and an account.

### How many card sessions can run at the same time?

Three by default. Set `run.max_parallel` in `.uhd-kanban/config.json` to another positive integer, or to `-1` for no limit. `uk run` refuses to start a card when the limit is reached and exits with code 1.

### Can I set environment variables for card sessions?

Put an object of name → string value in `run.env` of `.uhd-kanban/config.json` (for example `"env": { "MY_TOOL_MODE": "off" }`). The card sessions that `uk run` and `uk recover` start get those values in their Bash tool and hooks. Environment variables of the shell that runs `uk run` do not reach card sessions.

### Can card sessions run on a local LLM or another gateway?

Put the path of the Claude Code settings file the main session was started with in `run.settings` of `.uhd-kanban/config.json` (every card on the board) or in `models.<profile>.settings` of `.uhd-kanban/profiles.json` (cards with that `model:` tag), for example `"settings": "~/.claude/profiles/strata.json"`. `uk run` and `uk recover` read that file, lay `run.env` over its `env`, and pass the result with `claude --settings`. That JSON always has `worktree.baseRef`, `head` by default, so the card session's worktree starts from the local HEAD rather than the remote default branch. If the main session's shell has a gateway variable such as `ANTHROPIC_BASE_URL` and no settings the card session reads has a gateway, `uk run` does not start the session and exits with code 1. Started that way, Claude Code would end the session with "No LLM gateway".

### Can I edit cards by hand?

You can edit the card body (the part before `## Comments`) and then run `uk check`. Change frontmatter, file names and columns with `uk new`, `uk set`, `uk move` and `uk order`, and add comments with `uk comment`.

### Can I add columns or card types?

Yes. Add lines to `columns` in `.uhd-kanban/config.json` to put a column between the default ones, or to create a new type with columns that only it passes. [Adding columns and types](#adding-columns-and-types) has the steps and the limits.

### What happens when a card session stops?

`uk board` and the pane show it as stopped. `uk recover` resumes it with `claude --bg --resume`, writes the new session id to the card, and adds an `assign` comment. The same holds for a card whose session was left in `state failed` by a Mac reboot. A session that worked in a worktree resumes in that worktree. A card that came back from review is resumed with `uk recover --force k<id>`.

### Why does a card not move to `done` when its session ends?

`done` in the pane legend is a session state, and the `done` column is where a card sits. The tool does not move a card because its session ended. A card session moves the card to its `run.finish` column before it ends (by default `in-review` for task, bug and decision). If it ended without moving the card, the main session reads the result comment and decides. If work remains, resume it with `uk recover --force k<id>`. If the work has to wait for another card, add that card with `uk set --add-depends` and move the card back to `to-do`.

### Where do card session reports go after the main session moves to a new session?

The new session takes them, once `uk main --set` has run in it. Card prompts and comments carry the role name `main`, and the main session takes comments under the recipient name `main`, so the new session continues the delivery record too (`main` in `.uhd-kanban/delivered.json`). Comments the old session already received do not come again to the new one. Card sessions started by 0.8.1 or earlier have the old session name in their prompt, so they keep reporting to that name.

### Does it work with git worktrees?

Yes. When a command runs inside a git worktree, it uses the board of the main worktree, so card ids and order numbers stay in one place.

### Which board does a command use from a subdirectory or from outside the project?

`uk` walks up from the cwd and uses the first directory that has `.uhd-kanban/config.json`, so it uses the same board from any subdirectory of the project. If there is no board above the cwd, it uses the calling Claude Code session (`CLAUDE_CODE_SESSION_ID`) to search two more places, in this order.

1. The board that registers that session as its main session (`session` in `.uhd-kanban/main.json`). A main session that moved out of its board with `/cd` still uses its own board. The list of board roots used on this Mac is `~/.claude/uhd-kanban/boards.json` (under `CLAUDE_CONFIG_DIR` when set), filled each time a command runs on a board.
2. The board above the directory the session was started in (`cwd` in `claude agents --json`). A session that runs `cd $CLAUDE_JOB_DIR/tmp` in Bash and then calls `uk` still uses its own board.

If neither exists it exits with code 3, for example in a session started in a directory that holds several projects and registered as no board's main session. The board monitor pane searches in the same order; when it finds nothing it says so in its cell and searches again on the next turn.

Boards must not overlap. `uk init` refuses inside another board, in a directory whose immediate subdirectories have a board, and in the home directory. `uk check` reports boards that already overlap on stderr.

### Can the main session still edit files when I ask it to?

Yes. The edit guard asks instead of refusing. Approve the confirmation prompt for that request.

## Credits

Written from scratch in Node.js ESM with reference to [mattjoyce/kanban-skill](https://github.com/mattjoyce/kanban-skill) (commit b86a6ec, Apache-2.0).

## License

[MIT](plugins/uhd-kanban/LICENSE)

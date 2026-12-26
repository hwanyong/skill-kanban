---
name: uhd-kanban
description: 프로젝트의 칸반 보드(`kanban/` 의 카드 `.md` 파일)를 읽고 고친다. 카드 만들기 · 열 옮기기 · 순서 바꾸기 · 코멘트 · 아카이브 · 카드를 `claude --bg` 세션으로 실행하기 · 멈춘 세션 이어 가기. "칸반", "카드 만들어", "k123 옮겨", "보드 정리", "카드 실행", "inbox 확인" 같은 요청이거나 프로젝트 루트에 `.uhd-kanban/` 이 있으면 연다. English triggers: "kanban", "create a card", "move k123", "clean up the board", "run the card", "check inbox", "migrate the board".
---

# uhd-kanban

보드는 프로젝트마다 한 벌이다. 카드 하나가 `.md` 파일 하나이고, 열(상태)은 디렉터리 이름이, 열 안의 순서는 파일 이름의 순서 번호가 갖는다. 파일 이름순으로 정렬하면 보드의 차례가 된다.

명령은 모두 이 파일이 있는 디렉터리의 `bin/uhd-kanban.mjs` 다. 아래에서 `uk` 는 `node <이 스킬의 base directory>/bin/uhd-kanban.mjs` 를 줄여 적은 것이다. 프로젝트 안 어느 디렉터리에서 불러도 된다. 루트는 `.uhd-kanban/config.json` 이 있는 디렉터리이고, git worktree 안에서 부르면 주 worktree 의 루트를 쓴다. cwd 위에 보드가 없으면 `uk` 를 부른 세션(`CLAUDE_CODE_SESSION_ID`)을 메인 세션으로 등록한 보드(`.uhd-kanban/main.json`)를 쓰고, 그것도 없으면 그 세션을 띄운 디렉터리(`claude agents --json` 의 `cwd`)에서 다시 찾는다. 그래서 `/cd` 로 보드 밖에 옮긴 메인 세션이나, Bash 에서 `$CLAUDE_JOB_DIR/tmp` 처럼 프로젝트 밖으로 `cd` 한 뒤에 부른 세션도 자기 보드를 쓴다.

종료 코드는 0 성공 · 1 규칙 위반이나 실행 실패 · 2 사용법 오류 · 3 부른 디렉터리 위에 보드가 없음이다. 4 는 `uk inbox k<id> --turn` 만 내고, 카드가 `run.status` 열을 떠났고 넘길 코멘트가 없다는 뜻이다(실행기가 그 세션을 끝낸다). 5 는 이름 없이 실행한 `uk inbox --pull` 만 내고, 이 세션이 `claude agents --json` 에 이름으로 없다는 뜻이다. 1 이면 stderr 의 문제 목록을 읽고 고친다. 명령이 받지 않는 플래그 · 인자, 값을 받지 않는 플래그의 `--이름=값`, 값이 빠진 플래그는 명령을 실행하기 전에 2 로 끝나고 아무것도 바꾸지 않는다. `--help` · `-h` 는 어느 명령에 붙여도 사용법만 내고 0 으로 끝난다. 명령의 사용법을 알아보려고 그 명령을 실행하지 않는다.

## 지킬 것

1. **frontmatter · 파일 이름 · 디렉터리는 명령으로만 바꾼다.** 순서 번호 · id · 상태가 파일 이름과 frontmatter 에 나뉘어 있고, 명령은 잠금(`.uhd-kanban/lock/` 디렉터리) 안에서 둘을 함께 바꾼다. 파일을 직접 옮기거나 이름을 바꾸지 않는다.
2. **코멘트는 `uk comment` 로만 쓴다.** 번호 · 머리 줄 형식을 명령이 정한다.
3. **카드 본문(`## Comments` 앞)을 직접 고쳤으면 `uk check` 를 실행한다.** 종료 코드 0 이 나와야 한다.
4. **`uk comment` 는 카드에 코멘트를 쓰기만 하고 받는 세션에 보내지 않는다. SendMessage 도구 · `pbridge send` 로 따로 알리지 않는다.** 받는 세션이 보드에서 가져간다. Claude Code 세션은 보드 모니터 mod 가 턴이 끝날 때와 `monitor.interval_seconds`(보드가 없는 세션은 60초)마다 실행하는 `uk inbox --pull` 로, 실행기 카드 세션은 실행기가 턴마다 실행하는 `uk inbox k<id> --turn` 으로, 아직 띄우지 않은 카드 세션은 `uk run` 의 첫 프롬프트로 받는다. 이 세션 앞으로 온 코멘트는 그 번호와 읽을 명령(`uk inbox <이름> --refs …`, 다른 보드의 것이면 `--board-key <key>` 가 붙고 그 명령이 첫 줄에 보드 루트를 낸다)이 다음 입력으로 온다. 그 명령으로 코멘트 글을 읽는다. 그 입력에는 uk 가 검사한 값(카드 id · 코멘트 번호 · kind · 보낸 이름)과 읽을 명령만 있고 코멘트 글은 없다. 보드 모니터 mod 가 넣는 입력은 사용자 자리의 user 메시지로 들어가기 때문이다. `uk comment` 가 낸 `#` 줄(`# <이름>: claude agents --json 에도 보드의 카드 세션 이름에도 없다 …` · `# main: 메인 세션이 등록되지 않았다 …`)은 받는 이름을 잘못 적었거나 받을 세션이 없다는 뜻이므로 사용자에게 알린다.
5. **본문과 코멘트에서 낱말 `ultracode` 는 감싸서 쓴다.** 백틱 · `[ ]` · `" "` · `' '` 중 하나로 감싼다. 감싸지 않은 낱말은 그 본문을 프롬프트로 받은 세션을 Workflow 로 바꾼다. 트리거로 쓸 때만 본문 첫 줄에 `ultracode` 한 줄을 두고 카드에 `ultracode` 태그를 단다. 둘 중 하나만 있으면 `check` 가 위반으로 알린다.

## 파일 배치

| 경로 | 내용 |
|---|---|
| `.uhd-kanban/config.json` | 출력 · 카드 세션 프롬프트의 언어(`locale`: `ko` · `en`. 없으면 `LC_ALL` → `LC_MESSAGES` → `LANG`) · 열 · 처음 열(`initial`) · 첫 카드 번호(`ids.start`) · 순서 번호 · 의존성(`gate` · `resolved` · `abandoned`) · 코멘트 kind · 아카이브 · `run`(`status` · `max_parallel` · `finish` · `env`) · `monitor` 설정 · 보드 형식 `format`(없으면 1. 0.24.0 의 `uk init` 은 2 를 적는다) |
| `.uhd-kanban/profiles.json` | 프로필 표(형식 2 · 3 보드는 지난 이름 `profiles.v2.json`). `models` 는 `model:` 태그의 프로필 이름을 `claude --model` 값으로 바꾸고, `services` 는 `service:` 태그 카드의 서비스마다 `model:` · `effort:` 태그가 받는 값이며, `routes` 는 `service:@<route>` 카드를 띄울 서비스 · 모델 후보의 차례다(없어도 된다). 형식 2 · 3 보드의 `profiles.v2.json` 은 `uk migrate` 가 `profiles.json` 으로 옮긴다 |
| `.uhd-kanban/main.json` | 카드 세션이 보고하는 메인 세션의 이름 · session id · 등록 시각. `uk main --set` 이 쓰고, 없으면 `uk run` · `uk recover` 가 세션을 띄운 뒤 그 명령을 부른 세션으로 쓴다. 메인이 peer-bridge 피어이면 session 대신 `"bridge": "peer-bridge"` 다(`uk main --set <handle> --peer-bridge`) |
| `kanban/<n>-<status>/<순서 번호>-k<id>-<제목>.md` | 열 안의 카드. 예: `kanban/1-to-do/0010-k457-로그인-오류-재현.md` |
| `kanban/archived/<YYYY-MM>/<YYYY-MM-DD>-k<id>-<제목>.md` | 아카이브한 카드. 날짜는 그 카드가 마지막 열에 들어간 날짜(`status_history` 의 마지막 항목, 그 키가 없는 옛 카드는 `completed_at`)다 |

열 디렉터리는 카드가 처음 들어갈 때 생기고, 마지막 카드가 나가면 지워진다. 숨김 파일(`.DS_Store` 등)이 남은 디렉터리는 지우지 않는다.

기본 열 여섯 개(`templates/config.json`). 디렉터리 번호 5 · 7 · 9 는 비어 있다. 0.46.0 까지 있던 `5-decided`, 0.45.0 까지 있던 `7-implemented`, 0.47.0 까지 있던 `9-active` 의 번호이고, 기존 보드의 `8-cancelled` 디렉터리 이름을 바꾸지 않으려고 비워 둔다. `6-open` 은 0.47.0 까지 있던 `6-planned` 의 번호를 쓴다:

| 디렉터리 | status | 둘 수 있는 type | 뜻 |
|---|---|---|---|
| `1-to-do` | `to-do` | task · bug · decision | 아직 시작하지 않은 일 |
| `2-in-progress` | `in-progress` | task · bug · decision | 세션이 진행 중인 일 |
| `3-in-review` | `in-review` | task · bug · decision | 카드 세션이 `[result]` 를 남기고 메인 세션의 검토를 기다리는 일 |
| `4-done` | `done` | task · bug · decision · milestone | 끝난 일 |
| `6-open` | `open` | milestone | 열린 milestone. 진행 정도는 열이 아니라 소속 카드의 열에서 계산한다 |
| `8-cancelled` | `cancelled` | task · bug · decision | 하지 않기로 한 일 |

type 마다 카드가 지나는 열과 옮기는 쪽은 다음과 같다. 메인 세션의 판정 기준은 `../delegate/SKILL.md` 「열 옮기기」가 갖는다.

| type | 열의 차례 | 옮기는 쪽 |
|---|---|---|
| task · bug · decision | `to-do` → `in-progress` → `in-review` → `done`. 그만두면 `cancelled`(정하지 않기로 한 결정 포함). decision 은 메인 세션이 `in-review` 에서 결정을 검토하고 반영 카드를 만든 뒤 `done` 으로 옮긴다. 반영했는지는 반영 카드의 `depends_on` 과 그 카드의 열이 갖는다 | `in-progress` 는 `uk run`, `in-review` 는 카드 세션이 `[result]` 뒤에(`run.finish`), `done` · `cancelled` 는 메인 세션 |
| milestone | `open` → `done` | `done` 은 메인 세션(소속 카드가 모두 끝나면 `uk check` 가 알린다). 끝나지 않은 소속 작업 카드가 있으면 `uk move` 가 `--force` 로도 옮기지 않고, 카드마다 소속에서 빼는 `uk set` 명령을 낸다. `uk run` 은 milestone 을 띄우지 않는다(`in-progress` 가 받지 않는다) |

milestone 의 진행 정도는 열로 저장하지 않고 `uk board` · `uk flow` 가 소속 작업 카드(아카이브 포함)의 열에서 계산한다(`lib/lanes.mjs` 의 `boardLanes`). 0.47.0 까지는 `planned` · `active` 열로 저장했고, 소속 카드의 열과 어긋날 수 있었다.

| 진행 정도 | 조건 | `uk board` 의 표시 |
|---|---|---|
| `not_started` | 소속 작업 카드가 모두 활성이고 그 type 의 `initial` 열에 있다. 소속 카드가 없는 milestone 도 여기다 | `시작 전` |
| `started` | 나머지 | `진행 중` |
| `finished` | 소속 작업 카드가 하나 이상이고 모두 끝났다(`dependencies.resolved` · `abandoned` 의 열) | `모두 끝남` |

카드의 type 은 frontmatter 의 `type` 이고 열을 옮겨도 바뀌지 않는다. `cancelled` 열의 decision 카드는 `type: decision` 으로 남으므로 따로 이력을 적지 않는다.

세 가지 설정이 이 차례를 정한다. 키가 없는 보드(이 키보다 먼저 만든 보드)는 괄호 안의 코드 기본값을 쓴다(`lib/project.mjs`).

| 키 | 하는 일 |
|---|---|
| `run.finish` | type → status. 카드 세션이 `[result]` 를 남긴 뒤 `uk move` 로 카드를 그 열로 옮기라는 줄을 `run` 프롬프트에 붙인다. 없는 type 은 메인 세션이 옮긴다(`{"task":"in-review","bug":"in-review","decision":"in-review"}`) |
| `dependencies.abandoned` | 다시 끝나지 않는 status. `resolved` 와 겹칠 수 없다. 이 열로 옮기면 `move` 가 그 카드를 기다리는 카드와 고칠 명령을 낸다(`["cancelled"]`) |
| `initial` | type → status. `uk new` 가 `--status` 없이 카드를 둘 열이다. 없는 type 은 `--status` 로 준다(`{"task":"to-do","bug":"to-do","decision":"to-do","milestone":"open"}`). `columns` 의 차례로 정하지 않는다. `done` 이 milestone 을 받으므로 차례로 정하면 `open` 보다 `done` 이 먼저다 |

## 카드

```markdown
---
id: 457
type: task
title: 로그인 오류 재현
priority: high
tags: [model:deep, effort:high]
depends_on: [455]
created_at: 2026-10-29T08:00:00Z
updated_at: 2026-10-29T09:10:00Z
---

본문. `uk run` 이 이 부분을 세션 프롬프트로 쓴다.

## Comments

### c1 [assign] from=user to=k457 at=2026-10-29T09:00:00Z

claude --bg 로 시작했다. session=… model=opus(model:deep) effort=high
```

| 키 | 값 |
|---|---|
| `id` | 정수. 파일 이름의 `k<id>` 와 같다. 아카이브한 카드까지 포함해 가장 큰 id + 1 이 다음 id 다. 그 값이 `config.json` 의 `ids.start`(없으면 1)보다 작으면 `ids.start` 가 다음 id 다 |
| `type` | `task` · `bug` · `decision` · `milestone` 중 그 열이 허용하는 것 |
| `priority` | `critical` · `high` · `medium` · `low` |
| `tags` | 문자열 목록. `model:` · `effort:` · `ultracode` · `service:` · `on:` 은 아래 「실행」의 규칙을 따른다 |
| `depends_on` | 기다리는 카드 id 목록. `dependencies.gate` 의 열(`in-progress` · `in-review` · `done`)로 옮길 때 그 카드가 모두 `dependencies.resolved` 의 열(`done`)에 있거나, 그 열에서 아카이브됐어야 한다. 아카이브한 카드는 `status_history` 의 마지막 항목의 열로 판정하고, 그 키가 없는 옛 아카이브 카드는 끝난 것으로 본다. `--force` 로 건너뛴다. `dependencies.abandoned` 의 열(`cancelled`)에 있는 카드는 끝나지 않으므로, 그 카드를 기다리는 카드는 `uk set --remove-depends` 로 의존을 지우거나 함께 그만둔다 |
| `collection` | 이 카드가 속한 milestone 카드의 id 목록. `uk new --collection` · `uk set --add-collection` 은 milestone 카드만 받는다. 비면 키를 쓰지 않는다. `uk board` 와 보드 모니터 pane 은 이 값으로 카드를 milestone 행에 묶는다 |
| `completed_at` | `archive.columns` 가운데 `dependencies.resolved` 인 열(`done`)에 들어갈 때 적히고 그 열에서 나가면 지워진다. `cancelled` 는 `archive.columns` 에 넣어도 적히지 않는다 |
| `status_history` | 카드가 열에 들어간 시각과 그 열의 status 목록. 항목 하나가 `<ISO 8601 UTC> <status>` 문자열이다. `uk new` 가 첫 항목을, 열을 바꾸는 `uk move` · `uk run` · `uk recover` 가 다음 항목을 적는다(`lib/history.mjs`). 0.10.0 보다 먼저 만든 카드에는 키가 없고 다음 이동부터 쌓인다. `uk check` 는 마지막 항목이 지금 열(아카이브한 카드는 `archive.columns` 의 열)과 다르면 위반으로 알린다 |
| `session` · `session_started_at` · `session_host` | `uk run` · `uk recover` 가 적는 세션 id, 그 세션의 시작 시각, 세션이 도는 기계(기계 id 의 해시 12자리) |
| `session_executor` · `session_service` | `service:` 태그 카드를 띄운 실행기(`peer-bridge` · `claude-peer`)와 서비스(`agy` · `codex` · `claude-peer`). `uk run` · `uk recover` 가 적고, Claude Code 로 띄운 카드에서는 지운다. 판정은 이 실행기의 세션 목록으로 하므로 띄운 뒤 `service:` 태그를 바꿔도 그 세션을 찾는다(`lib/executors/index.mjs` 의 `sessionExecutor`). 지원을 뺀 서비스(`lib/services.mjs` 의 `RETIRED_SERVICES`)를 그 서비스를 띄우던 실행기와 함께 적은 기록도 위반이 아니다(`recordedServices`) |
| `session_model` · `session_effort` | route 카드(`service:@<route>`)를 띄울 때 고른 후보의 uk 프로필과 effort. `uk run` 이 적고(effort 가 없는 후보면 `session_effort` 를 지운다), `uk recover` 는 후보를 다시 고르지 않고 이 값과 `session_service` 로 이어 간다. 기록한 uk 프로필 · effort 가 지금 표에 없으면 그 카드만 「이어 갈 수 없다」다. route 카드가 아닌 카드에 있으면 위반이고, `uk set` 이 route 태그를 뺄 때 두 키를 함께 지운다 |

상태와 순서는 frontmatter 에 적지 않는다.

## 명령

자리는 `--top` · `--bottom` · `--before <k id>` · `--after <k id>` 중 하나이고 기본은 `--bottom` 이다. 카드는 `k457` 또는 `457` 로 가리킨다.

| 명령 | 하는 일 |
|---|---|
| `uk init [--dir <경로>] [--locale ko\|en] [--id-start <k id>]` | `.uhd-kanban/`(config.json · profiles.json)과 `kanban/` 을 만든다. config.json 에 `"format": 4` 를 적는다. `--id-start` 는 첫 카드 번호이고 config.json 의 `ids.start` 에 적는다(없으면 1. 옛 보드의 카드 번호가 문서에 남아 있는 새 보드에서 그 번호와 겹치지 않게 쓴다). `--locale` 이 없으면 그때의 환경 변수(`LC_ALL` → `LC_MESSAGES` → `LANG` 중 처음 비지 않은 값. `ko` 로 시작하면 `ko`, 아니면 `en`)로 정해 config.json 에 적는다. 이미 있거나, 다른 보드 안이거나, 바로 아래 디렉터리에 보드가 있거나(그 디렉터리가 이 저장소의 linked worktree 면 세지 않는다), 홈 디렉터리이거나, git worktree 안이고 주 worktree 에 보드가 있으면 바꾸지 않고 종료 코드 1 |
| `uk migrate [--dry-run]` | 옛 보드를 지금 형식(형식 4)으로 바꾼다. 0.4.0 까지 만든 보드의 코멘트 kind 를 영어 id 로 바꾸고 config.json 에 `"locale": "ko"` 를 넣는다. 형식 2 · 3 보드는 `.uhd-kanban/profiles.v2.json` 을 `.uhd-kanban/profiles.json` 으로 옮긴다. 프로필 표에 `services` 가 없으면 `templates/profiles.json` 의 `services` 를 더한다. 형식 2 까지의 보드는 0.41.0 까지의 `uk inbox` 가 답함으로 센 `question` 마다 답으로 본 뒤 코멘트의 머리 줄 `re` 에 그 번호를 적는다. 0.39.0 까지 쓰던 전달 파일(`.uhd-kanban/` 의 `outbox/` · `delivered/` · `turns/`)이 있으면 그 기록을 `.uhd-kanban/delivered.json` 에 옮기고 세 디렉터리를 지운다. `outbox/` 의 알림은 전달하지 않는다. config.json 에 템플릿에서 없앤 열(0.45.0 까지의 `implemented`, 0.46.0 까지의 `decided`, 0.47.0 까지의 milestone 열 `planned` · `active`)이 있으면 그 열을 빼고 합칠 열에 합친다. `implemented` · `decided` 는 `done` 에, `planned` · `active` 는 `open` 에 합치고, `open` 열이 없으면 `6-open` 디렉터리로 만든다(다른 열이 `6-open` 을 쓰고 있으면 아무것도 바꾸지 않고 종료 코드 1). `dependencies` · `archive.columns` · `initial` · `run.status` 에 적힌 그 status 는 합칠 열의 status 로 바꾼다. `run.finish` 의 `decided` 는 `in-review` 로 바꾸고 `in-review` 열의 types 에 `decision` 을 더한다. 그 열의 카드는 합칠 열 맨 아래로 옮기고(`open` 에는 0.47.0 까지 pane 의 행 차례대로 `active` 카드를 먼저 옮긴다), 모든 카드(아카이브 포함)의 `status_history` 에서 그 status 를 합칠 열의 status 로 바꾼다. 바꾼 결과 이웃한 두 항목이 같은 status 면 앞 항목만 남기고, 마지막 항목이 `done` 이면 `completed_at` 을 그 항목의 시각으로 적는다. `status_history` 가 없는 카드는 옮긴 시각의 항목을 적는다. config.json 에 `"format": 4` 를 적는다. 다시 실행해도 바꿀 것이 없으면 아무것도 쓰지 않는다 |
| `uk locale` | 이 디렉터리에서 쓸 출력 언어(`ko` · `en`)를 낸다 |
| `uk check` | config.json · 프로필 표(profiles.json, 형식 2 · 3 은 profiles.v2.json)와 모든 카드를 검증한다. 파일은 바꾸지 않는다. 열린 milestone 인데 소속 카드가 모두 끝난 milestone 과, 끝나지 않은 작업 카드 가운데 `collection` 의 milestone 이 모두 닫혔거나 아카이브된 카드(보드 모니터의 어느 행에도 나오지 않는다)를 stderr 로 알린다. 이 보드가 홈 디렉터리이거나, 다른 보드 안이거나, 바로 아래 디렉터리에 보드가 있으면(`lib/root.mjs` 의 `overlappingBoards`. 그 디렉터리가 이 저장소의 linked worktree 면 세지 않는다) 그것도 stderr 로 알린다. 0.39.0 까지 쓰던 전달 파일(`outbox/` · `delivered/` · `turns/`)이나 템플릿에서 없앤 열(`implemented` · `decided` · `planned` · `active`)이 남아 있으면 `uk migrate` 를 실행하라고 stderr 로 알린다. 이 알림은 모두 종료 코드를 바꾸지 않는다 |
| `uk new --type <type> --title <제목> [--status <status>] [--priority medium] [--tags a,b] [--depends k1,k2] [--collection k1] [--body-file <경로>] [자리]` | 카드를 만든다. `--status` 가 없으면 `initial` 의 열에 둔다. `--collection` 에는 열린 milestone(`open` 열)만 적는다 |
| `uk move <k id> <status> [자리] [--force]` | 다른 열로 옮긴다. `dependencies.abandoned` 의 열로 옮기면 그 카드를 기다리는 카드마다 `set --remove-depends` 명령과(그 열이 그 type 을 받으면) 함께 그만두는 `move` 명령을 낸다. milestone 을 `done` 으로 옮길 때 끝나지 않은 소속 작업 카드가 있으면 `--force` 로도 옮기지 않고 카드마다 `set --remove-collection` 명령을 낸다 |
| `uk order <k id> <자리>` | 같은 열 안에서 자리를 바꾼다. 카드 내용은 바뀌지 않는다 |
| `uk renumber <status>` | 그 열의 순서 번호를 지금 차례대로 `order.step` 간격으로 다시 매긴다 |
| `uk set <k id> [--title] [--priority] [--add-tag a,b] [--remove-tag a,b] [--add-depends k1] [--remove-depends k1] [--add-collection k1] [--remove-collection k1]` | 제목 · 우선순위 · 태그 · `depends_on` · `collection` 을 바꾼다. 준 목록만 고친다. 제목이 바뀌면 파일 이름도 바뀐다. 보드의 위반이 모두 그 카드의 것이면, 쓴 뒤 그 카드의 위반이 줄고 새 위반이 없을 때만 쓴다(다른 쓰는 명령은 위반이 있으면 거절한다) |
| `uk archive [--dry-run]` | `archive.columns` 열에 들어간 뒤(`status_history` 의 마지막 항목, 없으면 `completed_at`) `archive.after_days`(기본 7)일이 지난 카드를 `kanban/archived/<YYYY-MM>/` 로 옮긴다 |
| `uk comment <k id> --kind <kind> --to <이름>[,<이름>] [--re c<번호>[,c<번호>…]] [--from <이름>] (--text <글> \| --text-file <경로>)` | 코멘트를 덧붙인다. 받는 세션에 보내지 않는다(위 4). `question` 에 답하는 코멘트는 `--re c<그 question 번호>` 를 붙인다. 형식 3 이상 보드에서는 그 값이 머리 줄의 `re` 가 되고 그 question 이 답함이 된다. 가리킨 코멘트가 없거나 `question` 이 아니면 쓰지 않고 종료 코드 1 이다. 형식 2 까지의 보드에서는 `re` 를 적지 않고 `# --re: <이유>` 줄을 낸다. 받지 못할 받는 이름에는 `# <이름>: <이유>` 줄을 낸다. `k<id>` · `main` · `user` 가 아닌 받는 이름은 이 보드의 루트와 함께 `<Claude 설정 디렉터리>/uhd-kanban/recipients.json` 에 적는다. 그 이름의 세션이 이 보드 밖 디렉터리에서 돌아도 `uk inbox --pull` 이 이 보드를 읽게 하려는 것이다 |
| `uk message-log [--session <session id>]` | stdin 의 JSON(`{ to, text, agent_id? }`) 하나를 `.uhd-kanban/message-log/<session id>.jsonl` 에 `{ at, to, text, agent_id? }` 한 줄로 적는다. 보드 모니터 mod 의 `session.send` 훅이 모델이 SendMessage 로 보낸 메시지가 전달된 뒤 부른다. 0: 적었다. 2: session id 나 입력의 형식이 다르다. 3: 보드가 없다 |
| `uk inbox [<이름>] [--all] [--kind a,b] [--refs k<id>:c<n>,…] [--board <보드 루트> \| --board-key <key>] [--json]` | 그 이름 앞으로 온 `question` 중 답하지 않은 것을 낸다. 답함은 `question` 에만 있다(형식 3 이상은 뒤 코멘트의 `re`, 형식 2 까지는 뒤 코멘트로 추정한다). `--kind` 를 주면 그 kind 의 코멘트를 내고 `question` 은 답하지 않은 것만 낸다. `--all` 은 모든 kind 의 코멘트와 답한 `question`, 아카이브한 카드의 것까지 낸다. `--refs` 를 주면 그 코멘트만, 답함과 상관없이 아카이브한 카드의 것까지 낸다(아래 `--pull` 이 적는 읽는 명령이다). `--board` 는 부른 디렉터리의 보드 대신 그 루트의 보드를 읽는다. `--board-key` 는 아래 `--pull` 이 다른 보드의 읽을 명령에 적는 값(보드 루트의 SHA-256 앞 12자리)이고, `recipients.json` 에서 그 보드를 찾는다. 둘 다 첫 줄에 보드 루트를 낸다(그 루트에 보드가 없으면 종료 코드 3). 등록된 메인 세션이면 `main` 앞으로 온 코멘트도 낸다. `--json` 은 같은 목록을 JSON 하나 `{ schemaVersion: 2, name, items }` 로 낸다(다른 프로그램이 읽는 출력이다). `question` 이 아닌 항목의 `answered` 는 `null` 이다 |
| `uk inbox [<이름>] --pull [--kind a,b]` | 그 받는 이름에 아직 전달하지 않은 코멘트의 번호(`- k<id> c<n> [<kind>] from=<이름>`)와 읽을 명령(`uk inbox <이름> --refs …`)을 내고 그 보드의 `.uhd-kanban/delivered.json` 에 기록한다. 보드 모니터 mod 가 실행한다. 읽는 보드는 이 세션의 보드와, `recipients.json` 에 그 이름으로 적힌 다른 보드다. 다른 보드의 읽을 명령에는 보드 루트 대신 `--board-key <key>` 가 붙는다. 한 보드에서 오류가 나도 다른 보드는 읽고 끝에 종료 코드 1 이다. 읽을 보드가 없으면 종료 코드 3 이다. 코멘트 글은 내지 않는다. `[assign]` 과 그 이름이 쓴 코멘트는 전달하지 않는다. 받는 이름은 글자 · 숫자 · `_.:-` 로 된 64자 이하이고 `user` 가 아니며, 등록된 메인 세션의 이름은 `main` 으로 본다. 이름을 주지 않으면 이 세션의 이름이다(그 이름이 `main` 이면 종료 코드 2, 이 세션에 이름이 없으면 종료 코드 5). 기록이 없으면 지금 있는 코멘트는 하나씩 적지 않고 그 수와 `uk inbox <이름>` 만 낸다 |
| `uk inbox k<id> --turn [--kind a,b]` | 실행기의 between-turns 명령. 턴이 끝날 때마다 실행기가 실행한다. `--pull` 과 같이 그 카드 세션에 아직 전달하지 않은 코멘트의 번호와 읽을 명령을 내고 기록한다. 낼 것이 없으면 stdout 이 비고(실행기가 기다린다), 카드가 `run.status` 열을 떠났고 낼 것이 없으면 종료 코드 4(실행기가 세션을 끝낸다)다. 사람이 실행하는 명령이 아니다 |
| `uk main [--set [<이름>] [--peer-bridge]]` | 등록된 메인 세션을 낸다. `--set` 은 그 이름(없으면 이 세션)을 `.uhd-kanban/main.json` 에 등록한다. 카드 세션 이름(`k<id>`) · `main` · `user`, `claude agents --json` 에 없는 이름, 같은 이름의 세션이 둘 이상인 이름은 거절한다. `--peer-bridge` 는 Claude Code 세션이 아닌 peer-bridge 피어(예: `custom:shooter-main`)를 메인으로 등록한다. 이름이 그 handle 이고 `pbridge peers --all --json` 에 닫히지 않은 그 피어가 있어야 한다. 그 뒤로 메인 앞 코멘트는 `uk comment` 가 `pbridge send` 로 알린다 |
| `uk merge <k id> [--worktree <path>] [--dry-run]` | 메인 세션이 검토한 카드 세션의 worktree 브랜치를 프로젝트 루트 checkout 의 지금 브랜치에 `git merge --ff-only` 로 합치고, 합친 커밋을 카드 frontmatter 의 `commits` 에 더한다. 합칠 worktree 는 `--worktree` 를 주면 그 경로다(브랜치가 `worktree-k<id>-` 로 시작해야 한다). 주지 않으면 실행기 카드(`service:` 태그)는 프로젝트 루트의 `git worktree list` 에서 브랜치가 `worktree-k<id>-` 로 시작하고 아직 지금 브랜치에 없는 것을 고르고(prunable 은 뺀다), 그런 worktree 가 없거나 둘 이상이면 `--worktree` 를 요구하며 종료 코드 1 이다. Claude Code 카드는 대화 기록의 마지막 `cwd` 로 찾는다. 카드가 `run.status` 열에 있거나, worktree 에 커밋하지 않은 변경이 있거나, 지금 브랜치가 그 브랜치의 조상이 아니면(카드 세션이 그 worktree 에서 rebase 해야 한다) 합치지 않고 종료 코드 1 이다. worktree 와 세션은 지우지 않는다 |
| `uk run <k id> [--dry-run] [--force] [--assume-ended]` | 카드 본문으로 `claude --bg` 세션을 띄운다. Claude Code 카드의 프롬프트에는 띄울 때 프로젝트 루트의 HEAD 커밋과, worktree 에 들어간 뒤 `git merge-base --is-ancestor <그 커밋> HEAD` 하나만 Bash 로 실행해(`; echo $?` 를 붙이면 worktree 격리가 거절한다) 도구 결과가 `Exit code` 면 `[question]` 으로 멈추라는 줄, 합치는 것은 메인 세션의 `uk merge` 라는 줄이 붙는다. `service:` 태그 카드는 그 서비스의 실행기(`claude-peer card` · `pbridge card launch`)로 띄운다. 그 프롬프트에는 띄울 때 프로젝트 루트의 HEAD 커밋과, 파일을 고치기 전에 프로젝트 루트에서 `git worktree add <프로젝트 루트>/.claude/worktrees/k<id>-<짧은 이름> -b worktree-k<id>-<짧은 이름> <그 커밋>` 으로 worktree 를 만들어 그 안에서만 고치고 커밋하라는 줄, 그 경로와 브랜치를 첫 `[progress]` 와 `[result]` 코멘트에 적으라는 줄, push 하지 않고 합치는 것은 메인 세션의 `uk merge k<id> --worktree <경로>` 라는 줄이 붙는다. 프로젝트 루트가 git 저장소가 아니거나 커밋이 없으면 두 카드 모두 시작 커밋 줄을 붙이지 않는다. 두 카드 모두 그 카드 세션 앞으로 온 코멘트가 있으면 프롬프트 끝에 그 번호와 읽을 명령을 붙이고, 띄운 뒤 그 카드 세션의 전달 기록을 그 코멘트로 바꾼다(새 대화라 앞 세션의 기록을 이어 쓰지 않는다). 도는 카드 세션이 `run.max_parallel` 개에 찼으면 띄우지 않는다. route 카드(`service:@<route>`)는 후보마다 `pbridge doctor` 를 실행해 고른 후보로 띄우고, 고른 후보 · 넘어간 후보를 stdout 과 `[assign]` 코멘트에 적는다. `--dry-run` 도 doctor 를 실행한다 |
| `uk recover [<k id>…] [--dry-run] [--force]` | 멈춘 세션을 그 카드를 띄운 실행기로 이어 간다(`claude --bg --resume` · `claude-peer card --resume` · `pbridge card launch --resume`). `run.max_parallel` 을 넘는 카드는 띄우지 않는다. `--force` 는 끝난(state done) 세션도 이어 간다. 다른 열(`in-review` 등)의 카드를 id 로 주면 이어 갈 때 `run.status` 열로 옮긴다. 실행기 카드를 이어 가는 프롬프트에는 첫 `[progress]` 코멘트에 적은 worktree 안에서만 고치라는 줄이 붙는다(프로젝트 루트가 git 저장소일 때). 그 카드 세션의 전달 기록에 없는 코멘트가 있으면 프롬프트 끝에 그 번호와 읽을 명령을 붙이고 띄운 뒤 기록에 더한다 |
| `uk guard <경로> [--session <session id>]` | 그 세션이 그 파일을 고쳐도 되는지 판정한다. 0: 카드 세션(이름 `k<id>`) · 프로젝트 밖 · `kanban/` · `.uhd-kanban/` 안. 1: 메인 세션이 프로젝트 파일을 고치려 한다(이유는 stderr). `--session` 이 없으면 `CLAUDE_CODE_SESSION_ID` 를 쓴다. 세션을 찾지 못하면 메인 세션으로 보고 1 을 낸다. 규칙은 `../delegate/SKILL.md` |
| `uk show <k id>` | 카드 파일 하나를 그대로 낸다(frontmatter · 본문 · `## Comments`). 아카이브한 카드도 id 로 찾는다. 카드 세션의 프롬프트는 카드 파일을 경로 대신 이 명령으로 읽게 한다. 카드를 옮기면 경로가 바뀌고, SMB 공유 위에서는 셸 글로브가 펼친 한글 파일 이름을 `ls` · `grep` 이 「No such file or directory」 로 찾지 못하기 때문이다(`lib/commands/show.mjs`) |
| `uk board [--json]` | 열마다 카드 수, `run.status` 열 카드의 세션 판정, 열린 milestone 마다 진행 정도(`--json` 의 `progress`)와 끝난 수 / 전체 수, 소속 없는 카드의 끝난 수 / 전체 수를 낸다. `--json` 에는 pane 그래프의 값(`metrics`: 날짜별 끝난 수 · 만든 수, 시간별 활동 코멘트 수, `run.status` 카드의 마지막 활동 시각)과 행마다 최근 7일에 끝난 수(`recent_finished`)가 더 들어간다. 세는 규칙은 `lib/metrics.mjs` 가 갖는다. 소속을 읽으려고 아카이브까지 모든 카드 파일을 연다. milestone 은 열 수에 세지 않는다. 규칙 검사는 하지 않는다 |
| `uk flow [--json]` | milestone 묶음마다 카드 · `depends_on` · 뒤 카드 · `run.status` 열 카드의 세션 판정 · 마지막 `result` · `progress` 코멘트(1000자에서 자른다) · 대화 기록 경로와, 카드 코멘트와 message-log 를 시각 차례로 합친 최근 메시지 200개(본문 200자에서 자른다)를 낸다. 세션 흐름 pane 이 부른다. `--json` 이 없으면 묶음마다 `board` 와 같은 한 줄을 낸다 |
| `uk skill [--scope global\|project] [--dir <경로>] [--locale ko\|en] [--remove]` | Claude Code 가 아닌 에이전트가 읽는 `uhd-kanban` 스킬(`SKILL.md` + `scripts/uk.mjs`)을 설치 · 갱신 · 제거한다. 기본 설치 경로는 `~/.agents/skills/uhd-kanban`(`--scope project` 는 프로젝트의 `.agents/skills/uhd-kanban`)이고, Antigravity · Codex 가 둘 다 이 폴더를 읽는다. `--from` 이름은 설치할 때 정하지 않고 그 스킬의 표대로 에이전트가 고른다(`antigravity` · `codex`, 카드 세션은 `k<id>`) |

순서 번호 사이에 빈 번호가 없으면 명령이 그 열 전체를 다시 매긴다.

## 코멘트

머리 줄 형식은 `### c<번호> [<kind>] from=<이름> to=<이름>[,<이름>][ re=c<번호>[,c<번호>…]] at=<ISO 8601 UTC>` 다. 번호는 카드마다 1 부터 빈 번호 없이 늘어난다. `re` 는 그 코멘트가 답하는 같은 카드의 `question` 번호이고 `uk comment --re` 가 적는다(형식 3 이상).

- 이름은 `claude agents --json` 의 세션 이름이다. 사용자는 `user` 다. `uk run` 이 띄운 세션의 이름은 `k<id>` 다.
- `main` 은 등록된 메인 세션(`.uhd-kanban/main.json`)의 역할 이름이다. 등록된 메인 세션이 `uk run` · `uk recover` 를 부르면 카드 프롬프트와 `[assign]` 코멘트에 `main` 을 적고, `uk comment` 의 `--from` 기본값도 `main` 이다. 코멘트 머리 줄에는 `main` 이 남고 메인 세션은 받는 이름 `main` 으로 코멘트를 가져간다. 그래서 메인 세션을 새 세션으로 바꿔도(`uk main --set`) 돌고 있는 카드 세션의 프롬프트를 고치지 않고, 새 메인 세션이 `main` 의 전달 기록을 이어 쓴다. 0.8.1 까지 띄운 카드 세션의 프롬프트에는 그때의 세션 이름이 적혀 있으므로 그 세션의 보고는 옛 이름 앞으로 나온다.
- `--from` 을 주지 않으면 이 세션의 이름을 쓴다(`CLAUDE_CODE_SESSION_ID` 로 `claude agents --json` 에서 찾는다). 실행기 카드 세션은 그 목록에 없으므로 보드에서 frontmatter `session` 이 그 세션의 id 인 카드의 이름(`k<id>`)을 쓴다(`lib/sessions.mjs` 의 `executorSessionName`). 그런 카드가 없으면 종료 코드 2 다.
- **실행기 카드 세션.** 실행기가 띄운 세션의 env 에는 `UK_SESSION_ID`(그 세션의 id) · `UK_EXECUTOR`(실행기 이름)가 있고, uk 는 그 값으로 부른 세션을 안다(`lib/executors/index.mjs` 의 `callerOf`). 값이 UUID 가 아니거나 실행기 이름이 아니면 종료 코드 1 이다. 그 세션이 쓴 코멘트도 다른 세션의 것과 같이 받는 세션이 가져간다(메인 세션이면 보드 모니터 mod 의 `uk inbox --pull`). 그 세션 앞으로 온 코멘트는 턴이 끝날 때 실행기가 실행하는 `uk inbox k<id> --turn` 이 다음 입력으로 넘긴다. 메인이 peer-bridge 피어(`uk main --set <handle> --peer-bridge`)이면 그 피어에는 보드 모니터 mod 가 없으므로, 메인 앞 코멘트는 `uk comment` 가 코멘트를 쓴 뒤 `pbridge send <handle> … --from cli:uhd-kanban --no-reply` 로 알린다. 그 알림에도 코멘트 번호와 `inbox main` 명령만 있다. 보내지 못하면 stderr 에 이유를 내고 종료 코드는 0 이다. 상태 계약은 skill-kanban 저장소의 `docs/executor-contract.md` 이다.
- `progress` · `question` · `result` 는 `--to` 에 메인 세션(`main` 이나 등록된 이름)이 없으면 `uk comment` 가 `main` 을 더한다(`lib/main.mjs` 의 `recipientsOf`). `--to user` 만 준 `[question]` 은 머리 줄이 `to=user,main` 이 되고 메인 세션이 받는다. `user` 는 세션이 아니라 코멘트를 가져가지 않으며, 사용자에게 넘기는 것은 메인 세션의 일이다(`../delegate/SKILL.md` 「결정 모으기」). 메인 세션이 쓴 코멘트에는 더하지 않는다.
- kind 는 `config.json` 의 `comments.kinds` 중 하나이고 영어 id(소문자 · 숫자 · `-`)다. 보드의 locale 과 무관하게 카드 파일에는 id 를 쓴다. `assign` · `progress` · `question` · `result` 는 `run` · `recover` 가 쓰므로 빼면 `check` 가 위반으로 알린다.
- `uk comment` · `uk inbox` 의 `--kind` 는 0.4.0 까지의 한국어 낱말(`진행` · `질문` · `결과` · `답` · `사용자 결정` 등 14개, `lib/kinds.mjs` 의 `LEGACY_KINDS`)도 받아 id 로 바꿔 쓴다. 0.4.0 의 프롬프트를 받은 채 돌고 있는 카드 세션 때문이다. 출력은 `progress(진행)` 처럼 id 와 표시 이름을 함께 적는다.
- 본문에 `### c` 로 시작하는 줄과 `## Comments` 줄을 쓸 수 없다.
- 답했다는 것은 같은 카드의 뒤 코멘트 중 하나가 그 이름이 `from` 이거나, 보낸 쪽이 아닌 쪽이 보낸 쪽 앞으로(`to`) 쓴 것이라는 뜻이다. 뒤 조건 덕분에 메인 세션이 다시 시작해 이름이 바뀐 뒤 새 이름으로 답한 질문도 답한 것으로 본다. 읽은 표시는 따로 저장하지 않는다.

## 실행

`uk run k457` 이 하는 일:

1. 카드의 `model:<프로필>` 태그를 프로필 표(`profiles.json` 의 `models`)로 `--model` 값으로 바꾼다. `effort:<값>` 태그가 있으면 `--effort` 로 넘긴다. 태그가 없으면 그 옵션을 넘기지 않아 claude 의 기본 모델 · 기본 effort 로 띄운다.
2. 카드를 `run.status` 열(`in-progress`)로 옮길 수 있는지 `move` 와 같은 의존성 검사로 본다(`--force` 로 건너뛴다. 카드가 이미 그 열에 있으면 검사하지 않는다). 옮길 수 없으면 띄우지 않는다. 이전 세션과 동시 실행 수(아래 「동시 실행」)도 이때 본다.
3. `claude --bg --dangerously-skip-permissions -n k457 --model … -- <프롬프트>` 를 프로젝트 루트에서 실행한다. 프롬프트를 `--` 뒤에 두는 것은 카드 본문이 `-` 로 시작하면(마크다운 목록) claude 가 그 줄을 옵션으로 읽기 때문이다(`lib/executors/claude-code.mjs` 의 `launch`). `--dry-run` 이 stdout 에 찍는 명령 줄(`lib/executors/claude-code.mjs` 의 `command`)에는 `--` 가 없다. `run` · `recover` 가 띄우는 세션은 모두 권한 확인 없이 돈다(`lib/executors/claude-code.mjs` 의 `BACKGROUND_ARGS`). 백그라운드 세션에는 확인 창에 답할 사람이 없다. 프롬프트는 카드 본문 뒤에 `progress` · `question` · `result` 코멘트를 남기는 명령과, `run.finish` 에 그 type 이 있으면 `[result]` 뒤에 카드를 그 열로 옮기는 `uk move` 명령을 붙인 것이다. 카드 파일은 경로가 아니라 글로브 `kanban/*/[0-9][0-9][0-9][0-9]-k<id>-*.md`(`order.width` 4 일 때. 순서 번호 자리는 `order.width` 자리 숫자로 고정한다. 제목에 그 id 를 적은 다른 카드와 맞지 않게 하려는 것이다)로 알려 준다. 카드를 옮기면 경로가 바뀐다.
4. 띄운 뒤에 카드를 `run.status` 열로 옮기고, `session` · `session_started_at` · `session_host` 와 `[assign]` 코멘트를 함께 적는다. 띄우지 못하면 카드는 바뀌지 않는다.

| 프로필 | `--model` | ultracode 확인 |
|---|---|---|
| `model:top` | `fable` | 확인함 |
| `model:deep` | `opus` | 확인함 |
| `model:standard` | `sonnet` | 확인함 |
| `model:fast` | `haiku` | 확인함 |
| `model:user` | 없음 | 사람이 하는 카드다. `run` 이 띄우지 않는다 |

「확인함」은 2026-10-29(2.1.312)에 그 모델의 대화 기록에 `workflow_keyword_request` 가 생긴 것까지다. Workflow 도구를 실제로 부르는지는 확인하지 않았다. 프로필 표의 `ultracode` 가 `true` 가 아닌 프로필과 `model:` 태그가 없는 카드(기본 모델이 무엇인지 표에 없다)에는 `run` 이 ultracode 카드를 띄우지 않는다.

어느 작업에 어느 프로필 · effort 를 다는지는 `../delegate/SKILL.md` 「모델 · effort · `ultracode` 고르기」가 갖는다.

`service:<서비스>` 태그를 단 카드의 `model:` · `effort:` 는 형식 2 이상 보드의 프로필 표에 있는 `services.<서비스>` 의 `models` · `effort` 로 검사한다(`lib/profiles.mjs` 의 `tagTable`). 서비스 값은 `claude-peer` · `agy` · `codex` 세 가지다(`lib/services.mjs` 의 `SERVICE_EXECUTORS`. paseo 는 2026-12-11 peer-bridge 의 공식 지원 철회로 뺐고, gemini(Gemini CLI)는 2026-12-14 peer-bridge de10906 에 맞춰 0.31.0 에서 뺐다). 지원을 뺀 서비스(`lib/services.mjs` 의 `RETIRED_SERVICES`)가 보드에 남아 있으면 오류로 알린다. `profiles.v2.json` 에 `services.gemini` 가 있으면 보드를 읽는 명령이 모두 그 항목을 지우라는 문구와 종료 코드 1 로 멈추고, `service:gemini` 태그 카드는 `check` · `new` · `run` 이 다른 `service:` 태그로 바꾸라고 알린다. `models` 의 키는 uk 프로필(`model:` 태그 값)이고, 값은 `{ "model": "<모델 값>", "provider": "<provider id>", "profile": "<codex 프로필 이름>" }` 객체다. `provider` 와 `profile` 은 codex 에만 적는다(예: `"local": { "model": "qwen4-35b-a3b-ultra", "provider": "strata" }`, `"omlx": { "model": "<값>", "profile": "ccswitch-omlx" }`). 둘 다 영문자 · 숫자 · `_` · `-` 로 된 이름이다. `profile` 은 codex 프로필(`codex exec -p <이름>`, `$CODEX_HOME/<이름>.config.toml` 프로필 파일)이고 `pbridge card launch --profile` 로 넘긴다(peer-bridge 0.11.0 이상). 그 파일이 있는지는 uk 가 보지 않는다. `run.env` 가 `CODEX_HOME` 을 바꿀 수 있어 그 env 를 받는 pbridge 가 띄우기 전에 종료 코드 2 로 알린다. codex 는 대화를 시작한 provider 와 다른 provider 로 이어 가는 요청을 거절하므로 provider 를 모델과 같은 프로필에 묶는다. recover 로 이어 갈 때는 pbridge 가 처음 띄울 때 받은 provider 를 다시 쓴다. 템플릿 `templates/profiles.json` 의 `services.codex.effort` 는 빈 배열이다. codex 는 `-c model_reasoning_effort=<값>` 의 값을 검사하지 않고(2026-12-10 codex-cli 0.174.0 의 `codex exec -c model_reasoning_effort=bogus` 가 오류 없이 `reasoning effort: bogus` 를 출력했다) 받는 값은 그 모델과 제공자가 정하므로, 쓰는 모델에 맞는 값을 보드의 프로필 표에 적는다. 빈 배열인 서비스의 카드에 `effort:` 태그를 달면 `check` · `new` 가 위반으로 알린다.

`service:@<route>` 태그를 단 카드(route 카드)는 형식 2 이상 보드의 프로필 표에 있는 `routes.<route>` 후보 가운데 하나로 띄운다. 후보는 `{ "service": "agy", "model": "<uk 프로필>", "effort": "<값>" }` 꼴이고 `service` 는 `agy` · `codex` 이며 없으면 Claude Code 후보다(`lib/services.mjs` 의 `DOCTOR_RUNTIMES`. `claude-peer` 는 `pbridge doctor` 에 runtime 이 없어 받지 않는다). `model` 은 필수이고 그 후보 표의 uk 프로필(Claude Code 후보는 `models`, 서비스 후보는 `services.<서비스>.models`)이며, Claude Code 후보의 프로필은 `cli` 가 있어야 한다. `effort` 는 없어도 되고 있으면 `effort:` 태그와 같은 표로 검사한다. route 이름은 프로필 이름과 같은 글자이고 후보 목록은 비지 않는다. 어긋나면 보드를 읽는 명령이 모두 종료 코드 1 로 알린다(`lib/profiles.mjs` 의 `routeProblems`). route 카드에는 `model:` · `effort:` · `ultracode` 태그를 달지 않고, 표에 없는 route 를 가리키는 태그도 위반이다(`routeTagProblems`). `run` 은 보드 lock 밖에서 후보마다 차례대로 `pbridge doctor --json --runtime <cc|agy|codex>` 를 실행해 첫 후보를 고르고(`ok` 면 고름, `warn` 이면 그 agy 모델이 막히지 않은 model group 에 있을 때만 고름, `blocked` · `missing` · `error` 면 넘어감), lock 안에서 카드의 route 태그 · 후보 목록과 고른 후보의 run 값 · Claude Code 합친 settings 경로가 고를 때와 같은지 다시 본 뒤 띄운다(`lib/routes.mjs`). 고를 후보가 없거나 doctor 자체가 실패하면(`pbridge` 없음 · 제한 시간 초과 · 종료 코드 0 · 1 밖 · JSON 아님 · `schema_version` 이 1 이 아님) 종료 코드 1 이다. peer-bridge 0.11.0 이상이 필요하다. 인자 · 판정 규칙 · 한계의 원본은 skill-kanban 저장소의 `docs/executor-contract.md` 8절이다. 새 보드의 템플릿 `templates/profiles.json` 에는 `routes` 가 없다.

`model:deep-1m`(`opus[1m]`)은 0.13.0 에서 템플릿 `templates/profiles.json` 에서 뺐다. 2026-11-10 에 Claude Code 2.1.322 에서 `claude -p --model opus` 와 `--model 'opus[1m]'` 이 모두 `claude-opus-5-5` 로 떴고 출력 `modelUsage.contextWindow` 가 둘 다 1000000 이었다(같은 필드가 `claude-haiku-4-5` 에서는 200000 이었다). 그 전에 `uk init` 으로 만든 보드는 자기 `.uhd-kanban/profiles.json` 에 `deep-1m` 이 남아 있으므로, 그 태그를 단 카드도 `check` · `run` 을 그대로 통과한다.

**`run` · `recover` 는 신뢰된 workspace 에서만 된다.** `claude --bg` 는 workspace trust 를 상위 디렉터리에서 물려받지 않는다. 프로젝트 루트에서 `claude` 를 한 번 열어 trust 대화 상자를 수락해야 한다. 수락하지 않았으면 `Workspace not trusted` 로 실패하고 카드는 바뀌지 않는다. trust 설정은 사용자가 바꾼다.

`run` 은 카드의 이전 세션 판정이 돈다 · 다시 뜨는 중 · 멈춤 · 모르는 state 이면(`lib/sessions.mjs` 의 `RUNNING_VERDICTS`) 새로 띄우지 않고 종료 코드 1 로 끝난다. 멈춤이면 `uk recover k<id>` 로 이어 간다. 다른 기계에서 띄운 세션이라 끝났는지 확인하지 못한 카드도 띄우지 않는다. 그 기계에서 이어 가거나, 그 세션이 끝난 것을 확인했을 때만 `uk run k<id> --assume-ended` 로 새로 띄운다. 확인하지 않고 쓰면 같은 카드의 세션이 둘이 된다.

### 실행 환경: settings 파일과 환경 변수

`config.json` 의 `run.settings` 나 프로필 표의 `models.<프로필>.settings` 에 Claude Code settings 파일 경로를 적으면 `run` 과 `recover`(이어 감 · 멈춤 · `--force` 모두)가 카드 세션을 그 settings 로 띄운다. 카드의 `model:` 프로필에 `settings` 가 있으면 그것을 쓰고, 없으면 `run.settings` 를 쓴다. 경로는 절대 경로 · `~/` 로 시작하는 경로 · 프로젝트 루트 기준 상대 경로를 받는다. 메인 세션을 `claude --settings ~/.claude/profiles/strata.json` 처럼 로컬 LLM gateway settings 로 띄웠으면 그 경로를 적는다.

```json
"run": { "status": "in-progress", "settings": "~/.claude/profiles/strata.json", "env": { "API_TIMEOUT_MS": "1800000" } }
```

```json
"local": { "cli": "iq3_s", "agent": "iq3_s", "ultracode": false, "settings": "~/.claude/profiles/strata.json" }
```

`config.json` 의 `run.env` 에는 환경 변수 이름 → 문자열 값 객체를 적는다. 이름은 영문자 · 숫자 · 밑줄이고 숫자로 시작하지 않으며, 값은 문자열이다. `run.settings` 와 `models.<프로필>.settings` 는 빈 문자열이 아닌 문자열이다. 다르면 `check` 와 모든 명령이 위반으로 알린다. settings 파일이 있는지는 띄울 때 본다. 그 파일이 없는 Mac 에서도 `check` 와 다른 명령은 돈다.

넣는 방법: `run` · `recover` 가 띄울 때 settings 파일을 읽고, 그 `env` 위에 `run.env` 를 덮어 JSON 하나로 합치고, 그 JSON 을 `~/.claude/uhd-kanban/settings/<SHA-256 앞 16자>.json`(디렉터리 0700 · 파일 0600)에 써서 `claude --settings <그 경로>` 로 넘긴다(`lib/session-settings.mjs` 의 `sessionSettings` · `saveSessionSettings`). `--settings` 는 값을 하나만 받는 옵션이라 두 번 주면 마지막 값만 남기 때문이다. 넘긴 값은 카드 세션의 Bash 도구와 훅 프로세스 환경에 들어간다. `uk run` 을 실행한 셸의 환경 변수는 `claude --bg` 세션에 전달되지 않으므로 이 두 키로 준다. 합친 JSON 에는 늘 `worktree.baseRef` 가 있고 기본값은 `head` 다(settings 파일에 적은 값이 이긴다). 카드 세션이 `EnterWorktree` 로 만드는 worktree 를 원격의 기본 브랜치가 아니라 프로젝트 루트의 로컬 HEAD 에서 시작하게 하려는 것이다. 사용자 settings 의 `fresh` 때문에 푸시하지 않은 로컬 커밋이 빠진 worktree 에서 빌드한 카드가 있었다(2026-12-11). 그래서 `--settings` 는 늘 넘긴다. 파일의 내용을 넘기므로 파일이나 `run.env` 를 고치면 이미 도는 카드 세션에는 적용되지 않고 다음 `run` · `recover` 부터 적용된다. JSON 을 인자로 넘기지 않는 것은 토큰이 `claude --bg` 프로세스가 도는 동안 `ps` 로 다른 사용자에게도 보이기 때문이다. 같은 내용은 같은 파일 하나이고, 띄운 세션이 그 파일을 다시 읽을 수 있으므로 지우지 않는다. `--dry-run` 은 그 파일을 쓰지 않고 경로만 출력한다. `run` 은 `[assign]` 코멘트에 model · effort 와 함께 settings 경로를 적는다.

**gateway 검사.** `uk run` 을 실행한 셸(메인 세션의 Bash 도구 환경)에 `ANTHROPIC_` 으로 시작하고 `BASE_URL` 로 끝나는 변수나 `CLAUDE_CODE_USE_` 로 시작하는 변수가 있는데, 카드 세션이 읽을 settings(`--settings` 값 · `~/.claude/settings.json` · `.claude/settings.json` · `.claude/settings.local.json` · `/Library/Application Support/ClaudeCode/managed-settings.json`) 어디에도 그런 변수가 없으면 `run` 은 띄우지 않고 종료 코드 1 로 끝난다. `recover` 는 그 카드를 실패로 센다. 그대로 띄우면 Claude Code 가 모델 요청 전에 세션을 crashed 로 끝내기 때문이다(2026-11-25 실측, Claude Code 2.1.331: `~/.claude/daemon.log` 에 「No LLM gateway: session stopped」). 메인 세션이 이 거절을 받으면 메인 세션을 어느 settings 파일로 띄웠는지 사용자에게 묻고, 답한 경로를 `run.settings` 에 적는다. API 토큰이 든 값은 `run.env` 에 적지 않는다. `config.json` 은 git 이 추적한다.

**`service:` 태그 카드(실행기 카드).** 위 settings 파일 · `--settings` · gateway 검사는 Claude Code 카드 세션에만 쓴다. `service:claude-peer` 카드는 `claude-peer card` 로, `service:agy` · `service:codex` 카드는 `pbridge card launch --service <서비스>` 로 띄운다. `run` · `recover` 는 `run.env` 를 JSON 파일로 써서 `--env-json <경로>` 로 넘긴다(값을 인자로 넘기지 않는다). `run.settings` 와 프로필의 settings 는 이 카드에 쓰지 않는다. 카드 본문 프롬프트도 파일로 `--prompt-file` 에 넘긴다. 두 파일은 0700 임시 디렉터리 안에 0600 으로 쓰고 띄우기 명령이 반환하면 지운다(`lib/executors/contract.mjs`). 턴이 끝날 때마다 실행기가 `uk inbox k<id> --turn` 을 실행해 그 카드 앞으로 온 새 코멘트를 다음 턴으로 넘긴다(`--between-turns`). `[assign]` 코멘트는 넘기지 않는다. `recover` 는 `--resume <이전 sessionId>` 로 이어 가고, 이때 서비스와 codex provider · codex 프로필은 실행기가 이전 세션의 값을 쓴다.

**`on:<컴퓨터>` 태그(다른 컴퓨터에서 실행).** `service:agy` · `service:codex` 카드에 달면 `uk run` 이 `pbridge card launch --on <컴퓨터>` 로 띄운다. 이름은 `pbridge remote add` 로 등록한 것이다(영소문자 · 숫자 · `-`, 32자까지). Claude Code · `claude-peer` · route 카드에 달면 위반이다. 원격 카드를 받는 pbridge 가 필요하다(0.11.11 에는 없다). 0.48.0 까지의 uk 는 이 태그를 무시하고 이 컴퓨터에 띄운다.
- 보드 폴더와 `uk run` 을 실행한 uk 가 그 컴퓨터에도 같은 경로로 있어야 한다. 세션이 `uk comment` · `uk move` 를 그 컴퓨터에서 실행하기 때문이다. 플러그인 cache 의 uk 는 상대에 없을 수 있다.
- `uk recover` 는 이전 세션이 돌던 컴퓨터에서 이어 간다. `on:` 태그를 바꿔도 이어 가는 컴퓨터는 바뀌지 않는다. 다른 컴퓨터로 옮기려면 세션을 멈추고 `uk run` 으로 새로 띄운다.
- 「떴다는 답을 받지 못했다」가 나오면 다시 띄우지 않는다. 세션이 둘이 될 수 있다. 출력에 적힌 `pbridge card wait <id>` 로 확인한다.

### 동시 실행

카드를 함께 돌릴지는 세 가지로 정한다. 도구가 막는 것은 앞의 두 가지이고, 작업 충돌은 카드를 나누는 쪽(`../delegate/SKILL.md` 「차례」 1)이 판정한다.

| 조건 | 판정 | 누가 지키는가 |
|---|---|---|
| 동시 실행 수 | `run.status` 열에서 세션 판정이 돈다 · 다시 뜨는 중 · 멈춤 · 모르는 state 인 카드(`lib/sessions.mjs` 의 `RUNNING_VERDICTS`)가 `config.json` 의 `run.max_parallel` 개 이상이면 `run` 은 띄우지 않고 종료 코드 1 로 그 카드 id 를 알린다. `recover` 는 이어 감 판정인 카드를 띄우지 않고 「자리를 기다린다」로 세고 종료 코드 1 을 낸다. 멈춤 판정인 카드는 이미 센 세션을 바꿔 띄우므로 수가 늘지 않는다 | `uk run` · `uk recover`(`lib/sessions.mjs` 의 `runningCards` · `hasRoom`) |
| 업무 순서 | 앞 작업의 결과가 필요한 카드는 `depends_on` 에 앞 카드를 적는다. `run` 은 `move` 와 같은 의존성 검사로 앞 카드가 끝나기 전에 띄우지 않는다 | `uk run`(`--force` 로 건너뛴다) |
| 작업 충돌 | 카드 세션은 모두 같은 작업 트리(프로젝트 루트)에서 돈다. 같은 파일 · 같은 생성물(빌드 폴더 · 잠금 파일 · DB 스키마)을 고치는 카드, 같은 장치 · VM 을 다루는 카드는 함께 돌리지 않는다. 뒤 카드의 `depends_on` 에 앞 카드를 적어 차례로 만든다 | 카드를 나누는 세션. 도구는 카드가 무엇을 고칠지 모르므로 검사하지 않는다 |

`run.max_parallel` 은 1 이상의 정수이거나 무제한인 `-1` 이다. 키가 없으면 3 이다(`lib/project.mjs` 의 `DEFAULT_MAX_PARALLEL`). 다른 값이면 `check` 와 모든 명령이 위반으로 알린다. 바꾸려면 `config.json` 의 `run` 에 `"max_parallel": 5` 처럼 적는다. 상한 안이어도 업무 순서와 작업 충돌로 함께 돌리지 못하는 카드는 함께 띄우지 않는다.

## 이어 가기

`uk recover` 는 `run.status` 열의 카드마다 `claude agents --json --all` 의 세션 상태와 대화 기록 `~/.claude/projects/<프로젝트>/<session>.jsonl` 의 마지막 줄로 판정한다. 아래 표는 Claude Code 카드의 판정이다.

실행기 카드(`session_executor` 가 있는 카드)는 그 실행기의 `cards --json --all` 에서 `sessionId` 가 카드의 `session` 인 항목의 state 로 판정한다. working · idle 은 돈다, done · blocked 는 끝남, failed · stopped · 목록에 없음은 이어 감, 다른 host 의 working · idle 항목과 계약에 없는 state 는 모르는 state 다. 목록에 없어도 카드의 `session_host` 가 다른 기계이면 모르는 state 다(Claude Code 카드도 같다). 멈춤 판정은 없다. 원본은 skill-kanban 저장소의 `docs/executor-contract.md` 5절이다.

| 판정 | 조건 | 하는 일 |
|---|---|---|
| 돈다 | 프로세스가 있고 아래 「멈춤」이 아니다 | 없음 |
| 다시 뜨는 중 | `pid` 없이 `state working` | 없음. 잠시 뒤 다시 실행한다 |
| 모르는 state | `pid` 없이 위 · 아래 표에 없는 `state`(예: state 없음), 또는 다른 기계에서 띄운 세션(`on:` 카드는 그 컴퓨터와 연결되지 않은 때) | 없음. 그 `state` 값을 출력하고 종료 코드 1 로 끝난다. 도는 세션인지 알 수 없으므로 `run.max_parallel` 에 세고, `uk run` 도 그 카드를 새로 띄우지 않는다 |
| 끝남 | `state done`, 또는 `pid` 없이 `state blocked`(세션이 사람의 확인을 기다린다고 적고 턴을 끝냈다. 2026-11-06, Claude Code 2.1.318) | 없음. 카드 세션이 `run.finish` 의 열로 옮기지 않고 끝났으면 결과 코멘트를 보고 메인 세션이 옮긴다. 작업이 남았으면 `uk recover --force k<id>` 가 이어 감과 같이 `claude --bg --resume <session>` 으로 이어 간다 |
| 이어 감 | 세션이 목록에 없거나 `state stopped`, 또는 `pid` 없이 `state failed` | `claude --bg --resume <session>` |
| 멈춤 | 데몬이 다시 띄웠고(`startedAt` 이 `session_started_at` 과 다르다) `status idle` 이고 대화 기록의 마지막 줄이 user 이거나 결과 없는 도구 호출(assistant 줄의 `stop_reason` 이 `tool_use`) | `claude stop` 뒤 `claude --bg --resume <session>` |

이어 간 세션은 새 session id 로 뜬다(2026-10-29 실측, 2026-11-05 에 2.1.318 로 다시 확인). `recover` 는 대화 기록의 마지막 줄에 적힌 `cwd` 에서 `claude --bg --resume` 을 실행한다. 세션이 worktree 에서 일했으면 그 worktree 에서 이어 간다. 그 디렉터리가 없으면 프로젝트 루트에서 이어 간다. 2.1.318 에서 프로젝트 루트에서 이어 간 세션은 worktree 가 아니라 루트를 cwd 로 떴고, 대화도 루트의 프로젝트 폴더로 복사됐다. `recover` 는 카드의 `session` · `session_started_at` 을 새 값으로 고치고 `[assign]` 코멘트를 남긴다. 이어 간 세션은 카드의 마지막 `[progress]` 코멘트와 그 뒤의 코멘트부터 이어 간다.

Mac 을 재부팅하면 카드 세션이 `pid` 없이 `state failed` 로 남는다(2026-11-05, Claude Code 2.1.318). 마지막 갱신이 48시간보다 오래된 세션은 `state stopped` 로 남는다. 둘 다 `--force` 없이 이어 간다.

**이어 갈 수 없는 카드.** 이어 감 판정이어도 대화 기록이 없거나 실행기가 그 세션을 이어 가지 못하면 `recover` 는 띄우지 않는다. 실행기가 이어 가지 못하는 세션은 `serviceSessionId` 가 null 인 pbridge 세션이다. 서비스가 세션을 만들기 전에 끝난 세션이고, 예는 서비스 CLI 의 인증 실패다(`lib/executors/peer-bridge.mjs` 의 `resumeProblem`). 그 카드는 「이어 갈 수 없다」로 세고 `uhd-kanban run k<id>` 를 함께 출력한다. `run` 은 이어 감 · 끝남 판정의 카드를 새 세션으로 띄운다. 띄우기 명령이 실패한 카드(실행 파일이 PATH 에 없음 · 띄우기 명령의 종료 코드가 0 이 아님)도 「이어 갈 수 없다」로 세고 다음 카드로 넘어간다. 그런 카드가 하나라도 있으면 종료 코드 1 이다.

검토에서 돌아온 카드(`in-review` 에 있고 세션은 state done)는 `uk recover --force k<id>` 로 이어 간다. `recover` 는 그 카드를 `run.status` 열로 옮긴 뒤 `session` 을 고친다. 그래야 `run.max_parallel` 이 그 세션을 센다. 옮길 수 없는 카드(type 이 그 열에 맞지 않거나 의존 카드가 끝나지 않았다)는 띄우지 않고 종료 코드 1 로 알린다.

`session` 이 비었거나 대화 기록이 없는 카드는 이어 갈 수 없으므로 종료 코드 1 로 알린다.

## 보드 모니터

이 스킬이 든 플러그인 `uhd-kanban` 의 hooks 모듈(`hooks/register.tsx`)이 `uk board --json` 으로 보드를 찾으면 pane 을 열고(찾는 차례는 `lib/root.mjs` 의 `findCallerRootOrNull` 이다. 세션 디렉터리 위의 보드, 이 세션을 메인 세션으로 등록한 보드, 이 세션을 띄운 디렉터리 위의 보드 차례다), 열린 milestone 마다 행 하나(swimlane: 소속으로 묶은 가로 행)를 그린다. `collection` 이 빈 카드는 마지막 「소속 없음」 행에 든다. 머리 줄은 milestone 의 기호 · 접기 기호 · id · 제목 · 끝난 수 / 전체 수이고, 그 아래 막대에서 소속 작업 카드 하나가 한 칸이다. 칸의 색은 카드의 열이고, `run.status` 열의 칸은 세션 판정(`recover` 와 같은 판정)으로 글자와 색이 바뀐다. milestone 카드는 칸으로 그리지 않는다. 닫은 milestone(`done`)은 행을 그리지 않고, 그 milestone 에만 속한 카드는 어느 행에도 들지 않으며 열별 카드 수에는 남는다. 그래서 끝나지 않은 소속 카드가 있는 milestone 은 `uk move` 가 닫지 않는다.

- 머리 줄의 `▾ k<id>` 는 Button 이다. 누르면 그 행의 막대를 접고 기호가 `▸` 로 바뀌며, 머리 줄 기호의 애니메이션과 끝난 수 / 전체 수는 그대로다. 접은 행의 목록은 `$.store` 에 세션 디렉터리마다 저장한다.
- 갱신 주기는 `config.json` 의 `monitor.interval_seconds` 다(10 이상의 정수, 기본 60). 값을 바꾸면 다음 갱신부터 그 주기로 다시 읽는다.
- 막대는 pane 폭에서 줄을 바꾼다. 칸의 차례는 끝난 열 → 나머지 열의 역순이고(`lib/lanes.mjs` 의 `finishOrder`), 행의 차례는 시작한 milestone(`started` · `finished`) → 시작 전 milestone(`not_started`) → 소속 없음이고, 같은 진행 정도 안에서는 `open` 열 안의 차례다. 머리 줄의 기호는 `started` 면 `●`, `not_started` 면 `○`, `finished` 면 `✓` 이고, 소속 카드의 세션 판정이 `restart` · `unknown` · `pending` · `live` · `resume` 중 하나이면 이 차례로 앞선 판정의 기호로 바뀐다. 시작 전 행과 소속 없음 행의 제목은 흐리게 그린다. 격자를 계산하는 규칙은 `hooks/frames.ts` 의 `laneFrames` 가 갖는다.
- 터미널에서는 `live` · `pending` · `restart` 칸을 250 ms 간격으로 다시 그리고, 카드가 생성 · 삭제 · 이동되면 재배치를 100 ms 간격으로 재생한다. milestone 의 진행 정도가 바뀌면 머리 줄을 8프레임 반전한다(`done` 으로 옮기면 그 행은 칸이 사라진 뒤 없어진다). 재배치 계획은 `hooks/frames.ts` 의 `planTransition`, 재생 차례는 `hooks/register.tsx` 의 `advance` 가 갖는다. 터미널 밖의 surface, 폭이 512칸을 넘는 pane, 256행이 넘는 막대는 `Text` 로 고정한다(`hooks/register.tsx` 의 `MAX_RASTER_COLUMNS` · `MAX_RASTER_ROWS`).
- 같은 모듈이 Edit · Write · NotebookEdit 앞에서 `uk guard` 를 실행하고, 종료 코드 1 이면 사용자에게 확인 창을 띄운다(`../delegate/SKILL.md`).
- 범례 아래 그래프 4줄: 날짜별 끝난 작업 카드 수(`completed_at`, 그래서 `done` 만 센다) · 날짜별 만든 작업 카드 수(`created_at`) · 최근 24시간의 시간별 활동 코멘트(`progress` · `result` · `done-evidence`) 수 · `run.status` 카드마다 마지막 활동 뒤로 지난 시간(오래된 카드부터). 머리 줄 오른쪽의 `약 n일` 은 남은 소속 카드 수를 최근 7일 처리 속도로 나눈 값이다. 글자로 바꾸는 규칙은 `hooks/charts.ts` 가 갖는다.
- pane 은 `uk board --json` 의 stdout 을 그리기만 한다. 보드가 없는 디렉터리(종료 코드 3)에서는 열지 않는다. 닫힌 pane 은 `/kanban-board` 로 다시 연다. `/kanban-board k785` 나 머리 줄 아래의 카드 번호 입력 칸(`k785` · `785`)은 그 카드를 고른다. 고른 카드는 막대의 칸이 `◆` 로 바뀌고(접은 행이면 머리 줄 끝에 `◆ k<id>`) 상세가 열린다. 찾는 범위는 `uk flow --json` 의 작업 카드와 막대 머리 줄의 milestone 이다. 막대 머리 줄의 milestone 번호는 고르지 않고 「milestone 이다」를 알리고, 아카이브한 카드는 상세를 열고 「막대에 없다」를 알린다. 범위 밖의 번호(끝난 milestone 포함)는 「찾지 못했다」와 찾는 범위를 알린다. 입력 칸의 autoFocus 는 자기 pane 에서만 준다(grid 칸에서는 grid hotkey 가 검색 글자가 되지 않게).

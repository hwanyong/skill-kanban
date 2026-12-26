# 카드 값 검증 설계

상태: 결정함(2026-12-17). 6절의 1 ~ 4단계를 0.35.0 ~ 0.37.1 에서 구현했다. 2절 · 4절의 코드 위치는 설계할 때의 main `edf0f92` 의 것이다. 코멘트 전달은 `docs/comment-delivery.md` 가 정한다.

## 1. 이 문서가 정하는 것

카드 파일의 frontmatter 값과 `## Comments` 절의 코멘트를 어디서 한 번 검사하는지, 그리고 검사에 걸린 값을 읽는 쪽에 어떻게 넘기는지를 정한다.

## 2. 지금의 구조

- `lib/board.mjs:95` 의 `readBoard` 는 카드마다 `checkData`(`:38`)를 실행해 위반을 `board.problems` 에 모은다. 그런데 카드 객체(`:67`)의 `data` 에는 위반 값이 그대로 남는다.
- 보드를 바꾸는 명령은 `lib/edit.mjs:25` 의 `editBoard` 를 거친다. 이 함수는 위반이 하나라도 있으면 아무것도 바꾸지 않는다(`:15` 의 `checkedBoard`). `viewCheckedBoard` 를 쓰는 명령도 같다.
- 나머지 명령은 위반 값이 든 카드를 그대로 읽는다.
  - `viewBoard` 로 읽는 명령: `uk board` · `uk check` · `uk flow` · `uk inbox`.
  - `readBoard` 를 바로 부르는 명령: `uk outbox --executors`.
- `uk board` 와 `uk flow` 는 보드 모니터 mod 가 주기마다 실행한다.

그래서 위반 값을 막는 검사가 읽는 쪽마다 따로 붙었다.

| 읽는 자리 | 값 | 그 자리에 둔 검사 |
|---|---|---|
| `lib/commands/flow.mjs:31` 의 `text` | 제목 · status · session · 시각 · 경로 · 코멘트 머리 줄 | 제어 문자 제거(`stripControl`) |
| `lib/commands/board.mjs:19` 의 `laneTitle` | milestone 제목 | 제어 문자 제거 |
| `lib/sessions.mjs:34` 의 `executorCardSessions` | session | `isSessionId`. 아니면 카드를 뺀다 |
| `lib/executors/claude-code.mjs:140` 의 `transcriptPath` | session | 없다(findings worktree 에서 더했다. 커밋하지 않았다) |
| `lib/time.mjs:13` 의 `timeOf` (metrics · archive) | `created_at` · `completed_at` · `session_started_at` | 읽지 못하면 null |
| `lib/commands/flow.mjs:94` · `lib/commands/merge.mjs:92` | `commits` | `Array.isArray` |
| `lib/commands/recover.mjs:56` | `session_model` · `session_effort` | 프로필 표의 후보와 대조 |

`checkData` 가 아예 검사하지 않는 필드가 다섯 가지다.

- `created_at` · `completed_at` · `session_started_at` · `updated_at` · `commits`
- `session_model` · `session_effort` 는 route 태그가 있는지만 본다(`lib/profiles.mjs:257`).

코멘트는 `parseComments` 를 부르는 곳마다 다시 파싱한다. `git grep -n "parseComments("` 로 센 결과, 정의를 빼고 8곳이다.

## 3. 이 구조에서 난 결함

| 릴리스 · 날짜 | 결함 |
|---|---|
| 0.19.1 | `uk flow` 가 카드 파일의 코멘트 머리 줄 · 시각 · session 의 제어 문자를 그대로 냈다 |
| 0.19.2 | 0.19.1 이 빠뜨린 `depends_on` · 세션 이름 · 묶음 status 에서도 같은 일이 났다 |
| 0.27.1 | session 이 `../../victim` 인 카드가 있으면 `uk outbox --executors` 가 outbox 밖의 `victim.jsonl` 을 읽어 내고 지웠다(`lib/sessions.mjs:32` 의 2026-12-11 실측) |
| 2026-12-16 발견 | session 이 `../../outside` 인 카드가 있으면, main 의 `uk flow --json` 이 대화 기록 경로로 `<CLAUDE_CONFIG_DIR>/outside.jsonl` 을 냈다(이 세션의 시험 보드 실측) |

0.19.2 는 0.19.1 이 고친 같은 명령(`uk flow`)이 내는 다른 필드에서 같은 결함을 고쳤다. 0.27.1 과 2026-12-16 발견도 같은 필드(session)의 같은 결함이다. 다만 읽는 자리가 다르다.

원인은 한 가지다. 검사가 쓰기 쪽 관문(`editBoard`)에만 있고 `readBoard` 는 위반 값을 그대로 넘긴다. 그래서 읽는 자리가 새로 생길 때마다 같은 검사를 다시 넣어야 하고, 넣지 않은 자리가 결함이 된다.

## 4. 불변식

1. **카드 값의 규칙은 필드 표 한 곳에 있다.** `checkData` 와 쓰는 명령의 입력 검사가 같은 표를 쓴다. 지금 제목의 제어 문자는 `lib/board.mjs:43` · `lib/commands/new.mjs:38` · `lib/commands/set.mjs:26` 세 곳이 따로 검사한다.
2. **`readBoard` 가 낸 `card.data` 에는 값 규칙을 통과한 값만 있다.** 통과하지 못한 값은 `card.data` 에서 빠지고 `board.problems` 에 남는다. 코멘트도 같다.
3. **읽는 쪽은 `card.data` · `card.comments` 를 다시 검사하지 않는다.** 카드 파일이 아닌 출처는 그 출처를 읽는 함수 한 곳에서 검사한다. 그런 출처로는 실행기의 `cards --json` 출력(`lib/executors/contract.mjs`) · message-log · `claude agents --json` · `main.json` · `config.json` 이 있다.
4. **uk 는 값 규칙에 걸리는 값을 쓰지 않는다.** 쓴 카드가 다음 `readBoard` 에서 위반이 되면 그 보드의 쓰는 명령이 모두 거절된다(0.31.0 뒤의 `service:gemini` 카드가 그랬다). `writeCard` 가 쓰기 전에 필드 표로 검사한다.
5. **카드를 다시 쓰는 쓰기는 파일의 frontmatter(`card.raw`) 위에 바꾼 키만 더한다.** `card.data` 는 값 규칙에 걸린 값을 뺀 것이라, 그 위에 더하면 고치지 않은 위반 값이 쓰기 전 검사를 통과한 채 파일에서 지워진다. `updateCard` · `moveCard`(`lib/cards.mjs`)와 `uk set` 의 쓰기 전 검사가 `card.raw` 를 쓴다. 값을 읽는 자리(`moveCard` 의 `status_history`)는 불변식 3 대로 `card.data` 를 쓴다.

## 5. 설계

### 5.1 필드 표

`lib/card-fields.mjs` 에 필드마다 값 규칙 하나를 둔다. 값 규칙은 그 필드 하나만 보고 판정한다.

| 필드 | 값 규칙 | 적는 명령 |
|---|---|---|
| `id` | 정수, 파일 이름의 id 와 같다 | new |
| `title` | 비지 않은 문자열, 제어 문자 없음 | new · set |
| `type` | 문자열 | new · set |
| `priority` | `PRIORITIES` 중 하나 | new · set |
| `tags` | 문자열 목록, 제어 문자 없음 | new · set |
| `depends_on` · `collection` | 정수 목록 | new · set |
| `status_history` | `lib/history.mjs` 의 `parseHistory` 가 받는 형식 | move · run · recover |
| `session` | session id(UUID) | run · recover |
| `session_host` · `session_executor` · `session_service` · `session_model` · `session_effort` | 제어 문자 없는 문자열 | run · recover |
| `created_at` · `updated_at` · `completed_at` · `session_started_at` | `timeOf` 가 읽는 시각 문자열 | 쓰는 명령 전부 |
| `commits` | 문자열 목록 | merge |

필드 하나만으로 판정할 수 없는 규칙은 관계 규칙으로 따로 둔다. 관계 규칙은 지금처럼 `board.problems` 에만 적고 값은 빼지 않는다. 관계 규칙의 예:

- 제목과 파일 이름의 slug
- 열이 받는 `type`
- `status_history` 의 마지막 항목과 열
- session 기록 세 필드가 함께 있는가
- 태그 규칙
- route 후보 기록

관계 규칙을 어긴 값은 필드 하나로는 형식이 맞다. 그래서 파일 경로나 터미널 출력에 들어가도 지금 형식 검사가 막는 일(경로 밖 파일 읽기, 터미널 제어 문자)을 일으키지 않는다.

### 5.2 코멘트

- `readBoard` 가 카드마다 코멘트를 한 번 파싱해 `card.comments` 로 낸다.
- 머리 줄 값 규칙은 다음과 같다.
  - `kind`: `config.json` 의 `comments.kinds` 에 있다.
  - `from` · `to`: `lib/comments.mjs:19` 의 `isName` 형식을 따른다.
  - `at`: 시각이다.
  - `re`(있을 때): 같은 카드에 있는 앞 코멘트 번호의 목록이고, 작은 것부터 겹치지 않는다(`re=c3,c5`, `docs/comment-delivery.md` 5.4). 0.41.0 까지는 번호 하나였다.
  - 본문: 탭 · 개행 밖의 제어 문자가 없다.
- 규칙에 걸린 코멘트는 `card.comments` 에서 빠지고 `board.problems` 에 남는다.
- `parseComments` 를 부르는 8곳 가운데 읽는 쪽은 `card.comments` 를 읽는다. 쓰는 쪽 두 곳은 쓸 본문을 직접 파싱한다. `lib/comments.mjs:122` 의 `appendComment` 와 `lib/cards.mjs:100` 의 `assertTags` 다.
- 0.37.0 에서 구현한 모양은 다음과 같다. `parseComments` 는 모든 코멘트를 내고 코멘트마다 값 위반을 붙인다. `appendComment` 는 위반이 있는 코멘트도 다시 써야 하기 때문이다. `checkComments` 는 그 가운데 값 위반이 없고 kind 가 `comments.kinds` 에 있는 코멘트만 낸다. `readBoard` 는 그 결과를 `card.comments` 로, `## Comments` 앞의 본문을 `card.main` 으로 둔다. 읽는 쪽 네 곳(`lib/commands/flow.mjs` · `lib/commands/inbox.mjs` · `lib/metrics.mjs` · `lib/prompt.mjs`)은 이 두 값을 읽는다.
- 0.37.0 은 `re` 를 읽기만 한다. `re` 를 쓰는 `uk comment --re` 는 `docs/comment-delivery.md` 6절 3단계다. 0.36.0 이하는 `re=` 가 든 머리 줄을 형식 위반(`comments.headerLike`)으로 보므로, 읽는 판을 쓰는 판보다 먼저 낸다.
- 0.42.0 이 `uk comment --re` 를 더하고 `re` 를 목록으로 넓혔다. 0.41.0 이하는 목록인 `re` 가 든 머리 줄을 형식 위반으로 보므로 `BOARD_FORMAT` 을 3 으로 올렸다(5.4 끝).

### 5.3 지우는 검사

4단계(0.37.1)에서 읽는 쪽의 다음 검사를 지웠다. 그 값은 `readBoard`(카드 값) · `loadProject`(config.json 의 status · kind) · `readMain`(main.json 의 name)이 이미 거른다(불변식 3).

| 파일 | 지운 검사 |
|---|---|
| `lib/commands/flow.mjs` | 카드의 제목 · status · session · 시각, 코멘트 머리 줄, milestone 의 제목 · status, main.json 의 name 에서 제어 문자를 빼는 `text`. 코멘트 본문의 제어 문자 제거(길이 자르기는 남겼다). `depends_on` · `commits` 의 `Array.isArray`. `session_started_at` 의 `timeOf` null 거르기 |
| `lib/commands/board.mjs` | `laneTitle` |
| `lib/sessions.mjs` | `executorCardSessions` 의 `isSessionId` 거르기. session 이 없는 카드를 빼는 조건은 남겼다 |
| `lib/commands/merge.mjs` | `commits` 의 `Array.isArray` |
| `lib/lanes.mjs` | `collection` 의 `Array.isArray` |
| `lib/history.mjs` | `appendStatus` 의 `Array.isArray` |

설계할 때의 목록에는 `lib/commands/flow.mjs` 의 `depends_on` · 시각 · main.json 의 name 과 `lib/lanes.mjs` · `lib/history.mjs` 가 없었다. 4단계에서 `card.data` 의 필드를 읽는 자리를 `git grep` 으로 모두 찾아 더했다.

`lib/commands/flow.mjs` 에 남긴 제어 문자 제거는 거르는 함수가 없는 출처의 값에 쓴다: message-log 의 값, `claude agents --json` 의 name, 대화 기록 경로, 카드 파일 경로(파일 이름은 값 규칙 밖이다).

`lib/commands/new.mjs` · `lib/commands/set.mjs` 의 제목 검사는 1단계(0.35.0)에서 필드 표의 `fieldProblems` 를 부르게 바꿨다.

값 규칙에 걸린 `title` 은 `card.data` 에서 빠지므로 `uk board --json` 의 lane 제목이 null 이 된다. 보드 모니터 pane(`hooks/register.tsx`)이 그 null 을 `null` 이라는 글자로 그리던 것을 4단계에서 빈 문자열로 바꿨다.

### 5.4 값 규칙을 바꾸는 릴리스

0.31.0 은 `service:gemini` 태그를 받지 않게 규칙을 좁혔다. 이때 기존 카드를 옮기는 단계를 내지 않았고, 그 태그가 있는 보드에서는 `uk set` 으로도 고칠 수 없게 됐다.

규칙을 정한다. 값 규칙이나 관계 규칙을 좁히는 릴리스는 두 가지를 함께 한다.

1. 릴리스 전에 기존 보드에서 새 규칙에 걸리는 값의 수를 센다. 보드의 사본에서 세고, 원본에서는 uk 명령을 실행하지 않는다(`uk check` 도 lock 을 잡을 때가 있다. `lib/edit.mjs` 의 `readSteady`).
2. 그 수가 0 이 아니면, 그 값을 바꾸는 단계를 `uk migrate` 에 넣는다.

`lib/format.mjs:10` 의 `BOARD_FORMAT` 은 올리지 않는다. 그 값은 옛 uk 가 읽지 못하는 형식을 표시하는 값이다(`lib/format.mjs` 머리 주석). 규칙을 좁히면 옛 uk 는 오히려 더 넓게 받아들인다. `uk migrate` 에는 이미 형식과 상관없이 내용을 보고 실행하는 단계가 있다(머리 주석 3번, 프로필 표의 services).

규칙을 좁히는 것이 아니라 머리 줄 형식을 넓혀 옛 uk 가 읽지 못하게 되는 릴리스는 `BOARD_FORMAT` 을 올린다. 0.42.0 이 그렇다. 목록인 `re`(`re=c3,c5`)를 0.41.0 이하가 형식 위반으로 보므로 형식 3 으로 올렸다(`docs/comment-delivery.md` 5.4).

파일 이름을 바꾸는 것으로 옛 uk 를 막지 않는다. 판이 바뀌어도 최신 형식이 기존 이름을 쓰고, 지난 형식의 파일에 판 이름을 붙인다(2026-12-17 사용자 결정). 형식 2(0.24.0)는 0.23.1 까지의 uk 를 막으려고 프로필 표를 `profiles.v2.json` 으로 옮겼고, 0.42.0 까지의 `uk migrate` 는 형식 1 보드의 `profiles.json` 을 그 이름으로 옮겼다. 0.43.0 은 형식 4 로 올려 프로필 표를 `profiles.json` 으로 되돌렸고, `profiles.v2.json` 은 형식 2 · 3 보드가 쓰는 지난 이름으로 남겼다(`lib/root.mjs` 의 `profilesFile`). 옛 uk 를 막는 것은 `config.json` 의 `format` 이다(0.24.0 부터 `config.formatNewer`). 0.23.1 까지의 uk 는 `format` 을 보지 않아 형식 4 보드를 읽고 `service:` 태그를 무시한다. 2026-12-17 이 Mac 에서 그 판의 사본(`~/.claude/plugins/cache/skill-kanban/uhd-kanban/0.23.1`)을 쓰는 프로세스는 0개였다(`ps` 에 그 경로가 없고, 그 폴더의 `.in_use` 가 비어 있다).

### 5.5 위반이 있는 보드에서 고치기

`lib/edit.mjs` 의 `editCard` · `assertRepair` 는 아래 조건에서만 위반이 있는 보드의 `uk set` 을 허락한다(0.36.0).

- 위반이 전부 그 카드의 것이다(`lib/board.mjs` 의 `cardProblems` 와 보드의 위반이 같다).
- 쓴 뒤 위반 수가 줄고, 새 위반이 없다.
- 쓴 뒤의 frontmatter 에 값 규칙에 걸린 값이 없다. `uk set` 이 바꾸는 필드는 `title` · `priority` · `tags` · `depends_on` · `collection` 이므로, 다른 필드(시각 네 필드 · `session` · `session_*` · `commits`)의 값 위반은 카드 파일에서 직접 고친다.
- 값 규칙에 걸린 목록에 `--add-*` · `--remove-*` 를 주면 고칠 기준이 없으므로 거절한다(`set.invalidList`).

`uk set` 은 준 플래그의 필드만 바꾸고, 불변식 5 대로 `card.raw` 위에 더하므로 고치지 않은 필드는 파일 그대로 남는다.

## 6. 바꾸는 차례

0. 5.1 · 5.2 의 값 규칙 가운데 지금 `checkData` 에 없는 것(시각 · `commits` · `tags` 와 `session_*` 의 제어 문자 · 코멘트 `from` 의 이름 형식과 본문의 제어 문자)은 규칙을 좁히는 변경이다. 그래서 5.4 를 이 설계에도 적용한다.
   2026-12-17 에 그 값을 셌다. 대상은 `~/LOCAL/01-01_Projects/*/.uhd-kanban` 이 있는 보드 여섯 개(카드 2,207개 · 코멘트 10,069개)의 사본이다. 새 규칙에 걸리는 값은 0개였다. 그래서 이 설계에는 `uk migrate` 단계가 없다.
   센 스크립트는 사본 보드의 카드 파일만 읽는다. 다섯 종류의 위반을 넣은 카드에서 다섯 가지를 모두 셌으므로 이 셈은 위반을 잡는다. 같은 사본에서 main 의 `uk check` 는 여섯 보드 모두 위반 0건이었다. 따라서 0.31.0 이 뺀 `service:gemini` 태그도 남아 있지 않다.
1. (0.35.0) 필드 표 `lib/card-fields.mjs` 를 만들고, `readBoard` 가 값 규칙에 걸린 값을 `card.data` 에서 빼게 한다. `checkData` 에는 관계 규칙만 남긴다.
   - `writeCard` 는 쓰기 전에 필드 표로 검사한다(불변식 4).
   - 파일을 옮긴 뒤 내용을 쓰는 `moveCard` 와 `uk set` 은 옮기기 전에 같은 검사를 한 번 더 한다. 옮긴 뒤에 `writeCard` 가 거절하면 이름과 내용이 어긋난 파일이 남기 때문이다.
   - `uk new` · `uk set` 이 lock 을 잡기 전에 하는 인자 검사(종료 코드 2)는 필드 표의 `fieldProblems` 를 부르게 바꾼다. 5.3 의 제목 검사 두 곳이 이것이다.
2. (0.36.0) 5.5 의 고치기 경로와 `card.raw`(불변식 5).
3. (0.37.0) 코멘트를 `readBoard` 에서 한 번 파싱해 읽는 쪽 호출을 `card.comments` 로 바꾸고, 5.2 의 머리 줄 값 규칙(`re` 포함)을 더한다.
4. (0.37.1) 5.3 의 나머지 검사를 지운다.
5. 0.31.0 의 `service:gemini` 태그는 0단계에서 남은 것이 없음을 확인했으므로 옮기는 단계를 내지 않는다. 저장소에 릴리스 절차 문서가 없으므로 5.4 의 규칙은 이 문서가 갖는다.

각 차례는 따로 릴리스하고, 앞 차례를 확인한 뒤 다음 차례를 시작한다.

## 7. 확인 방법

- 필드 표의 필드마다 값 규칙을 어긴 카드를 임시 보드에 만든다. 그 보드에서 두 가지를 본다.
  - `uk board --json` · `uk flow --json` · `uk inbox --all --json` 출력에 그 값이 없다.
  - `uk check` 출력에는 그 값이 있다.
- 깨 보기:
  - 필드 표에서 session 규칙을 빼면 `../../outside` 가 `uk flow --json` 의 대화 기록 경로로 다시 나오는지 본다.
  - title 규칙을 빼면 ESC 가 `uk board --json` 에 다시 나오는지 본다.
- 불변식 4: 규칙에 걸리는 값을 `writeCard` · `moveCard` 에 넘기면 파일을 건드리기 전에 거절하는지 본다.
- 불변식 5: 값 규칙에 걸린 `created_at` 이 있는 카드에 `uk set --priority` 를 실행하면 파일을 건드리지 않고 거절하는지 본다. 2026-12-17 에 `card.raw` 를 `card.data` 로 바꿔 같은 명령을 실행했을 때, `created_at` 이 지워진 채 쓰였고 `uk check` 가 종료 코드 0 을 냈다.
- 위반 없는 보드에서는 main 과 출력이 같은지 본다. 이 비교는 회귀가 없다는 것만 보이고, 설계가 맞다는 증거는 아니다.

## 8. 정한 것

2026-12-17 사용자 결정(「다섯 가지 모두 권장안대로 진행해」).

1. **값 규칙에 걸리면 그 필드만 `card.data` 에서 뺀다.** 카드는 보드에 보이고, 사람은 `uk check` 로 위반을 본다. 지금 `readBoard` 는 frontmatter 를 파싱하지 못한 카드만 빼고(`lib/board.mjs:70` 의 `FrontmatterError` 처리), 값이 틀린 카드는 보여 준다. 이 동작은 바뀌지 않는다.

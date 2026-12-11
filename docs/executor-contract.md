# 실행기 상태 계약 v1

2026-12-10 확정. 세 저장소(skill-kanban · peer-bridge · claude-peer)의 메인 조율 세션이 정했다. 이 문서의 원본은 skill-kanban 이다. 이 계약을 읽어 쓰는 쪽이 uhd-kanban(`uk`)이기 때문이다.

uhd-kanban 은 Claude Code 카드를 지금처럼 `claude --bg` 로 띄운다. Claude Code 가 아닌 서비스의 카드는 실행기에 맡긴다. 실행기는 카드 세션을 띄우고 감독하는 별도 프로그램이고, 지금 두 가지가 있다.

| executor 값 | 실행 파일 | 맡는 service 값 |
|---|---|---|
| `claude-peer` | `claude-peer` | `claude-peer` |
| `peer-bridge` | `pbridge` | `agy` · `codex` · `gemini` · `paseo` |

## 1. 연동 원칙

- 세 프로그램은 각자 단독으로 동작한다. 연동은 CLI 의 `--json` 출력과 형식 버전이 있는 데이터 파일로만 한다. 남의 모듈을 import 하지 않고 남의 내부 파일을 직접 읽지 않는다.
- uk 가 읽는 것은 두 가지뿐이다. ① `<실행 파일> cards --json --all` 의 출력 ② 그 출력 항목의 `transcriptPath` 가 가리키는 JSONL 파일. 상태 파일을 두는 디렉터리(stateDir)는 실행기 내부 사항이고 uk 는 그 위치를 모른다.
- 연동 대상이 없으면 명시적으로 실패한다. 실행 파일이 없거나 출력이 이 계약과 다르면 uk 는 오류로 끝나고, 다른 동작(예: Claude Code 로 띄우기)으로 바꾸지 않는다.

## 2. 세션 항목

`cards --json --all` 은 세션 항목의 JSON 배열 하나를 stdout 에 낸다. `--all` 이 없으면 끝나지 않은 항목만 낸다. 끝난 항목은 지우지 않는다. uk 의 recover 와 flow 가 세션이 끝난 뒤에 그 항목을 읽기 때문이다.

| 필드 | 형식 | 뜻 |
|---|---|---|
| `schemaVersion` | 정수 `1` | 이 계약의 판. uk 는 1 이 아니면 명시적으로 실패한다 |
| `executor` | 문서 머리 표의 executor 값 | 이 항목을 낸 실행기 |
| `service` | 문서 머리 표의 service 값. 그 실행기가 맡는 값이다 | 카드 세션을 실행하는 서비스 |
| `host` | 문자열 또는 null | 감독 프로세스가 도는 기계의 id(2.1절). null 은 이 필드가 없던 상태 파일이고, 읽는 쪽의 기계로 본다 |
| `sessionId` | UUID 문자열 | 세션 id. uk 가 카드 frontmatter 의 `session` 에 적는다. outbox · message-log 파일 이름에 쓰므로 UUID 형식이어야 한다 |
| `shortId` | 문자열 | `sessionId` 의 앞 8자 |
| `name` | 문자열 | 카드 세션 이름 `k<id>` |
| `cwd` | 절대 경로 | 세션의 작업 디렉터리 |
| `pid` | 정수 또는 null | 감독 프로세스의 pid. 감독 프로세스가 끝났으면 null |
| `state` | 3절의 값 | 세션 상태 |
| `status` | `'busy'` · `'idle'` · null | `busy`: 턴 실행 중. `idle`: between-turns 대기 중(그 대기가 있는 실행기만 쓴다). null: 프로세스 없음 |
| `startedAt` | 정수(ms, Unix epoch) | 세션을 띄운 시각. 세션 동안 바꾸지 않는다 |
| `endedAt` | 정수(ms) 또는 null | 끝난 시각. 끝나지 않았으면 null |
| `exitReason` | 3절의 값 또는 null | 끝난 이유. 끝나지 않은 세션(state `working` · `idle`)만 null |
| `detail` | 문자열 또는 null | exitReason 을 보충하는 글(예: `process_gone`) |
| `model` | 문자열 또는 null | 서비스에 넘긴 모델 값 |
| `effort` | 문자열 또는 null | 서비스에 넘긴 effort 값 |
| `transcriptPath` | 절대 경로 또는 null | 대화 기록 JSONL(4절) |
| `resumedFrom` | UUID 문자열 또는 null | 이어 간 이전 세션의 `sessionId` |
| `serviceSessionId` | 문자열 또는 null | 서비스 자체의 세션 · 스레드 id. 실행기가 이어 가기에 쓴다 |
| `costUsd` | 수 또는 null | 실행기가 잰 비용(USD). 재지 않으면 null |

uk 는 항목마다 표의 필드가 모두 있는지와 값의 형식을 본다(`plugins/uhd-kanban/skills/uhd-kanban/lib/executors/contract.mjs` 의 `fieldChecks`). 값이 null 일 수 있는 필드도 키는 있어야 한다. 표에 없는 필드는 보지 않는다. 항목 하나라도 다르거나, stdout 이 JSON 배열이 아니거나, 실행 파일이 PATH 에 없거나, 종료 코드가 0 이 아니면 그 세션을 판정하는 uk 명령(`board` · `flow` · `run` · `recover`)이 종료 코드 1 로 끝난다.

### 2.1 host 값

host 는 두 항목이 같은 기계의 것인지 비교하는 데만 쓴다. 그래서 네트워크 · 이름 충돌로 바뀌지 않는 기계 id 를 쓴다. 실행기와 uk 가 같은 규칙으로 이 기계의 값을 구한다.

| OS | 읽는 값 |
|---|---|
| macOS | `/usr/sbin/ioreg -rd1 -c IOPlatformExpertDevice` 출력의 `"IOPlatformUUID"` 값 |
| Linux | `/etc/machine-id` 의 내용 |
| Windows | `%SystemRoot%\System32\reg.exe query HKLM\SOFTWARE\Microsoft\Cryptography /v MachineGuid` 의 값 |

- 외부 명령은 위 표의 절대 경로로 부른다. PATH 에 `/usr/sbin` 이 없는 프로세스(launchd 가 띄운 것 · 일부 훅)가 `hostname:` 값을 적으면 같은 기계의 항목이 두 값으로 갈린다.
- 앞뒤 공백을 지우고 소문자로 바꾼다.
- 읽지 못하면 `hostname:` 에 `os.hostname()` 을 소문자로 붙인 값을 쓴다.
- 프로세스마다 한 번 읽어 캐시한다.
- **같은 기계 판정.** 항목의 host 가 ① 이 기계의 id ② null ③ `hostname:` 에 이 기계의 `os.hostname()` 소문자를 붙인 값 중 하나면 이 기계의 항목이다. 실행기의 pid 확인(3절)과 uk 의 `unknown` 판정(5절)이 이 규칙을 쓴다.
- `os.hostname()` · macOS 의 LocalHostName 을 기본값으로 쓰지 않는다. macOS 는 네트워크에 따라 hostname 을 바꾸고, Bonjour 이름이 충돌하면 LocalHostName 에 숫자를 붙인다.

### 2.2 이어 가기

- 이어 가기는 새 `sessionId` 로 띄우고 `resumedFrom` 에 이전 id 를 적는다. uk 는 카드의 `session` 을 새 id 로 고쳐 적는다. Claude Code 의 `claude --bg --resume` 과 같은 방식이다.

## 3. state 와 exitReason

| state | 뜻 | 쓰는 exitReason |
|---|---|---|
| `working` | 감독 프로세스가 있고 끝나지 않았다 | null |
| `idle` | 감독 프로세스가 있고 between-turns 대기 중이다 | null |
| `done` | 끝났다 | `finished`(모델이 작업을 끝냈다 · between-turns 명령이 종료 코드 4 로 끝났다, 6절) · `idle_timeout` |
| `blocked` | 한도에서 멈췄다. 사람이 정해야 이어 간다 | `budget` · `turns` |
| `failed` | 오류로 끝났다 | `error` · `rate_limited` |
| `stopped` | stop 명령으로 멈췄다 | `stopped` |

- **감독 프로세스가 사라진 항목.** 감독 프로세스가 강제 종료되면 상태 파일이 `working` · `idle` 로 남는다. `cards` CLI 는 같은 host 의 항목마다 pid 가 살아 있는지 확인하고, 사라졌으면 state `failed` · exitReason `error` · detail `process_gone` 으로 낸다.
- **다른 host 의 항목.** 보드는 SMB 로 Mac 두 대가 공유한다. pid 확인은 같은 기계에서만 맞으므로, 2.1절의 같은 기계 판정에 들지 않는 항목은 확인하지 않고 기록 그대로 낸다. uk 는 그 항목을 `unknown` 으로 판정한다.
- **between-turns 가 없는 실행기.** 첫 턴이 끝나면 `done` · `finished` 다. claude-peer 는 status 로 `busy` · null 만 쓰고 `idle` 로 남지 않는다.

## 4. 대화 기록 JSONL

`transcriptPath` 의 파일은 줄마다 JSON 객체 하나이고, 줄은 `JSON.stringify` 의 출력 그대로다(공백 · 줄바꿈 없음). uk 의 `lastTurn`(`plugins/uhd-kanban/skills/uhd-kanban/lib/sessions.mjs`)이 줄을 파싱하기 전에 `^\{"[^"]+":` 와 `"type":"(user|assistant)"` 문자열로 거르기 때문이다.

| 필드 | 형식 | 뜻 |
|---|---|---|
| `type` | `'user'` · `'assistant'` | 줄의 종류. 다른 값의 줄은 uk 가 읽지 않는다 |
| `cwd` | 절대 경로 | 그 턴의 작업 디렉터리. uk 의 recover 가 마지막 줄의 값에서 이어 간다(worktree) |
| `timestamp` | ISO 8601 문자열 | 줄을 쓴 시각 |
| `sessionId` | UUID 문자열 | 2절의 `sessionId` |
| `message` | `{ role, content, stop_reason }` | `stop_reason` 이 `tool_use` 면 도구 결과를 기다리는 줄이다 |

## 5. uk 의 판정

uk 는 실행기로 띄운 카드의 frontmatter 에 `session_executor`(executor 값) · `session_service`(service 값)를 `session` 과 함께 적는다. 두 키가 없는 카드는 Claude Code 로 띄운 카드다. 판정할 때 `session_executor` 실행기의 `cards --json --all` 에서 카드의 `session` 과 같은 `sessionId` 의 항목을 찾는다. 띄운 뒤 카드의 `service:` 태그를 바꿔도 판정은 기록된 실행기로 한다. `uk recover` 는 `session_service` 와 지금 `service:` 태그가 다르면 이어 가지 않는다. 이어 가기는 그 세션을 띄운 실행기만 할 수 있기 때문이다.

| 항목 | uk 의 판정 | run.max_parallel |
|---|---|---|
| state `working` · `idle` | `live` | 센다 |
| state `done` · `blocked` | `done` | 세지 않는다 |
| state `failed` · `stopped` | `resume` | 세지 않는다 |
| 다른 host 의 항목, 표에 없는 state | `unknown` | 센다 |
| 목록에 없다 | `resume` | 세지 않는다 |

`restart` 판정(Claude Code 데몬이 다시 띄운 세션)은 실행기 카드에 생기지 않는다. `unknown` 이면 `uk recover` 가 다른 기계의 항목인지, 3절 표에 없는 state 인지를 출력한다.

## 6. between-turns 명령의 종료 코드

`pbridge card launch --between-turns '<JSON 배열 argv>'` 로 준 명령은 턴이 끝날 때마다 셸 없이 실행된다. uk 는 그 자리에 `uk inbox k<id> --turn` 을 넘긴다. pbridge 는 그 명령의 결과를 아래대로 처리한다(계약 2 의 원본은 peer-bridge 다).

| 결과 | pbridge 의 처리 |
|---|---|
| 종료 코드 0, stdout 있음 | 그 stdout 을 다음 user 턴으로 보낸다 |
| 종료 코드 0, 빈 stdout | status `idle` 로 `--idle-poll` 초 뒤 다시 실행한다. `--idle-timeout` 이 지나면 state `done` · exitReason `idle_timeout` |
| 종료 코드 4 | state `done` · exitReason `finished` |
| 그 밖의 종료 코드(1 · 2 · 3 포함), 실행 파일 없음, 시그널로 끝남 | state `failed` · exitReason `error` · detail `between_turns_exit_<코드>: <stderr 첫 줄>`. 다시 실행하지 않는다 |

- 4 를 쓰는 것은 uk 의 기존 종료 코드(0 · 1 위반 · 2 사용법 · 3 보드 없음)와 겹치지 않게 하려는 것이다. 보드 없음(3)이나 `UK_SESSION_ID` 없음(2)이 정상 종료나 무한 재시도로 기록되지 않는다.
- 보드 lock 대기 시간 초과 같은 일시적 실패도 `failed` 로 끝나고, uk 의 판정(5절)에서 `resume` 이 되어 `uk recover` 가 이어 간다.

## 7. 관련 계약

- `pbridge card launch` · `pbridge card stop` · `pbridge cards` 의 인자와 종료 코드는 peer-bridge 가 원본을 갖는다(계약 2).
- `claude-peer card` · `claude-peer stop` · `claude-peer cards` 의 인자는 claude-peer 가 원본을 갖는다.
- 실행기가 카드 세션 프로세스의 env 에 `UK_SESSION_ID`(그 세션의 `sessionId`) · `UK_EXECUTOR`(executor 값)를 넣고 `CLAUDE_CODE_SESSION_ID` 를 지운다. `sessionId` 는 실행기가 만들고, uk 는 띄우기 명령의 반환값에서 읽어 카드 frontmatter 의 `session` 에 적는다. uk 의 명령은 `UK_SESSION_ID` 가 있으면 `CLAUDE_CODE_SESSION_ID` 대신 그 값으로 부른 세션을 안다.
- `UK_SESSION_ID` 가 있으면 UUID 여야 하고 `UK_EXECUTOR` 는 `peer-bridge` · `claude-peer` 중 하나여야 한다(`lib/executors/index.mjs` 의 `callerOf`). 아니면 `uk comment` · `uk inbox --turn` 이 종료 코드 1 로 끝난다. `UK_SESSION_ID` 가 있으면 `CLAUDE_CODE_SESSION_ID` 가 남아 있어도 uk 는 그 값으로 세션 이름 · 메인 세션 · 보드를 찾지 않는다.
- 실행기 카드 세션이 부른 `uk comment` 는 `SendMessage to=` 줄을 stdout 에 내지 않는다. 그 줄은 `claude agents --json` 목록의 세션이 SendMessage 도구로 보내는 줄이고, 실행기 카드 세션은 그 목록에 없다. 같은 이유로 그 세션의 이름을 찾지 못하므로 `--from k<id>` 를 준다. 없으면 종료 코드 2 다.
- 그 메시지를 `.uhd-kanban/outbox/<UK_SESSION_ID>.jsonl` 에도 적는 것은 `.uhd-kanban/config.json` 의 `run.executor_outbox` 가 `true` 일 때다. 키가 없으면 `false` 다. 그 파일을 꺼내 메인 세션에 보내는 쪽은 아직 정하지 않았으므로, `true` 이면 `uk check` 가 그 파일을 「claude agents --json 목록에 없는 세션의 outbox」로 알린다.

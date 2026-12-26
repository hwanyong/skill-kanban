# 실행기 상태 계약 v1

2026-12-10 확정. 세 저장소(skill-kanban · peer-bridge · claude-peer)의 메인 조율 세션이 정했다. 이 문서의 원본은 skill-kanban 이다. 이 계약을 읽어 쓰는 쪽이 uhd-kanban(`uk`)이기 때문이다.

uhd-kanban 은 Claude Code 카드를 지금처럼 `claude --bg` 로 띄운다. Claude Code 가 아닌 서비스의 카드는 실행기에 맡긴다. 실행기는 카드 세션을 띄우고 감독하는 별도 프로그램이고, 지금 두 가지가 있다.

| executor 값 | 실행 파일 | 맡는 service 값 |
|---|---|---|
| `claude-peer` | `claude-peer` | `claude-peer` |
| `peer-bridge` | `pbridge` | `agy` · `codex` |

## 1. 연동 원칙

- 세 프로그램은 각자 단독으로 동작한다. 연동은 CLI 의 `--json` 출력과 형식 버전이 있는 데이터 파일로만 한다. 남의 모듈을 import 하지 않고 남의 내부 파일을 직접 읽지 않는다.
- uk 가 읽는 것은 세 가지뿐이다. ① `<실행 파일> cards --json --all` 의 출력 ② 그 출력 항목의 `transcriptPath` 가 가리키는 JSONL 파일 ③ route 카드를 띄울 때 `pbridge doctor --json` 의 출력(8절). 상태 파일을 두는 디렉터리(stateDir)는 실행기 내부 사항이고 uk 는 그 위치를 모른다.
- 연동 대상이 없으면 명시적으로 실패한다. 실행 파일이 없거나 출력이 이 계약과 다르면 uk 는 오류로 끝나고, 다른 동작(예: Claude Code 로 띄우기)으로 바꾸지 않는다.
- Windows 에서 npm 전역 설치는 실행 파일을 cmd-shim 이 만든 `<이름>.cmd` 로 둔다. uk 는 `PATH` 와 `PATHEXT` 로 그 파일을 찾고, 마지막 줄에 적힌 실제 스크립트를 node 로 실행한다. `cmd.exe` 를 거치지 않으므로 인자(`--prompt-file` 경로 · `--between-turns` 의 JSON 등)를 `cmd.exe` 가 다시 해석하지 않는다(`lib/spawn-target.mjs`, peer-bridge `src/runtime/spawn-target.mjs` 와 같은 방법). cmd-shim 이 만들지 않은 `.cmd` · `.bat` 는 Node 가 셸 없는 실행을 EINVAL 로 거부하고, uk 는 그 오류로 끝난다.

## 2. 세션 항목

`cards --json --all` 은 세션 항목의 JSON 배열 하나를 stdout 에 낸다. `--all` 이 없으면 끝나지 않은 항목만 낸다. 끝난 항목은 지우지 않는다. uk 의 recover 와 flow 가 세션이 끝난 뒤에 그 항목을 읽기 때문이다.

| 필드 | 형식 | 뜻 |
|---|---|---|
| `schemaVersion` | 정수 `1` | 이 계약의 판. uk 는 1 이 아니면 명시적으로 실패한다 |
| `executor` | 문서 머리 표의 executor 값 | 이 항목을 낸 실행기 |
| `service` | 문서 머리 표의 service 값. 그 실행기가 맡는 값이다. 지원을 뺀 서비스(`lib/services.mjs` 의 `RETIRED_SERVICES`)의 지난 세션 항목은 그 서비스를 띄우던 실행기의 항목이면 받는다 | 카드 세션을 실행하는 서비스 |
| `host` | 문자열 또는 null | 감독 프로세스가 도는 기계의 id(2.1절). null 은 이 필드가 없던 상태 파일이고, 읽는 쪽의 기계로 본다 |
| `sessionId` | UUID 문자열 | 세션 id. uk 가 카드 frontmatter 의 `session` 에 적는다. 카드 값 규칙(`lib/card-fields.mjs` 의 `session`)이 UUID 만 받으므로 UUID 형식이어야 한다 |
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

### 2.3 원격으로 띄운 세션의 `remote`

peer-bridge 가 다른 컴퓨터에 띄운 세션(7절의 `--on`)의 항목에는 2절 표의 필드에 `remote` 객체가 더해진다. 원본은 peer-bridge docs/03-interface-spec.md 5.7절이다(2026-12-26 peer-bridge bd0af61). `host` · `pid` 는 세션이 도는 컴퓨터의 값이고, `cwd` · `transcriptPath` 는 띄운 컴퓨터의 경로다. `sessionId` 는 두 컴퓨터의 목록에서 같다.

| 필드 | 형식 | 뜻 |
|---|---|---|
| `remote.name` | 문자열 | `pbridge remote add` 로 등록한 컴퓨터 이름 |
| `remote.cwd` | 문자열 | 그 컴퓨터에서 작업하는 폴더 |
| `remote.confirmedAt` | 정수(ms) 또는 null | 마지막으로 확인한 시각. 확인한 적이 없으면 null |
| `remote.lastState` | 문자열 또는 null | 그때의 state |

`remote` 는 없어도 되는 필드다. 있는데 형식이 표와 다르면 uk 는 2절의 다른 필드와 같이 목록을 거절한다. uk 는 `remote.name` 을 메시지에 적고 나머지 값은 쓰지 않는다.

- 실행기가 그 컴퓨터에 확인한 `state` 를 내므로 uk 는 다른 host 여도 `state` 로 판정한다. 확인하지 못하면 실행기가 `state` 를 `unknown` 으로 내고, 3절 표에 없는 값이라 uk 의 판정도 `unknown` 이다. 그때 `uk run` · `uk recover` 는 `pbridge card wait <shortId>` 로 다시 연결하라고 출력한다.
- `uk recover` 는 띄운 컴퓨터에서 실행한다. pbridge 가 이전 세션이 돌던 컴퓨터에서 이어 간다.

## 3. state 와 exitReason

| state | 뜻 | 쓰는 exitReason |
|---|---|---|
| `working` | 감독 프로세스가 있고 끝나지 않았다 | null |
| `idle` | 감독 프로세스가 있고 between-turns 대기 중이다 | null |
| `done` | 끝났다 | `finished`(모델이 작업을 끝냈다 · between-turns 명령이 종료 코드 4 로 끝났다, 6절) · `idle_timeout` |
| `blocked` | 한도에서 멈췄다. 사람이 정해야 이어 간다 | `budget` · `turns` |
| `failed` | 오류로 끝났다 | `error` · `rate_limited` |
| `stopped` | stop 명령으로 멈췄다 | `stopped` |

- **감독 프로세스가 사라진 항목.** 감독 프로세스가 강제 종료되면 상태 파일이 `working` · `idle` 로 남는다. `cards` CLI 는 같은 host 의 항목마다 pid 가 살아 있는지 확인한다. state 가 `working` · `idle` 인데 pid 가 살아 있지 않으면 상태 파일을 한 번 더 읽고 판정한다. 다시 읽어도 `working` · `idle` 이면 state `failed` · exitReason `error` · detail `process_gone` 으로 낸다. 다시 읽는 것은 감독 프로세스가 최종 상태를 쓰고 끝나는 순간에 읽으면 실제로는 `blocked` 인 세션을 `failed` · `process_gone` 으로 냈기 때문이다(2026-12-10 claude-peer 의 빨리 끝나는 시험 3회 중 2회 재현, claude-peer k50 에서 고쳤다).
- **다른 host 의 항목.** 보드는 SMB 로 Mac 두 대가 공유한다. pid 확인은 같은 기계에서만 맞으므로, 2.1절의 같은 기계 판정에 들지 않는 항목은 확인하지 않고 기록 그대로 낸다. uk 는 그 항목의 state 가 `working` · `idle` 이면 `unknown` 으로, 끝난 state 이면 5절 표대로 판정한다. 끝난 state 는 그 세션의 감독 프로세스나 그 기계의 실행기가 적은 마지막 값이라 pid 를 확인하지 않아도 되기 때문이다.
- **between-turns 명령 없이 띄운 세션.** 첫 턴이 끝나면 `done` · `finished` 다. between-turns 명령과 함께 띄운 세션은 그 명령이 종료 코드 0 · 빈 stdout 으로 끝나면(6절) 두 실행기(peer-bridge · claude-peer) 모두 state `idle` · status `idle` 로 남는다. 코멘트는 턴이 끝날 때 between-turns 명령으로만 전달되고 턴 도중에는 전달되지 않는다.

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

uk 는 실행기로 띄운 카드의 frontmatter 에 `session_executor`(executor 값) · `session_service`(service 값)를 `session` 과 함께 적는다. 두 키가 없는 카드는 Claude Code 로 띄운 카드다. 지원을 뺀 서비스(`RETIRED_SERVICES`)를 그 서비스를 띄우던 실행기와 함께 적은 기록도 위반으로 보지 않는다. 기록은 지난 실행의 값이고, 새로 띄우는 것은 `service:` 태그 검사가 막는다. 판정할 때 `session_executor` 실행기의 `cards --json --all` 에서 카드의 `session` 과 같은 `sessionId` 의 항목을 찾는다. 띄운 뒤 카드의 `service:` 태그를 바꿔도 판정은 기록된 실행기로 한다. `uk recover` 는 `session_service` 와 지금 `service:` 태그가 다르면 이어 가지 않는다. 이어 가기는 그 세션을 띄운 실행기만 할 수 있기 때문이다. route 카드(`service:@<route>`)는 고른 후보의 uk 프로필 · effort 를 `session_model` · `session_effort` 에 함께 적고, `uk recover` 는 다시 고르지 않고 그 기록으로 이어 간다(8절).

| 항목 | uk 의 판정 | run.max_parallel |
|---|---|---|
| state `working` · `idle` | `live` | 센다 |
| state `done` · `blocked` | `done` | 세지 않는다 |
| state `failed` · `stopped` | `resume` | 세지 않는다 |
| 다른 host 의 항목이고 state 가 `working` · `idle`(`remote` 가 있으면 위의 `live`), 표에 없는 state | `unknown` | 센다 |
| 목록에 없고 카드의 `session_host` 가 다른 기계다 | `unknown` | 센다 |
| 목록에 없다(그 밖) | `resume` | 세지 않는다 |

`session_host` 는 uk 가 `session` 과 함께 적는 값이다. 항목의 `host`(null 이면 이 기계의 id)의 SHA-256 앞 12자리이고, Claude Code 카드에도 적는다. 카드 파일은 공개 저장소에 올라갈 수 있어 기계 id 를 그대로 적지 않는다. 세션 목록은 기계마다 따로라 다른 기계에서 띄운 세션은 이 기계의 목록에 없다. 0.48.0 까지는 그 카드를 `resume` 으로 판정해 `uk run` 이 같은 카드의 세션을 하나 더 띄울 수 있었다. `session_host` 가 없는 카드는 이 기계의 세션으로 본다. 그 세션이 끝난 것을 사람이 확인했으면 `uk run k<id> --assume-ended` 로 새로 띄운다. 다른 기계에서 끝난 세션은 `uk recover` 가 이어 가지 않는다(`remote` 가 있는 항목은 이어 간다).

`restart` 판정(Claude Code 데몬이 다시 띄운 세션)은 실행기 카드에 생기지 않는다. `unknown` 이면 `uk recover` 가 다른 기계의 항목인지, 3절 표에 없는 state 인지를 출력한다.

## 6. between-turns 명령의 종료 코드

`pbridge card launch --between-turns '<JSON 배열 argv>'` 와 `claude-peer card --between-turns '<JSON 배열 argv>'` 로 준 명령은 턴이 끝날 때마다 `--cwd` 디렉터리에서, 서비스 프로세스와 같은 env 로, 셸 없이 실행된다(다른 컴퓨터에 띄운 세션은 7절의 `--on`). uk 는 그 cwd 에서 보드를 찾는다(linked worktree 이면 주 worktree 의 보드). uk 는 그 자리에 `uk inbox k<id> --turn` 을 넘기고, argv 의 첫 값은 uk 를 실행한 node 의 절대 경로(`process.execPath`), 둘째 값은 `bin/uhd-kanban.mjs` 의 절대 경로다(`lib/delivery.mjs` 의 `turnCommand`). 두 실행기는 그 명령의 결과를 아래대로 처리한다. 계약 2 의 원본은 peer-bridge 이고, claude-peer 는 2026-12-10 의 k50 · k51 에서 같게 했다.

| 결과 | 실행기의 처리 |
|---|---|
| 종료 코드 0, stdout 있음 | 그 stdout 을 다음 user 턴으로 보낸다 |
| 종료 코드 0, 빈 stdout | status `idle` 로 `--idle-poll` 초 뒤 다시 실행한다. `--idle-timeout` 이 지나면 state `done` · exitReason `idle_timeout` |
| 종료 코드 4 | state `done` · exitReason `finished` |
| 그 밖의 종료 코드(1 · 2 · 3 포함), 실행 파일 없음, 시그널로 끝남 | state `failed` · exitReason `error` · detail `between_turns_exit_<코드\|시그널 이름\|ENOENT>: <stderr 첫 줄>`. 실행 파일이 없으면 `ENOENT` 다. 다시 실행하지 않는다 |
| 한 번의 실행이 `--between-turns-timeout` 초(기본 120)를 넘음 | 그 명령의 프로세스 그룹에 SIGTERM 을 보내고 5초 뒤 SIGKILL 을 보낸다. state `failed` · exitReason `error` · detail `between_turns_timeout_<초>s: <stderr 첫 줄>`. 다시 실행하지 않는다 |

- stderr 첫 줄이 비면 detail 에서 `: ` 부터 빼고 `between_turns_exit_<코드|시그널 이름|ENOENT>` · `between_turns_timeout_<초>s` 만 적는다.
- between-turns 명령은 자기 프로세스 그룹으로 띄우고, 시간 제한을 넘으면 그 그룹에 신호를 보낸다. win32 에는 프로세스 그룹 kill 이 없으므로 그 명령 프로세스에만 보낸다.
- `--between-turns-timeout` · `--idle-poll` · `--idle-timeout` 은 1 이상 2147483 이하의 정수 초다. 그 밖이면 띄우기 명령이 종료 코드 2 로 끝난다. 2147483 초는 2^31-1 ms 이고 Node `setTimeout` 이 받는 최대값이다. 값을 줄이지 않고 거절한다(2026-12-10 Node 26.10.0 실측: 2147483648 ms 를 주면 `TimeoutOverflowWarning` 을 내고 1 ms 로 바꿔 바로 실행했다).
- stop 명령은 실행 중인 between-turns 명령이 있으면 그 프로세스 그룹에도 SIGTERM 을 보내고, 5초 뒤에도 남아 있으면 SIGKILL 을 보낸다(시간 초과와 같은 단계).
- 한계: 실행기 프로세스 자체가 SIGKILL 로 끝나면 신호를 보낼 프로세스가 없어 between-turns 명령이 남을 수 있다.
- `uk inbox k<id> --turn` 은 그 카드 세션에 아직 전달하지 않은 코멘트(`.uhd-kanban/delivered.json` 의 `k<id>` 기록에 없는 것) 중 `[assign]` 과 그 세션이 쓴 것을 뺀 것의 번호와 읽을 명령(`uk inbox k<id> --refs …`)을 낸다. 코멘트 글은 내지 않는다(`docs/comment-delivery.md` 8절 4). `[assign]` 은 run · recover 가 세션을 띄운 기록이라 넘기면 띄울 때마다 그 기록만 든 턴이 한 번 더 돈다.
- 시간 제한은 명령 한 번의 실행에만 건다. 빈 stdout 뒤 `--idle-poll` 초를 기다리는 시간은 들지 않는다. `uk inbox --turn` 은 전달할 것이 없으면 보드 lock 을 잡지 않고, 있으면 최대 30초 기다린다(`lib/lock.mjs` 의 `WAIT_MS`).
- 4 를 쓰는 것은 uk 의 기존 종료 코드(0 · 1 위반 · 2 사용법 · 3 보드 없음)와 겹치지 않게 하려는 것이다. 보드 없음(3)이나 `UK_SESSION_ID` 없음(2)이 정상 종료나 무한 재시도로 기록되지 않는다.
- 보드 lock 대기 시간 초과는 종료 코드 0 과 빈 stdout 이고 stderr 에 이유를 낸다. 실행기는 전달할 것이 없는 때와 같이 `--idle-poll` 초 뒤 다시 실행한다. 0.49.0 까지는 종료 코드 1 이라 그 카드가 `failed` 로 끝났다(2026-12-25 doghoodie k1196).
- 그 밖의 일시적 실패는 `failed` 로 끝나고, uk 의 판정(5절)에서 `resume` 이 되어 `uk recover` 가 이어 간다.

## 7. 관련 계약

- `pbridge card launch` · `pbridge card stop` · `pbridge cards` 의 인자와 종료 코드는 peer-bridge 가 원본을 갖는다(계약 2).
- `claude-peer card` · `claude-peer stop` · `claude-peer cards` 의 인자는 claude-peer 가 원본을 갖는다.
- 두 실행기의 띄우기 명령은 같은 인자를 받기로 했다(2026-12-10): `--name k<id>` · `--prompt-file` · `--cwd` · `--model` · `--effort` · `--resume` · `--env-json` · `--between-turns` · `--idle-poll` · `--idle-timeout` · `--between-turns-timeout` · `--json`. pbridge 만 `--service` 와 `--provider <id>` · `--profile <이름>`(codex) · `--on <컴퓨터>` · `--pass-env <이름>` 을 더 받는다(uk 는 `--pass-env` 를 쓰지 않는다). `--env-json` 은 JSON 객체 하나가 든 파일의 경로이고(값은 문자열 또는 null, null 이면 지운다), 그 파일에 그룹 · 다른 사용자 권한 비트(`mode & 0o077`)가 하나라도 있으면 종료 코드 2 다(0600 · 0400 은 통과, win32 는 검사하지 않는다). `--json` 의 stdout 은 `{"sessionId","shortId","statePath","transcriptPath"}` 한 줄이다.
- `--provider <id>` 는 `peer.spawn` 의 provider 와 같은 규칙이다(2026-12-11 peer-bridge 조율 세션 확정). pbridge 는 codex 를 부르기 전에 세 경우를 종료 코드 2 로 거절한다: codex 가 아닌 service 에 줌, id 가 TOML bare key 글자(영문자 · 숫자 · `_` · `-`) 밖임, `--resume` 과 함께 줌. pbridge 는 launch 때 받은 provider 를 card 상태에 저장하고 `--resume` 이면 그 값을 `codex exec -c model_provider=<id>` 로 다시 넘긴다. codex 가 대화를 시작한 provider 와 다른 provider 로 이어 가는 요청을 `Cannot change this thread's model provider` 로 거절하기 때문이다. 그래서 uk 는 provider 를 카드에 기록하거나 비교하지 않고, 새 세션을 띄울 때만 프로필의 provider 를 넘긴다(`services.codex.models.<프로필>.provider`, `lib/profiles.mjs`).
- `--profile <이름>` 은 codex 프로필(`codex exec -p <이름>`)이다. peer-bridge 0.11.0 에 들어갔고 규칙의 원본은 peer-bridge docs/03-interface-spec.md 의 peer.spawn `profile` 항목이다(2026-12-16 peer-bridge-main 이 알림). claude-switch 가 oMLX provider 표를 `$CODEX_HOME/ccswitch-omlx.config.toml` 프로필 파일에만 써서 `--provider` 만으로는 codex 가 그 provider 를 찾지 못했기 때문이다. codex 전용이고 모든 턴에 넘긴다. 이름은 영문자 · 숫자 · `_` · `-` 만 받는다. 파일은 감독 프로세스의 env(`--env-json` 을 더한 env)의 `CODEX_HOME` 에서 찾고, 이름 형식이 틀리거나 파일이 없으면 종료 코드 2 다. `--resume` 과 함께 주면 종료 코드 2 이고 이전 세션의 profile 을 다시 쓴다. 상태 파일과 `cards --json` 항목에 `profile` 필드로 적는다. `--provider` 와 함께 주면 `-c model_provider` 가 프로필의 값을 덮어쓴다. `pbridge doctor` 는 `--profile` 을 받지 않는다. uk 는 이 값을 `services.codex.models.<uk 프로필>.profile` 에서 읽어 새 세션에만 넘기고 카드에 기록하지 않는다. 파일이 있는지는 보지 않는다. `run.env` 가 `CODEX_HOME` 을 바꿀 수 있어 그 env 를 받는 pbridge 가 판정한다.
- `--on <컴퓨터>` 는 `pbridge remote add` 로 등록한 컴퓨터에 세션을 띄운다(peer-bridge bd0af61, 2026-12-26 현재 출시 전. 0.11.11 에는 없다). uk 는 카드의 `on:<컴퓨터>` 태그 값을 새 세션에만 넘긴다. 그 태그는 `service:agy` · `service:codex` 카드에만 달 수 있다(`lib/services.mjs` 의 `REMOTE_SERVICES`). route 카드에 달지 않는 것은 후보를 고르는 `pbridge doctor`(8절)가 이 컴퓨터의 CLI 만 보기 때문이다. 등록하지 않은 이름은 pbridge 가 종료 코드 2 로 거절한다.
  - stdout 의 JSON 에 `remote`(컴퓨터 이름)와 `confirmed` 가 더 있고, 20초 안에 반환한다. `confirmed` 가 `false` 면 보냈지만 답을 받지 못한 것이고 종료 코드는 0 이다. uk 는 이것을 성공과 같이 카드에 적고, 다시 띄우지 말고 `pbridge card wait` 로 확인하라고 출력한다. 항목은 `unknown` 이라 `uk run` 이 그 카드를 다시 띄우지 않는다.
  - between-turns 명령은 띄운 컴퓨터의 `--cwd` 에서 실행된다. env 는 그 컴퓨터의 pbridged 의 것에 `UK_SESSION_ID` · `UK_EXECUTOR` 를 더한 것이고 `--env-json` 값은 들어가지 않는다. `uk inbox --turn` 은 `run.env` 를 쓰지 않는다. `--env-json`(`run.env`)의 값은 세션이 도는 컴퓨터의 서비스 프로세스에 들어가므로, `CODEX_HOME` 처럼 경로가 든 값은 그 컴퓨터의 경로여야 한다.
  - 세션 안에서 실행하는 `uk comment` · `uk move` 는 세션이 도는 컴퓨터의 디스크에서 실행된다. 프롬프트에는 `uk run` 을 실행한 uk 의 절대 경로가 들어가므로, 보드 폴더와 그 uk 가 두 컴퓨터에 같은 경로로 있어야 한다.
  - `pbridge card wait <id>` 의 종료 코드: 0 세션이 끝남(실패 · 중지도 0) · 3 다른 컴퓨터의 세션이 60초 동안 `unknown` · 4 `--timeout` 이 지남.
- 실행기 인자 이름은 Node 실행 옵션과 겹치지 않게 한다. 2026-12-10 Node 26.10.0 실측: 스크립트 경로 뒤에 둔 `--env-file <없는 경로>` 를 Node 가 가져가 스크립트가 시작되기 전에 stderr 에 `node: <경로>: not found` 를 내고 종료 코드 9 로 끝났다(shebang 으로 실행해도 같다). 파일이 있으면 스크립트는 돌지만 그 변수는 읽히지 않았다. `--env-file-if-exists <없는 경로>` 는 stderr 에 `<경로> not found. Continuing without it.` 를 내고 스크립트를 실행했다. `--env-json` 은 Node 가 가져가지 않고 스크립트의 argv 에 그대로 있었다.
- uk 가 두 실행기의 띄우기 명령(`claude-peer card` · `pbridge card launch`)에 넘기는 인자: `--name` · `--prompt-file` · `--cwd` · `--model`(태그가 있을 때) · `--effort`(태그가 있을 때) · `--resume`(recover) · `--env-json`(`run.env` 가 있을 때) · `--between-turns` · `--json`. `pbridge card launch` 에는 새 세션일 때만 `--service` 와 `--on`(`on:` 태그가 있을 때) · `--provider` · `--profile`(codex 의 uk 프로필에 있을 때)을 더하고, `--resume` 이면 모두 넘기지 않는다(이전 세션의 값). `--idle-poll` · `--idle-timeout` · `--between-turns-timeout` 은 실행기의 기본값을 쓴다. `--resume` 으로 띄운 세션은 이전 세션의 between-turns 를 물려받지 않으므로 recover 도 `--between-turns` 를 넘긴다. 프롬프트 파일과 env 파일은 권한 0700 임시 디렉터리 안에 0600 으로 쓰고 띄우기 명령이 반환하면 지운다. 반환값은 `--json` 의 한 줄이고 `plugins/uhd-kanban/skills/uhd-kanban/lib/executors/contract.mjs` 의 `contractExecutor` 한 곳에서만 읽는다. 실행기마다 다른 것(하위 명령 이름, 그 실행기만 받는 인자)은 `lib/executors/claude-peer.mjs` · `lib/executors/peer-bridge.mjs` 에 있다.
- pbridge 는 `--service cc` 를 받지 않는다(종료 코드 2). cc 카드는 uk 가 `claude --bg` 로 띄우고, uk 의 항목 검사가 executor `peer-bridge` 의 service 를 `agy` · `codex` 와 지원을 뺀 서비스의 지난 항목으로만 받기 때문이다. pbridge 의 `costUsd` 는 agy · codex 모두 null 이다(2026-12-11 peer-bridge 2f1f697).
- pbridge 는 `serviceSessionId` 가 null 인 세션의 `--resume` 을 종료 코드 2 로 거절한다. 서비스가 세션을 만들기 전에 끝난 세션이다(예: 서비스 CLI 의 인증 실패). uk recover 는 `pbridge cards` 항목에서 이것을 보고 띄우기 명령을 실행하지 않으며, 그 카드를 「이어 갈 수 없다」로 세고 `uk run k<id>` 로 새 세션을 띄우라고 출력한다(`lib/executors/peer-bridge.mjs` 의 `resumeProblem`). claude-peer 에는 이 규칙이 필요 없다. claude-peer 는 `serviceSessionId` 에 자기 `sessionId` 를 적고 자기 대화 기록 파일을 복사해 이어 가므로, 이어 가지 못하는 경우는 `transcriptPath` 의 파일이 없을 때이고 uk recover 의 대화 기록 검사가 그 경우를 거른다(2026-12-11 피어 세션이 claude-peer 의 커밋 전 작업 트리 `src/card.mjs` 를 읽어 확인).
- uk recover 는 띄우기 명령이 실패한 카드(실행 파일 없음 · 종료 코드가 0 이 아님 · stdout 이 `--json` 한 줄이 아님)를 그 카드 하나의 실패로 세고 다음 카드로 넘어간다. 실패 이유가 서비스마다 다르기 때문이다(예: 한 서비스의 CLI 만 PATH 에 없음).
- 실행기가 카드 세션 프로세스의 env 에 `UK_SESSION_ID`(그 세션의 `sessionId`) · `UK_EXECUTOR`(executor 값)를 넣고 `CLAUDE_CODE_SESSION_ID` 를 지운다. `sessionId` 는 실행기가 만들고, uk 는 띄우기 명령의 반환값에서 읽어 카드 frontmatter 의 `session` 에 적는다. uk 의 명령은 `UK_SESSION_ID` 가 있으면 `CLAUDE_CODE_SESSION_ID` 대신 그 값으로 부른 세션을 안다.
- `UK_SESSION_ID` 가 있으면 UUID 여야 하고 `UK_EXECUTOR` 는 `peer-bridge` · `claude-peer` 중 하나여야 한다(`lib/executors/index.mjs` 의 `callerOf`). 아니면 `uk comment` · `uk inbox --turn` 이 종료 코드 1 로 끝난다. `UK_SESSION_ID` 가 있으면 `CLAUDE_CODE_SESSION_ID` 가 남아 있어도 uk 는 그 값으로 세션 이름 · 메인 세션 · 보드를 찾지 않는다.
- 실행기 카드 세션이 부른 `uk comment` 의 보낸 이름은 `claude agents --json` 에서 찾지 않는다. 실행기 카드 세션은 그 목록에 없기 때문이다. 그 이름은 보드에서 frontmatter `session` 이 `UK_SESSION_ID` 인 카드의 이름(`k<id>`)으로 정한다(`lib/sessions.mjs` 의 `executorSessionName`). `--from` 을 주면 그 값을 쓴다. 그런 카드가 없고 `--from` 도 없으면 종료 코드 2 다. 카드 프롬프트의 `uk comment` 줄에는 `--from` 이 없다. 이 규칙이 없을 때 그 줄이 실행기 카드 세션에서 종료 코드 2 로 끝나는 것을 2026-12-11 실제 codex 카드 E2E 의 보드 사본에서 재현했고, 이 규칙은 그 뒤에 넣었다.
- 받는 이름(`--to`)이 실행기 카드 세션(`session_executor` 가 있는 카드의 `k<id>`)이면 그 세션의 턴이 끝날 때 실행기가 실행하는 `uk inbox k<id> --turn` 이 그 코멘트의 번호와 읽을 명령을 다음 턴의 입력으로 넘긴다. `uk comment` 는 그 세션에 아무것도 보내지 않는다.
- 실행기 카드 세션이 쓴 코멘트도 받는 세션이 보드에서 가져간다(`docs/comment-delivery.md` 5.2). 메인 세션 앞 코멘트는 메인 세션의 보드 모니터 mod 가 턴이 끝날 때와 `monitor.interval_seconds` 마다 실행하는 `uk inbox --pull` 이 그 번호와 읽을 명령을 내고, mod 가 그 stdout 을 `$.prompt.submit` 으로 넣는다. 0.39.0 까지는 그 세션의 `uk comment` 가 `.uhd-kanban/outbox/<UK_SESSION_ID>.jsonl` 에 적고 메인 세션의 mod 가 `monitor.interval_seconds` 마다 `uk outbox --executors` 로 꺼냈다(2026-12-11 사용자 결정. claude-peer 카드 보고 경로 2번). 0.40.0 은 outbox 를 읽고 쓰는 코드를 지웠고, 남은 파일은 `uk migrate` 가 지운다(`docs/comment-delivery.md` 6절 4).
- `$.prompt.submit` 의 글에는 uk 가 검사한 값(카드 id · 코멘트 번호 · kind · 보낸 이름)과 읽을 명령만 적고 코멘트 글은 넣지 않는다(`lib/prompt.mjs` 의 `deliveryText`). 그 글은 대화 기록에 `role: user` 로 남고 `it starts this turn in the user's place` 가 붙었다(2026-12-11 대화 기록 실측). 그래서 실행기 세션이 쓴 글을 넣으면 그 글이 사용자 지시와 같은 자리에 놓인다. 받는 세션은 코멘트 글을 읽을 명령(`uk inbox <받는 이름> --refs …`)의 stdout 으로 읽는다. 그 명령은 `node <plugin root>/skills/uhd-kanban/bin/uhd-kanban.mjs inbox` 의 전체 경로로 적는다. `uk` 는 SKILL.md 의 줄임말이라 PATH 에 없어, 스킬을 열지 않은 시험 세션은 `uk inbox` 를 종료 코드 127 로 실행하지 못했다. `$.prompt.submit` 은 세션이 idle 이면 바로 턴을 열었고, 30초짜리 턴을 도는 중이면 그 턴이 끝난 뒤 따로 턴을 열었다(같은 날 시험 보드 실측). 0.31.0 까지는 실행기 세션이 쓴 코멘트 첫 줄을 다른 세션에 보내 받는 쪽에는 그 글이 메인 세션이 보낸 메시지로 왔다(2026-12-16 kanban-main 보안 검토).
- 메인이 Claude Code 세션이 아니라 peer-bridge 피어이면(예: `claude-peer serve` 가 `custom:shooter-main` 으로 메인 역할을 하는 프로젝트) 코멘트를 가져갈 보드 모니터 mod 가 없다. 그런 메인은 `uk main --set <handle> --peer-bridge` 로 등록한다. `pbridge peers --all --json` 에 그 handle 의 닫히지 않은 피어가 있어야 하고, `main.json` 은 `{ name: <handle>, bridge: "peer-bridge", set_at }` 이다(session 이 없다). 그 뒤로 `uk comment` 는 받는 이름이 그 메인(`main` 이나 그 handle)인 코멘트를 쓴 뒤 `pbridge send <handle> <알림> --from cli:uhd-kanban --no-reply` 로 알린다(`lib/bridge.mjs`). 부른 쪽이 실행기 카드 세션이든 Claude Code 세션이든 같다. 알림에는 카드 세션 이름 · 코멘트 번호 · 코멘트 글을 읽는 명령(`node <uhd-kanban.mjs 전체 경로> inbox main --board <보드 루트>`. 0.39.0 까지는 `cd <보드 루트> && node … inbox main`)만 적고 코멘트 글은 넣지 않는다. 받는 쪽에는 그 알림이 kind `prompt` 인 `<peer-message from="cli:uhd-kanban" …>` 로 갔다(2026-12-11 peer-bridge 0.9.0 임시 broker 의 `pbridge poll` 실측). Claude Code 메인 세션의 `$.prompt.submit` 과 같은 이유로 실행기 세션이 쓴 글을 그 자리에 넣지 않는다. 이름 없이 `inbox` 를 부르면 Claude Code 세션이 아닌 쪽은 `claude agents --json` 에서 이름을 찾지 못해 종료 코드 2 로 끝났으므로 명령에 `main` 을 적는다. 그 피어가 쓴 코멘트(`--from` 이 `main` 이나 그 handle)는 그 피어에 알리지 않는다.
- `pbridge send` 가 실패해도(pbridge 가 PATH 에 없음 · 피어가 닫힘 · broker 가 멈춤) 코멘트는 카드에 있으므로 `uk comment` 는 종료 코드 0 이고 stderr 에 이유 한 줄을 낸다. 세 경우의 소요 시간은 0.11 ~ 0.24초였다(같은 날 시험 보드 실측). 다른 받는 이름(예: 다른 카드 세션) 앞 코멘트는 그 이름의 세션이 가져간다.

## 8. doctor 입력

카드의 `service:` 태그 값이 `@` 로 시작하면(`service:@<route>`) 그 카드는 route 카드다. `uk run` 은 프로필 표(`profiles.json`, 형식 2 · 3 보드는 `profiles.v2.json`)의 `routes.<route>` 후보를 차례대로 보고, 후보마다 `pbridge doctor --json` 을 실행해 지금 일을 받을 수 있는 첫 후보로 띄운다(`plugins/uhd-kanban/skills/uhd-kanban/lib/routes.mjs`). doctor 의 인자와 출력 형식의 원본은 peer-bridge docs/03-interface-spec.md 의 `pbridge doctor` 다.

route 카드를 띄우려면 peer-bridge 0.11.0 이상이 필요하다. `schema_version` 과 `--settings` · `--cwd` 를 넣은 커밋 55fa554 는 0.10.0 출시 커밋 604dc7c 뒤 · 0.11.0 출시 커밋 e007853 앞에 있고, 0.10.0 의 `src/runtime/doctor.mjs` 에는 `schema_version` 이 없다(2026-12-16 peer-bridge 저장소의 `git grep` 으로 확인). 서비스 카드(`service:agy` 등) 자체의 요구 판은 바뀌지 않는다.

| 후보 | `uk run` 이 실행하는 명령 |
|---|---|
| Claude Code(`service` 없음) | `pbridge doctor --json --runtime cc --settings <합친 settings 파일> --cwd <보드 루트>` |
| `agy` | `pbridge doctor --json --runtime agy` |
| `codex` | `pbridge doctor --json --runtime codex`. uk 프로필에 `provider` 가 있으면 `--provider <id>` 를 더한다 |

- `--settings` 파일은 그 후보로 띄울 때 `claude --bg --settings` 에 넘길 합친 settings 다(`lib/session-settings.mjs` 의 `sessionSettings`). 실제 run 은 띄울 때 넘길 파일(`~/.claude/uhd-kanban/settings/<SHA-256 앞 16자>.json`)을 써서 그 경로를 넘긴다. `--dry-run` 은 그 파일을 쓰지 않으므로 같은 내용을 권한 0700 임시 디렉터리 안에 0600 으로 써서 넘기고 doctor 가 끝나면 지운다.
- `--cwd` 는 보드 루트(프로젝트 루트)다. `uk run` 은 모든 카드를 보드 루트에서 띄운다.
- `claude-peer` 는 doctor 에 runtime 이 없어 route 후보로 받지 않는다(`lib/services.mjs` 의 `DOCTOR_RUNTIMES`).

uk 가 doctor 출력에서 읽는 값은 `schema_version`, `results[0]` 의 `status` · `reason` · `summary`, `status` 가 `warn` 일 때 `details.groups[]` 의 `blocked` · `models` 뿐이다. cc 의 `effective` · `sources` 와 codex 의 `overall_status` · `failing_checks` 는 읽지 않으므로 cc 의 `effective` 가 `null` 이어도 판정은 같다. 2026-12-16 의 codex 결과는 `details.overall_status` 가 `warning` 인데 `status` 가 `ok` 였다. uk 는 결과의 `status` 만 본다.

| doctor 의 결과 | `uk run` |
|---|---|
| `status` `ok` | 그 후보를 고른다 |
| `status` `warn` | 그 후보의 agy 모델 값(`services.agy.models.<uk 프로필>.model`)이 `blocked` 가 `false` 인 group 의 `models` 에 있으면 고른다. 없으면 넘어간다. 막히지 않은 group 의 `models` 가 `null` 이면(`agy models` 실패) 그 모델이 어느 group 인지 확인할 수 없으므로 넘어간다 |
| `status` `blocked` · `missing` · `error` | 넘어간다. 이유로 `reason` · `summary` 를 적는다 |
| 모든 후보를 넘어감 | 종료 코드 1. 후보마다 한 줄(후보 위치 · status · 이유)을 낸다 |
| 실행 파일 없음(ENOENT), 제한 시간 안에 끝나지 않음, 종료 코드가 0 · 1 이 아님, stdout 이 JSON 이 아님 | 종료 코드 1. 다음 후보로 넘어가지 않는다 |
| `schema_version` 없음 | 종료 코드 1. peer-bridge 0.11.0 이상이 필요하다고 낸다 |
| `schema_version` 이 1 이 아님, `results[0].status` 가 위 다섯 값이 아님, `warn` 인데 `details.groups` 가 객체 배열이 아님 | 종료 코드 1. 모르는 doctor 형식이라고 낸다 |

- 종료 코드 0 · 1 은 doctor 가 판정을 낸 것이다(1 은 결과에 `blocked` · `missing` · `error` 가 있을 때). 그 밖의 실패를 다음 후보로 넘기지 않는 것은 판이 맞지 않는 것을 감추지 않으려는 것이다.
- `warn` 판정은 프로필 표의 agy 모델 값을 `models` 의 모델 id 와 글자 그대로 비교한다. 다른 글자로 적은 모델은 막히지 않은 group 에 있어도 넘어간다.
- 제한 시간은 runtime 마다 doctor 가 차례로 실행하는 하위 명령의 제한 시간 합에 5초를 더한 값이다(`lib/routes.mjs` 의 `DOCTOR_TIMEOUT_MS`). 2026-12-16 에 peer-bridge 0.11.1 의 `src/runtime/doctor.mjs` 에서 읽은 값으로 정했다.

  | runtime | doctor 가 차례로 실행하는 것(제한 시간) | uk 가 기다리는 시간 |
  |---|---|---|
  | `cc` | `claude --version`(15초) → `claude auth status --json`(30초) → base_url 의 HTTP 확인(3초) | 53초 |
  | `agy` | `agy --version`(15초) → `agy usage --json` · `agy models` 를 함께(30초) | 50초 |
  | `codex` | `codex --version`(15초) → `codex doctor`(90초) | 110초 |

  하위 명령은 doctor 가 그 제한 시간에 멈추므로 이 시간을 넘는 것은 pbridge 자체가 끝나지 않는 경우다. 그때 uk 는 pbridge 에 SIGTERM 을 보내고 종료 코드 1(`routes.doctorTimeout`)로 끝난다. 여유 5초는 `lib/bridge.mjs` 의 `TIMEOUT_MS`(pbridge send 의 30초 + 5초)와 같다. peer-bridge 를 올리면 설치판의 `src/runtime/doctor.mjs` 에서 `run(bin, …, <ms>)` 호출과 `probeHttp` 의 `AbortSignal.timeout` 값을 다시 읽어 이 표와 대조한다.
- 판정 예: uk 가 넘긴 settings 파일을 잃은 경우. 2026-12-16 에 없는 경로를 `--settings` 로 준 `pbridge doctor --json --runtime cc` 는 종료 코드 1 로 `status` `blocked`, `reason` `config`, `summary` `--settings no-such-settings.json: <그 경로> could not be read (not_found); claude exits 1` 을 냈다. uk 는 이 후보를 넘어간다.

**한계.**

- codex 프로필(`profile`, `codex exec -p`)은 doctor 가 받지 않는다. `codex doctor` 가 `-p` 를 거절하기 때문이다(codex-cli 0.177.4, peer-bridge docs/03-interface-spec.md). 그래서 `profile` 이 있는 codex 후보의 `ok` 는 그 프로필 파일의 provider 까지 확인한 것이 아니다. uk 는 uk 프로필의 `provider` 만 `--provider` 로 넘긴다.
- cc 의 settings 우선순위(다섯 곳 가운데 어느 값이 앞서는가)는 peer-bridge 가 `claude -p` 로만 쟀다. `claude --bg` 로 띄운 세션의 우선순위는 재지 않았다. `--bg` 세션은 부른 셸이 아니라 Claude Code daemon 의 env 를 받으므로, doctor 가 `process_env` 에서 읽은 값은 그 세션에 적용된다는 보장이 없다. uk 는 `effective` 를 읽지 않고 결과의 `status` 만 본다.

**걸린 시간과 lock.** 2026-12-16 이 Mac 에서 doctor 한 번이 cc 0.16 ~ 0.19초, codex 1.16초, agy 2.56초 걸렸다. 같은 날 peer-bridge 0.11.1 로 cc · codex · agy 후보를 차례로 둔 route 의 `uk run --dry-run` 은 앞 두 후보가 `blocked` 일 때 2.51초 걸렸다. 그래서 후보 고르기는 보드 lock(`.uhd-kanban/lock/`) 밖에서 한다. lock 을 쥔 채 고르면 그동안 다른 uk 명령(실행기 카드 세션의 `uk inbox --turn` 포함, 6절)이 lock 을 기다리고, 30초(`lib/lock.mjs` 의 `WAIT_MS`)를 넘으면 그 명령이 실패한다. 고른 뒤 lock 안에서 카드의 route 태그와 그 route 의 후보 목록이 고를 때와 같은지 다시 본다. 고른 후보는 지금 표로 run 값(uk 프로필의 모델 값 · effort · provider · profile)을 다시 만들어 doctor 로 확인한 값과 비교하고, Claude Code 후보는 합친 settings 의 경로(내용 해시라 settings 파일이나 `run.env` 가 바뀌면 달라진다)도 비교한다. 하나라도 다르면 doctor 가 본 것과 다른 것을 띄우게 되므로 띄우지 않고 종료 코드 1(`routes.changed`)로 끝난다(`lib/routes.mjs` 의 `assertSameRoute`).

**기록과 이어 가기.** route 카드는 고른 후보의 uk 프로필을 `session_model` 에, effort 를 `session_effort` 에 적는다. effort 가 없는 후보로 다시 띄우면 `session_effort` 를 지운다. 서비스 후보면 `session_executor` · `session_service` 도 적고, Claude Code 후보면 둘 다 없다. `[assign]` 코멘트에는 고른 후보와 넘어간 후보 · 이유를 적는다. `uk recover` 는 doctor 를 실행하지 않고 이 기록으로 run 값을 만든다. 기록한 uk 프로필 · effort 가 지금 표에 없으면 그 카드 하나를 「이어 갈 수 없다」로 세고 다음 카드로 넘어간다. route 카드인데 `session_model` 이 없으면 route 가 아닌 태그로 띄운 세션이므로 `session_service` 와 태그가 다를 때와 같이 이어 가지 않는다. route 카드가 아닌 카드에 `session_model` · `session_effort` 가 있으면 `uk check` 가 위반으로 알린다. `uk set` 이 route 태그를 뺄 때 두 키를 함께 지우므로 이 위반은 frontmatter 를 직접 고친 카드에서만 생긴다.

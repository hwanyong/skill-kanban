# 코멘트 전달 설계

상태: 결정함(2026-12-17). 1단계를 0.39.0 에 구현했다(`lib/delivery.mjs`). 2 · 3절의 코드 위치는 main `edf0f92` 의 것이다. 카드 값 검증은 `docs/card-values.md` 가 정한다.

## 1. 이 문서가 정하는 것

코멘트는 카드 파일 `## Comments` 절의 항목이다(`lib/comments.mjs`). 머리 줄 `to=` 에 받는 이름이 있다. 이 문서에서 **전달**은 받는 이름의 세션이 그 코멘트가 있다는 것을 알게 하는 일이다. 이 문서는 전달을 규칙 한 가지로 정한다.

용어 두 가지:

- **push 방식**: 보내는 쪽이 받는 세션에 메시지를 보낸다.
- **pull 방식**: 받는 세션이 정해진 시점에 원본(카드 파일)을 읽어 가져온다.

## 2. 지금의 전달 방식 다섯 가지

| 번호 | 보내는 세션 → 받는 세션 | 시점 | 세션에 넣는 글 | 기록 | 코드 |
|---|---|---|---|---|---|
| 1 | 아무 세션 → Claude Code 세션 | `uk comment` 가 stdout 에 낸 `SendMessage to=` 줄을 그 세션의 AI 가 SendMessage 도구로 보낼 때 | ref(`k<id> c<n> [<kind>]`)와 코멘트 첫 줄 | 없음 | `lib/commands/comment.mjs:99` |
| 2 | Claude Code 카드 세션 → Claude Code 세션 | 그 세션의 Bash 호출이 끝난 뒤 mod 의 `tool.call` 훅이 `uk outbox --session` 으로 꺼내 `$.session.send` | ref 와 코멘트 첫 줄 | `.uhd-kanban/outbox/<session id>.jsonl`(꺼내면 지운다) | `comment.mjs:107` · `hooks/register.tsx:409` · `:922` |
| 3 | 실행기 카드 세션 → 메인 세션 · Claude Code 카드 세션 | 메인 세션 mod 의 주기(`monitor.interval_seconds`)마다 `uk outbox --executors`. 메인 앞이면 `$.prompt.submit`, 다른 세션 앞이면 `$.session.send` | ref 와 `uk inbox` 명령 | outbox 파일 | `register.tsx:444` · `:588` |
| 4 | 아무 세션 → 실행기 카드 세션 | 그 세션의 턴이 끝날 때마다 실행기가 `uk inbox k<id> --turn` 실행 | 코멘트 전문 | `.uhd-kanban/turns/<session id>.json` | `lib/commands/inbox.mjs:52` · `lib/turns.mjs` |
| 5 | 아무 세션 → peer-bridge 피어인 메인 | `uk comment` 가 보드 lock 을 놓은 뒤 `pbridge send` | ref 와 `uk inbox` 명령 | 없음 | `comment.mjs:111` · `lib/bridge.mjs:42` |

`to=user` 인 코멘트는 다섯 방식 모두 보내지 않는다. 메인 세션이 보드를 읽고 사용자에게 넘긴다.

방식 1 · 2 · 3 · 5 는 push 방식이고 방식 4 만 pull 방식이다. 방식마다 시점 · 세션에 넣는 글 · 기록이 다르다.

## 3. 이 구조에서 난 결함

| 릴리스 · 날짜 | 결함 | 방식 |
|---|---|---|
| 0.27.1 | outbox 를 꺼낼 때 카드 session 과 ref 를 검사하지 않았다 | 3 |
| 0.28.1 | 실행기 outbox 의 받는 이름이 넓었고, mod 가 prompt 에 거절 이유(받는 이름이 들어갈 수 있는 글)를 넣었다 | 3 |
| 0.31.1 | 실행기 세션이 쓴 코멘트 첫 줄이 메인 세션이 보낸 메시지로 전달됐고, 받는 이름을 글자 형식만 보아 보드와 상관없는 세션에도 보냈다 | 3 |
| 2026-12-16 발견 | 세션을 띄우기 전에 남긴 코멘트를 어느 방식도 전달하지 않았다. 방식 1 · 2 는 받을 세션이 아직 없어 실패했고, 방식 4 는 첫 턴이 끝난 뒤에야 실행된다 | 1 · 2 · 4 |
| 2026-12-16 발견 | `uk inbox` 가 「답함」을 뒤 코멘트로 추정한다(`lib/commands/inbox.mjs:31`). 그래서 user 가 k1 앞으로 쓴 코멘트는, 같은 카드에 main 이 user 앞으로 쓴 뒤 코멘트 하나로 답함이 된다 | 4 |

원인은 한 가지다. 같은 일을 다섯 방식이 나눠 맡고 방식마다 규칙이 다르므로, 한 방식을 고쳐도 다른 방식에는 같은 결함이 남는다. 0.27.1 의 검사는 방식 3 에만 있다. 그리고 어느 방식도 맡지 않는 때(세션을 띄우기 전)가 생긴다.

findings worktree(커밋하지 않았다)는 run 전 코멘트의 글을 첫 프롬프트에 넣었다. 이것은 여섯 번째 방식이고, 다른 카드 세션이 쓴 글을 프롬프트에 넣어 아래 불변식 2 를 어긴다. 이 문서의 설계로 대체한다.

## 4. 불변식

1. **카드 파일이 유일한 원본이다.** 전달할 것은 카드 파일에서 계산한다. outbox 처럼 코멘트를 따로 적는 파일을 두지 않는다.
2. **세션에 넣는 글에는 uk 가 검사한 값과 읽을 명령만 적는다.** 검사한 값은 카드 id · 코멘트 번호 · kind · 보낸 이름이다. 세션에 넣는 글이란 프롬프트 · `$.prompt.submit` 의 글 · between-turns 명령의 stdout 이다. 코멘트 글은 받는 세션이 `uk inbox` 의 stdout 으로 읽는다. 0.28.1 · 0.31.1 보안 검토의 규칙(`register.tsx:432`)을 모든 받는 세션에 적용한 것이다. `$.prompt.submit` 의 글은 대화 기록에 role user 로 남는다(`register.tsx:435` 의 2026-12-11 실측).
3. **받는 이름마다 전달 기록이 하나다.** 같은 코멘트를 같은 이름에 두 번 전달하지 않는다. 기록에 없는 코멘트는 다음 전달 시점에 전달한다.
4. **전달은 pull 방식 하나다.** 보내는 쪽의 일은 카드에 코멘트를 쓰는 데서 끝난다. 예외는 peer-bridge 피어인 메인 하나다(8절 1).

## 5. 설계

### 5.1 전달 기록

- 파일은 `.uhd-kanban/delivered/<받는 이름>.json` 이다. 내용은 `{ "delivered": ["k<id>:c<n>", …] }` 이다.
- 받는 이름은 카드 세션 이름 `k<id>` 와 역할 이름 `main` 이다. 등록된 메인 세션의 실제 이름은 `lib/main.mjs` 의 `roleName` 으로 `main` 으로 바꿔 쓴다.
- 키가 session id 가 아니라 받는 이름인 이유가 두 가지다.
  - `uk recover` 로 이어 간 세션은 새 session id 로 뜨지만 같은 대화를 이어받는다(`lib/commands/recover.mjs` 머리 주석의 2026-10-29 실측). 0.38.0 까지의 turns 기록은 session id 가 키라서, 이어 간 세션이 답하지 않은 코멘트를 처음부터 다시 받았다(0.39.0 에서 지운 `lib/turns.mjs` 의 머리 주석).
  - 메인 세션을 바꿔 등록해도 `main` 앞 기록이 이어진다.
- 쓰기는 보드 lock 안에서만 한다. `uk run` 은 lock 을 쥔 채 세션을 띄우고 그 session id 를 카드에 적는다. 그래서 첫 프롬프트에 넣은 ref 를 같은 lock 안에서 기록할 수 있다.
- `uk inbox --pull` 은 이 두 가지 이름만 받는다. 이름이 기록 파일 이름이 되는데, 코멘트 받는 이름의 규칙(`lib/comments.mjs` 의 `isName`)은 `/` 와 `..` 를 막지 않는다.
- 함수는 두 개다.
  - `pending(project, board, name)`: name 앞 코멘트 중 `[assign]` 이 아니고, name 이 쓴 것이 아니고, 기록에 없는 것.
  - `deliver(project, name, keys)`: 기록에 더한다.
- 기록이 없는 이름이 처음 가져가면 지금 있는 코멘트를 하나씩 적지 않고 전달한 것으로 기록하고, 그 수와 `uk inbox <이름>` 만 낸다(8절 5). 2026-12-17 보드 사본에서 센 main 앞 코멘트는 doghoodie 809개, poieve 889개였다.
  - 예외: 0.38.0 까지 띄운 실행기 카드 세션에 `.uhd-kanban/turns/<session id>.json` 이 있으면 그 키를 옮겨 시작하고 그 파일을 지운다. `--turn` 은 `UK_SESSION_ID` 의, `uk recover` 는 카드에 적힌 앞 세션의 session id 로 찾는다.
- 기록에는 활성 카드의 키만 둔다. `uk archive` 가 카드를 옮기면 그 카드 세션의 기록을 지우고 다른 기록에서 그 카드의 키를 뺀다. 아카이브한 카드의 코멘트는 전달하지 않는다.
- 전달은 「답함」을 보지 않는다. 기록만 본다. 그래서 5.4 의 답함 판정이 틀려도 전달에는 영향이 없다.

### 5.2 전달 시점

| 받는 세션 | 시작할 때 | 턴 사이 · idle 일 때 |
|---|---|---|
| Claude Code 카드 세션 | `uk run` · `uk recover` 의 프롬프트에 `pending` 의 ref 목록과 `uk inbox k<id>` 를 적는다 | 그 세션의 mod 가 `turn.complete` 이벤트와 주기마다 `uk inbox k<id> --pull` 을 실행하고, 나온 글을 `$.prompt.submit` 으로 넣는다 |
| 실행기 카드 세션 | 위와 같다 | 실행기의 between-turns 명령 `uk inbox k<id> --turn`. stdout 은 ref 목록과 `uk inbox` 명령이다 |
| 메인 Claude Code 세션 | mod 의 `session.start` 에서 `--pull` | mod 의 `turn.complete` 와 주기마다 `uk inbox main --pull` |
| peer-bridge 피어인 메인 | 해당 없음(세션을 uk 가 띄우지 않는다) | `uk comment` 가 `pbridge send` 로 ref 와 `uk inbox` 명령을 보낸다(8절 1) |
| user | 메인 세션이 넘긴다 | 메인 세션이 넘긴다 |

- `uk run` 은 새 대화를 띄우므로 프롬프트에 그 카드 세션 앞 코멘트를 모두 적고, 띄운 뒤 기록을 그 목록으로 바꾼다. 앞 대화가 받은 코멘트를 새 대화는 보지 않았기 때문이다. `uk recover` 는 같은 대화를 이어 가므로 `pending` 을 적고 기록에 더한다(8절 6).
- 읽을 명령은 `uk inbox <이름> --refs k<id>:c<n>,…` 다. `--refs` 는 답함과 상관없이 그 코멘트를 낸다. 1단계를 구현하며 실행한 시험 보드에서, 카드 세션이 뒤에 `[progress]` 를 남기자 앞의 main 코멘트가 5.4 의 판정으로 답함이 되어 `uk inbox k1` 에서 빠졌다. 전달이 답함을 보지 않으므로 읽는 명령도 답함을 보지 않는다.
- `--pull` 과 `--turn` 은 같은 함수(`pending` → stdout → `deliver`)를 쓴다. 다른 것은 종료 코드 4(카드가 `run.status` 열을 떠났다) 하나다. `--turn` 만 그것을 쓴다.
- `$.prompt.submit` 은 기본으로 세션이 idle 이 될 때까지 기다린다(2.1.350 타입 파일 `PromptSubmitArgs` 의 `wait`. 없거나 `true` 면 idle 을 기다린다). 턴이 도는 중이면 그 턴이 끝난 뒤 따로 턴을 연다(`register.tsx:437` 의 2026-12-11 실측).
- mod 의 주기는 지금 `tick`(`register.tsx:587`)을 돌리는 타이머를 쓴다. 보드가 있으면 모든 세션이 `session.start` 에서 이 타이머를 시작한다(`register.tsx:618` 의 `start`). 지금 그 주기에서 하는 전달은 `deliverExecutorOutbox` 하나이고, 메인 세션이 아니면 그 명령이 `[]` 를 낸다.

### 5.3 없애는 것

- `uk comment` 의 `SendMessage to=` 줄과, 그 줄을 보내라는 프롬프트 문구(`prompt.deliverySendMessage`)
- `.uhd-kanban/outbox/` 와 `uk outbox` 의 두 모드
- mod 의 `deliverOutbox` · `deliverExecutorOutbox` 와 `tool.call` 훅의 outbox 처리
- `.uhd-kanban/turns/`. 5.1 의 전달 기록으로 옮긴다.

남기는 것: 세션 흐름 view 가 읽는 `uk message-log` 기록. 이것은 모델이 SendMessage 도구로 직접 보낸 메시지를 적는다. mod 가 보낸 것은 원래 적지 않았다(`register.tsx:898`).

### 5.4 「답함」

- 전달은 답함을 쓰지 않는다(5.1).
- 답함은 `uk inbox` 가 사람과 메인 세션에게 보이는 「처리할 코멘트 목록」에만 쓴다. 지금 판정 규칙은 `lib/commands/inbox.mjs:31` 이다. 이 규칙은 8절 2 대로 `re=c<n>` 으로 바꾼다.

### 5.5 지연

pull 방식이라, 코멘트를 쓴 뒤 받는 세션이 그것을 알기까지 최대로 `monitor.interval_seconds` 또는 받는 세션의 턴 하나가 걸린다. 지금 방식 1 · 2 는 쓴 직후에 보낸다. 이 지연은 받아들인다(8절 3).

## 6. 바꾸는 차례

1. (0.39.0) 전달 기록, `pending` · `deliver`, `uk inbox --pull` 을 만든다. `--turn` 을 같은 함수로 바꾼다. `uk run` · `uk recover` 의 프롬프트에 ref 목록을 넣는다.
2. mod 가 Claude Code 세션(카드 · 메인)에서 `--pull` 을 실행하게 한다. 확인한 뒤 push 방식 1 · 2 · 3 을 지운다.
3. `uk comment --re` 와 머리 줄의 `re=c<n>` 을 더하고, `uk inbox` 의 답함 판정을 그것으로 바꾼다(8절 2).
4. 기존 보드의 이전: 남은 `.uhd-kanban/outbox/` · `.uhd-kanban/turns/` 파일을 `uk migrate` 가 전달 기록으로 옮기거나 지운다.

각 차례는 따로 릴리스하고, 앞 차례를 확인한 뒤 다음 차례를 시작한다.

## 7. 확인 방법

- 임시 보드와 가짜 pbridge 로, run 전 · 턴 중 · `uk recover` 뒤에 남긴 코멘트가 각각 한 번만 전달되는지 본다.
- Claude Code 세션의 `--pull` 은 실제 `claude --bg` 세션 두 개(메인 · 카드)로 확인한다. 모델 요청이 들므로 가장 싼 모델로 한다.
- 깨 보기: `deliver` 를 빼면 같은 ref 가 다시 나오는지, `pending` 에서 기록 대조를 빼면 중복되는지 본다.
- 불변식 2: 시험 코멘트 글에 표지 문자열을 넣고, 받는 세션의 대화 기록(`.jsonl`)에서 그 문자열이 `uk inbox` 의 도구 결과에만 있고 user 메시지에는 없는지 grep 한다.

## 8. 정한 것

2026-12-17 사용자 결정(「다섯 가지 모두 권장안대로 진행해」). 이 문서의 결정 네 가지와 `docs/card-values.md` 의 결정 한 가지다.

1. **peer-bridge 피어인 메인에는 지금의 `pbridge send` 를 남긴다.** peer-bridge 의 between-turns 는 `pbridge card launch` 로 띄운 세션에만 있고(peer-bridge `docs/03-interface-spec.md:240`), 메인 피어에는 없다. 보내는 글은 ref 와 `uk inbox` 명령뿐이라 불변식 2 를 지킨다. 불변식 4 의 예외는 이것 하나다. pull 로 바꾸려면 peer-bridge 에 메인 피어용 턴 끝 명령이 먼저 있어야 한다.
2. **답함은 코멘트 머리 줄의 `re=c<n>` 으로만 센다.** `uk comment --re c<n>` 이 그 값을 적는다. 뒤 코멘트로 추정하는 지금 규칙(`lib/commands/inbox.mjs:31`)은 지운다. AI 가 `--re` 를 빠뜨리면 그 코멘트는 답하지 않은 것으로 목록에 남는다. 코멘트 형식이 바뀌므로 `uk check` · `uk flow` · 세션 흐름 view 가 함께 바뀐다. 머리 줄 규칙은 `docs/card-values.md` 5.2 의 값 규칙에 더한다.
3. **5.5 의 지연을 받아들인다.** 받는 세션이 턴을 끝내면 `turn.complete` 에서 바로 가져가고, idle 이면 최대 `monitor.interval_seconds`(템플릿 기본값 60초, `templates/config.json`)가 걸린다.
4. **`--turn` 의 stdout 은 ref 목록과 `uk inbox` 명령이다.** 코멘트 전문을 내지 않는다. 실행기 카드 세션은 그 턴에 `uk inbox` 를 한 번 더 실행해 코멘트를 읽는다.

1단계를 구현하기 전에 정한 것 두 가지. 2026-12-17 사용자 결정(「둘 다 권장안대로 진행해」).

5. **기록이 없는 이름의 첫 가져가기는 기준선만 적는다.** 지금 있는 코멘트를 모두 전달한 것으로 기록하고 그 수와 `uk inbox <이름>` 만 낸다. 실행기 세션에 `.uhd-kanban/turns/` 기록이 있으면 그것을 옮긴다(5.1).
6. **`uk run` 은 기록을 새로 쓰고 `uk recover` 는 더한다.** 기록이 「그 대화가 본 코멘트」와 같게 하려는 것이다(5.2).

// 카드 세션의 outbox(lib/outbox.mjs)를 꺼내 stdout 에 JSON 배열 한 줄로 내고 지운다. 보드 모니터 mod 가 부르고 그 배열을 보낸다. 꺼낼 것이 없으면 [] 이다.
// uhd-kanban outbox [--session <session id>] [--executors]   --session 이 없으면 CLAUDE_CODE_SESSION_ID 다. 보드 모니터 mod 는 --session 을 넘긴다.
// --executors 가 없으면 그 세션의 outbox 를 꺼낸다. 항목은 { to, text, line } 이다. Claude Code 카드 세션의 mod 가 tool.call 훅에서 부른다.
// --executors 는 그 세션이 .uhd-kanban/main.json 에 등록된 메인 세션일 때 보드의 실행기 카드 세션(lib/sessions.mjs 의 executorCardSessions) outbox 를 모두 꺼낸다.
// 메인 세션이 아니면 꺼내지 않고 [] 를 낸다. 실행기 카드 세션은 Claude Code 세션이 아니라 자기 outbox 를 꺼낼 mod 가 없어서, 메인 세션의 mod 가 monitor.interval_seconds 마다 부른다.
// 항목은 { from, to, ref, delivery } 이다. from 은 보낸 카드 세션의 이름(k<id>)이고, to 가 main 이면 이 명령을 부른 메인 세션 앞이다.
// ref 는 코멘트를 가리키는 `k<id> c<n> [<kind>]` 이고 형식이 맞지 않으면 null 이다. delivery 는 보드 모니터 mod 가 그 항목을 다루는 방법이다(deliveryOf).
// 실행기 세션이 쓴 글(코멘트 첫 줄)은 내지 않는다. mod 는 이 명령이 검사한 값으로만 글을 만든다(hooks/register.tsx 의 deliverExecutorOutbox).
// 실행기 카드 세션의 outbox 에는 코멘트의 받는 이름 main 이 그대로 있고(lib/commands/comment.mjs), 등록된 메인 세션의 실제 이름을 적은 것도 main 으로 바꾼다(lib/main.mjs 의 roleName).
// 종료 코드 0: 냈다. 1: main.json 이 형식에 맞지 않는다. 2: session id 가 없거나 형식이 다르다. 3: 보드가 없다.

import { callerSessionId } from '../agents.mjs'
import { SWITCH, UsageError, VALUE, stringFlag } from '../args.mjs'
import { readBoard } from '../board.mjs'
import { t } from '../i18n.mjs'
import { withLock } from '../lock.mjs'
import { MAIN, readMain, roleName } from '../main.mjs'
import { isRecipient, isSessionId, takeOutbox, validRef } from '../outbox.mjs'
import { loadProject } from '../project.mjs'
import { executorCardSessions, sessionName } from '../sessions.mjs'

// 이 보드의 Claude Code 카드 세션 이름(k<id>). Claude Code 카드는 frontmatter 에 session_executor 가 없는 카드다(lib/assign.mjs 의 assignCard).
// 실행기 카드 세션은 $.session.send 로 받지 못하고 uk inbox --turn 으로 코멘트를 받으므로 들지 않는다. 아카이브한 카드도 보지 않는다.
const claudeCardNames = (board) => new Set(board.cards.filter((card) => card.data.session_executor == null).map((card) => sessionName(card.id)))

// 메인 세션의 mod 가 항목을 다루는 방법. main: 이 메인 세션의 prompt 에 코멘트 번호를 적는다. session: to 세션에 $.session.send 로 알린다.
// held: 보내지 않고 이 메인 세션의 prompt 에 「보내지 못함」으로 적는다. ref 가 null 이거나, to 가 이 보드의 Claude Code 카드 세션이 아닌 항목이다.
// 받는 이름을 글자 형식만 보던 0.31.0 까지는 보드와 상관없는 세션(예: vmq-main)에도 보냈고, 보낸 글은 실행기 세션이 쓴 코멘트 첫 줄인데 받는 쪽에는 메인 세션이 보낸 메시지로 왔다.
const deliveryOf = (to, ref, names) => {
  if (to == MAIN) return 'main'
  return ref != null && names.has(to) ? 'session' : 'held'
}

// 실행기 카드 세션을 보드에서 찾는 것과 꺼내는 것을 같은 lock 안에서 한다. 그 사이에 recover 가 카드의 session 을 바꿀 수 있기 때문이다.
// outbox 파일은 실행기 세션이 직접 쓸 수도 있으므로 메인 세션의 prompt 와 보내는 글에 들어가는 값을 여기서 검사한다. from 은 보드에서 정하고,
// ref 는 형식과 kind 가 맞지 않으면 null 로 내며(lib/outbox.mjs 의 validRef), to 가 글자 · 숫자 · `_.:-` 64자 이하(lib/outbox.mjs 의 isRecipient)가 아닌 항목은 내지 않는다.
// uk comment 는 그런 항목을 적지 않고, 그 코멘트는 카드에 남는다.
const takeForMain = async (project, sessionId) => {
  if (readMain(project)?.session != sessionId) return []
  const { kinds } = project.config.comments
  return withLock(project.settingsPath, async () => {
    const board = readBoard(project)
    const names = claudeCardNames(board)
    return executorCardSessions(board).flatMap(({ sessionId: id, name }) => takeOutbox(project, id)
      .filter((message) => isRecipient(message.to))
      .map((message) => {
        const to = roleName(project, message.to)
        const ref = validRef(message.ref, kinds)
        return { from: name, to, ref, delivery: deliveryOf(to, ref, names) }
      }))
  })
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { session: VALUE, executors: SWITCH }, positional: 0 }

export const run = async ({ flags }) => {
  const sessionId = stringFlag(flags, 'session') ?? callerSessionId()
  if (!isSessionId(sessionId)) throw new UsageError(t('outbox.badSession', { session: sessionId ?? '-' }))
  const project = loadProject()
  const messages = flags.executors == true
    ? await takeForMain(project, sessionId)
    : await withLock(project.settingsPath, async () => takeOutbox(project, sessionId))
  console.log(JSON.stringify(messages))
  return 0
}

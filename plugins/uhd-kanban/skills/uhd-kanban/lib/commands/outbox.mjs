// 카드 세션의 outbox(lib/outbox.mjs)를 꺼내 stdout 에 JSON 배열 한 줄로 내고 지운다. 보드 모니터 mod 가 부르고 그 배열을 보낸다. 꺼낼 것이 없으면 [] 이다.
// uhd-kanban outbox [--session <session id>] [--executors]   --session 이 없으면 CLAUDE_CODE_SESSION_ID 다. 보드 모니터 mod 는 --session 을 넘긴다.
// --executors 가 없으면 그 세션의 outbox 를 꺼낸다. 항목은 { to, text, line } 이다. Claude Code 카드 세션의 mod 가 tool.call 훅에서 부른다.
// --executors 는 그 세션이 .uhd-kanban/main.json 에 등록된 메인 세션일 때 보드의 실행기 카드 세션(lib/sessions.mjs 의 executorCardSessions) outbox 를 모두 꺼낸다.
// 메인 세션이 아니면 꺼내지 않고 [] 를 낸다. 실행기 카드 세션은 Claude Code 세션이 아니라 자기 outbox 를 꺼낼 mod 가 없어서, 메인 세션의 mod 가 monitor.interval_seconds 마다 부른다.
// 항목은 { from, to, ref, text } 이다. from 은 보낸 카드 세션의 이름(k<id>)이고, to 가 main 이면 이 명령을 부른 메인 세션 앞이다.
// ref 는 코멘트를 가리키는 `k<id> c<n> [<kind>]` 이고(형식이 맞지 않으면 null) text 는 그 뒤에 코멘트 첫 줄을 붙인 글이다. 보드 모니터 mod 는 메인 세션 앞 항목에 ref 만 쓴다.
// 실행기 카드 세션의 outbox 에는 코멘트의 받는 이름 main 이 그대로 있고(lib/commands/comment.mjs), 등록된 메인 세션의 실제 이름을 적은 것도 main 으로 바꾼다(lib/main.mjs 의 roleName).
// 종료 코드 0: 냈다. 1: main.json 이 형식에 맞지 않는다. 2: session id 가 없거나 형식이 다르다. 3: 보드가 없다.

import { callerSessionId } from '../agents.mjs'
import { SWITCH, UsageError, VALUE, stringFlag } from '../args.mjs'
import { readBoard } from '../board.mjs'
import { t } from '../i18n.mjs'
import { withLock } from '../lock.mjs'
import { readMain, roleName } from '../main.mjs'
import { isName } from '../comments.mjs'
import { isSessionId, takeOutbox, validRef } from '../outbox.mjs'
import { loadProject } from '../project.mjs'
import { executorCardSessions } from '../sessions.mjs'

// 실행기 카드 세션을 보드에서 찾는 것과 꺼내는 것을 같은 lock 안에서 한다. 그 사이에 recover 가 카드의 session 을 바꿀 수 있기 때문이다.
// outbox 파일은 실행기 세션이 직접 쓸 수도 있으므로 메인 세션의 prompt 에 들어가는 값을 여기서 검사한다. from 은 보드에서 정하고,
// ref 는 형식과 kind 가 맞지 않으면 null 로 내며(lib/outbox.mjs 의 validRef), to 가 받는 이름(lib/comments.mjs 의 isName)이 아닌 항목은 내지 않는다.
// uk comment 는 그런 항목을 적지 않고, 그 코멘트는 카드에 남는다.
const takeForMain = async (project, sessionId) => {
  if (readMain(project)?.session != sessionId) return []
  const { kinds } = project.config.comments
  return withLock(project.settingsPath, async () => executorCardSessions(readBoard(project)).flatMap(({ sessionId: id, name }) => takeOutbox(project, id)
    .filter((message) => typeof message.to == 'string' && isName(message.to))
    .map((message) => ({ from: name, to: roleName(project, message.to), ref: validRef(message.ref, kinds), text: message.text }))))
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

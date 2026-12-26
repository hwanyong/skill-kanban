// run 과 recover 가 같은 절차로 카드 세션을 띄우고 그 세션을 카드에 적는다. 띄우는 방법은 카드의 실행기가 갖는다(lib/executors/index.mjs).

import { moveCard, updateCard } from './cards.mjs'
import { appendComment } from './comments.mjs'
import { ASSIGN_KIND } from './kinds.mjs'
import { hostKey } from './host.mjs'
import { claimMain } from './main.mjs'
import { choiceRecord } from './profiles.mjs'
import { sessionName } from './sessions.mjs'
import { now } from './time.mjs'

// 카드 세션을 띄우고, 띄운 세션 항목을 { shortId, session, isConfirmed } 로 돌려준다. 찾지 못하면 session 은 null 이다. isConfirmed 는 다른 컴퓨터가 띄웠다고 답했는가이고, 그 값을 내지 않는 실행기(Claude Code)는 true 다.
// spec 은 실행기의 launch 가 받는 값({ name, resume, model, effort, settings, turn, service, on, provider, profile }, settings 는 실행기의 launchSettings 값, turn 은 lib/delivery.mjs 의 turnCommand 값)이고 callers 는 CALLER_EXECUTOR 의 세션 목록이다.
// claimMain 은 launch 가 성공한 뒤에만 부른다. 띄우지 못하면 launch 가 던지므로 main.json 이 생기지 않는다.
// claimMain 이 main.mjs 에 있는 것은 main.mjs 가 sessions.mjs 를 import 하기 때문이다. sessions.mjs 에서 부르면 import 가 순환한다.
export const launchCard = async (project, callers, executor, spec, prompt, cwd) => {
  const launched = executor.launch(spec, prompt, cwd)
  claimMain(project, callers)
  return { shortId: launched.shortId, session: await executor.spawned(launched), isConfirmed: launched.isConfirmed ?? true }
}

// 띄운 세션을 카드에 적는다. [assign] 코멘트를 붙이고, session · session_started_at 을 적고, 카드가 status 열에 없으면 그 열로 옮긴다.
// session_host 는 세션이 도는 기계다(lib/host.mjs 의 hostKey). 실행기 항목의 host 이고, 그 값이 없는 Claude Code 세션은 이 기계다. 다른 기계의 uk 가 이 값으로 그 세션을 가른다(lib/sessions.mjs 의 cardSession).
// session_started_at 은 실행기의 recordedStart 값이다. 실행기로 띄운 카드에는 session_executor · session_service 를 함께 적고,
// Claude Code 로 띄운 카드에서는 둘을 지운다(lib/services.mjs 의 sessionRecordProblems). service 는 run 값(runSpec · candidateSpec)의 service 다.
// choice 는 route 카드를 띄운 후보({ service, model, effort })이고 session_model · session_effort 에 적는다. route 카드가 아니면 null 이고 두 키를 지운다(lib/profiles.mjs 의 choiceRecord).
// route 카드를 다시 띄우면 두 키를 새 후보의 값으로 바꾸므로, effort 가 없는 후보로 띄우면 지난 session_effort 가 남지 않는다.
// session 이 없으면(recover 가 띄운 세션을 찾지 못한 때) session · session_started_at · session_host 는 바꾸지 않는다. 코멘트를 붙이는 것과 열을 옮기는 것은 session 이 있을 때와 같다.
// 반환: 옮겼으면 moveCard 의 반환값, 옮기지 않았으면 null.
export const assignCard = (project, board, card, status, { executor, service, choice = null, from, text, session, force = false }) => {
  const record = service == null ? { session_executor: undefined, session_service: undefined } : { session_executor: executor.name, session_service: service }
  const changes = session ? { session: session.sessionId, session_started_at: executor.recordedStart(session), session_host: hostKey(session.host), ...record, ...choiceRecord(choice) } : {}
  const { body } = appendComment(card.body, { kind: ASSIGN_KIND, from, to: [sessionName(card.id)], at: now(), text })
  if (card.status == status) {
    updateCard(card, changes, body)
    return null
  }
  return moveCard(project, board, { ...card, body }, status, { force, changes })
}

// 카드에 코멘트를 덧붙이고, 받는 세션마다 SendMessage 로 보낼 줄을 stdout 에 낸다.
// 받는 이름 main 은 등록된 메인 세션(lib/main.mjs)이다. 코멘트에는 main 을 적고 SendMessage 줄에만 실제 이름을 적는다.
// progress · question · result 는 --to 에 메인 세션이 없어도 메인 세션이 받는다(lib/main.mjs 의 recipientsOf).
// 이 명령은 메시지를 보내지 않는다. Claude Code 에 메시지를 보내는 CLI 명령이 없다(2.1.312 · 2.1.328 의 claude --help).
// Claude Code 카드 세션이 부르면 같은 메시지를 outbox(lib/outbox.mjs)에도 적고, 보드 모니터 mod 의 tool.call 훅이 그 Bash 호출이 끝난 자리에서 꺼내 $.session.send 로 보낸다.
// 다른 세션이 부르면 그 줄을 읽은 AI 가 SendMessage 도구를 부른다.
// 실행기가 띄운 카드 세션(service: 태그가 있는 카드, lib/executors/index.mjs 의 callerOf)이 부르면 SendMessage 줄을 내지 않는다. 그 세션은 claude agents --json 목록에 없다.
// 그 세션의 이름은 보드에서 session 이 UK_SESSION_ID 인 카드의 이름(k<id>)이다(lib/sessions.mjs 의 executorSessionName). 메시지는 outbox 에 적고, 그 세션에는 mod 가 없으므로 메인 세션의 mod 가 uk outbox --executors 로 꺼내 보낸다.
// 받는 이름이 실행기 카드 세션(session_executor 가 있는 카드의 k<id>)이면 SendMessage 줄 대신 `#` 로 시작하는 안내 줄을 낸다. 그 세션은 claude agents 목록에 없어
// SendMessage 를 받지 못하고, 코멘트는 그 세션의 턴이 끝날 때 실행기가 실행하는 uk inbox k<id> --turn 으로 받는다.
// 메인이 peer-bridge 피어(lib/main.mjs 의 bridgedMain)이면 main 앞 메시지는 SendMessage 줄 · outbox 에 넣지 않고, 코멘트를 쓴 뒤(보드 lock 을 놓은 뒤) pbridge send 로 알린다(lib/bridge.mjs).
// 그 피어에는 보드 모니터 mod 가 없기 때문이다. 알림에는 코멘트 번호와 읽을 명령만 적는다. 보내지 못해도 코멘트는 카드에 있으므로 종료 코드는 0 이고 stderr 에 이유를 낸다.
// 훅은 Bash 결과에 `SendMessage to=` 로 시작하는 줄이 있을 때만 outbox 를 꺼낸다. 이 줄의 앞머리를 바꾸면 hooks/register.tsx 의 SEND_LINE 도 바꾼다.
// uhd-kanban comment <k id> --kind <kind> --to <이름>[,<이름>] [--from <이름>] (--text <글> | --text-file <경로>)

import { relative } from 'node:path'
import { t } from '../i18n.mjs'
import { UsageError, VALUE, cardId, listFrom, readFlagFile, stringFlag } from '../args.mjs'
import { findCard, updateCard } from '../cards.mjs'
import { now } from '../time.mjs'
import { USER, appendComment, isName, textProblems } from '../comments.mjs'
import { editBoard } from '../edit.mjs'
import { bridgedMain, recipientsOf, resolveName, roleName } from '../main.mjs'
import { inboxCommand, sendToPeer } from '../bridge.mjs'
import { ProjectError } from '../errors.mjs'
import { appendOutbox, commentRef, isSessionId } from '../outbox.mjs'
import { assertKind, loadProject } from '../project.mjs'
import { CALLER_EXECUTOR, callerOf } from '../executors/index.mjs'
import { currentSessionName, executorSessionName, isCardSessionName, sessionName } from '../sessions.mjs'

const readText = (flags) => {
  const given = ['text', 'text-file'].filter((key) => stringFlag(flags, key) != null)
  if (given.length != 1) throw new UsageError(t('comment.textOrFile'))
  return given[0] == 'text' ? flags.text : readFlagFile(flags, 'text-file')
}

// 세션 목록을 못 읽어도 코멘트는 쓴다. 받는 이름을 대조하지 못했다는 것만 알린다.
const trySessions = () => {
  try {
    return CALLER_EXECUTOR.sessions()
  } catch (error) {
    console.error(t('comment.agentsFailed', { message: error.message.split('\n')[0] }))
    return null
  }
}

// outbox 에 적을 세션 id. 이 명령을 부른 세션이 카드 세션일 때만 있고, 아니면 null 이다.
// Claude Code 카드 세션은 세션 목록의 이름(k<id>)으로 안다. 세션 목록을 못 읽었으면 카드 세션인지 몰라 null 이다. 실행기 카드 세션은 늘 그 세션의 id 다.
const outboxSessionId = (caller, sessions) => {
  if (caller.executor != null) return caller.sessionId
  return sessions != null && isSessionId(caller.sessionId) && isCardSessionName(currentSessionName(sessions)) ? caller.sessionId : null
}

// name 이 실행기 카드 세션의 이름인가. 그 카드를 실행기로 띄웠으면 frontmatter 에 session_executor 가 있다(lib/assign.mjs 의 assignCard).
const isExecutorCard = (board, name) => board.cards.some((card) => sessionName(card.id) == name && card.data.session_executor != null)

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { kind: VALUE, to: VALUE, from: VALUE, text: VALUE, 'text-file': VALUE }, positional: 1 }

export const run = async ({ positional, flags }) => {
  if (positional[0] == null) throw new UsageError(t('comment.usage'))
  const id = cardId(positional[0])
  if (stringFlag(flags, 'kind') == null) throw new UsageError(t('args.required', { flag: '--kind' }))
  const given = listFrom(flags.to)
  if (given.length == 0) throw new UsageError(t('args.required', { flag: '--to' }))
  const text = readText(flags).replace(/\s+$/, '')
  const caller = callerOf()
  const sessions = caller.executor == null ? trySessions() : null
  // 실행기 카드 세션의 이름은 보드에서 찾으므로 editBoard 안에서 정한다. 그 밖에는 여기서 정한다.
  const named = stringFlag(flags, 'from') ?? (sessions && roleName(loadProject(), currentSessionName(sessions)))
  if (named == null && caller.executor == null) throw new UsageError(t('comment.noFrom'))
  const badNames = [...(named == null ? [] : [named]), ...given].filter((name) => !isName(name))
  if (badNames.length > 0) throw new UsageError(t('comment.badNames', { names: badNames }))
  const problems = textProblems(text)
  if (problems.length > 0) throw new ProjectError(t('comment.badText', { problems }))
  const notice = await editBoard(async ({ project, board }) => {
    const from = named ?? executorSessionName(board, caller.sessionId)
    if (from == null) throw new UsageError(t('comment.noExecutorCard', { sessionId: caller.sessionId }))
    const kind = assertKind(project, flags.kind)
    const to = recipientsOf(project, { kind, from, to: given })
    const card = findCard(board, id)
    const { body, n } = appendComment(card.body, { kind, from, to, at: now(), text })
    updateCard(card, {}, body)
    console.log(`k${id} c${n} ${relative(project.root, card.path)}`)
    const known = new Set((sessions ?? []).map((session) => session.name))
    const ref = commentRef(id, n, kind)
    const summary = `${ref} ${text.split('\n')[0]}`
    const executorNames = to.filter((name) => isExecutorCard(board, name))
    if (caller.executor == null) executorNames.forEach((name) => console.log(`# ${t('comment.executorRecipient', { name })}`))
    const peer = bridgedMain(project)
    // 받는 이름이 peer-bridge 피어인 메인이면 SendMessage 줄 · outbox 에 넣지 않는다. 그 피어는 Claude Code 세션이 아니다.
    const peerNames = peer == null ? [] : to.filter((name) => resolveName(project, name) == peer.name)
    // 그 피어가 쓴 코멘트(from 이 main 이거나 그 handle)는 그 피어에 다시 알리지 않는다.
    const notifyPeer = peerNames.length > 0 && resolveName(project, from) != peer.name
    const messages = to.filter((name) => name != USER && !executorNames.includes(name) && !peerNames.includes(name)).map((name) => {
      const target = resolveName(project, name)
      // 실행기 카드 세션은 claude agents 목록을 읽지 않으므로 받는 이름을 대조하지 않는다.
      const note = target == null ? ` # ${t('comment.noteNoMain')}` : caller.executor != null ? '' : sessions == null ? ` # ${t('comment.noteNoSessions')}` : known.has(target) ? '' : ` # ${t('comment.noteUnknown')}`
      const line = `SendMessage to=${target ?? name} message=${JSON.stringify(summary)}${note}`
      if (caller.executor == null) console.log(line)
      // 실행기 카드 세션의 outbox 는 메인 세션의 mod 가 꺼낼 때 보내므로 받는 이름 main 을 실제 이름으로 바꾸지 않는다(lib/commands/outbox.mjs 의 --executors).
      // 그래서 꺼내기 전에 메인 세션을 바꾸거나 처음 등록해도 꺼내는 메인 세션이 받는다. Claude Code 카드 세션의 outbox 는 이 Bash 호출이 끝난 자리에서 이름으로 보낸다.
      // 실행기 카드 세션의 항목에는 line 대신 ref 를 적는다. 메인 세션의 mod 는 메인 세션 앞 항목을 ref 로만 알리고 코멘트 글은 넣지 않는다(hooks/register.tsx 의 deliverExecutorOutbox).
      return caller.executor == null ? { to: target, text: summary, line } : { to: name, ref, text: summary }
    })
    const sessionId = outboxSessionId(caller, sessions)
    if (sessionId != null) appendOutbox(project, sessionId, messages.filter((message) => message.to != null))
    return notifyPeer ? { name: peer.name, message: t('comment.peerNotice', { from, ref, inbox: inboxCommand(project.root) }) } : null
  })
  if (notice == null) return 0
  const reason = sendToPeer(notice.name, notice.message)
  if (reason == null) console.log(`# ${t('comment.peerSent', { name: notice.name })}`)
  else console.error(t('comment.peerNotSent', { name: notice.name, reason }))
  return 0
}

// 카드에 코멘트를 덧붙인다. 받는 세션에 메시지를 보내지 않는다. 받는 세션이 카드에서 그 코멘트를 가져간다(docs/comment-delivery.md 5.2).
// Claude Code 세션은 보드 모니터 mod 가 턴이 끝날 때와 monitor.interval_seconds 마다 uk inbox --pull 로, 실행기 카드 세션은 실행기가 턴마다 uk inbox k<id> --turn 으로,
// 아직 띄우지 않은 카드 세션은 uk run 의 첫 프롬프트로 받는다. 무엇을 알렸는지는 전달 기록(lib/delivery.mjs)이 갖는다.
// 0.39.0 까지는 받는 세션마다 SendMessage 로 보낼 줄을 stdout 에 냈고, Claude Code 카드 세션 · 실행기 카드 세션이 쓴 것은 outbox 파일에도 적어 보드 모니터 mod 가 보냈다.
// 받는 이름 main 은 등록된 메인 세션(lib/main.mjs)이다. progress · question · result 는 --to 에 메인 세션이 없어도 메인 세션이 받는다(lib/main.mjs 의 recipientsOf).
// 실행기가 띄운 카드 세션(lib/executors/index.mjs 의 callerOf)이 부르면 보낸 이름은 보드에서 session 이 UK_SESSION_ID 인 카드의 이름(k<id>)이다(lib/sessions.mjs 의 executorSessionName).
// 받는 이름이 코멘트를 받지 못할 이름이면 stdout 에 `# <이름>: <이유>` 줄을 낸다. 메인 세션이 등록되지 않은 main, 전달 알림에 적지 못하는 이름(lib/delivery.mjs 의 isDeliveryName),
// claude agents --json 에도 보드의 카드 세션 이름에도 없는 이름이다. 마지막 것은 이름을 잘못 적은 것을 알리려는 것이고, 그 이름의 세션이 나중에 뜨면 그 세션이 가져간다.
// k<id> · main · user 가 아닌 받는 이름은 코멘트를 쓴 뒤(보드 lock 을 놓은 뒤) 그 보드의 루트와 함께 받는 이름별 보드 목록에 적는다(lib/recipients.mjs).
// 그 이름의 세션이 이 보드 밖 디렉터리에서 돌아도 uk inbox --pull 이 이 보드를 읽게 하려는 것이다. 적지 못해도 코멘트는 카드에 있으므로 종료 코드는 0 이고 stderr 에 이유를 낸다.
// 메인이 peer-bridge 피어(lib/main.mjs 의 bridgedMain)이면 main 앞 코멘트는 쓴 뒤(보드 lock 을 놓은 뒤) pbridge send 로 알린다(lib/bridge.mjs). 그 피어에는 보드 모니터 mod 가 없기 때문이다.
// 알림에는 코멘트 번호와 읽을 명령만 적는다. 보내지 못해도 코멘트는 카드에 있으므로 종료 코드는 0 이고 stderr 에 이유를 낸다.
// --re: 이 코멘트가 답하는 같은 카드의 question 코멘트 번호(c<번호>[,c<번호>…])를 머리 줄의 re 에 적는다. 형식 3 이상 보드에서는 그 question 이 답함이 된다(docs/comment-delivery.md 5.4).
// 형식 2 까지의 보드에서는 re 를 적지 않고 코멘트만 쓴 뒤 stdout 에 `# --re: <이유>` 줄을 낸다. 그 판의 답함은 뒤 코멘트로 추정하므로 re 를 쓰지 않고,
// 0.41.0 까지의 uk 가 목록인 re 를 읽지 못하기 때문이다(lib/format.mjs). 가리킨 코멘트가 없거나 question 이 아니면 아무것도 쓰지 않고 끝난다.
// uhd-kanban comment <k id> --kind <kind> --to <이름>[,<이름>] [--re c<번호>[,c<번호>…]] [--from <이름>] (--text <글> | --text-file <경로>)

import { relative } from 'node:path'
import { t } from '../i18n.mjs'
import { UsageError, VALUE, cardId, listFrom, readFlagFile, stringFlag } from '../args.mjs'
import { findCard, updateCard } from '../cards.mjs'
import { now } from '../time.mjs'
import { USER, appendComment, commentRef, isName, textProblems } from '../comments.mjs'
import { hasReplies } from '../format.mjs'
import { QUESTION_KIND } from '../kinds.mjs'
import { isDeliveryName } from '../delivery.mjs'
import { addRecipientBoard, recipientsFile } from '../recipients.mjs'
import { editBoard } from '../edit.mjs'
import { MAIN, bridgedMain, recipientsOf, resolveName, roleName } from '../main.mjs'
import { inboxCommand, sendToPeer } from '../bridge.mjs'
import { ProjectError } from '../errors.mjs'
import { assertKind, loadProject } from '../project.mjs'
import { CALLER_EXECUTOR, callerOf } from '../executors/index.mjs'
import { currentSessionName, executorSessionName, isCardSessionName, sessionName } from '../sessions.mjs'

const readText = (flags) => {
  const given = ['text', 'text-file'].filter((key) => stringFlag(flags, key) != null)
  if (given.length != 1) throw new UsageError(t('comment.textOrFile'))
  return given[0] == 'text' ? flags.text : readFlagFile(flags, 'text-file')
}

// --re 의 값. 반환: question 번호를 작은 것부터 겹치지 않게 늘어놓은 목록.
const REPLY_REF = /^c\d+$/
const replyRefs = (value) => {
  const refs = listFrom(value)
  const bad = refs.filter((ref) => !REPLY_REF.test(ref) || Number(ref.slice(1)) < 1)
  if (bad.length > 0) throw new UsageError(t('comment.reUsage', { refs: bad }))
  return [...new Set(refs.map((ref) => Number(ref.slice(1))))].sort((a, b) => a - b)
}

// --re 가 가리킨 번호 중 그 카드에서 읽는 question 코멘트(lib/comments.mjs 의 checkComments)가 아닌 것의 글. 모두 question 이면 빈 목록이다.
const notQuestions = (card, replies) => replies.flatMap((n) => {
  const comment = card.comments.find((item) => item.n == n)
  if (comment?.kind == QUESTION_KIND) return []
  return [`c${n} ${comment == null ? `(${t('comment.reMissing')})` : `[${comment.kind}]`}`]
})

// 세션 목록을 못 읽어도 코멘트는 쓴다. 받는 이름을 대조하지 못했다는 것만 알린다.
const trySessions = () => {
  try {
    return CALLER_EXECUTOR.sessions()
  } catch (error) {
    console.error(t('comment.agentsFailed', { message: error.message.split('\n')[0] }))
    return null
  }
}

// 받는 이름이 코멘트를 받지 못할 이유. 받을 수 있으면 null 이다. sessions 는 claude agents --json 의 목록이고, 읽지 못했거나 실행기 카드 세션이 불렀으면 null 이라 대조하지 않는다.
// 보드의 카드 세션 이름(k<id>)은 세션이 아직 없어도 uk run 의 첫 프롬프트로 받으므로 대조하지 않는다. 등록된 메인 세션의 이름은 main 과 같은 받는 쪽이다(lib/main.mjs 의 addressNames).
const recipientNote = (project, board, sessions, name) => {
  if (name == MAIN) return resolveName(project, MAIN) == null ? t('comment.noteNoMain') : null
  if (!isDeliveryName(name)) return t('comment.noteNoDelivery')
  if (sessions == null || roleName(project, name) == MAIN || board.cards.some((card) => sessionName(card.id) == name)) return null
  return sessions.some((session) => session.name == name) ? null : t('comment.noteUnknown')
}

// 받는 이름별 보드 목록(lib/recipients.mjs)에 적을 이름. 카드 세션 이름(k<id>) · main(등록된 메인 세션의 이름 포함) · user · peer-bridge 피어인 메인과
// 전달 알림에 적지 못하는 이름(isDeliveryName)은 뺀다. 그 세션이 이 보드 아래에서 돌아도 적는다. 그때 uk inbox --pull 은 같은 보드를 한 번만 읽는다.
const listedNames = (project, to, peerNames) =>
  to.filter((name) => name != USER && !peerNames.includes(name) && !isCardSessionName(name) && roleName(project, name) != MAIN && isDeliveryName(name))

// 적지 못해도(설정 디렉터리의 lock 을 30초 안에 잡지 못함 · 파일 형식이 다름) 코멘트는 이미 카드에 있으므로 이유만 stderr 에 낸다.
// 그 보드 밖에서 도는 그 이름의 세션은 이 보드를 읽지 않는다. 같은 이름 앞으로 다음 코멘트를 쓰면 다시 적는다.
const listRecipients = async (names, root) => {
  try {
    await addRecipientBoard(names, root)
  } catch (error) {
    if (!(error instanceof ProjectError)) throw error
    console.error(t('comment.recipientsNotSaved', { names, path: recipientsFile(), reason: error.message.split('\n')[0] }))
  }
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { kind: VALUE, to: VALUE, re: VALUE, from: VALUE, text: VALUE, 'text-file': VALUE }, positional: 1 }

export const run = async ({ positional, flags }) => {
  if (positional[0] == null) throw new UsageError(t('comment.usage'))
  const id = cardId(positional[0])
  if (stringFlag(flags, 'kind') == null) throw new UsageError(t('args.required', { flag: '--kind' }))
  const given = listFrom(flags.to)
  if (given.length == 0) throw new UsageError(t('args.required', { flag: '--to' }))
  const text = readText(flags).replace(/\s+$/, '')
  const replies = replyRefs(flags.re)
  const caller = callerOf()
  const sessions = caller.executor == null ? trySessions() : null
  // 실행기 카드 세션의 이름은 보드에서 찾으므로 editBoard 안에서 정한다. 그 밖에는 여기서 정한다.
  const named = stringFlag(flags, 'from') ?? (sessions && roleName(loadProject(), currentSessionName(sessions)))
  if (named == null && caller.executor == null) throw new UsageError(t('comment.noFrom'))
  const badNames = [...(named == null ? [] : [named]), ...given].filter((name) => !isName(name))
  if (badNames.length > 0) throw new UsageError(t('comment.badNames', { names: badNames }))
  const problems = textProblems(text)
  if (problems.length > 0) throw new ProjectError(t('comment.badText', { problems }))
  const { notice, root, listed } = await editBoard(async ({ project, board }) => {
    const from = named ?? executorSessionName(board, caller.sessionId)
    if (from == null) throw new UsageError(t('comment.noExecutorCard', { sessionId: caller.sessionId }))
    const kind = assertKind(project, flags.kind)
    const to = recipientsOf(project, { kind, from, to: given })
    const card = findCard(board, id)
    const unanswerable = notQuestions(card, replies)
    if (unanswerable.length > 0) throw new ProjectError(t('comment.reNotQuestion', { id, items: unanswerable }))
    const replying = hasReplies(project.format)
    const { body, n } = appendComment(card.body, { kind, from, to, re: replying ? replies : [], at: now(), text })
    updateCard(card, {}, body)
    console.log(`k${id} c${n} ${relative(project.root, card.path)}`)
    if (replies.length > 0 && !replying) console.log(`# --re: ${t('comment.reFormat', { format: project.format })}`)
    const peer = bridgedMain(project)
    // peer-bridge 피어인 메인은 Claude Code 세션이 아니라 가져갈 mod 가 없으므로 받는 이름을 대조하지 않고 아래에서 알린다.
    const peerNames = peer == null ? [] : to.filter((name) => resolveName(project, name) == peer.name)
    to.filter((name) => name != USER && !peerNames.includes(name)).forEach((name) => {
      const note = recipientNote(project, board, sessions, name)
      if (note != null) console.log(`# ${name}: ${note}`)
    })
    // 그 피어가 쓴 코멘트(from 이 main 이거나 그 handle)는 그 피어에 다시 알리지 않는다.
    const notifyPeer = peerNames.length > 0 && resolveName(project, from) != peer.name
    const notice = notifyPeer ? { name: peer.name, message: t('comment.peerNotice', { from, ref: commentRef(id, n, kind), inbox: inboxCommand(project.root) }) } : null
    return { notice, root: project.root, listed: listedNames(project, to, peerNames) }
  }, { fresh: [id] })
  await listRecipients(listed, root)
  if (notice == null) return 0
  const reason = sendToPeer(notice.name, notice.message)
  if (reason == null) console.log(`# ${t('comment.peerSent', { name: notice.name })}`)
  else console.error(t('comment.peerNotSent', { name: notice.name, reason }))
  return 0
}

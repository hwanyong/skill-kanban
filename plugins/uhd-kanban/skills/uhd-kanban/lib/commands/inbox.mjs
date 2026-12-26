// 받는 이름 앞으로 온 코멘트를 낸다. --kind 를 주지 않으면 답하지 않은 question 만, 주면 그 kind 의 코멘트를 내고 question 은 답하지 않은 것만 낸다.
// 답함은 question 에만 있다(docs/comment-delivery.md 5.4). 형식 3 이상 보드에서는 같은 카드의 뒤 코멘트의 re 에 그 번호가 있으면 답함이고(lib/comments.mjs 의 isRepliedTo),
// 형식 2 까지의 보드에서는 뒤 코멘트로 추정한다(lib/comments.mjs 의 guessedReply). uk migrate 가 그 추정을 re 로 적고 지금 형식으로 바꾼다.
// 다른 kind 의 코멘트는 답을 기다리지 않는다. 받는 세션은 전달 알림(--pull · --turn)으로 그 코멘트를 받고, 목록에서는 --kind · --all 로 읽는다.
// 등록된 메인 세션의 이름과 역할 이름 main 은 같은 받는 쪽이다(lib/main.mjs 의 addressNames). 메인 세션을 바꾼 뒤에도 main 앞으로 온 코멘트를 새 세션이 읽는다.
// 읽은 표시를 따로 저장하지 않는다. 카드 파일이 유일한 기록이다. 전달 기록(lib/delivery.mjs)은 --pull · --turn 이 무엇을 알렸는지만 적고, 이 목록은 그 기록을 보지 않는다.
// lock 안에서 읽는다. 남이 쓰는 중에 읽으면 renumber 의 임시 이름(.renumber-k<id>.md)과 반쯤 쓴 파일을 위반으로 보고 ENOENT 로 죽었다(2026-11-11 실측: renumber 반복 중 check 80번 중 66번 거짓 위반, board --json 100번 중 2번 ENOENT).
// --json: 사람이 읽는 줄 대신 JSON 하나를 낸다. 형식은 INBOX_SCHEMA 의 판이다. 다른 프로그램(claude-peer 등)이 이 출력을 읽는다.
// --refs: 전달 알림(lib/prompt.mjs 의 deliveryText)이 적은 코멘트만 낸다. 답함과 상관없이, 아카이브한 카드의 것까지 낸다.
// --pull: 받는 이름에 아직 전달하지 않은 코멘트의 번호와 읽을 명령을 내고 전달 기록에 더한다(docs/comment-delivery.md 5.2). 보드 모니터 mod 가 Claude Code 세션마다
//   턴이 끝날 때와 monitor.interval_seconds 마다 이름 없이 부르고 stdout 을 $.prompt.submit 으로 넣는다(hooks/register.tsx 의 pullComments).
//   코멘트 글은 내지 않는다. 받는 세션은 그 명령(--refs)으로 읽는다. 이름을 주지 않았는데 이 세션의 이름이 claude agents --json 에 없으면 PULL_UNNAMED 로 끝난다.
//   읽는 보드는 부른 세션의 디렉터리에서 찾는 보드와, 받는 이름별 보드 목록(lib/recipients.mjs)에 그 이름으로 적힌 보드다. 둘 다 없으면 종료 코드 3 이다.
//   다른 보드의 읽을 명령에는 --board-key <그 보드의 boardKey> 를 붙인다. 한 보드나 그 목록 파일에서 오류가 나도 다른 보드는 읽고, 끝에 오류를 stderr 에 내고 종료 코드 1 로 끝난다.
// --board: 부른 디렉터리 대신 그 루트의 보드를 읽는다. peer-bridge 피어인 메인에 보내는 알림(lib/bridge.mjs)이 쓴다.
// --board-key: 받는 이름별 보드 목록에서 boardKey 가 그 값인 보드를 읽는다(lib/recipients.mjs 의 boardOfKey). --pull 이 다른 보드의 코멘트에 적는 읽을 명령이 쓴다.
//   보드 루트를 세션에 넣는 알림에 적지 않으려는 것이다(docs/comment-delivery.md 5.6). --board · --board-key 로 고른 보드는 첫 줄에 그 루트를 낸다.
// --turn: 실행기(peer-bridge · claude-peer)의 between-turns 명령으로 부른다(docs/executor-contract.md 6절). --pull 과 같고, 다른 것은 종료 코드 4 하나다.
//   낼 것이 없으면 stdout 이 비어 실행기가 기다린다. 카드가 run.status 열을 떠났고 낼 것도 없으면 TURN_FINISHED 로 끝나 실행기가 세션을 끝낸다.
// uhd-kanban inbox [<이름>] [--all] [--kind a,b] [--refs k<id>:c<n>,…] [--board <보드 루트> | --board-key <key>] [--json]   이름을 주지 않으면 이 세션의 이름. --all 은 모든 kind 의 코멘트와 답한 question, 아카이브한 카드까지 낸다. --kind 는 그 kind 의 코멘트만 낸다.
// uhd-kanban inbox [<이름>] --pull [--kind a,b]   이름은 글자 · 숫자 · `_.:-` 64자 이하다(lib/delivery.mjs 의 isDeliveryName).
// uhd-kanban inbox k<id> --turn [--kind a,b]

import { resolve } from 'node:path'
import { SWITCH, UsageError, VALUE, cardId, listFrom, stringFlag } from '../args.mjs'
import { executorSessionId } from '../agents.mjs'
import { CALLER_EXECUTOR, callerOf } from '../executors/index.mjs'
import { commentKey, deliver, isDeliveryName, pending } from '../delivery.mjs'
import { viewBoard, withBoard } from '../edit.mjs'
import { kindText, t } from '../i18n.mjs'
import { LockTimeoutError, NoProjectError, ProjectError } from '../errors.mjs'
import { USER, guessedReply, isRepliedTo } from '../comments.mjs'
import { hasReplies } from '../format.mjs'
import { QUESTION_KIND } from '../kinds.mjs'
import { MAIN, addressNames, roleName } from '../main.mjs'
import { assertKind, loadProject, noRootError } from '../project.mjs'
import { deliveryText } from '../prompt.mjs'
import { boardKey, boardOfKey, isBoardKey, recipientBoards, recipientsFile } from '../recipients.mjs'
import { findCallerRootOrNull, hasBoard } from '../root.mjs'
import { currentSessionName, isCardSessionName } from '../sessions.mjs'

// --json 출력의 판. 필드를 바꾸면 올린다. 2: question 이 아닌 코멘트의 answered 가 null 이고, --kind 없이 부르면 답하지 않은 question 만 낸다(0.42.0).
const INBOX_SCHEMA = 2

// --turn 의 종료 코드: 카드가 run.status 열을 떠났고 넘길 코멘트가 없다. uk 의 다른 종료 코드(1 위반 · 2 사용법 · 3 보드 없음)와 겹치지 않는다.
const TURN_FINISHED = 4

// --pull 의 종료 코드: 이름을 주지 않았고 이 세션의 이름이 claude agents --json 에 없어 받는 이름이 없다. 이름이 없는 세션 앞으로는 코멘트를 쓸 수 없으므로 보드 모니터 mod 는 이 코드를 알리지 않는다.
const PULL_UNNAMED = 5

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { all: SWITCH, kind: VALUE, json: SWITCH, turn: SWITCH, pull: SWITCH, refs: VALUE, board: VALUE, 'board-key': VALUE }, positional: 1 }

// --refs 의 값 하나. lib/delivery.mjs 의 commentKey 와 같은 꼴이다.
const REF = /^k\d+:c\d+$/

// question 의 답함. 다른 kind 는 답함이 없어 null 이다. format 은 보드 형식이고 names 는 받는 이름이다(main.mjs 의 addressNames).
const answeredOf = (format, comments, comment, names) => {
  if (comment.kind != QUESTION_KIND) return null
  return hasReplies(format) ? isRepliedTo(comments, comment) : guessedReply(comments, comment, names) != null
}

// 반환: { card, comment, answered } 목록. kinds 가 비었으면 all 일 때 모든 kind, 아니면 question 만 낸다. all 이 아니면 답한 question 은 뺀다.
const inboxItems = (format, cards, names, kinds, all) => cards.flatMap((card) => {
  const { comments } = card
  const isListed = (kind) => (kinds.length == 0 ? all || kind == QUESTION_KIND : kinds.includes(kind))
  return comments
    .filter((comment) => comment.to.some((to) => names.includes(to)) && isListed(comment.kind))
    .map((comment) => ({ card, comment, answered: answeredOf(format, comments, comment, names) }))
    .filter((item) => all || item.answered != true)
})

const printItems = (items) => items.forEach(({ card, comment, answered }) => {
  console.log(`k${card.id} c${comment.n} [${kindText(comment.kind)}] from=${comment.from} at=${comment.at}${answered == true ? ` (${t('inbox.answered')})` : ''} ${card.relPath}`)
  console.log(comment.text.split('\n').map((line) => `  ${line}`).join('\n'))
})

const jsonItem = ({ card, comment, answered }) => ({ card: card.id, path: card.relPath, comment: comment.n, kind: comment.kind, from: comment.from, to: comment.to, at: comment.at, answered, text: comment.text })

// --pull · --turn 의 공통 절차: lock 안에서 전달할 코멘트를 고르고, 그 알림을 내고, 전달 기록에 더한다.
// other 는 부른 세션의 디렉터리에서 찾는 보드가 아니면 true 다(읽을 명령에 --board-key 를 붙인다).
// 반환: { board, printed }. printed 는 stdout 에 낸 것이 있는가.
// 전달하는 것은 활성 카드의 코멘트뿐이라(lib/delivery.mjs 의 addressed) 아카이브는 읽지 않는다.
// 전달할 것도 새로 쓸 기록도 없으면 lock 을 잡지 않는다. 주기마다 도는 명령이라 대부분 이 경우다.
const pullComments = async (project, skillRoot, name, kinds, other = false) => {
  const viewed = await viewBoard(project, (board) => ({ board, found: pending(project, board, name, { kinds }) }), { isActiveOnly: true })
  if (viewed.found.isRecorded && viewed.found.items.length == 0) return { board: viewed.board, printed: false }
  return withBoard(project, (board) => {
    const found = pending(project, board, name, { kinds })
    const text = deliveryText(project, skillRoot, name, found, other ? boardKey(project.root) : null)
    if (text != '') console.log(text)
    deliver(project, name, [...found.earlier, ...found.items])
    return { board, printed: text != '' }
  }, { isActiveOnly: true })
}

// lock 을 정한 시간 안에 잡지 못했으면 null. 이유는 stderr 에 낸다.
const pullOrNull = async (...args) => {
  try {
    return await pullComments(...args)
  } catch (error) {
    if (!(error instanceof LockTimeoutError)) throw error
    console.error(error.message)
    return null
  }
}

// lock 시간 초과는 전달할 것이 없는 때와 같이 종료 코드 0 과 빈 stdout 으로 끝낸다. 실행기가 --idle-poll 초 뒤 이 명령을 다시 실행한다(docs/executor-contract.md 6절).
// 다른 종료 코드로 끝내면 실행기가 그 카드를 failed 로 끝낸다. 0.49.0 까지가 그랬다.
const runTurn = async (project, skillRoot, name, kinds) => {
  const { executor } = callerOf()
  if (executor == null) throw new UsageError(t('inbox.turnNoSession', { value: executorSessionId() ?? '' }))
  const pulled = await pullOrNull(project, skillRoot, name, kinds)
  if (pulled == null || pulled.printed) return 0
  const card = pulled.board.cards.find((item) => item.id == cardId(name))
  return card?.status == project.config.run.status ? 0 : TURN_FINISHED
}

// --pull 의 받는 이름 검사. 이름이 전달 알림의 읽을 명령에 들어가므로 isDeliveryName 에 맞는 이름만 받는다.
// user 는 세션이 아니라 받지 않는다(메인 세션이 사용자에게 넘긴다). 세션 이름으로 정했는데(given 이 false) 그 이름이 main 이면 받지 않는다.
// 등록된 메인 세션이 아닌 세션이 main 앞 코멘트를 가져가게 되기 때문이다. 등록된 메인 세션의 이름은 main 일 수 없다(lib/main.mjs 의 isMainName).
const assertPullName = (name, given) => {
  if (name == USER || (!given && name == MAIN) || !isDeliveryName(name)) throw new UsageError(t('inbox.pullName', { name }))
}

// 받는 이름별 보드 목록에 그 이름으로 적힌 보드. 목록 파일을 읽지 못하면(형식이 다름) errors 에 더하고 빈 목록으로 둔다.
// 그 파일은 모든 보드가 함께 쓰므로, 그것 때문에 부른 세션의 보드까지 가져오지 못하게 하지 않는다.
const listedRoots = (name, errors) => {
  try {
    return recipientBoards(name)
  } catch (error) {
    if (!(error instanceof ProjectError)) throw error
    errors.push(error.message)
    return []
  }
}

// 부른 세션의 보드와 받는 이름별 보드 목록의 보드에서 가져온다. 보드마다 등록된 메인 세션의 이름은 역할 이름 main 으로 바꾼다.
// 한 보드의 ProjectError(lock 시간 초과 · 보드 규칙 위반 · 기록 형식)는 모아 두고 다음 보드로 간다. 그 보드에서 멈추면 그 뒤 보드는 그 보드를 고칠 때까지 가져오지 못한다.
// 모은 오류는 끝에 stderr 에 내고 종료 코드 1 로 끝난다. 읽을 보드가 하나도 없고 오류도 없으면 보드가 없다는 오류(종료 코드 3)다.
const runPull = async (skillRoot, name, given, kindFlag) => {
  assertPullName(name, given)
  const own = findCallerRootOrNull(process.cwd())
  const errors = []
  const roots = [...new Set([own, ...listedRoots(name, errors)].filter((root) => root != null))]
  if (roots.length == 0 && errors.length == 0) throw noRootError(process.cwd())
  for (const root of roots) {
    try {
      const project = loadProject(root)
      const kinds = listFrom(kindFlag).map((kind) => assertKind(project, kind))
      await pullComments(project, skillRoot, roleName(project, name), kinds, root != own)
    } catch (error) {
      if (!(error instanceof ProjectError)) throw error
      errors.push(`${root}: ${error.message}`)
    }
  }
  errors.forEach((message) => console.error(message))
  return errors.length == 0 ? 0 : 1
}

// --board · --board-key 로 고른 보드. 그 보드가 없으면 종료 코드 3 이다. 부른 디렉터리의 보드로 대신 읽지 않는다.
// 반환: 고르지 않았으면 null.
const chosenRoot = (flags) => {
  const board = stringFlag(flags, 'board')
  const key = stringFlag(flags, 'board-key')
  if (board != null && key != null) throw new UsageError(t('inbox.boardBoth'))
  if (key != null && !isBoardKey(key)) throw new UsageError(t('inbox.boardKeyUsage', { key }))
  const keyed = key == null ? null : boardOfKey(key)
  if (key != null && keyed == null) throw new NoProjectError(t('inbox.boardKeyUnknown', { key, path: recipientsFile() }))
  if (keyed != null) return keyed
  if (board == null) return null
  const root = resolve(board)
  if (!hasBoard(root)) throw new NoProjectError(t('inbox.noBoard', { root }))
  return root
}

const refsOf = (value) => {
  const refs = listFrom(value)
  const bad = refs.filter((ref) => !REF.test(ref))
  if (bad.length > 0) throw new UsageError(t('inbox.refsUsage', { refs: bad }))
  return refs
}

export const run = async ({ positional, flags }, { skillRoot }) => {
  const all = flags.all == true
  const turn = flags.turn == true
  const pull = flags.pull == true
  const refs = refsOf(flags.refs)
  if ((turn || pull) && (all || flags.json == true || flags.refs != null || flags.board != null || flags['board-key'] != null)) throw new UsageError(t('inbox.pullUsage'))
  if (turn && (pull || !isCardSessionName(positional[0]))) throw new UsageError(t('inbox.turnUsage'))
  const name = positional[0] ?? currentSessionName(CALLER_EXECUTOR.sessions())
  if (name == null && pull) {
    console.error(t('inbox.pullUnnamed'))
    return PULL_UNNAMED
  }
  if (name == null) throw new UsageError(t('inbox.noName'))
  if (pull) return runPull(skillRoot, name, positional[0] != null, flags.kind)
  const root = chosenRoot(flags)
  const project = root == null ? loadProject() : loadProject(root)
  const kinds = listFrom(flags.kind).map((kind) => assertKind(project, kind))
  if (turn) return runTurn(project, skillRoot, name, kinds)
  const viewed = await viewBoard(project)
  if (viewed.problems.length > 0) console.error(t('inbox.boardProblems', { count: viewed.problems.length }))
  const listed = all || refs.length > 0
  const found = inboxItems(project.format, listed ? [...viewed.cards, ...viewed.archived] : viewed.cards, addressNames(project, name), kinds, listed)
  const items = refs.length == 0 ? found : found.filter(({ card, comment }) => refs.includes(commentKey(card, comment)))
  if (flags.json == true) {
    console.log(JSON.stringify({ schemaVersion: INBOX_SCHEMA, name, items: items.map(jsonItem) }))
    return 0
  }
  if (root != null) console.log(t('inbox.boardRoot', { root }))
  printItems(items)
  const summary = listed || (kinds.length > 0 && !kinds.includes(QUESTION_KIND)) ? 'inbox.summaryAll' : kinds.length > 0 ? 'inbox.summaryKinds' : 'inbox.summary'
  console.log(t(summary, { name, count: items.length }))
  return 0
}

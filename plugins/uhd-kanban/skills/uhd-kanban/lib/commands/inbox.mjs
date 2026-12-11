// 받는 이름 앞으로 온 코멘트 중 아직 답하지 않은 것을 낸다. 답했다는 것은 같은 카드의 뒤 코멘트 중 하나가 그 이름이 from 이거나,
// 보낸 쪽이 아닌 쪽이 보낸 쪽 앞으로(to) 쓴 것이라는 뜻이다. 뒤 조건은 메인 세션이 다시 시작해 이름이 바뀐 뒤 새 이름으로 답한 것을 센다.
// 등록된 메인 세션의 이름과 역할 이름 main 은 같은 받는 쪽이다(lib/main.mjs 의 addressNames). 메인 세션을 바꾼 뒤에도 main 앞으로 온 코멘트를 새 세션이 읽는다.
// 읽은 표시를 따로 저장하지 않는다. 카드 파일이 유일한 기록이다. --turn 만 넘긴 코멘트를 세션마다 기록한다(lib/turns.mjs).
// lock 안에서 읽는다. 남이 쓰는 중에 읽으면 renumber 의 임시 이름(.renumber-k<id>.md)과 반쯤 쓴 파일을 위반으로 보고 ENOENT 로 죽었다(2026-11-11 실측: renumber 반복 중 check 80번 중 66번 거짓 위반, board --json 100번 중 2번 ENOENT).
// --json: 사람이 읽는 줄 대신 JSON 하나를 낸다. 형식은 INBOX_SCHEMA 의 판이다. 다른 프로그램(claude-peer 등)이 이 출력을 읽는다.
// --turn: 실행기(peer-bridge · claude-peer)의 between-turns 명령으로 부른다(docs/executor-contract.md 6절). 환경 변수 UK_SESSION_ID 의 세션에 아직 넘기지 않은 코멘트만 내고 기록한다.
// [assign] 코멘트(run · recover 가 세션을 띄운 기록)는 넘기지 않는다. 넘기면 띄울 때마다 그 기록만 든 턴이 한 번 더 돈다.
//   넘길 것이 없으면 stdout 이 비어 실행기가 기다린다. 카드가 run.status 열을 떠났고 넘길 것도 없으면 TURN_FINISHED 로 끝나 실행기가 세션을 끝낸다.
// uhd-kanban inbox [<이름>] [--all] [--kind a,b] [--json]   이름을 주지 않으면 이 세션의 이름. --all 은 답한 코멘트와 아카이브한 카드까지 낸다. --kind 는 그 kind 의 코멘트만 낸다.
// uhd-kanban inbox k<id> --turn [--kind a,b]

import { SWITCH, UsageError, VALUE, cardId, listFrom } from '../args.mjs'
import { executorSessionId } from '../agents.mjs'
import { CALLER_EXECUTOR, callerOf } from '../executors/index.mjs'
import { parseComments } from '../comments.mjs'
import { viewBoard } from '../edit.mjs'
import { kindText, t } from '../i18n.mjs'
import { ASSIGN_KIND } from '../kinds.mjs'
import { addressNames } from '../main.mjs'
import { assertKind, loadProject } from '../project.mjs'
import { currentSessionName, isCardSessionName } from '../sessions.mjs'
import { commentKey, deliveredComments, forgetDelivered, recordDelivered } from '../turns.mjs'

// --json 출력의 판. 필드를 바꾸면 올린다.
const INBOX_SCHEMA = 1

// --turn 의 종료 코드: 카드가 run.status 열을 떠났고 넘길 코멘트가 없다. uk 의 다른 종료 코드(1 위반 · 2 사용법 · 3 보드 없음)와 겹치지 않는다.
const TURN_FINISHED = 4

const isReply = (later, comment, names) => names.includes(later.from) || (later.from != comment.from && later.to.includes(comment.from))

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { all: SWITCH, kind: VALUE, json: SWITCH, turn: SWITCH }, positional: 1 }

// 반환: { card, comment, answered } 목록. all 이 아니면 답하지 않은 것만.
const inboxItems = (cards, names, kinds, all) => cards.flatMap((card) => {
  const { comments } = parseComments(card.body)
  return comments
    .filter((comment) => comment.to.some((to) => names.includes(to)) && (kinds.length == 0 || kinds.includes(comment.kind)))
    .map((comment) => ({ card, comment, answered: comments.some((later) => later.n > comment.n && isReply(later, comment, names)) }))
    .filter((item) => all || !item.answered)
})

const printItems = (items) => items.forEach(({ card, comment, answered }) => {
  console.log(`k${card.id} c${comment.n} [${kindText(comment.kind)}] from=${comment.from} at=${comment.at}${answered ? ` (${t('inbox.answered')})` : ''} ${card.relPath}`)
  console.log(comment.text.split('\n').map((line) => `  ${line}`).join('\n'))
})

const jsonItem = ({ card, comment, answered }) => ({ card: card.id, path: card.relPath, comment: comment.n, kind: comment.kind, from: comment.from, to: comment.to, at: comment.at, answered, text: comment.text })

const runTurn = async (project, name, kinds) => {
  const { executor, sessionId } = callerOf()
  if (executor == null) throw new UsageError(t('inbox.turnNoSession', { value: executorSessionId() ?? '' }))
  const board = await viewBoard(project)
  const delivered = deliveredComments(project, sessionId)
  const items = inboxItems(board.cards, addressNames(project, name), kinds, false).filter(({ card, comment }) => comment.kind != ASSIGN_KIND && !delivered.has(commentKey(card, comment)))
  if (items.length == 0) {
    const card = board.cards.find((item) => item.id == cardId(name))
    if (card?.status == project.config.run.status) return 0
    forgetDelivered(project, sessionId)
    return TURN_FINISHED
  }
  console.log(t('inbox.turn', { name, count: items.length }))
  printItems(items)
  recordDelivered(project, sessionId, [...delivered, ...items.map(({ card, comment }) => commentKey(card, comment))])
  return 0
}

export const run = async ({ positional, flags }) => {
  const all = flags.all == true
  const turn = flags.turn == true
  if (turn && (all || flags.json == true || !isCardSessionName(positional[0]))) throw new UsageError(t('inbox.turnUsage'))
  const name = positional[0] ?? currentSessionName(CALLER_EXECUTOR.sessions())
  if (name == null) throw new UsageError(t('inbox.noName'))
  const project = loadProject()
  const kinds = listFrom(flags.kind).map((kind) => assertKind(project, kind))
  if (turn) return runTurn(project, name, kinds)
  const board = await viewBoard(project)
  if (board.problems.length > 0) console.error(t('inbox.boardProblems', { count: board.problems.length }))
  const items = inboxItems(all ? [...board.cards, ...board.archived] : board.cards, addressNames(project, name), kinds, all)
  if (flags.json == true) {
    console.log(JSON.stringify({ schemaVersion: INBOX_SCHEMA, name, items: items.map(jsonItem) }))
    return 0
  }
  printItems(items)
  console.log(t(all ? 'inbox.summaryAll' : 'inbox.summary', { name, count: items.length }))
  return 0
}

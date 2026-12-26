// 카드 세션의 이름과 판정. 목록을 읽고 상태를 판정하는 것은 그 세션을 띄운 실행기다(lib/executors/index.mjs 의 sessionExecutor).
// 판정 값: live(돈다) · resume(이어 간다) · restart(stop 한 뒤 이어 간다) · pending(다시 뜨는 중) · done(끝났다) · unknown(실행기가 모르는 state · 다른 기계의 세션이라 도는지 확인하지 못함) · none(카드에 session 이 없다).

import { existsSync, readFileSync } from 'node:fs'
import { callerSessionId, sessionById } from './agents.mjs'
import { sessionExecutor } from './executors/index.mjs'
import { hostKey, sameHost, sameHostKey } from './host.mjs'
import { UNLIMITED, maxParallel } from './project.mjs'

// 이 프로세스를 띄운 세션의 이름. sessions 는 CALLER_EXECUTOR(lib/executors/index.mjs)의 목록이다. CLAUDE_CODE_SESSION_ID 가 없거나 목록에 없으면 null.
export const currentSessionName = (sessions) => {
  const id = callerSessionId()
  if (!id) return null
  return sessionById(sessions, id)?.name ?? null
}

export const sessionName = (id) => `k${id}`

// 실행기 카드 세션이 만드는 worktree 브랜치의 접두어. 카드 프롬프트(lib/prompt.mjs 의 prompt.worktreeAdd)가 이 이름으로 브랜치를 만들게 하고,
// uk merge(lib/commands/merge.mjs)가 이 접두어로 그 카드의 worktree 를 고른다. 끝의 `-` 가 k1 과 k10 을 가른다.
export const worktreeBranchPrefix = (id) => `worktree-${sessionName(id)}-`

// 실행기 카드 세션의 이름. 보드에서 frontmatter session 이 그 세션 id 인 카드의 sessionName 이고, 그런 카드가 없으면 null 이다.
// Claude Code 카드 세션의 이름을 claude agents --json 에서 찾는 것과 같은 일을 보드로 한다. run · recover 가 session 을 보드 lock 안에서 적으므로 lock 안에서 부른다.
export const executorSessionName = (board, sessionId) => {
  const card = board.cards.find((item) => item.data.session == sessionId)
  return card ? sessionName(card.id) : null
}

// run · recover 가 띄운 카드 세션의 이름인가. guard 가 카드 세션을 메인 세션과 가른다.
export const isCardSessionName = (name) => /^k\d+$/.test(name ?? '')

// 대화 기록의 마지막 user · assistant 줄. role 은 그 줄의 type, cwd 는 그 줄의 cwd(세션이 그때 일하던 디렉터리)다.
// toolPending 은 그 줄이 assistant 이고 stop_reason 이 tool_use 인가다. 도구 호출을 냈는데 결과(tool_result 의 user 줄)가 아직 없다는 뜻이다.
// 2026-11-05 실측(2.1.318): 한 메시지의 thinking · text · tool_use 블록이 줄마다 나뉘어 적히고 세 줄 모두 같은 stop_reason 을 갖는다.
// 턴을 끝내고 사람을 기다리는 메시지는 stop_reason end_turn 이다. 기록이 없으면 role · cwd 는 null, toolPending 은 false 다.
// 2026-11-05 실측(2.1.318): `claude -w` 로 worktree 에서 돈 세션이 pid 없이 state failed 가 되면 claude agents --json 의 cwd 는 저장소 root 였다.
// worktree 경로는 대화 기록 줄의 cwd 에만 남았다. 그래서 recover 는 이 cwd 에서 세션을 이어 간다.
// 다른 실행기의 대화 기록도 같은 줄 형식이다(docs/executor-contract.md 4절).
const lastTurn = (path) => {
  const empty = { role: null, cwd: null, toolPending: false }
  if (path == null) return empty
  const line = readFileSync(path, 'utf8').trim().split('\n').findLast((text) => /^\{"[^"]+":/.test(text) && /"type":"(user|assistant)"/.test(text))
  if (!line) return empty
  const { type, cwd, message } = JSON.parse(line)
  return { role: type, cwd: cwd ?? null, toolPending: type == 'assistant' && message?.stop_reason == 'tool_use' }
}

// 카드의 대화 기록 경로. 카드에 session 이 없거나 기록을 찾지 못하면 null. lists 는 lib/executors/index.mjs 의 sessionLists 값이다.
export const cardTranscript = (card, lists) => (card.data.session ? sessionExecutor(card).transcriptPath(card.data.session, lists) : null)

// 다른 기계에서 도는 세션이면 그 기계의 hostKey, 이 기계의 세션이면 null. 목록에 항목이 있으면 그 host 로, 없으면 카드의 session_host 로 본다.
const otherHostOf = (card, session) => {
  if (session != null) return sameHost(session.host) ? null : hostKey(session.host)
  return sameHostKey(card.data.session_host) ? null : card.data.session_host
}

// 카드의 session 을 실행기의 세션 목록과 대화 기록으로 판정한다. recover 와 board 가 같은 판정을 쓴다. lists 는 sessionLists 의 값이다.
// 이 기계의 목록에 없고 session_host 가 다른 기계이면 unknown 이다. 세션 목록은 기계마다 따로라, 목록에 없다는 것이 끝났다는 뜻이 아니다. resume 으로 판정하면 uk run 이 같은 카드의 세션을 하나 더 띄운다.
// 반환: { verdict, executor, session, transcript, cwd, toolPending, otherHost }. otherHost 는 otherHostOf 의 값이다. verdict 는 실행기 classify 의 값이거나, 카드에 session 이 없으면 none(executor 는 null). toolPending 은 lastTurn 의 값이다.
// cwd 는 대화 기록의 마지막 cwd 이고, 그 디렉터리가 없으면(worktree 를 지웠다) null 이다.
export const cardSession = (card, lists) => {
  const sessionId = card.data.session
  if (!sessionId) return { verdict: 'none', executor: null, session: null, transcript: null, cwd: null, toolPending: false, otherHost: null }
  const executor = sessionExecutor(card)
  const session = sessionById(lists(executor), sessionId)
  const transcript = cardTranscript(card, lists)
  const turn = lastTurn(transcript)
  const cwd = turn.cwd != null && existsSync(turn.cwd) ? turn.cwd : null
  const otherHost = otherHostOf(card, session)
  const verdict = session == null && otherHost != null ? 'unknown' : executor.classify(session, card.data.session_started_at, turn)
  return { verdict, executor, session, transcript, cwd, toolPending: turn.toolPending, otherHost }
}

// 프로세스가 있거나 다시 뜨는 중인 판정. run.max_parallel 이 세는 것과 run 이 새로 띄우지 않는 것이 이 판정이다.
// restart(멈춤)도 프로세스가 남아 있고 recover 가 같은 카드의 세션으로 바꿔 띄우므로 센다.
// unknown 도 센다(2026-11-05 사용자 결정 「보수적으로 자리 차지」). 그 state 가 아직 도는 세션인지 알 수 없으므로, 사람이 정하기 전에는 자리를 비우지 않고 같은 카드를 run 으로 다시 띄우지도 않는다.
export const RUNNING_VERDICTS = ['live', 'pending', 'restart', 'unknown']

// run.status 열에서 세션이 도는 카드. lists 는 sessionLists({ all: true }) 의 값이다.
export const runningCards = (project, board, lists) =>
  board.cards.filter((card) => card.status == project.config.run.status && RUNNING_VERDICTS.includes(cardSession(card, lists).verdict))

// 도는 카드가 running 개일 때 하나를 더 띄울 수 있는가.
export const hasRoom = (project, running) => maxParallel(project.config) == UNLIMITED || running < maxParallel(project.config)

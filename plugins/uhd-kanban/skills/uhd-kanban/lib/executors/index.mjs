// 카드 세션을 띄우고 상태를 읽는 실행기를 고른다. 실행기 모듈이 갖는 export 는 lib/executors/claude-code.mjs 의 머리 주석에 있다.

import { callerSessionId, executorName, executorSessionId } from '../agents.mjs'
import { ProjectError } from '../errors.mjs'
import { t } from '../i18n.mjs'
import { isSessionId } from '../outbox.mjs'
import { serviceOf } from '../profiles.mjs'
import { EXECUTOR_NAMES, SERVICE_EXECUTORS } from '../services.mjs'
import * as claudeCode from './claude-code.mjs'
import * as claudePeer from './claude-peer.mjs'
import { contractExecutor } from './contract.mjs'

// 실행기 이름 → 모듈. lib/services.mjs 의 SERVICE_EXECUTORS 가 이 이름을 가리킨다. 실행 파일 이름은 docs/executor-contract.md 머리 표의 값이다.
// peer-bridge 는 지금 세션 상태 읽기만 한다(lib/executors/contract.mjs). 띄우기(launch)는 `pbridge card` 가 구현된 뒤 더한다.
const EXECUTORS = Object.fromEntries([claudeCode, claudePeer, contractExecutor({ name: 'peer-bridge', bin: 'pbridge' })].map((executor) => [executor.name, executor]))

// 이 CLI 를 부른 Claude Code 세션(메인 세션 · Claude Code 카드 세션)의 실행기. 그 세션의 이름은 이 실행기의 세션 목록에서 찾는다(lib/sessions.mjs 의 currentSessionName).
export const CALLER_EXECUTOR = claudeCode

// 이 CLI 를 부른 세션. 실행기가 띄운 카드 세션은 실행기가 넣은 UK_SESSION_ID · UK_EXECUTOR 로 알고(docs/executor-contract.md 7절),
// 그 밖에는 Claude Code 세션이다. 반환: { executor, sessionId }. executor 는 실행기 이름이고 Claude Code 세션이면 null 이다.
// 세션 밖에서 불렀으면 sessionId 가 null 이다. UK_SESSION_ID 가 있는데 UUID 가 아니거나 UK_EXECUTOR 가 실행기 이름이 아니면 명시적으로 실패한다.
export const callerOf = () => {
  const sessionId = executorSessionId()
  if (sessionId == null) return { executor: null, sessionId: callerSessionId() ?? null }
  const executor = executorName()
  if (!isSessionId(sessionId) || !EXECUTOR_NAMES.includes(executor)) throw new ProjectError(t('executors.badCaller', { sessionId, executor: executor ?? '', executors: EXECUTOR_NAMES }))
  return { executor, sessionId }
}

// 카드를 새로 띄울 실행기. service: 태그가 없으면 Claude Code 이고, 있으면 SERVICE_EXECUTORS 의 실행기다. 그 실행기로 띄우지 못하면 명시적으로 실패한다.
export const executorFor = (card) => {
  const service = serviceOf(card)
  if (service == null) return claudeCode
  const executor = EXECUTORS[SERVICE_EXECUTORS[service]]
  if (executor?.launch == null) throw new ProjectError(t('executors.unavailable', { id: card.id, service, executor: SERVICE_EXECUTORS[service] ?? '-' }))
  return executor
}

// 카드의 session 을 띄운 실행기. frontmatter 의 session_executor 이고, 없으면 Claude Code 다(Claude Code 로 띄운 카드 · 이 키보다 먼저 띄운 카드).
// 판정은 이 실행기로 한다. 띄운 뒤 service: 태그를 바꿔도 그 세션은 띄운 실행기의 목록에 있다.
// 값 검사는 uk check 가 한다(lib/services.mjs 의 sessionRecordProblems). 위반이 있어도 읽는 명령(board · flow)이 부르므로 모르는 값은 여기서도 실패한다.
export const sessionExecutor = (card) => {
  const name = card.data.session_executor ?? claudeCode.name
  if (!Object.hasOwn(EXECUTORS, name)) throw new ProjectError(t('executors.unknownRecorded', { id: card.id, value: JSON.stringify(name), executors: EXECUTOR_NAMES }))
  return EXECUTORS[name]
}

// 실행기마다 세션 목록을 처음 쓸 때 한 번 읽는다. 보드의 카드가 쓰지 않는 실행기의 CLI 는 실행하지 않는다.
// all 이면 끝난 세션까지 읽는다. 반환: 실행기를 받아 그 목록을 내는 함수.
export const sessionLists = ({ all = false } = {}) => {
  const lists = new Map()
  return (executor) => {
    if (!lists.has(executor.name)) lists.set(executor.name, executor.sessions({ all }))
    return lists.get(executor.name)
  }
}

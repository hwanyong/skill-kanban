// 카드 세션을 띄우고 상태를 읽는 실행기를 고른다. 실행기 모듈이 갖는 export 는 lib/executors/claude-code.mjs 의 머리 주석에 있다.

import { ProjectError } from '../errors.mjs'
import { t } from '../i18n.mjs'
import { serviceOf } from '../profiles.mjs'
import { SERVICE_EXECUTORS } from '../services.mjs'
import * as claudeCode from './claude-code.mjs'

// 실행기 이름 → 모듈. lib/services.mjs 의 SERVICE_EXECUTORS 가 이 이름을 가리킨다.
const EXECUTORS = { [claudeCode.name]: claudeCode }

// 이 CLI 를 부른 세션(메인 세션 · 카드 세션)의 실행기. 그 세션의 이름은 이 실행기의 세션 목록에서 찾는다(lib/sessions.mjs 의 currentSessionName).
export const CALLER_EXECUTOR = claudeCode

// 카드의 실행기. service: 태그가 없으면 Claude Code 이고, 있으면 SERVICE_EXECUTORS 의 실행기다. 그 실행기가 아직 없으면 명시적으로 실패한다.
export const executorFor = (card) => {
  const service = serviceOf(card)
  if (service == null) return claudeCode
  const executor = EXECUTORS[SERVICE_EXECUTORS[service]]
  if (executor == null) throw new ProjectError(t('executors.unavailable', { id: card.id, service, executor: SERVICE_EXECUTORS[service] ?? '-' }))
  return executor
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

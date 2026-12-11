// 카드 세션을 띄우고 상태를 읽는 실행기를 고른다. 실행기 모듈이 갖는 export 는 lib/executors/claude-code.mjs 의 머리 주석에 있다.

import * as claudeCode from './claude-code.mjs'

// 이 CLI 를 부른 세션(메인 세션 · 카드 세션)의 실행기. 그 세션의 이름은 이 실행기의 세션 목록에서 찾는다(lib/sessions.mjs 의 currentSessionName).
export const CALLER_EXECUTOR = claudeCode

// 카드의 실행기. 지금은 모든 카드를 Claude Code 로 띄운다.
export const executorFor = (card) => claudeCode

// 실행기마다 세션 목록을 처음 쓸 때 한 번 읽는다. 보드의 카드가 쓰지 않는 실행기의 CLI 는 실행하지 않는다.
// all 이면 끝난 세션까지 읽는다. 반환: 실행기를 받아 그 목록을 내는 함수.
export const sessionLists = ({ all = false } = {}) => {
  const lists = new Map()
  return (executor) => {
    if (!lists.has(executor.name)) lists.set(executor.name, executor.sessions({ all }))
    return lists.get(executor.name)
  }
}

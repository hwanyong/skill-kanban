// between-turns 명령(`uk inbox k<id> --turn`, docs/executor-contract.md 6절)이 실행기 카드 세션에 넘긴 코멘트의 기록.
// 파일은 .uhd-kanban/turns/<session id>.json 이고 내용은 { delivered: ['k<id>:c<n>', …] } 하나다.
// 같은 코멘트를 같은 세션에 두 번 넘기지 않으려는 것이다. 세션마다 그 세션의 between-turns 명령 하나만 이 파일을 쓴다.
// 세션이 끝나면(종료 코드 4) 그 파일을 지운다. 이어 간 세션은 새 session id 라 기록이 비어 있고, 답하지 않은 코멘트를 처음부터 다시 받는다.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { TURNS_NAME } from './root.mjs'

const turnsFile = (project, sessionId) => join(project.settingsPath, TURNS_NAME, `${sessionId}.json`)

// 실행기에 between-turns 명령으로 넘기는 argv. 실행기가 셸 없이 실행하므로 node 와 uk 모두 절대 경로다.
// node 는 지금 uk 를 실행한 것(process.execPath)이라 카드 세션의 PATH 와 상관없이 같은 node 로 돈다.
export const turnCommand = (skillRoot, id) => [process.execPath, join(skillRoot, 'bin', 'uhd-kanban.mjs'), 'inbox', `k${id}`, '--turn']

export const commentKey = (card, comment) => `k${card.id}:c${comment.n}`

// 반환: 그 세션에 넘긴 코멘트 key 의 Set. 파일이 없으면 빈 Set.
export const deliveredComments = (project, sessionId) => {
  const path = turnsFile(project, sessionId)
  return new Set(existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).delivered : [])
}

// 임시 파일에 쓰고 rename 하므로 끊겨도 반쯤 쓴 파일이 남지 않는다.
export const recordDelivered = (project, sessionId, keys) => {
  const path = turnsFile(project, sessionId)
  mkdirSync(join(project.settingsPath, TURNS_NAME), { recursive: true })
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify({ delivered: [...keys] })}\n`)
  renameSync(temp, path)
}

export const forgetDelivered = (project, sessionId) => rmSync(turnsFile(project, sessionId), { force: true })

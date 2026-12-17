// 코멘트 전달 기록(docs/comment-delivery.md 5.1). 전달은 받는 세션이 그 코멘트가 있다는 것을 알게 하는 일이다.
// 파일은 .uhd-kanban/delivered/<받는 이름>.json 이고 내용은 { delivered: ['k<id>:c<n>', …] } 하나다. 받는 이름은 카드 세션 이름 k<id> 와 역할 이름 main 이다.
// 키가 session id 가 아니라 받는 이름이므로 uk recover 로 이어 간 세션(새 session id, 같은 대화)과 다시 등록한 메인 세션이 기록을 이어 쓴다.
// 기록에 있는 키는 활성 카드의 코멘트뿐이다. uk archive 가 옮긴 카드의 키와 그 카드 세션의 기록을 지운다(forgetCards).
// 읽고 쓰는 것은 모두 보드 lock 안에서 한다. 전달은 「답함」(lib/commands/inbox.mjs)을 보지 않고 이 기록만 본다.
// 0.38.0 까지 실행기 카드 세션의 기록은 session id 가 키인 .uhd-kanban/turns/<session id>.json 이었다. 그 세션의 기록이 아직 없으면 그 파일을 읽어 옮긴다.

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ASSIGN_KIND } from './kinds.mjs'
import { addressNames } from './main.mjs'
import { DELIVERED_NAME, TURNS_NAME } from './root.mjs'

const recordDir = (project) => join(project.settingsPath, DELIVERED_NAME)
const recordFile = (project, name) => join(recordDir(project), `${name}.json`)
const legacyFile = (project, sessionId) => join(project.settingsPath, TURNS_NAME, `${sessionId}.json`)

// 실행기에 between-turns 명령으로 넘기는 argv(docs/executor-contract.md 6절). 실행기가 셸 없이 실행하므로 node 와 uk 모두 절대 경로다.
// node 는 지금 uk 를 실행한 것(process.execPath)이라 카드 세션의 PATH 와 상관없이 같은 node 로 돈다.
export const turnCommand = (skillRoot, id) => [process.execPath, join(skillRoot, 'bin', 'uhd-kanban.mjs'), 'inbox', `k${id}`, '--turn']

export const commentKey = (card, comment) => `k${card.id}:c${comment.n}`
const itemKey = ({ card, comment }) => commentKey(card, comment)

// 반환: 그 파일의 키 목록. 파일이 없으면 null.
const readKeys = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).delivered : null)

// 임시 파일에 쓰고 rename 하므로 끊겨도 반쯤 쓴 파일이 남지 않는다.
const writeKeys = (project, name, keys) => {
  const path = recordFile(project, name)
  mkdirSync(recordDir(project), { recursive: true })
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify({ delivered: keys })}\n`)
  renameSync(temp, path)
}

// name 앞으로 온 코멘트: 활성 카드의 코멘트 중 to 에 name 이 있고 [assign] 이 아니며 name 이 쓴 것이 아닌 것.
// main 이면 등록된 메인 세션의 이름도 같은 받는 쪽이다(lib/main.mjs 의 addressNames).
// [assign] 은 run · recover 가 세션을 띄운 기록이라, 넘기면 띄울 때마다 그 기록만 든 턴이 한 번 더 돈다.
// 반환: { card, comment } 목록.
export const addressed = (project, board, name) => {
  const names = addressNames(project, name)
  return board.cards.flatMap((card) => card.comments
    .filter((comment) => comment.kind != ASSIGN_KIND && !names.includes(comment.from) && comment.to.some((to) => names.includes(to)))
    .map((comment) => ({ card, comment })))
}

// name 의 기록. 없으면 legacy(그 세션의 session id)의 turns 파일, 그것도 없으면 null.
const recorded = (project, name, legacy) => readKeys(recordFile(project, name)) ?? (legacy == null ? null : readKeys(legacyFile(project, legacy)))

// 반환: { items, earlier }. items 는 이번에 전달할 코멘트다. kinds 가 비지 않았으면 그 kind 만 낸다.
// 기록이 없으면 지금 있는 코멘트를 하나씩 알리지 않고 earlier 로 낸다. 호출하는 쪽은 그 수와 읽을 명령만 알리고 둘 다 deliver 로 기록한다.
// 처음 가져가는 메인 세션이 지금까지의 코멘트 수백 개(2026-12-17 doghoodie 보드 사본의 main 앞 809개)를 ref 로 받지 않게 하려는 것이다.
export const pending = (project, board, name, { kinds = [], legacy = null } = {}) => {
  const all = addressed(project, board, name)
  const keys = recorded(project, name, legacy)
  if (keys == null) return { items: [], earlier: all }
  const seen = new Set(keys)
  return { items: all.filter((item) => !seen.has(itemKey(item)) && (kinds.length == 0 || kinds.includes(item.comment.kind))), earlier: [] }
}

// items 를 name 의 기록에 더한다. 기록이 없으면 더할 것이 없어도 빈 기록을 쓴다. 그래야 다음 코멘트가 earlier 가 아니라 items 로 나온다.
// legacy 의 turns 파일은 이 기록으로 옮겼으므로 지운다.
// replace 면 기록을 items 로 바꾼다. uk run 이 새 대화를 띄울 때 그 프롬프트에 넣은 코멘트가 그 대화가 본 코멘트이기 때문이다.
export const deliver = (project, name, items, { legacy = null, replace = false } = {}) => {
  const current = readKeys(recordFile(project, name))
  const before = replace ? [] : current ?? (legacy == null ? null : readKeys(legacyFile(project, legacy))) ?? []
  const known = new Set(before)
  const added = items.map(itemKey).filter((key) => !known.has(key))
  if (current != null && !replace && added.length == 0) return
  writeKeys(project, name, [...before, ...added])
  if (legacy != null) rmSync(legacyFile(project, legacy), { force: true })
}

// uk archive 가 카드를 옮긴 뒤 부른다. 그 카드 세션의 기록을 지우고, 다른 기록에서 그 카드의 키를 뺀다. 아카이브한 카드의 코멘트는 전달하지 않는다(addressed 는 활성 카드만 본다).
export const forgetCards = (project, ids) => {
  if (ids.length == 0 || !existsSync(recordDir(project))) return
  ids.forEach((id) => rmSync(recordFile(project, `k${id}`), { force: true }))
  const prefixes = ids.map((id) => `k${id}:`)
  for (const file of readdirSync(recordDir(project)).filter((entry) => entry.endsWith('.json'))) {
    const name = file.slice(0, -'.json'.length)
    const keys = readKeys(recordFile(project, name))
    const kept = keys.filter((key) => !prefixes.some((prefix) => key.startsWith(prefix)))
    if (kept.length < keys.length) writeKeys(project, name, kept)
  }
}

// 코멘트 전달 기록(docs/comment-delivery.md 5.1). 전달은 받는 세션이 그 코멘트가 있다는 것을 알게 하는 일이다.
// 파일은 .uhd-kanban/delivered.json 하나이고 내용은 { "<받는 이름>": ['k<id>:c<n>', …], … } 다. 받는 이름은 카드 세션 이름 k<id>, 역할 이름 main, 그 밖의 세션 이름이다.
// 받는 이름마다 파일을 두지 않는 것은 이름을 파일 이름으로 바꾸면 대소문자를 가리지 않는 파일 시스템(macOS 의 APFS · SMB 공유)에서 Foo 와 foo 가 한 파일이 되기 때문이다.
// 키가 session id 가 아니라 받는 이름이므로 uk recover 로 이어 간 세션(새 session id, 같은 대화)과 다시 등록한 메인 세션이 기록을 이어 쓴다.
// 기록에 있는 키는 활성 카드의 코멘트뿐이다. uk archive 가 옮긴 카드의 키와 그 카드 세션의 기록을 지운다(forgetCards).
// 쓰는 것은 보드 lock 안에서만 한다. uk inbox --pull · --turn 은 전달할 것이 있는지 lock 없이 먼저 보고(readBoard 와 같은 확인, lib/edit.mjs 의 viewBoard), 있으면 lock 안에서 다시 고른다. 전달은 「답함」(lib/commands/inbox.mjs)을 보지 않고 이 기록만 본다.
// 앞 판의 전달 파일은 uk migrate 가 이 파일에 옮기고 지운다(legacyPlan · clearLegacy, docs/comment-delivery.md 6절 4). 이 판은 그 파일을 읽지 않는다.
// 옮기지 않은 기록이 남아 있으면 readRecords 가 멈춘다. 읽지 않고 넘어가면 그 이름의 첫 가져가기가 기준선만 적어(pending), 전달하지 않은 코멘트를 전달한 것으로 기록한다.

import { existsSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ProjectError } from './errors.mjs'
import { t } from './i18n.mjs'
import { ASSIGN_KIND } from './kinds.mjs'
import { addressNames } from './main.mjs'
import { readJson } from './project.mjs'
import { DELIVERED_FILE, DELIVERED_NAME, OUTBOX_NAME, TURNS_NAME } from './root.mjs'

const recordFile = (settingsPath) => join(settingsPath, DELIVERED_FILE)

// 전달 알림(lib/prompt.mjs 의 deliveryText)에 적는 받는 이름. 그 글은 세션에 넣는 글이고 읽을 명령(`uk inbox <이름> --refs …`)에 이름이 들어가므로
// 셸이 다르게 읽는 글자가 없는 이름만 받는다: 글자 · 숫자 · `_.:-` 64자 이하. 코멘트 받는 이름의 규칙(lib/comments.mjs 의 isName)은 `;` · `$` · 따옴표를 막지 않는다.
const DELIVERY_NAME = /^[\p{L}\p{N}_.:-]{1,64}$/u

export const isDeliveryName = (name) => typeof name == 'string' && DELIVERY_NAME.test(name)

// 실행기에 between-turns 명령으로 넘기는 argv(docs/executor-contract.md 6절). 실행기가 셸 없이 실행하므로 node 와 uk 모두 절대 경로다.
// node 는 지금 uk 를 실행한 것(process.execPath)이라 카드 세션의 PATH 와 상관없이 같은 node 로 돈다.
export const turnCommand = (skillRoot, id) => [process.execPath, join(skillRoot, 'bin', 'uhd-kanban.mjs'), 'inbox', `k${id}`, '--turn']

export const commentKey = (card, comment) => `k${card.id}:c${comment.n}`
const itemKey = ({ card, comment }) => commentKey(card, comment)

const isKeyList = (value) => Array.isArray(value) && value.every((key) => typeof key == 'string')

// 반환: 받는 이름 → 키 목록의 Map. 이름이 JSON 의 key 라서 객체 대신 Map 에 둔다. 이름이 `__proto__` 여도 객체의 prototype 을 바꾸지 않는다.
// 형식이 맞지 않으면 그 파일을 고치거나 지우라고 알린다. 이 파일은 프로젝트 안에 있어 uk 를 거치지 않고 고칠 수 있다. JSON 이 아니면 readJson 이 알린다.
const parseRecords = (path) => {
  const value = readJson(path)
  const valid = value != null && typeof value == 'object' && !Array.isArray(value) && Object.values(value).every(isKeyList)
  if (!valid) throw new ProjectError(t('delivery.badRecord', { path }))
  return new Map(Object.entries(value))
}

const readRecordFile = (settingsPath) => {
  const path = recordFile(settingsPath)
  return existsSync(path) ? parseRecords(path) : new Map()
}

// 임시 파일에 쓰고 rename 하므로 끊겨도 반쯤 쓴 파일이 남지 않는다.
const writeRecords = (settingsPath, records) => {
  const path = recordFile(settingsPath)
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(Object.fromEntries(records))}\n`)
  renameSync(temp, path)
}

// 앞 판의 전달 파일이 있던 디렉터리. outbox 는 0.39.0 까지 uk comment 가 보낼 알림을 적던 <session id>.jsonl 이고 0.40.0 부터 읽는 코드가 없다.
// delivered 는 0.39.0 의 받는 이름별 기록 <이름>.json({ delivered: [...] }, 이름은 k<id> 와 main 뿐이었다),
// turns 는 0.38.0 까지 실행기 카드 세션의 기록 <session id>.json({ delivered: [...] })이다.
const LEGACY_DIRS = [OUTBOX_NAME, DELIVERED_NAME, TURNS_NAME]
const RECORD_DIRS = [DELIVERED_NAME, TURNS_NAME]
const JSON_SUFFIX = '.json'

// 반환: 디렉터리 이름 → 그 안의 파일 이름 목록. 디렉터리가 없으면 null.
export const legacyFiles = (settingsPath) => Object.fromEntries(LEGACY_DIRS.map((name) => {
  const dir = join(settingsPath, name)
  return [name, existsSync(dir) ? readdirSync(dir) : null]
}))

// 옮기지 않은 앞 판의 기록 파일(delivered · turns 의 .json). 경로는 .uhd-kanban/ 아래의 상대 경로다.
const leftRecords = (settingsPath) => {
  const files = legacyFiles(settingsPath)
  return RECORD_DIRS.flatMap((name) => (files[name] ?? []).filter((file) => file.endsWith(JSON_SUFFIX)).map((file) => `${name}/${file}`))
}

const readRecords = (settingsPath) => {
  const left = leftRecords(settingsPath)
  if (left.length > 0) throw new ProjectError(t('delivery.legacyLeft', { path: settingsPath, files: left }))
  return readRecordFile(settingsPath)
}

// uk migrate 가 delivered.json 에 옮길 기록. delivered 의 <이름>.json 과 turns 의 <session id>.json 중 delivered.json 에 그 이름이 없는 것이다.
// turns 의 session id 는 sessionNames(활성 카드의 session → 그 카드 세션 이름 k<id>)로 이름을 찾는다. 그런 카드가 없으면 그 기록을 쓸 세션이 없어 옮기지 않는다.
// 한 이름의 기록이 두 파일에 있으면 delivered 의 것을 쓴다(RECORD_DIRS 차례). 0.39.0 의 기록이 0.38.0 의 것보다 나중이기 때문이다.
// 반환: { files, moved, records }. files 는 legacyFiles 의 값, moved 는 옮길 기록 수, records 는 옮길 것이 있으면 새 기록이고 없으면 null 이다.
export const legacyPlan = (settingsPath, sessionNames) => {
  const files = legacyFiles(settingsPath)
  const records = readRecordFile(settingsPath)
  const nameOf = { [DELIVERED_NAME]: (stem) => stem, [TURNS_NAME]: (stem) => sessionNames.get(stem) ?? null }
  const added = new Map()
  RECORD_DIRS.flatMap((dir) => (files[dir] ?? []).filter((file) => file.endsWith(JSON_SUFFIX))
    .map((file) => ({ name: nameOf[dir](file.slice(0, -JSON_SUFFIX.length)), path: join(settingsPath, dir, file) })))
    .filter(({ name }) => isDeliveryName(name) && !records.has(name))
    .forEach(({ name, path }) => {
      const keys = readJson(path)?.delivered
      if (!added.has(name) && isKeyList(keys)) added.set(name, keys)
    })
  return { files, moved: added.size, records: added.size > 0 ? new Map([...records, ...added]) : null }
}

// legacyPlan 의 기록을 쓰고 앞 판의 디렉터리를 지운다. 기록을 먼저 쓰므로 중간에 끊겨도 다시 실행하면 이미 옮긴 이름은 건너뛰고 지운다.
export const clearLegacy = (settingsPath, plan) => {
  if (plan.records != null) writeRecords(settingsPath, plan.records)
  LEGACY_DIRS.forEach((name) => rmSync(join(settingsPath, name), { recursive: true, force: true }))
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

// 반환: { items, earlier, isRecorded }. isRecorded 는 name 의 기록이 있는가다. 기록이 있고 items 가 비었으면 deliver 가 쓸 것이 없다.
// items 는 이번에 전달할 코멘트다. kinds 가 비지 않았으면 그 kind 만 낸다.
// 기록이 없으면 지금 있는 코멘트를 하나씩 알리지 않고 earlier 로 낸다. 호출하는 쪽은 그 수와 읽을 명령만 알리고 둘 다 deliver 로 기록한다.
// 처음 가져가는 메인 세션이 지금까지의 코멘트 수백 개(2026-12-17 doghoodie 보드 사본의 main 앞 809개)를 ref 로 받지 않게 하려는 것이다.
export const pending = (project, board, name, { kinds = [] } = {}) => {
  const all = addressed(project, board, name)
  const keys = readRecords(project.settingsPath).get(name) ?? null
  if (keys == null) return { items: [], earlier: all, isRecorded: false }
  const seen = new Set(keys)
  return { items: all.filter((item) => !seen.has(itemKey(item)) && (kinds.length == 0 || kinds.includes(item.comment.kind))), earlier: [], isRecorded: true }
}

// items 를 name 의 기록에 더한다. 기록이 없으면 더할 것이 없어도 빈 기록을 쓴다. 그래야 다음 코멘트가 earlier 가 아니라 items 로 나온다.
// replace 면 기록을 items 로 바꾼다. uk run 이 새 대화를 띄울 때 그 프롬프트에 넣은 코멘트가 그 대화가 본 코멘트이기 때문이다.
export const deliver = (project, name, items, { replace = false } = {}) => {
  const records = readRecords(project.settingsPath)
  const current = records.get(name) ?? null
  const before = replace ? [] : current ?? []
  const known = new Set(before)
  const added = items.map(itemKey).filter((key) => !known.has(key))
  if (current != null && !replace && added.length == 0) return
  records.set(name, [...before, ...added])
  writeRecords(project.settingsPath, records)
}

// uk archive 가 카드를 옮긴 뒤 부른다. 그 카드 세션의 기록을 지우고, 다른 기록에서 그 카드의 키를 뺀다. 아카이브한 카드의 코멘트는 전달하지 않는다(addressed 는 활성 카드만 본다).
export const forgetCards = (project, ids) => {
  if (ids.length == 0) return
  const records = readRecords(project.settingsPath)
  if (records.size == 0) return
  const names = new Set(ids.map((id) => `k${id}`))
  const prefixes = ids.map((id) => `k${id}:`)
  const kept = new Map([...records]
    .filter(([name]) => !names.has(name))
    .map(([name, keys]) => [name, keys.filter((key) => !prefixes.some((prefix) => key.startsWith(prefix)))]))
  const changed = kept.size < records.size || [...kept].some(([name, keys]) => keys.length < records.get(name).length)
  if (changed) writeRecords(project.settingsPath, kept)
}

// 카드 세션이 보낼 메시지. uk comment 가 적고, 보드 모니터 mod 가 uk outbox 로 꺼내 보낸다. Claude Code 카드 세션의 것은 그 세션의 mod 가 tool.call 훅에서,
// 실행기 카드 세션의 것은 메인 세션의 mod 가 주기마다 꺼낸다(uk outbox --executors).
// 파일은 .uhd-kanban/outbox/<session id>.jsonl 이고 줄마다 메시지 하나다. Claude Code 카드 세션의 것은 { to, text, line }, 실행기 카드 세션의 것은 { to, ref } 다.
// to 는 받는 이름이다. Claude Code 카드 세션의 것은 SendMessage 가 받는 실제 이름이고, 실행기 카드 세션의 것은 코멘트의 받는 이름이라 main 이 그대로 남는다(lib/commands/comment.mjs).
// text 는 보낼 글(`k<id> c<n> [<kind>] <코멘트 첫 줄>`)이고 line 은 uk comment 가 stdout 에 낸 `SendMessage to=… message=…` 줄이다. 그 세션의 mod 가 자기가 쓴 글을 보낸다.
// 실행기 카드 세션의 것에는 코멘트를 가리키는 ref(`k<id> c<n> [<kind>]`)만 있다. 메인 세션의 mod 가 대신 알리므로 실행기 세션이 쓴 글은 넘기지 않는다(lib/commands/outbox.mjs).
// 쓰기와 꺼내기는 모두 보드 lock 안에서 한다. 꺼내는 쪽이 읽는 사이에 다른 comment 가 줄을 더하면 그 줄을 잃기 때문이다.

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { OUTBOX_NAME } from './root.mjs'

// Claude Code 의 session id(UUID). 파일 이름에 쓰므로 이 형식만 받는다.
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isSessionId = (id) => SESSION_ID.test(id ?? '')

// 실행기 카드 세션의 항목이 가리키는 코멘트(ref). uk comment 가 commentRef 로 적고, uk outbox --executors 가 validRef 로 다시 검사한다.
// outbox 파일은 프로젝트 안에 있어 실행기 세션이 uk comment 를 거치지 않고 직접 쓸 수 있기 때문이다. ref 는 메인 세션의 prompt 에 들어가므로 이 형식만 낸다.
const REF = /^k\d+ c\d+ \[([^\]]+)\]$/

// 실행기 카드 세션의 항목의 받는 이름(to). 메인 세션의 mod 가 보내지 못한 항목의 to 를 prompt 에 적으므로 글자 · 숫자 · `_.:-` 만으로 된 64자 이하만 낸다.
// lib/comments.mjs 의 isName 은 공백 · `,` · `=` · `[` · `]` 만 막고 길이를 보지 않아, 실행기 세션이 파일에 직접 쓴 문장이 그대로 들어갈 수 있었다(2026-12-11 보안 검토).
const RECIPIENT = /^[\p{L}\p{N}_.:-]{1,64}$/u

export const isRecipient = (value) => typeof value == 'string' && RECIPIENT.test(value)

export const commentRef = (id, n, kind) => `k${id} c${n} [${kind}]`

// 반환: 형식이 맞고 kind 가 kinds(config.json 의 comments.kinds)에 있으면 그 값, 아니면 null. 0.27.0 이 ref 없이 적은 항목도 null 이다.
export const validRef = (value, kinds) => (typeof value == 'string' && kinds.includes(REF.exec(value)?.[1]) ? value : null)

const outboxDir = (project) => join(project.settingsPath, OUTBOX_NAME)
const outboxFile = (project, sessionId) => join(outboxDir(project), `${sessionId}.jsonl`)

export const appendOutbox = (project, sessionId, messages) => {
  if (messages.length == 0) return
  mkdirSync(outboxDir(project), { recursive: true })
  appendFileSync(outboxFile(project, sessionId), messages.map((message) => `${JSON.stringify(message)}\n`).join(''))
}

// outbox 에 파일이 남은 session id 목록. 디렉터리가 없으면 빈 목록.
export const listOutboxSessions = (project) => existsSync(outboxDir(project))
  ? readdirSync(outboxDir(project)).filter((name) => name.endsWith('.jsonl') && isSessionId(name.slice(0, -'.jsonl'.length))).map((name) => name.slice(0, -'.jsonl'.length))
  : []

// 반환: 그 세션의 메시지 목록. 꺼낸 뒤 파일을 지운다. 파일이 없으면 빈 목록.
export const takeOutbox = (project, sessionId) => {
  const path = outboxFile(project, sessionId)
  if (!existsSync(path)) return []
  const messages = readFileSync(path, 'utf8').split('\n').filter((line) => line != '').map((line) => JSON.parse(line))
  rmSync(path)
  return messages
}

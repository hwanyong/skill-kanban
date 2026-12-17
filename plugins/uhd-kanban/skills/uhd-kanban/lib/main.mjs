// 카드 세션이 보고하는 메인 세션을 역할 이름 main 으로 가리킨다. 실제 세션 이름은 `.uhd-kanban/main.json` 한 곳에 둔다.
// 카드 프롬프트 · 코멘트 머리 줄에는 main 을 적고, 메인 세션은 받는 이름 main 으로 코멘트를 가져간다(lib/commands/inbox.mjs 의 --pull 이 roleName 으로 바꾼다).
// 그래서 메인 세션을 새 세션으로 바꿔도(uk main --set) 이미 돌고 있는 카드 세션의 보고를 새 세션이 가져간다.
// main.json: { "name": <세션 이름>, "session": <session id>, "set_at": <ISO 8601 UTC> }
// 메인이 peer-bridge 피어(Claude Code 세션이 아닌 claude-peer serve 등)이면 { "name": <peer-bridge handle>, "bridge": "peer-bridge", "set_at" } 이다(uk main --set --peer-bridge).
// 그런 메인에는 보드 모니터 mod 가 없으므로 uk comment 가 main 앞 코멘트를 pbridge send 로 알린다(lib/bridge.mjs).

import { existsSync, writeFileSync } from 'node:fs'
import { callerSessionId } from './agents.mjs'
import { USER, isName } from './comments.mjs'
import { t } from './i18n.mjs'
import { REPORT_KINDS } from './kinds.mjs'
import { ProjectError } from './errors.mjs'
import { readJson } from './project.mjs'
import { now } from './time.mjs'
import { mainFile } from './root.mjs'
import { currentSessionName, isCardSessionName } from './sessions.mjs'

export const MAIN = 'main'

// main.json 의 bridge 값. 메인이 peer-bridge 피어라는 표시다.
export const PEER_BRIDGE = 'peer-bridge'

// 메인 세션으로 등록할 수 있는 이름인가. 카드 세션 · 역할 이름 · user 는 등록하지 않는다.
export const isMainName = (name) => isName(name ?? '') && !isCardSessionName(name) && name != MAIN && name != USER

// 반환: main.json 의 값. 등록하지 않았으면 null.
export const readMain = (project) => {
  const path = mainFile(project.root)
  if (!existsSync(path)) return null
  const entry = readJson(path)
  if (!isMainName(entry?.name)) throw new ProjectError(t('main.badFile', { path }))
  if (entry.bridge !== undefined && entry.bridge != PEER_BRIDGE) throw new ProjectError(t('main.badBridge', { path, value: JSON.stringify(entry.bridge), bridge: PEER_BRIDGE }))
  return entry
}

// 메인이 peer-bridge 피어이면 main.json 의 값, 아니면(등록 안 함 · Claude Code 세션) null.
export const bridgedMain = (project) => {
  const entry = readMain(project)
  return entry?.bridge == PEER_BRIDGE ? entry : null
}

// session 은 Claude Code 메인 세션의 id, bridge 는 peer-bridge 피어인 메인의 표시다. 둘 중 하나만 준다.
export const writeMain = (project, { name, session, bridge }) => {
  writeFileSync(mainFile(project.root), `${JSON.stringify({ name, session, bridge, set_at: now() }, null, 2)}\n`)
}

// 받는 이름을 세션 이름으로 바꾼다. main 인데 등록하지 않았으면 null.
export const resolveName = (project, name) => (name == MAIN ? readMain(project)?.name ?? null : name)

// 코멘트의 받는 쪽. REPORT_KINDS 의 코멘트는 --to 에 메인 세션이 없으면 main 을 더한다. 메인 세션이 쓴 코멘트에는 더하지 않는다.
// --to user 만 준 [question] 도 메인 세션이 받는다. user 는 세션이 아니라 코멘트를 가져가지 않고, 사용자에게 넘기는 것은 메인 세션의 일이다(delegate 스킬 「결정 모으기」).
// user 는 지우지 않는다. 코멘트 머리 줄의 to 와 inbox 가 그 이름을 그대로 쓴다.
export const recipientsOf = (project, { kind, from, to }) => {
  if (!REPORT_KINDS.includes(kind)) return to
  const names = [MAIN, readMain(project)?.name].filter((name) => name != null)
  if (names.includes(from) || to.some((name) => names.includes(name))) return to
  return [...to, MAIN]
}

// 세션 이름을 코멘트에 적을 이름으로 바꾼다. 등록된 메인 세션이면 main 이다.
export const roleName = (project, name) => (name != null && readMain(project)?.name == name ? MAIN : name)

// inbox 가 같은 받는 쪽으로 보는 이름들. 등록된 메인 세션의 이름과 main 은 같은 받는 쪽이다.
export const addressNames = (project, name) => {
  const registered = readMain(project)?.name
  if (name == MAIN) return registered ? [MAIN, registered] : [MAIN]
  return registered == name ? [name, MAIN] : [name]
}

// run · recover 가 카드 프롬프트와 [assign] 코멘트에 적을 보고받는 이름. 세션 밖에서 불렀으면 null 이다.
// 등록된 메인 세션이 없어도 이 세션이 메인 세션이 될 수 있으면 main 이다. 등록은 세션을 띄운 뒤 claimMain 이 한다.
export const reportName = (project, sessions) => {
  const name = currentSessionName(sessions)
  if (name == null) return null
  const registered = readMain(project)?.name
  if (registered != null) return registered == name ? MAIN : name
  return isMainName(name) ? MAIN : name
}

// 등록된 메인 세션이 없으면 이 세션을 등록한다. run · recover 가 쓰는 assign.mjs 의 launchCard 가 카드 세션을 띄운 뒤 부른다. 띄우지 못했으면 부르지 않아 main.json 이 생기지 않는다(launchCard 주석).
export const claimMain = (project, sessions) => {
  const name = currentSessionName(sessions)
  if (!isMainName(name) || readMain(project) != null) return
  writeMain(project, { name, session: callerSessionId() })
  console.error(t('main.registered', { name }))
}

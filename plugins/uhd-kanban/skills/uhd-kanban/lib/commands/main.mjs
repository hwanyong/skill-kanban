// 카드 세션이 보고하는 메인 세션(`.uhd-kanban/main.json`)을 내거나 등록한다. 규칙은 lib/main.mjs 가 갖는다.
// 메인 세션을 새 세션으로 바꿀 때 새 세션에서 --set 을 실행한다. 돌고 있는 카드 세션의 프롬프트는 main 을 가리키므로 고치지 않는다.
// uhd-kanban main [--set [<이름>] [--peer-bridge]]   --set 에 이름이 없으면 이 세션의 이름.
// --peer-bridge: 메인이 Claude Code 세션이 아니라 peer-bridge 피어(예: claude-peer serve 의 custom:shooter-main)이다. 이름은 그 피어의 handle 이고,
// pbridge peers --all --json 에 닫히지 않은 그 피어가 있어야 등록한다(lib/bridge.mjs 의 hasPeer).

import { OPTIONAL, SWITCH, UsageError, stringFlag } from '../args.mjs'
import { hasPeer } from '../bridge.mjs'
import { t } from '../i18n.mjs'
import { withLock } from '../lock.mjs'
import { PEER_BRIDGE, isMainName, readMain, writeMain } from '../main.mjs'
import { ProjectError } from '../errors.mjs'
import { loadProject } from '../project.mjs'
import { CALLER_EXECUTOR } from '../executors/index.mjs'
import { currentSessionName } from '../sessions.mjs'

// --set 은 깨진 main.json(JSON 오류 · name 오류)을 덮어써 고친다. 인자 없는 main 과 다른 명령은 readMain 의 오류로 끝나 깨진 파일이 드러난다.
const previousName = (project) => {
  try {
    return readMain(project)?.name ?? null
  } catch (error) {
    if (!(error instanceof ProjectError)) throw error
    return null
  }
}

// peer-bridge 피어를 메인으로 등록한다. 이름은 claude agents 목록이 아니라 pbridge 의 handle 이므로 --set 에 이름을 준다.
const setPeer = async (project, name) => {
  if (name == null) throw new UsageError(t('main.peerNoName'))
  if (!isMainName(name)) throw new UsageError(t('main.badName', { name }))
  if (!hasPeer(name)) throw new ProjectError(t('main.unknownPeer', { name }))
  return withLock(project.settingsPath, async () => {
    const previous = previousName(project)
    writeMain(project, { name, bridge: PEER_BRIDGE })
    console.log(t('main.setPeer', { name, previous }))
    return 0
  })
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { set: OPTIONAL, 'peer-bridge': SWITCH }, positional: 0 }

export const run = async ({ flags }) => {
  const project = loadProject()
  // --peer-bridge 는 --set 없이 주면 main.peerNoName 으로 끝난다. 그냥 두면 등록을 내는 명령이 되어 플래그가 무시된다.
  if (flags['peer-bridge'] == true) return setPeer(project, stringFlag(flags, 'set'))
  if (flags.set == null) {
    const entry = readMain(project)
    console.log(entry ? t(entry.bridge == PEER_BRIDGE ? 'main.showPeer' : 'main.show', { name: entry.name, session: entry.session ?? '-', at: entry.set_at ?? '-' }) : t('main.none'))
    return 0
  }
  const sessions = CALLER_EXECUTOR.sessions()
  const name = stringFlag(flags, 'set') ?? currentSessionName(sessions)
  if (name == null) throw new UsageError(t('main.noName'))
  if (!isMainName(name)) throw new UsageError(t('main.badName', { name }))
  // 코멘트의 받는 이름과 전달 기록(lib/delivery.mjs)이 세션 이름으로 가르므로, 같은 이름의 세션이 둘이면 어느 세션이 가져갈지 정해지지 않는다.
  const matches = sessions.filter((session) => session.name == name)
  if (matches.length == 0) throw new ProjectError(t('main.unknown', { name }))
  if (matches.length > 1) throw new ProjectError(t('main.duplicate', { name, count: matches.length }))
  return withLock(project.settingsPath, async () => {
    const previous = previousName(project)
    writeMain(project, { name, session: matches[0].sessionId })
    console.log(t('main.set', { name, previous }))
    return 0
  })
}

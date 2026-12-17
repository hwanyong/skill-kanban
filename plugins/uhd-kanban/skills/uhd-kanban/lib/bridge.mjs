// 메인 세션이 peer-bridge 피어(Claude Code 세션이 아닌 claude-peer serve 등)일 때 그 피어에 코멘트를 알린다.
// 2026-12-11 「프로젝트 구조」 세션이 맡긴 일(peer-bridge-demo-shooter 게임 시험 관찰 O-25): 메인이 custom:shooter-main 이던 시험에서
// 실행기 카드 세션의 [result] 뒤 메인의 다음 코멘트까지 22건 중앙값 12.2분이었다. 그런 메인에는 보드 모니터 mod 가 없어
// uk inbox --pull 로 가져가지 못하므로 uk comment 가 코멘트를 쓴 뒤 `pbridge send` 로 보낸다(lib/commands/comment.mjs, docs/comment-delivery.md 8절 1).
// 인자 · 결과의 원본은 peer-bridge 저장소 src/cli/main.mjs 의 send · peers 다. 2026-12-11 peer-bridge 0.9.0 임시 broker(PBRIDGE_HOME) 실측:
// send --json 은 보내면 { ok: true, resolved_to, delivery_status: 'queued' } 와 종료 코드 0, 피어가 없으면 { ok: false, error: { code: 'NOT_FOUND', message } } 와 종료 코드 1 이었다.
// 받는 쪽(pbridge poll)에는 kind prompt 인 메시지가 <peer-message from="cli:uhd-kanban" …> 로 갔다. 그래서 코멘트 글은 넣지 않고
// 코멘트 번호와 읽을 명령만 적는다(docs/comment-delivery.md 4절 불변식 2).

import { fileURLToPath } from 'node:url'
import { ProjectError } from './errors.mjs'
import { PBRIDGE } from './executors/peer-bridge.mjs'
import { t } from './i18n.mjs'
import { inboxReadCommand } from './prompt.mjs'
import { spawnCommand } from './spawn-target.mjs'

// 받는 쪽의 peer-message 에 from 으로 나오는 보낸 쪽 이름.
const FROM = 'cli:uhd-kanban'

// pbridge send 의 RPC 제한 시간 30초(peer-bridge src/cli/main.mjs 의 send)보다 조금 길게 기다린다.
const TIMEOUT_MS = 35000

// 받는 쪽이 코멘트 글을 읽는 명령. 그 피어의 PATH 에 uk 가 없을 수 있어 이 CLI 의 전체 경로로 적고, 그 피어의 cwd 를 모르므로 --board 로 보드 루트를 준다.
// 이름은 main 이다. Claude Code 세션이 아닌 쪽이 이름 없이 inbox 를 부르면 claude agents 목록에서 이름을 찾지 못해 종료 코드 2 로 끝났다(2026-12-11 실측).
// 0.39.0 까지는 `cd <보드 루트> && node … inbox main` 이었다. 보드 밖 세션의 읽을 명령(lib/prompt.mjs 의 deliveryText)과 같은 꼴로 맞췄다.
export const inboxCommand = (root) => inboxReadCommand(fileURLToPath(new URL('..', import.meta.url)), 'main', { board: root })

const pbridge = (args) => spawnCommand(PBRIDGE, [...args, '--json'], { encoding: 'utf8', timeout: TIMEOUT_MS })

const parsed = (stdout) => {
  try {
    return JSON.parse(stdout)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return null
  }
}

const firstLine = (text) => (text ?? '').trim().split('\n')[0]

// 반환: 보냈으면 null, 아니면 보내지 못한 이유 한 줄.
export const sendToPeer = (name, message) => {
  const result = pbridge(['send', name, message, '--from', FROM, '--no-reply'])
  if (result.error?.code == 'ENOENT') return t('bridge.noBin', { bin: PBRIDGE })
  if (result.error) return result.error.message
  const reply = parsed(result.stdout)
  if (result.status == 0 && reply?.ok == true) return null
  return reply?.error?.message ?? (firstLine(result.stderr) || t('bridge.exit', { status: result.status }))
}

// 그 handle(예: custom:shooter-main)의 피어가 broker 에 등록되어 있고 닫히지 않았는가. uk main --set --peer-bridge 가 부른다.
export const hasPeer = (name) => {
  const result = pbridge(['peers', '--all'])
  if (result.error?.code == 'ENOENT') throw new ProjectError(t('bridge.noBin', { bin: PBRIDGE }))
  if (result.error) throw result.error
  const reply = parsed(result.stdout)
  if (result.status != 0 || !Array.isArray(reply?.peers)) throw new ProjectError(t('bridge.peersFailed', { status: result.status, stderr: firstLine(result.stderr) || '-' }))
  return reply.peers.some((peer) => peer.handle == name && peer.closed_at == null)
}

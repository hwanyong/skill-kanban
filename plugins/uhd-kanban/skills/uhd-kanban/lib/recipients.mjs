// 받는 이름별 보드 목록. 보드 밖 디렉터리에서 도는 세션이 그 보드의 코멘트를 가져가게 한다(docs/comment-delivery.md 5.6).
// uk inbox --pull 은 부른 세션의 디렉터리에서 보드를 찾는다(lib/root.mjs 의 findCallerRootOrNull). 그래서 그 보드 밖에서 도는 세션은 그 보드의 코멘트를 가져가지 못한다.
// 2026-12-17 claude agents --json 에서 switch-sub-local 의 cwd 는 /Users/uhd/LOCAL 이었고, switch_claude_code_api 보드 사본에는 그 이름 앞 코멘트가 82개 있었다.
// uk comment 가 받는 이름과 그 보드의 루트를 여기 적고(addRecipientBoard), uk inbox --pull 이 그 이름 앞으로 적힌 보드를 모두 읽는다(recipientBoards).
// 카드 세션 이름 k<id> · main · user 는 적지 않는다(lib/commands/comment.mjs 의 listedNames). k<id> 는 보드마다 같은 이름이 있고 카드 세션은 그 보드 아래 worktree 에서 돈다.
// main 은 등록된 메인 세션이 그 보드를 찾는다(lib/root.mjs 의 mainBoardOf). user 는 세션이 아니다.
// 파일: <Claude 설정 디렉터리>/uhd-kanban/recipients.json = { "<받는 이름>": ["<보드 루트>", …] }. boards.json(lib/root.mjs)과 같은 디렉터리다.
// 쓰기는 그 디렉터리의 lock(lib/lock.mjs) 안에서 한다. 서로 다른 보드의 uk comment 가 함께 쓰면 한쪽의 추가가 빠지고, 빠진 보드의 코멘트는 그 이름에 전달되지 않기 때문이다.
// 읽기는 lock 없이 한다. 쓰기가 임시 파일을 rename 하므로 쓰다 만 파일을 읽지 않는다. 보드가 없어진 루트는 읽을 때 빼고 다음 쓰기에서 지운다.
// 받는 이름을 객체 키로 두면 __proto__ 같은 이름이 Object.prototype 을 가리키므로 안에서는 Map 으로 다룬다(lib/delivery.mjs 와 같다).
// 다른 보드의 읽을 명령에는 루트 대신 boardKey 를 적고, uk inbox --board-key 가 이 목록에서 그 루트를 찾는다(boardOfKey).

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { claudeConfigDir } from './agents.mjs'
import { ProjectError } from './errors.mjs'
import { t } from './i18n.mjs'
import { withLock } from './lock.mjs'
import { readJson } from './project.mjs'
import { hasBoard } from './root.mjs'

const registryDir = () => join(claudeConfigDir(), 'uhd-kanban')

export const recipientsFile = () => join(registryDir(), 'recipients.json')

const isRoots = (value) => Array.isArray(value) && value.every((root) => typeof root == 'string')

// 형식이 맞지 않으면 그 파일을 고치거나 지우라고 알린다. JSON 이 아니면 readJson 이 알린다.
const readRegistry = () => {
  const path = recipientsFile()
  if (!existsSync(path)) return new Map()
  const value = readJson(path)
  if (value == null || typeof value != 'object' || Array.isArray(value) || !Object.values(value).every(isRoots)) throw new ProjectError(t('recipients.badFile', { path }))
  return new Map(Object.entries(value))
}

const writeRegistry = (registry) => {
  const path = recipientsFile()
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, `${JSON.stringify(Object.fromEntries(registry), null, 2)}\n`)
  renameSync(temporary, path)
}

// 그 이름 앞으로 코멘트를 쓴 보드 중 지금 보드가 있는 것의 루트.
export const recipientBoards = (name) => (readRegistry().get(name) ?? []).filter(hasBoard)

// 세션에 넣는 알림에 보드 루트 대신 적는 값. 보드 루트는 디렉터리 이름이라 공백을 포함한 아무 글자나 들 수 있다. uk inbox --pull 이 그 루트를 읽을 명령에 그대로 적으면
// 검사하지 않은 글이 사용자 자리의 입력에 들어간다(docs/comment-delivery.md 4절 불변식 2. 0.40.0 의 --board <루트> 가 그랬다).
// 그래서 그 루트의 SHA-256 앞 12자리(16진수 48비트)를 적는다. 이 목록의 루트는 uk comment 를 실행한 보드뿐이라 그 수가 적다.
const BOARD_KEY_LENGTH = 12
const BOARD_KEY = new RegExp(`^[0-9a-f]{${BOARD_KEY_LENGTH}}$`)

export const boardKey = (root) => createHash('sha256').update(root).digest('hex').slice(0, BOARD_KEY_LENGTH)

export const isBoardKey = (value) => BOARD_KEY.test(value)

// 이 목록의 루트 중 boardKey 가 key 이고 지금 보드가 있는 것. 받는 이름과 상관없이 찾는다.
// 읽을 명령의 받는 이름은 보드마다 역할 이름 main 으로 바뀔 수 있어(lib/main.mjs 의 roleName) 목록에 적힌 이름과 다를 수 있기 때문이다. 없으면 null.
export const boardOfKey = (key) => [...new Set([...readRegistry().values()].flat())].find((root) => boardKey(root) == key && hasBoard(root)) ?? null

// names 마다 root 를 더한다. 모두 이미 있으면 lock 을 잡지 않고 쓰지 않는다.
export const addRecipientBoard = async (names, root) => {
  const missing = (registry) => names.filter((name) => !(registry.get(name) ?? []).includes(root))
  if (missing(readRegistry()).length == 0) return
  mkdirSync(registryDir(), { recursive: true })
  await withLock(registryDir(), () => {
    const registry = readRegistry()
    missing(registry).forEach((name) => registry.set(name, [...(registry.get(name) ?? []), root]))
    const kept = [...registry].map(([name, roots]) => [name, roots.filter(hasBoard)]).filter(([, roots]) => roots.length > 0)
    writeRegistry(new Map(kept))
  })
}

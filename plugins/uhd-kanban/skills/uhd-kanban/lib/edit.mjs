// 보드를 바꾸는 명령의 공통 절차: 프로젝트를 읽고, lock 을 잡고, lock 안에서 보드를 다시 읽는다.
// 보드에 규칙 위반이 있으면 바꾸지 않는다. 위반 위에서 순서 번호를 다시 매기면 위반이 다른 카드로 퍼진다.
// 예외는 editCard 하나다. 위반이 모두 한 카드의 값 규칙 · 관계 규칙 위반이면, 그 카드의 frontmatter 를 고쳐 위반을 줄이는 쓰기(uk set)는 받는다(docs/card-values.md 5.5).
// 읽기만 하는 명령(check · board · flow · show · inbox)은 lock 을 잡지 않는다(viewBoard). 남이 쓰는 중에 읽으면 renumber 의 임시 이름과 반쯤 쓴 파일을 보므로,
// 읽는 동안 lock 을 쥔 프로세스가 있었는지 확인하고 있었으면 다시 읽는다.
// 0.49.0 까지는 읽는 명령도 lock 을 잡았다. 세션마다 주기적으로 도는 명령(board · flow · inbox --pull · --turn)이 카드 773장 보드에서 한 번에 1.5 ~ 2.4초씩 쥐어,
// 카드 세션의 uk inbox --turn 이 30초 안에 lock 을 잡지 못하고 그 카드가 실패로 끝났다(2026-12-25 doghoodie k1196).

import { setTimeout as sleep } from 'node:timers/promises'
import { cardProblems, readArchive, readBoard } from './board.mjs'
import { cardById } from './cards.mjs'
import { t } from './i18n.mjs'
import { freeStamp, withLock } from './lock.mjs'
import { ProjectError } from './errors.mjs'
import { loadProject } from './project.mjs'

// lock 안에서 보드를 읽고 work(board)를 같은 lock 안에서 실행한다. 보드 파일은 바꾸지 않고 .uhd-kanban/ 의 기록만 쓰는 일(lib/delivery.mjs 의 전달 기록)이 쓴다.
// 보드에 위반이 있어도 실행한다. 규칙에 걸린 값은 readBoard 가 이미 뺐다.
// 아카이브한 카드의 글은 lock 을 잡기 전에 읽어 두고(readArchive) 그 사이 바뀌지 않았으면 그대로 쓴다. lock 을 쥔 동안에는 활성 카드만 읽는다.
// fresh: work 가 고칠 카드의 id. 아카이브한 카드여도 lock 안에서 다시 읽는다. isActiveOnly: 아카이브를 읽지 않는다(활성 카드의 코멘트만 보는 전달).
export const withBoard = async (project, work, { fresh = [], isActiveOnly = false } = {}) => {
  const known = isActiveOnly ? new Map() : await readArchive(project)
  return withLock(project.settingsPath, async () => work(await readBoard(project, { known, fresh, isActiveOnly })))
}

// 남이 lock 을 쥐고 있을 때 놓기를 기다리는 시간과 확인하는 간격, 읽는 동안 lock 을 쥔 프로세스가 있었을 때 다시 읽는 횟수. 넘으면 lock 을 잡고 읽는다.
// 쥔 프로세스가 죽어 남은 lock 은 withLock 이 치우므로 그때도 이 차례로 끝난다.
const VIEW_WAIT_MS = 3000
const VIEW_POLL_MS = 100
const VIEW_READS = 4

// lock 을 잡지 않고 read() 를 실행하고 그 반환값을 돌려준다. read 는 여러 번 실행될 수 있으므로 파일을 바꾸지 않는다.
// 읽기 전과 뒤의 freeStamp 가 같으면 그 사이에 보드를 바꾼 uk 명령이 없었다. 다르면 결과와 오류를 모두 버리고 다시 읽는다.
// 값이 같은데 난 ProjectError(없는 카드 등)는 그대로 던진다. 그 밖의 오류(명령을 거치지 않고 파일을 지운 때의 ENOENT)는 다시 읽는다.
export const readSteady = async (project, read) => {
  const deadline = Date.now() + VIEW_WAIT_MS
  let reads = 0
  while (reads < VIEW_READS) {
    const before = freeStamp(project.settingsPath)
    if (before == null) {
      if (Date.now() > deadline) break
      await sleep(VIEW_POLL_MS)
      continue
    }
    reads += 1
    const [found] = await Promise.allSettled([(async () => read())()])
    if (freeStamp(project.settingsPath) != before) continue
    if (found.status == 'fulfilled') return found.value
    if (found.reason instanceof ProjectError) throw found.reason
  }
  return withLock(project.settingsPath, read)
}

// lock 을 잡지 않고 보드를 읽고 work(board)의 반환값을 돌려준다. work 도 readSteady 의 read 안에서 실행한다. isActiveOnly 는 withBoard 와 같다.
export const viewBoard = async (project, work = (board) => board, { isActiveOnly = false } = {}) => {
  const known = isActiveOnly ? new Map() : await readArchive(project)
  return readSteady(project, async () => work(await readBoard(project, { known, isActiveOnly })))
}

// 규칙 위반이 없는 보드. 위반이 있으면 ProjectError 로 끝난다.
const checked = (board) => {
  if (board.problems.length > 0) throw new ProjectError(t('edit.boardInvalid', { problems: board.problems }))
  return board
}

// 위반 없는 보드. lock 밖에서 오래 걸리는 일(uk run 의 route 후보 고르기, lib/routes.mjs)을 하기 전에 카드를 볼 때 쓴다.
// 그 일이 끝난 뒤 보드를 바꾸는 것은 editBoard 가 lock 안에서 다시 읽고 한다.
export const viewCheckedBoard = (project) => viewBoard(project, checked)

// fresh 는 withBoard 와 같다. 아카이브한 카드일 수 있는 카드를 고치는 명령(uk comment · uk merge)이 준다.
export const editBoard = async (work, { fresh = [] } = {}) => {
  const project = loadProject()
  return withBoard(project, (board) => work({ project, board: checked(board) }), { fresh })
}

// 보드의 위반이 모두 카드 id 의 위반(lib/board.mjs 의 cardProblems)인가. 그 카드를 읽지 못했으면(frontmatter 가 깨졌다) 아니다.
const onlyCardProblems = (project, board, id) => {
  const card = cardById(board, id)
  if (card == null) return false
  const own = cardProblems(project, card)
  return board.problems.length == own.length && board.problems.every((problem) => own.includes(problem))
}

// editBoard 와 같되, 보드의 위반이 모두 카드 id 의 위반이면 위반이 있어도 work 를 실행한다. 카드 하나의 frontmatter 를 고치는 uk set 이 쓴다.
// frontmatter 는 명령으로만 바꾸므로 editBoard 처럼 막으면 태그 위반(지원을 뺀 service: 태그 등)을 풀 방법이 없다. 다른 카드의 위반이나 보드 단위 위반이 있으면 editBoard 처럼 거절한다.
// work 는 파일을 쓰기 전에 assertRepair 로 쓴 뒤의 카드를 본다.
export const editCard = async (id, work) => {
  const project = loadProject()
  return withBoard(project, (board) => {
    if (board.problems.length > 0 && !onlyCardProblems(project, board, id)) throw new ProjectError(t('edit.boardInvalid', { problems: board.problems }))
    return work({ project, board })
  }, { fresh: [id] })
}

// editCard 의 work 가 파일을 쓰기 전에 부른다. card 는 쓰기 전의 카드, after 는 쓴 뒤의 카드({ ...card, path, relPath, slug, raw })다.
// 쓴 뒤의 위반에 쓰기 전에 없던 줄이 있거나, 쓰기 전에 위반이 있었는데 그 수가 줄지 않으면 ProjectError 로 끝난다. 위반이 없던 카드는 쓴 뒤에도 위반이 없어야 한다.
// 위반 줄 앞의 카드 경로는 제목을 바꾸면 달라지므로 떼고 비교한다.
export const assertRepair = (project, card, after) => {
  const messages = (target) => cardProblems(project, target).map((problem) => problem.slice(`${target.relPath}: `.length))
  const before = messages(card)
  const written = messages(after)
  const added = written.filter((problem) => !before.includes(problem))
  if (added.length > 0 || (before.length > 0 && written.length >= before.length)) throw new ProjectError(t('edit.notRepaired', { id: card.id, before, after: written }))
}

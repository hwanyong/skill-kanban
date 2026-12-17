// 보드를 바꾸는 명령의 공통 절차: 프로젝트를 읽고, lock 을 잡고, lock 안에서 보드를 다시 읽는다.
// 보드에 규칙 위반이 있으면 바꾸지 않는다. 위반 위에서 순서 번호를 다시 매기면 위반이 다른 카드로 퍼진다.
// 예외는 editCard 하나다. 위반이 모두 한 카드의 값 규칙 · 관계 규칙 위반이면, 그 카드의 frontmatter 를 고쳐 위반을 줄이는 쓰기(uk set)는 받는다(docs/card-values.md 5.5).
// 읽기만 하는 명령(check · board · inbox)도 viewBoard 로 lock 안에서 읽는다. 남이 쓰는 중에 읽으면 renumber 의 임시 이름과 반쯤 쓴 파일을 본다.

import { cardProblems, readBoard } from './board.mjs'
import { cardById } from './cards.mjs'
import { t } from './i18n.mjs'
import { withLock } from './lock.mjs'
import { ProjectError } from './errors.mjs'
import { loadProject } from './project.mjs'

// lock 안에서 보드를 읽고 work(board)를 같은 lock 안에서 실행한다. 보드 파일은 바꾸지 않고 .uhd-kanban/ 의 기록만 쓰는 일(lib/delivery.mjs 의 전달 기록)이 쓴다.
// 보드에 위반이 있어도 실행한다. 규칙에 걸린 값은 readBoard 가 이미 뺐다.
export const withBoard = (project, work) => withLock(project.settingsPath, async () => work(readBoard(project)))

// editBoard 는 viewBoard 를 부르지 않는다. work 까지 같은 lock 안에서 실행해야 한다.
export const viewBoard = (project) => withBoard(project, (board) => board)

// 규칙 위반이 없는 보드. 위반이 있으면 ProjectError 로 끝난다. withLock 안에서 부른다.
const checkedBoard = (project) => {
  const board = readBoard(project)
  if (board.problems.length > 0) throw new ProjectError(t('edit.boardInvalid', { problems: board.problems }))
  return board
}

// lock 안에서 읽은 위반 없는 보드. lock 밖에서 오래 걸리는 일(uk run 의 route 후보 고르기, lib/routes.mjs)을 하기 전에 카드를 볼 때 쓴다.
// 그 일이 끝난 뒤 보드를 바꾸는 것은 editBoard 가 lock 안에서 다시 읽고 한다.
export const viewCheckedBoard = (project) => withLock(project.settingsPath, async () => checkedBoard(project))

export const editBoard = async (work) => {
  const project = loadProject()
  return withLock(project.settingsPath, async () => work({ project, board: checkedBoard(project) }))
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
  return withLock(project.settingsPath, async () => {
    const board = readBoard(project)
    if (board.problems.length > 0 && !onlyCardProblems(project, board, id)) throw new ProjectError(t('edit.boardInvalid', { problems: board.problems }))
    return work({ project, board })
  })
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

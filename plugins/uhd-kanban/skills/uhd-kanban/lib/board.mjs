// `kanban/` 의 카드를 모두 읽는다. 열(상태)은 디렉터리 이름이, 순서는 파일 이름이 갖는다.
// 읽으면서 규칙 위반을 모아 problems 로 돌려준다. 고치는 일은 하지 않는다.
// 값 규칙(lib/card-fields.mjs)에 걸린 값은 card.data 에서 빼고 위반으로 적는다. 그래서 위반이 있는 보드를 읽는 명령(board · flow · inbox)도
// card.data 에서는 규칙을 통과한 값만 본다(docs/card-values.md 불변식 2). 카드 자체는 빼지 않는다. frontmatter 를 파싱하지 못한 카드만 뺀다.
// card.comments 는 값 규칙을 통과한 코멘트이고 card.main 은 `## Comments` 앞의 본문이다(lib/comments.mjs 의 checkComments). 읽는 쪽은 본문을 다시 파싱하지 않는다.
// card.raw 는 파일의 frontmatter 그대로다. 카드를 다시 쓰는 함수(lib/cards.mjs 의 updateCard · moveCard)가 그 위에 바꾼 키를 더한다(불변식 5).

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { checkFields } from './card-fields.mjs'
import { FrontmatterError, parse } from './frontmatter.mjs'
import { ARCHIVE_MONTH, parseName, titleSlug } from './filename.mjs'
import { parseHistory } from './history.mjs'
import { checkComments } from './comments.mjs'
import { t } from './i18n.mjs'
import { choiceRecordProblems, tagProblems } from './profiles.mjs'
import { sessionRecordProblems } from './services.mjs'
import { BOARD_DIR } from './root.mjs'

const listDir = (path) => (existsSync(path) ? readdirSync(path, { withFileTypes: true }) : [])

// status_history 의 status · 차례와 마지막 항목. 마지막 항목이 지금 열과 다르면 moveCard 를 거치지 않고 파일을 옮긴 것이다.
// 항목의 형식은 값 규칙이 본다. 형식이 틀린 항목이 있으면 status_history 가 card.data 에 없으므로 여기서는 항목이 없다.
// 아카이브한 카드(column 이 null)는 archive.columns 의 열에서 옮겨졌으므로 마지막 항목이 그 열 중 하나다.
const historyProblems = (project, data, column) => {
  const { entries } = parseHistory(data)
  const statuses = project.config.columns.map((item) => item.status)
  const last = entries.at(-1)
  return [
    ...entries.filter((entry) => !statuses.includes(entry.status)).map((entry) => t('card.historyStatus', { status: entry.status })),
    ...entries.filter((entry, index) => index > 0 && Date.parse(entry.at) < Date.parse(entries[index - 1].at)).map((entry) => t('card.historyOrder', { at: entry.at })),
    ...(last == null || (column ? last.status == column.status : project.config.archive.columns.includes(last.status)) ? [] : [t('card.historyLast', { last: last.status, status: column?.status ?? project.config.archive.dir })]),
  ]
}

// 관계 규칙: 필드 사이의 규칙과 config.json · 프로필 표 · 파일 이름과 맞춰 보는 규칙. card.data(값 규칙을 통과한 값)만 본다.
// commentFound 는 checkComments 의 위반이다. uk check 의 줄 순서를 지키려고 여기서 넣는다.
const checkData = (project, card, column, commentFound, problems) => {
  const { data } = card
  const add = (message) => problems.push(`${card.relPath}: ${message}`)
  if (data.title != null && titleSlug(data.title) != card.slug) add(t('card.slugMismatch', { expected: titleSlug(data.title) }))
  if (column && !column.types.includes(data.type)) add(t('card.typeNotAllowed', { type: data.type, status: column.status, types: column.types }))
  historyProblems(project, data, column).forEach(add)
  sessionRecordProblems(data).forEach(add)
  commentFound.forEach(add)
  tagProblems(data, card.main, project).forEach(add)
  // session_model · session_effort(route 카드의 고른 후보)는 route 태그가 있는지로 판정한다(lib/profiles.mjs 의 choiceRecordProblems).
  choiceRecordProblems(data).forEach(add)
}

// 카드 하나의 값 규칙 · 관계 규칙 위반. card 에는 raw · body · relPath 가 있어야 한다. 반환: { data, main, comments, problems }. problems 의 줄은 relPath 로 시작한다.
// readBoard 와 uk set 의 고치기 검사(lib/edit.mjs 의 assertRepair)가 같은 판정을 쓴다.
const judgeCard = (project, card, column) => {
  const { data, problems: found } = checkFields(card.raw, card.id)
  const { main, comments, problems: commentFound } = checkComments(card.body, project.config.comments.kinds)
  const problems = found.map((message) => `${card.relPath}: ${message}`)
  checkData(project, { ...card, data, main }, column, commentFound, problems)
  return { data, main, comments, problems }
}

// card 의 열은 status 로 찾는다. 아카이브한 카드(status null)는 열이 없다.
export const cardProblems = (project, card) => judgeCard(project, card, project.config.columns.find((column) => column.status == card.status) ?? null).problems

const readCard = (project, path, relPath, name, column, problems) => {
  const parsedName = parseName(name)
  if (!parsedName) {
    problems.push(`${relPath}: ${t('card.badName')}`)
    return null
  }
  try {
    const { data: raw, body } = parse(readFileSync(path, 'utf8'))
    const read = { ...parsedName, path, relPath, status: column?.status ?? null, raw, body }
    const { data, main, comments, problems: found } = judgeCard(project, read, column)
    problems.push(...found)
    return { ...read, data, main, comments }
  } catch (error) {
    if (!(error instanceof FrontmatterError)) throw error
    problems.push(`${relPath}: ${error.message}`)
    return null
  }
}

// 열 디렉터리에 있는 카드 파일(`.md`)의 디렉터리 항목.
const cardFiles = (boardPath, column) => listDir(join(boardPath, column.dir)).filter((entry) => entry.isFile() && entry.name.endsWith('.md'))

// archive.dir/<YYYY-MM>/ 에 있는 카드 파일(`.md`)의 디렉터리 항목과 그 월 디렉터리 이름.
const archivedFiles = (boardPath, config) => listDir(join(boardPath, config.archive.dir))
  .filter((entry) => entry.isDirectory() && ARCHIVE_MONTH.test(entry.name))
  .flatMap((month) => listDir(join(boardPath, config.archive.dir, month.name))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => ({ month: month.name, entry })))

// 열 디렉터리와 archive.dir/<YYYY-MM>/ 의 카드 파일. readBoard 가 읽는 자리와 같다.
// 반환: 절대 경로. 열 먼저, 그다음 아카이브 차례이고, 파일 이름은 NFC 로 바꾸지 않는다.
export const cardPaths = (boardPath, config) => [
  ...config.columns.flatMap((column) => cardFiles(boardPath, column).map((entry) => join(boardPath, column.dir, entry.name))),
  ...archivedFiles(boardPath, config).map(({ month, entry }) => join(boardPath, config.archive.dir, month, entry.name)),
]

// 반환: { cards, archived, problems }. cards 는 열 순서 · 순서 번호 순, archived 는 날짜 순이다.
export const readBoard = (project) => {
  const { boardPath, config } = project
  const problems = []
  const known = new Set([...config.columns.map((column) => column.dir), config.archive.dir])
  listDir(boardPath)
    .filter((entry) => !known.has(entry.name) && !entry.name.startsWith('.'))
    .forEach((entry) => problems.push(`${BOARD_DIR}/${entry.name}: ${t(entry.isDirectory() ? 'board.unknownDir' : 'board.unknownFile')}`))
  const cards = config.columns.flatMap((column) => {
    const inColumn = cardFiles(boardPath, column)
      .map((entry) => readCard(project, join(boardPath, column.dir, entry.name), `${BOARD_DIR}/${column.dir}/${entry.name.normalize('NFC')}`, entry.name, column, problems))
      .filter((card) => card != null)
    inColumn.filter((card) => card.kind != 'active').forEach((card) => problems.push(`${card.relPath}: ${t('board.needsOrder')}`))
    inColumn.filter((card) => card.width != config.order.width).forEach((card) => problems.push(`${card.relPath}: ${t('board.orderWidth', { width: config.order.width })}`))
    const sorted = inColumn.sort((a, b) => a.order - b.order)
    sorted.filter((card, index) => index > 0 && card.order == sorted[index - 1].order).forEach((card) => problems.push(`${card.relPath}: ${t('board.orderTwice', { order: card.order })}`))
    return sorted
  })
  const archived = archivedFiles(boardPath, config)
    .map(({ month, entry }) => readCard(project, join(boardPath, config.archive.dir, month, entry.name), `${BOARD_DIR}/${config.archive.dir}/${month}/${entry.name.normalize('NFC')}`, entry.name, null, problems))
    .filter((card) => card != null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
  archived.filter((card) => card.kind != 'archived').forEach((card) => problems.push(`${card.relPath}: ${t('board.needsDate')}`))
  const seen = new Map()
  const everyCard = [...cards, ...archived]
  everyCard.forEach((card) => {
    if (seen.has(card.id)) problems.push(t('board.duplicateId', { id: card.id, first: seen.get(card.id), second: card.relPath }))
    seen.set(card.id, card.relPath)
  })
  return { cards, archived, problems }
}

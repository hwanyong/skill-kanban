// `kanban/` 의 카드를 모두 읽는다. 열(상태)은 디렉터리 이름이, 순서는 파일 이름이 갖는다.
// 읽으면서 규칙 위반을 모아 problems 로 돌려준다. 고치는 일은 하지 않는다.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { hasControl } from './control.mjs'
import { FrontmatterError, parse } from './frontmatter.mjs'
import { ARCHIVE_MONTH, parseName, titleSlug } from './filename.mjs'
import { parseHistory } from './history.mjs'
import { commentProblems, parseComments } from './comments.mjs'
import { t } from './i18n.mjs'
import { choiceRecordProblems, tagProblems } from './profiles.mjs'
import { isSessionId } from './outbox.mjs'
import { sessionRecordProblems } from './services.mjs'
import { BOARD_DIR } from './root.mjs'

export const PRIORITIES = ['critical', 'high', 'medium', 'low']

// tags 는 문자열 목록이다. 형식 검사와 태그 규칙 검사(tagProblems)가 같은 판정을 쓴다.
const isTagList = (tags) => Array.isArray(tags) && tags.every((tag) => typeof tag == 'string')

const listDir = (path) => (existsSync(path) ? readdirSync(path, { withFileTypes: true }) : [])

// status_history 의 형식 · 차례와 마지막 항목. 마지막 항목이 지금 열과 다르면 moveCard 를 거치지 않고 파일을 옮긴 것이다.
// 아카이브한 카드(column 이 null)는 archive.columns 의 열에서 옮겨졌으므로 마지막 항목이 그 열 중 하나다.
const historyProblems = (project, data, column) => {
  const { entries, problems } = parseHistory(data)
  const statuses = project.config.columns.map((item) => item.status)
  const last = entries.at(-1)
  return [
    ...problems.map(({ index, value }) => t('card.historyEntry', { index, value: JSON.stringify(value) })),
    ...entries.filter((entry) => !statuses.includes(entry.status)).map((entry) => t('card.historyStatus', { status: entry.status })),
    ...entries.filter((entry, index) => index > 0 && Date.parse(entry.at) < Date.parse(entries[index - 1].at)).map((entry) => t('card.historyOrder', { at: entry.at })),
    ...(last == null || (column ? last.status == column.status : project.config.archive.columns.includes(last.status)) ? [] : [t('card.historyLast', { last: last.status, status: column?.status ?? project.config.archive.dir })]),
  ]
}

const checkData = (project, data, card, column, problems) => {
  const at = card.relPath
  const add = (message) => problems.push(`${at}: ${message}`)
  if (data.id != card.id) add(t('card.idMismatch', { value: data.id, id: card.id }))
  if (typeof data.title != 'string' || data.title.trim() == '') add(t('card.noTitle'))
  if (typeof data.title == 'string' && hasControl(data.title)) add(t('card.titleControl'))
  if (typeof data.title == 'string' && titleSlug(data.title) != card.slug) add(t('card.slugMismatch', { expected: titleSlug(data.title) }))
  if (column && !column.types.includes(data.type)) add(t('card.typeNotAllowed', { type: data.type, status: column.status, types: column.types }))
  if (data.priority != null && !PRIORITIES.includes(data.priority)) add(t('card.priority', { priorities: PRIORITIES, value: data.priority }))
  if (data.tags != null && !isTagList(data.tags)) add(t('card.tags'))
  if (data.depends_on != null && (!Array.isArray(data.depends_on) || data.depends_on.some((id) => !Number.isInteger(id)))) add(t('card.dependsOn'))
  if (data.collection != null && (!Array.isArray(data.collection) || data.collection.some((id) => !Number.isInteger(id)))) add(t('card.collection'))
  historyProblems(project, data, column).forEach(add)
  // session 은 run · recover 가 실행기의 출력에서 적는 session id 다(lib/assign.mjs). 그 값으로 파일 경로를 만드는 곳이 있어 UUID 만 받는다(lib/sessions.mjs 의 executorCardSessions).
  if (data.session != null && !isSessionId(data.session)) add(t('card.session', { value: JSON.stringify(data.session) }))
  sessionRecordProblems(data).forEach(add)
  commentProblems(card.body, project.config.comments.kinds).forEach(add)
  // session_model · session_effort(route 카드의 고른 후보)는 route 태그가 있는지로 판정하므로 태그 검사와 같은 조건에서 본다.
  if (data.tags == null || isTagList(data.tags)) [...tagProblems(data, parseComments(card.body).main, project), ...choiceRecordProblems(data)].forEach(add)
}

const readCard = (project, path, relPath, name, column, problems) => {
  const parsedName = parseName(name)
  if (!parsedName) {
    problems.push(`${relPath}: ${t('card.badName')}`)
    return null
  }
  try {
    const { data, body } = parse(readFileSync(path, 'utf8'))
    const card = { ...parsedName, path, relPath, status: column?.status ?? null, data, body }
    checkData(project, data, card, column, problems)
    return card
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

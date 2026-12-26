// `kanban/` 의 카드를 모두 읽는다. 열(상태)은 디렉터리 이름이, 순서는 파일 이름이 갖는다.
// 읽으면서 규칙 위반을 모아 problems 로 돌려준다. 고치는 일은 하지 않는다.
// 값 규칙(lib/card-fields.mjs)에 걸린 값은 card.data 에서 빼고 위반으로 적는다. 그래서 위반이 있는 보드를 읽는 명령(board · flow · inbox)도
// card.data 에서는 규칙을 통과한 값만 본다(docs/card-values.md 불변식 2). 카드 자체는 빼지 않는다. frontmatter 를 파싱하지 못한 카드만 뺀다.
// card.comments 는 값 규칙을 통과한 코멘트이고 card.main 은 `## Comments` 앞의 본문이다(lib/comments.mjs 의 checkComments). 읽는 쪽은 본문을 다시 파싱하지 않는다.
// card.raw 는 파일의 frontmatter 그대로다. 카드를 다시 쓰는 함수(lib/cards.mjs 의 updateCard · moveCard)가 그 위에 바꾼 키를 더한다(불변식 5).

import { existsSync, readdirSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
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

// found 는 readTexts 가 낸 { text, isReused } 다.
const readCard = (project, path, relPath, name, column, found, problems) => {
  const parsedName = parseName(name)
  if (!parsedName) {
    problems.push(`${relPath}: ${t('card.badName')}`)
    return null
  }
  try {
    const { data: raw, body } = parse(found.text)
    const read = { ...parsedName, path, relPath, isReused: found.isReused, status: column?.status ?? null, raw, body }
    const { data, main, comments, problems: judged } = judgeCard(project, read, column)
    problems.push(...judged)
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

// 카드 id 의 파일 경로. 파일을 열지 않고 이름으로 찾는다. 없으면 null.
export const cardPath = ({ boardPath, config }, id) => cardPaths(boardPath, config).find((path) => parseName(basename(path))?.id == id) ?? null

// 카드 파일을 한꺼번에 읽는 수. 2026-12-26 SMB 위의 doghoodie 보드(카드 773장)에서 차례로 읽으면 2.3 ~ 3.3초, 4개씩 0.5 ~ 0.7초였고 8개 · 16개씩은 4개보다 빠르지 않았다.
const READERS = 4

const forEachFile = async (paths, work) => {
  const queue = paths.values()
  await Promise.all(Array.from({ length: READERS }, async () => {
    for (const path of queue) await work(path)
  }))
}

const statKey = (path) => {
  const { mtimeNs, size, ino } = statSync(path, { bigint: true })
  return `${mtimeNs}-${size}-${ino}`
}

// 아카이브한 카드의 글을 lock 을 잡기 전에 읽어 둔다. lock 안의 readBoard 가 그 사이 바뀌지 않은 파일을 다시 읽지 않게 하려는 것이다. 아카이브는 지우지 않아 계속 는다.
// stat 을 글보다 먼저 읽는다. 그 사이 바뀐 파일은 lock 안의 stat 과 달라 다시 읽는다. 그 사이 없어진 파일은 넘어간다.
export const readArchive = async ({ boardPath, config }) => {
  const known = new Map()
  await forEachFile(archivedFiles(boardPath, config).map(({ month, entry }) => join(boardPath, config.archive.dir, month, entry.name)), async (path) => {
    try {
      const key = statKey(path)
      known.set(path, { key, text: await readFile(path, 'utf8') })
    } catch (error) {
      if (error.code != 'ENOENT') throw error
    }
  })
  return known
}

// 반환: 경로 → { text, isReused }. known 의 글을 다시 쓸 수 있으면 isReused 가 true 다.
// SMB 위의 stat 은 다른 기계가 방금 고친 것을 2.4초까지 늦게 봤다(2026-12-26 두 Mac 실측). 그래서 isReused 인 글은 조금 전의 것일 수 있다. 의존 · 진행 계산에는 쓰고,
// 그 위에 덮어쓰지는 않는다: 고칠 카드(fresh)는 다시 읽고, 빠뜨리면 cards.mjs 의 updateCard 가 멈춘다.
const readTexts = async (paths, known, fresh) => {
  const texts = new Map()
  await forEachFile(paths, async (path) => {
    const before = fresh.includes(parseName(basename(path))?.id) ? null : known.get(path)
    const isReused = before != null && statKey(path) == before.key
    texts.set(path, { text: isReused ? before.text : await readFile(path, 'utf8'), isReused })
  })
  return texts
}

// known: readArchive 의 값. fresh: 그 값이 있어도 다시 읽을 카드 id(이 명령이 고칠 카드). isActiveOnly: 아카이브를 읽지 않고 archived 를 빈 목록으로 둔다.
// 반환: { cards, archived, problems }. cards 는 열 순서 · 순서 번호 순, archived 는 날짜 순이다.
export const readBoard = async (project, { known = new Map(), fresh = [], isActiveOnly = false } = {}) => {
  const { boardPath, config } = project
  const columns = config.columns.map((column) => ({ column, files: cardFiles(boardPath, column).map((entry) => ({ entry, path: join(boardPath, column.dir, entry.name) })) }))
  const archive = (isActiveOnly ? [] : archivedFiles(boardPath, config)).map(({ month, entry }) => ({ month, entry, path: join(boardPath, config.archive.dir, month, entry.name) }))
  const texts = await readTexts([...columns.flatMap(({ files }) => files), ...archive].map(({ path }) => path), known, fresh)
  const problems = []
  const knownDirs = new Set([...config.columns.map((column) => column.dir), config.archive.dir])
  listDir(boardPath)
    .filter((entry) => !knownDirs.has(entry.name) && !entry.name.startsWith('.'))
    .forEach((entry) => problems.push(`${BOARD_DIR}/${entry.name}: ${t(entry.isDirectory() ? 'board.unknownDir' : 'board.unknownFile')}`))
  const cards = columns.flatMap(({ column, files }) => {
    const inColumn = files
      .map(({ entry, path }) => readCard(project, path, `${BOARD_DIR}/${column.dir}/${entry.name.normalize('NFC')}`, entry.name, column, texts.get(path), problems))
      .filter((card) => card != null)
    inColumn.filter((card) => card.kind != 'active').forEach((card) => problems.push(`${card.relPath}: ${t('board.needsOrder')}`))
    inColumn.filter((card) => card.width != config.order.width).forEach((card) => problems.push(`${card.relPath}: ${t('board.orderWidth', { width: config.order.width })}`))
    const sorted = inColumn.sort((a, b) => a.order - b.order)
    sorted.filter((card, index) => index > 0 && card.order == sorted[index - 1].order).forEach((card) => problems.push(`${card.relPath}: ${t('board.orderTwice', { order: card.order })}`))
    return sorted
  })
  const archived = archive
    .map(({ month, entry, path }) => readCard(project, path, `${BOARD_DIR}/${config.archive.dir}/${month}/${entry.name.normalize('NFC')}`, entry.name, null, texts.get(path), problems))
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

// 카드 frontmatter 의 status_history: 카드가 열에 들어간 시각과 그 열의 status 를 차례대로 적은 목록이다.
// frontmatter.mjs 가 받는 값은 스칼라와 스칼라 목록뿐이라 항목 하나를 문자열 `<ISO 8601 UTC> <status>` 로 적는다.
// 적는 곳은 uk new(첫 항목)와 cards.mjs 의 moveCard(열이 바뀔 때) 두 곳이고, 두 곳이 쓰는 규칙은 cards.mjs 의 entryFields 에 있다. 이 키보다 먼저 만든 카드에는 키가 없다.

import { ID_PATTERN } from './ids.mjs'

export const HISTORY_KEY = 'status_history'

const ENTRY = new RegExp(`^(\\S+Z) (${ID_PATTERN})$`)

const historyEntry = (at, status) => `${at} ${status}`

// data 에 status 로 들어간 항목을 덧붙인 새 목록. 키가 없던 카드는 이 항목부터 시작한다.
// data 는 card.data 다. 목록이 아니거나 형식이 틀린 항목이 든 status_history 는 readBoard 가 뺐다(lib/card-fields.mjs).
export const appendStatus = (data, status, at) => [...(data[HISTORY_KEY] ?? []), historyEntry(at, status)]

// 마지막 항목 { at, status }. 항목이 없으면 null. 카드가 지금 열에 들어간 시각과, 아카이브한 카드가 옮겨진 열을 이것으로 안다.
export const lastEntry = (data) => parseHistory(data).entries.at(-1) ?? null

// 항목의 status 를 rename(status) 로 바꾼 새 목록. uk migrate 가 없앤 열의 status 를 합친 열의 status 로 바꿀 때 쓴다(project.mjs 의 LEGACY_STATUSES).
// 바꾼 결과 이웃한 두 항목의 status 가 같으면 앞 항목만 남긴다. moveCard 는 같은 열로 옮길 때 항목을 적지 않으므로(cards.mjs 의 entryFields)
// 합친 열에 들어간 시각은 앞 항목이다. 반환: 새 목록, 또는 바꿀 항목이 없거나 형식이 틀린 항목이 있으면 null(값 규칙 위반은 uk check 가 알린다).
export const renameStatuses = (data, rename) => {
  const { entries, problems } = parseHistory(data)
  if (problems.length > 0 || entries.every((entry) => rename(entry.status) == entry.status)) return null
  const renamed = entries.map((entry) => ({ ...entry, status: rename(entry.status) }))
  return renamed.filter((entry, index) => index == 0 || entry.status != renamed[index - 1].status).map((entry) => historyEntry(entry.at, entry.status))
}

// 반환: { entries: [{ at, status }], problems: [{ index, value }] }. 형식이 틀린 항목은 entries 에서 빼고 problems 에 넣는다.
export const parseHistory = (data) => {
  const list = data[HISTORY_KEY]
  if (list == null) return { entries: [], problems: [] }
  if (!Array.isArray(list)) return { entries: [], problems: [{ index: null, value: list }] }
  return list.reduce((result, value, index) => {
    const match = typeof value == 'string' ? ENTRY.exec(value) : null
    if (!match || Number.isNaN(Date.parse(match[1]))) return { ...result, problems: [...result.problems, { index, value }] }
    return { ...result, entries: [...result.entries, { at: match[1], status: match[2] }] }
  }, { entries: [], problems: [] })
}

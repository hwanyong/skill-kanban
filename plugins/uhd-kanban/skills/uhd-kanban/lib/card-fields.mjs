// 카드 frontmatter 필드마다 값 규칙 하나를 둔다(docs/card-values.md 5.1). 규칙은 그 필드의 값 하나만 보고 판정한다.
// readBoard 는 규칙에 걸린 값을 card.data 에서 빼고 위반으로 적는다. 그래서 card.data 를 읽는 쪽은 값을 다시 검사하지 않는다.
// writeCard 는 규칙에 걸린 값을 쓰지 않는다. uk 가 쓴 카드가 다음 readBoard 에서 위반이 되면 그 보드의 쓰는 명령이 모두 거절되기 때문이다.
// 필드 사이의 규칙과 config.json · 프로필 표와 맞춰 보는 규칙(관계 규칙)은 lib/board.mjs 의 checkData 가 card.data 위에서 본다.
// 메시지의 값은 JSON.stringify 로 적는다. 값에 든 제어 문자가 uk check 의 출력에서 터미널 명령이 되지 않게 하려는 것이다.

import { isSessionId } from './agents.mjs'
import { hasControl } from './control.mjs'
import { HISTORY_KEY, parseHistory } from './history.mjs'
import { t } from './i18n.mjs'
import { timeOf } from './time.mjs'

export const PRIORITIES = ['critical', 'high', 'medium', 'low']

const isText = (value) => typeof value == 'string' && !hasControl(value)
const isTextList = (value) => Array.isArray(value) && value.every(isText)
const isIdList = (value) => Array.isArray(value) && value.every(Number.isInteger)
// 시각 문자열. 코멘트 머리 줄의 at 도 같은 규칙을 쓴다(lib/comments.mjs).
export const isTime = (value) => isText(value) && timeOf(value) != null
const shown = (value) => JSON.stringify(value) ?? String(value)

const textRule = (key) => (value) => (isText(value) ? [] : [t('card.fieldText', { key, value: shown(value) })])
const timeRule = (key) => (value) => (isTime(value) ? [] : [t('card.time', { key, value: shown(value) })])

// 필드 이름 → (값, 파일 이름의 id) → 위반 메시지 목록. 값이 없는(null · undefined) 필드는 REQUIRED 에 있을 때만 판정한다.
const RULES = {
  id: (value, id) => (Number.isInteger(value) && value == id ? [] : [t('card.idMismatch', { value: shown(value), id })]),
  title: (value) => (typeof value != 'string' || value.trim() == '' ? [t('card.noTitle')] : hasControl(value) ? [t('card.titleControl')] : []),
  type: textRule('type'),
  priority: (value) => (PRIORITIES.includes(value) ? [] : [t('card.priority', { priorities: PRIORITIES, value: shown(value) })]),
  tags: (value) => (isTextList(value) ? [] : [t('card.tags')]),
  depends_on: (value) => (isIdList(value) ? [] : [t('card.dependsOn')]),
  collection: (value) => (isIdList(value) ? [] : [t('card.collection')]),
  status_history: (value) => parseHistory({ [HISTORY_KEY]: value }).problems.map((problem) => t('card.historyEntry', { index: problem.index, value: shown(problem.value) })),
  session: (value) => (isSessionId(value) ? [] : [t('card.session', { value: shown(value) })]),
  session_executor: textRule('session_executor'),
  session_service: textRule('session_service'),
  session_host: textRule('session_host'),
  session_model: textRule('session_model'),
  session_effort: textRule('session_effort'),
  created_at: timeRule('created_at'),
  updated_at: timeRule('updated_at'),
  completed_at: timeRule('completed_at'),
  session_started_at: timeRule('session_started_at'),
  commits: (value) => (isTextList(value) ? [] : [t('card.commits')]),
}

const REQUIRED = ['id', 'title']

// 반환: 그 필드 하나의 위반 메시지 목록. new · set 이 lock 을 잡기 전에 인자를 볼 때 쓴다.
export const fieldProblems = (key, value, id) => RULES[key](value, id)

// 반환: { data, problems }. data 는 raw 에서 값 규칙에 걸린 필드를 뺀 frontmatter 이고, problems 는 그 위반 메시지다.
// 표에 없는 필드는 판정하지 않고 그대로 둔다.
export const checkFields = (raw, id) => {
  const found = Object.entries(RULES)
    .filter(([key]) => raw[key] != null || REQUIRED.includes(key))
    .map(([key, rule]) => ({ key, problems: rule(raw[key], id) }))
    .filter((item) => item.problems.length > 0)
  const rejected = new Set(found.map((item) => item.key))
  return { data: Object.fromEntries(Object.entries(raw).filter(([key]) => !rejected.has(key))), problems: found.flatMap((item) => item.problems) }
}

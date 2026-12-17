// 카드 본문 끝의 `## Comments` 절을 읽고 쓴다. 코멘트 하나는 머리 줄 · 빈 줄 · 본문이다.
//   ### c<번호> [<kind>] from=<세션 이름> to=<세션 이름>[,<세션 이름>…][ re=c<번호>] at=<ISO 8601 UTC>
// re 는 이 코멘트가 답하는 같은 카드의 앞 코멘트 번호다(docs/comment-delivery.md 8절 2).
// 번호는 카드마다 1 부터 빈 번호 없이 늘어난다. to 의 `user` 는 사용자다.

import { isTime } from './card-fields.mjs'
import { hasControl, hasOutputControl } from './control.mjs'
import { kindText, t } from './i18n.mjs'
import { bareKeywordLines } from './ultracode.mjs'

export const SECTION = '## Comments'
export const USER = 'user'

const HEADER = /^### c(\d+) \[([^\]\n]+)\] from=(\S+) to=(\S+)(?: re=c(\d+))? at=(\S+)$/
const HEADER_LIKE = /^### c\d/
const NAME = /^[^\s,=\[\]]+$/

// 세션 이름: 비지 않았고 공백 · `,` · `=` · `[` · `]` · 제어 문자가 없다.
export const isName = (name) => NAME.test(name) && !hasControl(name)

const trimBlank = (lines) => {
  const start = lines.findIndex((line) => line.trim() != '')
  if (start == -1) return []
  const end = lines.findLastIndex((line) => line.trim() != '')
  return lines.slice(start, end + 1)
}

// 코멘트 하나의 머리 줄 값 위반(docs/card-values.md 5.2). at 은 그 머리 줄의 위치 표시다.
const headerProblems = (comment, at) => [
  ...(isTime(comment.at) ? [] : [t('comments.badTime', { at, time: JSON.stringify(comment.at) })]),
  ...(comment.to.every(isName) ? [] : [t('comments.badTo', { at })]),
  ...(isName(comment.from) ? [] : [t('comments.badFrom', { at })]),
  ...(comment.re == null || (comment.re >= 1 && comment.re < comment.n) ? [] : [t('comments.badRe', { at, re: comment.re })]),
]

// 반환: { main, comments, problems }. main 은 `## Comments` 앞의 본문이다.
// comments 는 모든 코멘트 { n, kind, from, to, re, at, text, problems } 이고, 그 problems 는 그 코멘트의 머리 줄 · 본문 값 위반이다.
// 반환의 problems 는 절 형식 위반 뒤에 코멘트마다의 값 위반을 붙인 것이다.
// 코멘트를 덧붙이는 appendComment 는 위반이 있는 코멘트도 그대로 다시 써야 하므로 여기서는 빼지 않는다. 읽는 쪽은 checkComments 가 거른 코멘트를 쓴다.
export const parseComments = (body) => {
  const lines = body.split('\n')
  const index = lines.indexOf(SECTION)
  if (index == -1) return { main: body, comments: [], problems: [] }
  const main = lines.slice(0, index).join('\n')
  const problems = []
  const comments = []
  let current = null
  lines.slice(index + 1).forEach((line, offset) => {
    const at = t('comments.bodyLine', { line: index + offset + 2 })
    if (line == SECTION) problems.push(t('comments.sectionTwice', { at, section: SECTION }))
    const match = HEADER.exec(line)
    if (match) {
      const [, n, kind, from, to, re, time] = match
      current = { n: Number(n), kind, from, to: to.split(','), re: re == null ? null : Number(re), at: time, header: at, lines: [] }
      comments.push(current)
      if (current.n != comments.length) problems.push(t('comments.number', { at, expected: comments.length, actual: current.n }))
      return
    }
    if (HEADER_LIKE.test(line)) problems.push(t('comments.headerLike', { at }))
    if (current) current.lines.push(line)
    else if (line.trim() != '') problems.push(t('comments.textBeforeFirst', { at, section: SECTION }))
  })
  const parsed = comments.map(({ lines: textLines, header, ...rest }) => {
    const text = trimBlank(textLines).join('\n')
    return { ...rest, text, problems: [...headerProblems(rest, header), ...(hasOutputControl(text) ? [t('comments.textControl', { at: header })] : [])] }
  })
  return { main, comments: parsed, problems: [...problems, ...parsed.flatMap((comment) => comment.problems)] }
}

// readBoard 와 new 가 쓰는 판정. 반환: { main, comments, problems }.
// comments 는 값 위반이 없고 kind 가 kinds(config.json 의 comments.kinds)에 있는 코멘트 { n, kind, from, to, re, at, text } 다. 읽는 쪽은 이것만 본다(docs/card-values.md 불변식 2).
// problems 는 절 형식 위반 · 값 위반 · kinds 에 없는 kind 를 이 차례로 모은 것이다.
export const checkComments = (body, kinds) => {
  const { main, comments, problems } = parseComments(body)
  const isKnown = (comment) => kinds.includes(comment.kind)
  return {
    main,
    comments: comments.filter((comment) => comment.problems.length == 0 && isKnown(comment)).map(({ n, kind, from, to, re, at, text }) => ({ n, kind, from, to, re, at, text })),
    problems: [
      ...problems,
      ...comments.filter((comment) => !isKnown(comment)).map((comment) => t('card.unknownKind', { n: comment.n, kind: comment.kind, kinds: kinds.map((kind) => kindText(kind)) })),
    ],
  }
}

// 코멘트 본문으로 쓸 수 없는 것을 모은다. 비었는지 · 머리 줄로 읽힐 줄 · 감싸지 않은 ultracode.
export const textProblems = (text) => {
  const problems = []
  const lines = text.split('\n')
  if (text.trim() == '') problems.push(t('comments.emptyText'))
  lines.forEach((line, index) => {
    if (HEADER_LIKE.test(line)) problems.push(t('comments.textHeaderLike', { line: index + 1 }))
    if (line == SECTION) problems.push(t('comments.textSection', { line: index + 1, section: SECTION }))
  })
  bareKeywordLines(text).forEach((line) => problems.push(t('comments.bareKeyword', { line })))
  return problems
}

const formatHeader = ({ n, kind, from, to, re, at }) => `### c${n} [${kind}] from=${from} to=${to.join(',')}${re == null ? '' : ` re=c${re}`} at=${at}`

// 반환: { body, n }. body 는 코멘트를 덧붙인 본문, n 은 그 코멘트에 붙인 번호다. comment 의 n 은 무시하고 다음 번호를 쓴다.
// 코멘트를 가리키는 글. peer-bridge 피어인 메인에 보내는 알림(lib/commands/comment.mjs)에 적는다.
export const commentRef = (id, n, kind) => `k${id} c${n} [${kind}]`

export const appendComment = (body, comment) => {
  const { main, comments } = parseComments(body)
  const n = comments.length + 1
  const entries = [...comments, { ...comment, n }].map((item) => `${formatHeader(item)}\n\n${item.text}`)
  return { body: `${main.replace(/\n*$/, '')}\n\n${SECTION}\n\n${entries.join('\n\n')}\n`, n }
}

// `## Comments` 아래 머리 줄의 kind 를 map(이전 kind → 새 kind)대로 바꾼다. 본문(`## Comments` 앞)과 코멘트 본문의 줄은 바꾸지 않는다.
// 머리 줄만 바꾸므로 frontmatter 를 포함한 카드 파일 전체를 받아도 된다. frontmatter 에는 `## Comments` 줄이 없다.
// 반환: { body, count, kinds }. count 는 바꾼 머리 줄 수, kinds 는 바꾼 뒤 머리 줄에 남은 kind 다.
export const renameKinds = (body, map) => {
  const lines = body.split('\n')
  const index = lines.indexOf(SECTION)
  if (index == -1) return { body, count: 0, kinds: [] }
  let count = 0
  const kinds = new Set()
  const renamed = lines.map((line, at) => {
    const match = at > index ? HEADER.exec(line) : null
    if (!match) return line
    const kind = Object.hasOwn(map, match[2]) ? map[match[2]] : match[2]
    kinds.add(kind)
    if (kind == match[2]) return line
    count += 1
    return formatHeader({ n: Number(match[1]), kind, from: match[3], to: match[4].split(','), re: match[5] == null ? null : Number(match[5]), at: match[6] })
  })
  return { body: renamed.join('\n'), count, kinds: [...kinds] }
}

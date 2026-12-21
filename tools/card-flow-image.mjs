// README 「기본 열」 절의 카드 상태 흐름 그림을 만든다: docs/images/card-flow.png(README.ko.md) · docs/images/card-flow.en.png(README.md).
// 사용: node tools/card-flow-image.mjs. Google Chrome 이 필요하다(경로는 환경 변수 CHROME, 없으면 macOS 의 기본 설치 경로).
// 로케일마다 SVG 를 임시 디렉터리에 쓰고, Chrome headless 로 2배 해상도 PNG 를 찍은 뒤 임시 디렉터리를 지운다.
// 열의 dir 은 plugins/uhd-kanban/skills/uhd-kanban/templates/config.json 의 columns 에서, 열 색은 plugins/uhd-kanban/hooks/frames.ts 의
// COLUMN_COLORS(보드 모니터 pane 의 열 색, columns 차례)에서 읽는다. 두 파일의 열 · 색이나 아래 TEXT 가 바뀌면 다시 실행한다.
// 그림은 README 본문 폭(800px)에 1배로 보이도록 세로로 놓는다. 위가 작업 카드(task · bug · decision), 아래가 milestone 이다.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PLUGIN = join(ROOT, 'plugins/uhd-kanban')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = { ko: 'docs/images/card-flow.png', en: 'docs/images/card-flow.en.png' }

const template = JSON.parse(readFileSync(join(PLUGIN, 'skills/uhd-kanban/templates/config.json'), 'utf8'))
const colorList = readFileSync(join(PLUGIN, 'hooks/frames.ts'), 'utf8').match(/const COLUMN_COLORS = \[([^\]]+)\]/)
if (colorList == null) throw new Error('plugins/uhd-kanban/hooks/frames.ts 에서 COLUMN_COLORS 를 찾지 못했다')
const COLORS = colorList[1].split(',').map((value) => `#${value.trim().replace(/^0x/, '')}`)

const column = (status) => {
  const index = template.columns.findIndex((item) => item.status == status)
  if (index == -1) throw new Error(`templates/config.json 에 ${status} 열이 없다`)
  return { status, dir: template.columns[index].dir, color: COLORS[index % COLORS.length] }
}
const ARCHIVED = { status: 'archived', dir: `kanban/${template.archive.dir}`, color: null }

const THEME = { bg: '#0d1117', card: '#161b22', line: '#8b949e', ink: '#e6edf3', dim: '#8b949e', rule: '#30363d' }
const SANS = "-apple-system, 'Apple SD Gothic Neo', sans-serif"
const MONO = "'SF Mono', Menlo, monospace"

const TEXT = {
  ko: {
    work: 'task · bug · decision',
    milestone: 'milestone',
    meaning: {
      'to-do': '시작하지 않은 일', 'in-progress': '카드 세션이 작업 중', 'in-review': '메인 세션의 검토 대기', done: '끝난 일',
      archived: '아카이브한 카드', cancelled: '하지 않기로 한 일', open: '열린 milestone', closed: '닫은 milestone',
    },
    run: ['uk run', 'depends_on 확인'],
    result: ['카드 세션', '[result] 뒤'],
    review: ['메인 세션', '검토 뒤'],
    archive: ['uk archive', '7일 지난 뒤'],
    recover: ['uk recover', '--force', '고칠 것이', '있을 때'],
    cancel: '메인 세션 · 하지 않기로 함',
    reviewNote: { head: 76, rows: [['task · bug', 'uk merge 로 브랜치를 합친 뒤'], ['decision', '반영 task 카드를 만든 뒤'], ['', '(그 카드의 depends_on 에 이 decision)']] },
    close: ['메인 세션', '목표를 마친 뒤'],
    progressNote: { head: 72, rows: [['진행', '소속 카드의 열로 계산한다'], ['시작 전', '소속 카드가 0장이거나 모두 to-do'], ['진행 중', '시작 전도 모두 끝남도 아니다'], ['모두 끝남', '소속 카드가 모두 done · cancelled']] },
    refuseNote: { head: 40, rows: [['거절', '끝나지 않은 소속 카드가 있으면'], ['', 'uk move 가 옮기지 않는다(--force 도)'], ['', '카드마다 uk set 명령을 낸다']] },
  },
  en: {
    work: 'task · bug · decision',
    milestone: 'milestone',
    meaning: {
      'to-do': 'not started', 'in-progress': 'card session working', 'in-review': 'awaiting review', done: 'finished',
      archived: 'archived card', cancelled: 'will not be done', open: 'open milestone', closed: 'closed milestone',
    },
    run: ['uk run', 'checks depends_on'],
    result: ['card session', 'after [result]'],
    review: ['main session', 'after review'],
    archive: ['uk archive', 'after 7 days'],
    recover: ['uk recover', '--force', 'when changes', 'are needed'],
    cancel: 'main session · will not do it',
    reviewNote: { head: 80, rows: [['task · bug', 'after uk merge merges the branch'], ['decision', 'after creating the task that'], ['', 'applies it (depends_on lists it)']] },
    close: ['main session', 'goal is met'],
    progressNote: { head: 96, rows: [['progress', 'computed from member cards'], ['not started', 'no members, or all in to-do'], ['in progress', 'neither of the others'], ['all finished', 'all members done or cancelled']] },
    refuseNote: { head: 62, rows: [['refused', 'while a member card is unfinished'], ['', 'uk move does not close it (--force too)'], ['', 'and prints a uk set command per card']] },
  },
}

const W = 800
const H = 1270
const X = 250
const NODE_W = 200
const NODE_H = 72
const BUS = 425
const CANCEL_X = 600
const NOTE_X = 430
const Y = { title: 36, pill: 80, todo: 180, progress: 310, review: 440, done: 570, archived: 700, rule: 770, mTitle: 806, mPill: 850, open: 950, closed: 1080, mArchived: 1210 }

const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const text = (x, y, value, { size = 14, weight = 400, fill = THEME.ink, anchor = 'start', font = SANS } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(value)}</text>`

// 상자 하나: 왼쪽 띠는 pane 의 열 색, 글은 status · 뜻 · 디렉터리 세 줄이다.
const node = (x, cy, { status, dir, color }, meaning) => {
  const left = x - NODE_W / 2
  const top = cy - NODE_H / 2
  const id = `n${x}-${cy}`
  return [
    `<clipPath id="${id}"><rect x="${left}" y="${top}" width="${NODE_W}" height="${NODE_H}" rx="10"/></clipPath>`,
    `<rect x="${left}" y="${top}" width="${NODE_W}" height="${NODE_H}" rx="10" fill="${THEME.card}"/>`,
    color == null ? '' : `<rect x="${left}" y="${top}" width="7" height="${NODE_H}" fill="${color}" clip-path="url(#${id})"/>`,
    `<rect x="${left}" y="${top}" width="${NODE_W}" height="${NODE_H}" rx="10" fill="none" stroke="${THEME.line}" stroke-width="1.2"/>`,
    text(x + 3, cy - 10, status, { size: 17, weight: 600, anchor: 'middle' }),
    text(x + 3, cy + 10, meaning, { size: 14, anchor: 'middle' }),
    text(x + 3, cy + 27, dir, { size: 12, fill: THEME.dim, anchor: 'middle', font: MONO }),
  ].join('\n')
}

const pill = (x, cy) => [
  `<rect x="${x - 45}" y="${cy - 17}" width="90" height="34" rx="17" fill="none" stroke="${THEME.line}" stroke-width="1.2" stroke-dasharray="4 3"/>`,
  text(x, cy + 5, 'uk new', { size: 14, anchor: 'middle', font: MONO }),
].join('\n')

const line = (x1, y1, x2, y2, { arrow = true, dashed = false } = {}) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${THEME.line}" stroke-width="1.5"${dashed ? ' stroke-dasharray="5 4"' : ''}${arrow ? ' marker-end="url(#a)"' : ''}/>`

// 줄 여러 개를 y 를 가운데로 쌓는다.
const lines = (x, y, values, options) => values.map((value, i) => text(x, y + 5 + 18 * (i - (values.length - 1) / 2), value, options)).join('\n')

// 세로 화살표와 그 오른쪽 설명.
const down = (fromY, toY, label = []) => [
  line(X, fromY, X, toY - 2),
  lines(X + 14, (fromY + toY) / 2, label),
].join('\n')

const note = (x, y, w, { head, rows }) => [
  `<rect x="${x}" y="${y}" width="${w}" height="${20 + 21 * rows.length}" rx="8" fill="none" stroke="${THEME.line}" stroke-width="1.2" stroke-dasharray="5 4"/>`,
  ...rows.map(([key, rest], i) => [
    key == '' ? '' : text(x + 14, y + 27 + 21 * i, key, { weight: 600 }),
    text(x + 14 + head, y + 27 + 21 * i, rest),
  ].join('\n')),
].join('\n')

const svg = (locale) => {
  const t = TEXT[locale]
  const half = NODE_H / 2
  const reviewMid = (Y.review + Y.done) / 2
  const closeMid = (Y.open + Y.closed) / 2
  const work = [
    text(20, Y.title, t.work, { size: 16, weight: 600 }),
    pill(X, Y.pill),
    line(X, Y.pill + 17, X, Y.todo - half - 2),
    node(X, Y.todo, column('to-do'), t.meaning['to-do']),
    down(Y.todo + half, Y.progress - half, t.run),
    node(X, Y.progress, column('in-progress'), t.meaning['in-progress']),
    down(Y.progress + half, Y.review - half, t.result),
    node(X, Y.review, column('in-review'), t.meaning['in-review']),
    down(Y.review + half, Y.done - half, t.review),
    node(X, Y.done, column('done'), t.meaning.done),
    down(Y.done + half, Y.archived - half, t.archive),
    node(X, Y.archived, ARCHIVED, t.meaning.archived),
    `<path d="M${X - NODE_W / 2} ${Y.review - 14} C${X - NODE_W / 2 - 36} ${Y.review - 14} ${X - NODE_W / 2 - 36} ${Y.progress + 14} ${X - NODE_W / 2 - 2} ${Y.progress + 14}" fill="none" stroke="${THEME.line}" stroke-width="1.5" marker-end="url(#a)"/>`,
    lines(X - NODE_W / 2 - 34, (Y.progress + Y.review) / 2, t.recover, { anchor: 'end' }),
    ...[Y.todo, Y.progress, Y.review].map((y) => line(X + NODE_W / 2, y, BUS, y, { arrow: false })),
    line(BUS, Y.todo, BUS, Y.review, { arrow: false }),
    line(BUS, Y.progress, CANCEL_X - NODE_W / 2 - 2, Y.progress),
    text(CANCEL_X, Y.progress - half - 12, t.cancel, { anchor: 'middle' }),
    node(CANCEL_X, Y.progress, column('cancelled'), t.meaning.cancelled),
    line(X + 120, reviewMid, NOTE_X, reviewMid, { arrow: false, dashed: true }),
    note(NOTE_X, reviewMid - (20 + 21 * t.reviewNote.rows.length) / 2, W - NOTE_X - 16, t.reviewNote),
  ]
  const milestone = [
    `<line x1="16" y1="${Y.rule}" x2="${W - 16}" y2="${Y.rule}" stroke="${THEME.rule}" stroke-width="1"/>`,
    text(20, Y.mTitle, t.milestone, { size: 16, weight: 600 }),
    pill(X, Y.mPill),
    line(X, Y.mPill + 17, X, Y.open - half - 2),
    node(X, Y.open, column('open'), t.meaning.open),
    line(X + NODE_W / 2, Y.open, NOTE_X - 30, Y.open, { arrow: false, dashed: true }),
    note(NOTE_X - 30, Y.open - (20 + 21 * t.progressNote.rows.length) / 2, W - NOTE_X + 14, t.progressNote),
    down(Y.open + half, Y.closed - half, t.close),
    node(X, Y.closed, column('done'), t.meaning.closed),
    line(X + 120, closeMid + 16, NOTE_X - 30, closeMid + 16, { arrow: false, dashed: true }),
    note(NOTE_X - 30, closeMid + 16 - 20, W - NOTE_X + 14, t.refuseNote),
    down(Y.closed + half, Y.mArchived - half, t.archive),
    node(X, Y.mArchived, ARCHIVED, t.meaning.archived),
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${THEME.line}"/></marker></defs>
<rect width="${W}" height="${H}" fill="${THEME.bg}"/>
${work.join('\n')}
${milestone.join('\n')}
</svg>
`
}

// 실패해도 임시 디렉터리(SVG · Chrome 프로필)를 남기지 않는다.
const temp = mkdtempSync(join(tmpdir(), 'card-flow-'))
try {
  for (const locale of Object.keys(OUT)) {
    const source = join(temp, `${locale}.svg`)
    writeFileSync(source, svg(locale))
    const run = spawnSync(CHROME, [
      '--headless=new', `--user-data-dir=${join(temp, 'profile')}`, '--disable-gpu', '--hide-scrollbars',
      `--window-size=${W},${H}`, '--force-device-scale-factor=2', `--screenshot=${join(ROOT, OUT[locale])}`, `file://${source}`,
    ], { encoding: 'utf8' })
    if (run.error != null) throw new Error(`${CHROME} 를 실행하지 못했다: ${run.error.message}`)
    if (run.status != 0) throw new Error(`Chrome 이 종료 코드 ${run.status} 로 끝났다: ${run.stderr}`)
    console.log(OUT[locale])
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}

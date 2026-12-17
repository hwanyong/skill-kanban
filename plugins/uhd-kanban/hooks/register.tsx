import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderElement, StateWrite, Timer } from 'claude-code'

import { ageOf, displayWidth, etaDays, sharedDays, sparkRuns, sparkline, stalestFirst, sum, windowTotals } from './charts'
import type { Age } from './charts'
import { cellProps, colorRuns, columnColor, hasMovingCards, laneFrames, markSelected, packCells, plainCell, planTransition, selectedCell, sessionCell, statusColor } from './frames'
import type { Cell, LaneFrame, Transition, Verdict } from './frames'
import type { Board, BoardSearchNotice, BoardView, FileAction, FlowView, Locale } from '../types'
import type { CardActions } from './flow'
import { FLOW_VIEW, cardDetail, cardTooltip, drawFlow, loadFlowSettings, readFlowCards, readFlowKind, setFlowNotice, setFlowView } from './flow'
import { fillSlot, hoversKey, offerChoice, offerKey, placementIn, readPlacement, readShownTab } from './pane-grid'

// uhd-kanban 보드 모니터. 세션 디렉터리에서 `uhd-kanban board --json` 을 monitor.interval_seconds 마다 실행하고, milestone 마다 한 행(swimlane)을 그린다.
// 범례 아래에 그래프 4줄(일별 처리량 · 일별 유입 · 시간별 활동 · run.status 카드의 마지막 활동)을 둔다. 값은 board 가 낸 metrics 이고 글자로 바꾸는 것은 charts.ts 가 갖는다.
// 행은 머리 줄(상태 기호 · 제목 · 끝낸 수/전체 수 · 예상 일수)과, 소속 카드 하나를 한 칸으로 그린 누적 막대다. 행이 본문에 들어가지 않으면 pane 을 스크롤한다.
// 머리 줄의 접기 기호와 id 는 Button 이고 누르면 그 행의 막대를 접거나 편다. 접은 행의 목록은 세션 디렉터리마다 $.store 에 둔다.
// 2.1.312 의 Button 은 자식 Text 의 wrap="truncate-end" 를 따르지 않고 줄을 바꾸므로, 길이가 정해지지 않은 milestone 제목은 Button 밖의 Text 로 둔다.
// 격자의 계산은 frames.ts 가 갖고, 이 모듈은 그 격자를 그리고 프레임의 차례를 정한다.
// 보드를 읽는 규칙은 board 명령(같은 플러그인의 skills/uhd-kanban/lib/)이 갖는다. 이 모듈은 그 stdout 을 그리기만 한다.
// pane 의 글은 locale 명령이 낸 언어(ko · en)로 고른다. 언어를 정하는 규칙도 그 명령(lib/i18n.mjs)이 갖는다.
// pane-grid 의 배치에 이 mod 의 칸이 있으면 자기 pane 을 닫고 그 grid pane 의 칸에 같은 그림을 그린다(plugin-pane-grid 의 docs/grid-and-tabs.md §3.3 · §3.5).
// 두 번째 pane 은 세션 흐름 view 다(flow.tsx, docs/session-flow-view.md). `/kanban-flow` 나 pane-grid 의 member id `uhd-kanban.flow` 로만 열고, 같은 갱신 타이머가 flow 명령을 실행한다.
// session.send 훅이 이 세션의 모델이 SendMessage 도구로 보낸 메시지를 message-log 명령으로 적는다. 세션 흐름 view 의 최근 메시지가 그 기록을 읽는다.
// 막대 칸에 포인터를 올리면 그 카드의 hover 툴팁이 보이고, 툴팁 안의 Button 을 누르면 pane 맨 아래에 그 카드의 상세가 보인다(2026-11-27 사용자 요청).
// 툴팁 · 상세는 flow.tsx 의 것이고 값은 flow 명령의 결과다. 그래서 보드 모니터가 열려 있으면 flow 명령도 같은 주기로 실행한다.
// 칸을 바로 누르게 하려면 막대를 칸마다 Button 으로 그려야 한다. 2026-11-27 시험에서 그 방식은 움직이는 카드가 있을 때 claude 프로세스 CPU 가
// 툴팁 방식의 2.3 ~ 3.6배였다(250 ms 마다 pane 전체를 다시 그린다). 사용자가 툴팁 방식을 골랐다.

const PANE = 'uhd-kanban-board'
// pane-grid 의 layout 에서 이 mod 의 칸을 찾는 이름. plugin.json 의 name 이다.
const PLUGIN = 'uhd-kanban'
// 같은 플러그인에 든 스킬의 명령. 플러그인 폴더(plugin.json 이 든 폴더)에서 센다.
const SKILL_BIN = 'skills/uhd-kanban/bin/uhd-kanban.mjs'
const TITLE = 'uhd-kanban'
const COMMAND = 'kanban-board'
// 세션 흐름 view 의 자기 pane · 슬래시 명령 · pane-grid member id.
const FLOW_PANE = 'uhd-kanban-flow'
const FLOW_TITLE = 'uhd-kanban flow'
const FLOW_COMMAND = 'kanban-flow'
const FLOW_MEMBER = `${PLUGIN}.${FLOW_VIEW}`
// uk comment 가 stdout 에 내는 SendMessage 줄의 앞머리(lib/commands/comment.mjs). Bash 결과에 이 줄이 있을 때만 outbox 명령을 부른다.
const SEND_LINE = /^SendMessage to=/m
// 메인 세션에서 guard 명령으로 판정하는 도구. 이 셋의 입력은 고칠 파일을 file_path · notebook_path 로 갖는다.
const GUARDED_TOOLS = ['Edit', 'Write', 'NotebookEdit'] as const
// 격자의 프레임 간격. 터미널에서만 재생한다. 2.1.312 의 실측은 README 의 보드 모니터 pane 절에 있다.
const STATUS_FRAME_MS = 250
const TRANSITION_FRAME_MS = 100
// 다른 탭 뒤에 있는 pane 이 다시 보이는지 확인하는 간격.
const HIDDEN_CHECK_MS = 1000
// RasterProps 의 columns · rows 상한.
const MAX_RASTER_COLUMNS = 512
const MAX_RASTER_ROWS = 256
// run.status 열의 칸과 그 칸이 속한 swimlane 의 머리 줄 기호만 세션 판정(sessions.mjs 의 cardSession)으로 글자 · 색을 바꾼다. 범례의 차례이고, 판정 이름은 TEXT 의 키다.
const VERDICTS: Verdict[] = ['live', 'pending', 'restart', 'resume', 'done', 'unknown', 'none']
// 머리 줄 제목 앞의 기호. 두 글자 모두 UAX #11 의 Neutral 이라 터미널에서 1칸이다.
const EXPANDED_GLYPH = '▾'
const COLLAPSED_GLYPH = '▸'

// skills/uhd-kanban/lib/messages/*.mjs 와 같은 언어 목록이다. 이 모듈은 그 표를 읽지 못하므로 pane 의 글만 따로 둔다.
const TEXT = {
  ko: {
    live: '돈다',
    pending: '다시 뜨는 중',
    restart: '재시작 대기',
    resume: '이어 가기 대기',
    done: '끝남',
    unknown: '모르는 state',
    none: '세션 없음',
    description: 'uhd-kanban 보드의 milestone 마다 소속 카드를 pane 에 누적 막대로 그린다. 인자로 카드 번호(k785)를 주면 그 카드를 ◆ 로 표시하고 상세를 연다',
    searchLabel: '카드 번호',
    searchPlaceholder: 'k785',
    searchSubmit: '찾기',
    searchSelected: (id: number) => `k${id} 를 골랐다`,
    searchInvalid: (value: string) => `카드 번호 형식이 아니다: ${value}`,
    searchMilestone: (id: number) => `k${id} 는 milestone 이다. 막대의 머리 줄이 그 milestone 이다`,
    searchMissing: (id: number) => `k${id} 를 찾지 못했다. 작업 카드와 막대 머리 줄의 milestone 에서 찾는다`,
    searchUnread: '카드 목록을 아직 읽지 못했다',
    searchOffBar: (id: number, status: string | null) => `k${id} 는 막대에 없다(${status == null ? '아카이브한 카드' : `상태 ${status}`})`,
    noBoard: '이 세션의 project root 위에 .uhd-kanban/config.json 이 없고 이 세션을 메인 세션으로 등록한 보드도 없어 pane 을 열지 않았다',
    noBoardHere: '이 세션의 project root 위에 .uhd-kanban/config.json 이 없고 이 세션을 메인 세션으로 등록한 보드도 없다. 다음 turn 에 다시 찾는다',
    opened: (root: string, seconds: number) => `${root} 의 보드를 열었다. ${seconds}초마다 다시 읽는다`,
    inGrid: (tab: string) => `보드를 pane-grid 의 배치 ${tab} 칸에 그린다. 자기 pane 은 열지 않았다`,
    failed: (message: string) => `board 명령이 실패했다: ${message}`,
    notRun: (command: string, message: string) => `${command} 를 실행하지 못했다: ${message}`,
    exitCode: (code: number) => `종료 코드 ${code}`,
    reading: '보드를 읽는 중이다',
    failedAt: (clock: string) => `board 명령이 실패했다 (${clock})`,
    reload: (command: string) => `/${command} 로 다시 읽는다`,
    header: (clock: string, cards: number, milestones: number, seconds: number) => `${clock} · 카드 ${cards}개 · milestone ${milestones}개 · ${seconds}초마다`,
    noMilestone: '소속 없음',
    finishedLabel: '처리량',
    createdLabel: '유입',
    activityLabel: '활동',
    finishedSummary: (today: number, week: number, days: number) => `오늘 ${today} · ${days}일 ${week}`,
    createdSummary: (today: number, week: number, days: number, net: string) => `오늘 ${today} · ${days}일 ${week} · 순증 ${net}`,
    activitySummary: (hour: number, last: string | null) => `1시간 ${hour} · ${last == null ? '활동 없음' : `마지막 ${last} 전`}`,
    age: ({ value, unit }: Age) => `${value}${{ minute: '분', hour: '시간', day: '일' }[unit]}`,
    runningPrefix: (status: string) => `${status} 마지막 활동: `,
    eta: (days: number) => ` · 약 ${days}일`,
    etaStalled: (days: number) => ` · ${days}일 처리 0`,
    outboxReport: (lines: string[]) => `uhd-kanban 보드 모니터 mod 가 이 명령의 SendMessage 줄을 처리했다. 「보냄」 줄은 SendMessage 도구로 다시 보내지 않는다. 「보내지 못함」 줄만 SendMessage 도구로 보낸다.\n${lines.join('\n')}`,
    outboxSent: (line: string) => `보냄: ${line}`,
    outboxNotSent: (line: string, reason: string) => `보내지 못함(${reason}): ${line}`,
    outboxFailed: (message: string) => `uhd-kanban 보드 모니터 mod 가 outbox 를 꺼내지 못해 SendMessage 줄을 보내지 않았다(${message}). 그 줄을 SendMessage 도구로 보낸다.`,
    executorPrompt: (lines: string[], inbox: string) => `uhd-kanban 보드 모니터 mod 의 알림: 실행기 카드 세션이 uk comment 로 코멘트를 남겼다. 이 알림에는 코멘트 번호만 적고 코멘트 글은 넣지 않는다. 메인 세션 앞 코멘트는 \`${inbox}\` 로 읽고, 「보내지 못함」 줄의 코멘트는 \`${inbox} <받는 이름>\` 으로 읽는다.\n${lines.join('\n')}`,
    executorReport: (from: string, ref: string) => `${from}: ${ref}`,
    executorNotSent: (from: string, ref: string, to: string) => `보내지 못함: ${from} 의 ${ref}, 받는 이름 ${to}`,
    executorRelay: (from: string, ref: string, inbox: string) => `uhd-kanban 메인 세션이 실행기 카드 세션 ${from} 의 코멘트 ${ref} 를 전한다. 이 메시지에는 코멘트 글을 넣지 않는다. 코멘트는 \`${inbox}\` 로 읽는다.`,
    executorNoRef: '코멘트 번호 없음',
    executorFailed: (message: string) => `실행기 카드 세션의 outbox 를 꺼내지 못했다. 다음 주기에 다시 꺼낸다: ${message}`,
    executorDropped: (reason: string) => `실행기 카드 세션의 메시지를 이 세션에 넣지 못했다(${reason}). 그 코멘트는 카드에 있고 uhd-kanban inbox 로 읽는다`,
    flowDescription: 'uhd-kanban 보드의 milestone 묶음 하나를 카드 · depends_on · 세션 판정 · 세션 사이 메시지로 pane 에 그린다',
    flowOpened: (root: string) => `${root} 의 세션 흐름을 열었다`,
    flowInGrid: (tab: string) => `세션 흐름을 pane-grid 의 배치 ${tab} 칸에 그린다. 자기 pane 은 열지 않았다`,
    flowFailed: (message: string) => `flow 명령이 실패했다: ${message}`,
    fileHosted: '이 세션은 hosted 서버에서 돌아 카드 파일을 이 기기에서 열 수 없다',
    fileFailed: (command: string, message: string) => `${command} 명령이 실패했다: ${message}`,
  },
  en: {
    // uk board 가 출력하는 판정 id 와 같은 낱말이다.
    live: 'live',
    pending: 'pending',
    restart: 'restart',
    resume: 'resume',
    done: 'done',
    unknown: 'unknown',
    none: 'none',
    description: 'Draws the cards of each uhd-kanban board milestone as a stacked bar in a pane. With a card number (k785) it marks that card with ◆ and opens its details',
    searchLabel: 'Card number',
    searchPlaceholder: 'k785',
    searchSubmit: 'find',
    searchSelected: (id: number) => `Selected k${id}`,
    searchInvalid: (value: string) => `Not a card number: ${value}`,
    searchMilestone: (id: number) => `k${id} is a milestone. The head line above a bar is that milestone`,
    searchMissing: (id: number) => `Could not find k${id}. Searches work cards and the milestones on the bar heads`,
    searchUnread: 'The card list has not been read yet',
    searchOffBar: (id: number, status: string | null) => `k${id} is not on the bars (${status == null ? 'archived card' : `status ${status}`})`,
    noBoard: 'No .uhd-kanban/config.json above this session\'s project root and no board registers this session as its main session, so the pane was not opened',
    noBoardHere: 'No .uhd-kanban/config.json above this session\'s project root and no board registers this session as its main session. Searches again on the next turn',
    opened: (root: string, seconds: number) => `Opened the board of ${root}. Rereads every ${seconds}s`,
    inGrid: (tab: string) => `The board is drawn in a cell of the pane-grid layout ${tab}, so its own pane was not opened`,
    failed: (message: string) => `The board command failed: ${message}`,
    notRun: (command: string, message: string) => `Could not run ${command}: ${message}`,
    exitCode: (code: number) => `exit code ${code}`,
    reading: 'Reading the board',
    failedAt: (clock: string) => `The board command failed (${clock})`,
    reload: (command: string) => `Reread with /${command}`,
    header: (clock: string, cards: number, milestones: number, seconds: number) => `${clock} · ${cards} cards · ${milestones} milestones · every ${seconds}s`,
    noMilestone: 'no milestone',
    finishedLabel: 'finished',
    createdLabel: 'created',
    activityLabel: 'activity',
    finishedSummary: (today: number, week: number, days: number) => `today ${today} · ${days}d ${week}`,
    createdSummary: (today: number, week: number, days: number, net: string) => `today ${today} · ${days}d ${week} · net ${net}`,
    activitySummary: (hour: number, last: string | null) => `1h ${hour} · ${last == null ? 'no activity' : `last ${last} ago`}`,
    age: ({ value, unit }: Age) => `${value}${{ minute: 'm', hour: 'h', day: 'd' }[unit]}`,
    runningPrefix: (status: string) => `${status} last activity: `,
    eta: (days: number) => ` · ~${days}d`,
    etaStalled: (days: number) => ` · 0 finished in ${days}d`,
    outboxReport: (lines: string[]) => `The uhd-kanban board monitor mod handled the SendMessage lines of this command. Do not send a "sent" line again with the SendMessage tool. Send only the "not sent" lines with the SendMessage tool.\n${lines.join('\n')}`,
    outboxSent: (line: string) => `sent: ${line}`,
    outboxNotSent: (line: string, reason: string) => `not sent (${reason}): ${line}`,
    outboxFailed: (message: string) => `The uhd-kanban board monitor mod could not take the outbox, so it sent no SendMessage line (${message}). Send those lines with the SendMessage tool.`,
    executorPrompt: (lines: string[], inbox: string) => `Notice from the uhd-kanban board monitor mod: executor card sessions left comments with uk comment. This notice gives only the comment numbers, not the comment text. Read the comments to the main session with \`${inbox}\`, and the comment of a "not sent" line with \`${inbox} <recipient>\`.\n${lines.join('\n')}`,
    executorReport: (from: string, ref: string) => `${from}: ${ref}`,
    executorNotSent: (from: string, ref: string, to: string) => `not sent: ${ref} from ${from}, recipient ${to}`,
    executorRelay: (from: string, ref: string, inbox: string) => `The uhd-kanban main session passes on comment ${ref} of the executor card session ${from}. This message does not include the comment text. Read the comment with \`${inbox}\`.`,
    executorNoRef: 'no comment number',
    executorFailed: (message: string) => `Could not take the outbox of the executor card sessions. Takes it again in the next period: ${message}`,
    executorDropped: (reason: string) => `Could not put the messages of the executor card sessions into this session (${reason}). The comments are on the cards; read them with uhd-kanban inbox`,
    flowDescription: 'Draws one milestone group of the uhd-kanban board as cards, depends_on, session verdicts and messages between sessions in a pane',
    flowOpened: (root: string) => `Opened the session flow of ${root}`,
    flowInGrid: (tab: string) => `The session flow is drawn in a cell of the pane-grid layout ${tab}, so its own pane was not opened`,
    flowFailed: (message: string) => `The flow command failed: ${message}`,
    fileHosted: 'This session runs on the hosted server, so the card file cannot be opened on this machine',
    fileFailed: (command: string, message: string) => `${command} failed: ${message}`,
  },
} satisfies Record<Locale, unknown>

const view = atom({ plugin: 'uhd-kanban', key: 'view' } as const, { kind: 'reading' } as BoardView, { shape: 'view-2' })
// 접은 swimlane 의 key. 값을 쓰면 엔진이 pane 을 다시 그린다.
const collapsedLanes = atom({ plugin: 'uhd-kanban', key: 'collapsedLanes' } as const, [] as string[])

const collapsedStoreKey = async ($: EngineInterface) => `collapsedLanes:${await $.session.root()}`

// 상세를 보는 카드 id. 같은 카드를 다시 고르면 null 이다. 막대의 그 칸은 ◆ 로 그린다(frames.ts 의 markSelected).
const boardSelected = atom({ plugin: 'uhd-kanban', key: 'boardSelected' } as const, null as number | null)
const selectBoardCard = async ($: EngineInterface, id: number) => {
  await setFlowNotice($, null)
  await update($, boardSearchNotice, () => null)
  await update($, boardSelected, (selected) => (selected == id ? null : id))
}

// 카드 검색(보드 pane 의 Input 과 /kanban-board <카드 번호>)의 알림(types 의 BoardSearchNotice). Input 아래 한 줄에 그린다. flowNotice 는 세션 흐름 pane 의 파일 동작 알림이라 따로 둔다.
// milestone 은 막대 머리 줄의 milestone 번호, missing 은 찾는 범위(flow 의 작업 카드와 막대 머리 줄의 milestone)에 없는 번호, offBar 는 카드는 있는데 막대에 칸이 없는 것(아카이브한 카드)이다.
// missing 은 「보드에 없다」가 아니다. 끝난 milestone 은 보드의 카드인데 그 범위 밖이다.
const boardSearchNotice = atom({ plugin: 'uhd-kanban', key: 'boardSearchNotice' } as const, null as BoardSearchNotice | null)

// 검색 글의 해석. 빈 글(공백만 포함)은 선택을 지우고, `k785` · `K785` · `785` 는 카드 번호다.
type SearchQuery = { kind: 'clear' } | { kind: 'id'; id: number } | { kind: 'invalid'; value: string }
const parseCardQuery = (value: string): SearchQuery => {
  const trimmed = value.trim()
  if (trimmed == '') return { kind: 'clear' }
  const match = /^[kK]?(\d+)$/.exec(trimmed)
  return match ? { kind: 'id', id: Number(match[1]) } : { kind: 'invalid', value: trimmed }
}

// 검색 글로 카드를 고르고 알림을 정한다. 반환: 그 알림(고르기만 했거나 지웠으면 null)과 고른 id.
// 카드가 있는지는 flow 명령의 카드(readFlowCards)로 본다. 툴팁 Button(selectBoardCard)과 달리 같은 id 여도 지우지 않고 늘 그 id 로 정한다.
// 막대에 칸이 있는지는 board 명령의 swimlane 카드로 본다. 칸이 없어도 상세는 연다.
// milestone 은 flow 의 cards 에 없고 상세가 없으므로 고르지 않고 알린다. 막대 머리 줄의 milestone(board 의 lane.id)만 이렇게 알아본다.
const searchBoardCard = async ($: EngineInterface, value: string) => {
  const query = parseCardQuery(value)
  const decide = async (): Promise<{ notice: BoardSearchNotice | null; selected: number | null | undefined }> => {
    if (query.kind == 'clear') return { notice: null, selected: null }
    if (query.kind == 'invalid') return { notice: query, selected: undefined }
    const current = await read($, view)
    const lanes = current.kind == 'ok' ? current.board.lanes : []
    if (lanes.some((lane) => lane.id == query.id)) return { notice: { kind: 'milestone', id: query.id }, selected: undefined }
    const cards = await readFlowCards($)
    if (cards == null) return { notice: { kind: 'unread' }, selected: undefined }
    const card = cards.get(query.id)
    if (card == null) return { notice: { kind: 'missing', id: query.id }, selected: undefined }
    const onBar = lanes.some((lane) => lane.cards.some((item) => item.id == card.id))
    return { notice: onBar ? null : { kind: 'offBar', id: card.id, status: card.status }, selected: card.id }
  }
  const { notice, selected } = await decide()
  await update($, boardSearchNotice, () => notice)
  if (selected !== undefined) await update($, boardSelected, () => selected)
  return { notice, selected }
}

const searchNoticeText = (text: PaneText, notice: BoardSearchNotice) => {
  if (notice.kind == 'invalid') return text.searchInvalid(notice.value)
  if (notice.kind == 'milestone') return text.searchMilestone(notice.id)
  if (notice.kind == 'missing') return text.searchMissing(notice.id)
  if (notice.kind == 'unread') return text.searchUnread
  return text.searchOffBar(notice.id, notice.status)
}

const loadCollapsedLanes = async ($: EngineInterface) => {
  const stored = await $.store.get(await collapsedStoreKey($))
  await update($, collapsedLanes, () => (stored ?? []) as string[])
}

const toggleLane = async ($: EngineInterface, key: string) => {
  const next = await update($, collapsedLanes, (keys) => (keys.includes(key) ? keys.filter((item) => item != key) : [...keys, key]))
  await $.store.set(await collapsedStoreKey($), next)
}

const clockText = (ms: number) => {
  const date = new Date(ms)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

// 범례 항목은 글자 하나 · 이름 · 공백 하나다. 폭은 charts.ts 의 displayWidth 로 센다.
// 범례 항목을 pane 폭에 맞춰 줄로 나눈다. prefix 는 첫 줄 앞에 붙는 글이다.
type LegendItem = { cell: Cell; label: string }

const legendLines = (prefix: string, items: LegendItem[], columns: number) => items.reduce((lines: LegendItem[][], item) => {
  const last = lines.at(-1) ?? []
  const used = displayWidth(lines.length == 1 ? prefix : '') + last.reduce((sum, placed) => sum + 2 + displayWidth(placed.label), 0)
  if (last.length > 0 && used + 2 + displayWidth(item.label) > columns) return [...lines, [item]]
  last.push(item)
  return lines
}, [[]])

// 재생 상태. 모듈을 다시 읽으면 처음부터 시작하고 첫 읽기는 재배치를 재생하지 않는다.
// frame: 판정 칸의 프레임. elapsedMs: frame 을 정하는 누적 시간. last: 재배치를 비교할 직전 board 결과. columns: 막대 폭.
// layout: 지금 그려진 Raster 들의 구성(layoutOf). Text 로 그렸으면 null 이고 이때는 타이머를 돌리지 않는다. painted: Raster 의 key → 그려진 cells. isHidden: 다른 탭 뒤에 있다.
// collapsed: 지금 그려진 접은 swimlane 의 key. ui.render 가 collapsedLanes 를 읽어 정하므로 타이머의 프레임이 그려진 구성과 어긋나지 않는다.
// requestId: 마지막으로 그린 pane 의 id. 자기 pane 이면 PANE, grid 칸이면 그 grid pane 의 id 이고, blit 과 보이는지 판정이 이 값을 쓴다.
// selected: 지금 그려진 고른 카드 id(boardSelected). collapsed 와 같이 ui.render 가 정하므로 타이머의 프레임에도 ◆ 가 남는다.
type Motion = { timer: Timer | null; periodMs: number; frame: number; elapsedMs: number; transition: Transition | null; step: number; last: Board | null; layout: string | null; painted: Map<string, string>; columns: number; isHidden: boolean; collapsed: string[]; selected: number | null; requestId: string }

const newMotion = (): Motion => ({ timer: null, periodMs: 0, frame: 0, elapsedMs: 0, transition: null, step: 0, last: null, layout: null, painted: new Map(), columns: 1, isHidden: false, collapsed: [], selected: null, requestId: PANE })

// 접은 swimlane 은 막대 행이 0개다. 머리 줄 기호는 그대로 재생한다. 고른 카드의 칸은 ◆ 로 덮는다.
// drawBoard 의 Raster · Text 그리기와 타이머의 blit(paint)이 모두 이 값을 쓴다.
const currentLanes = (board: Board, motion: Motion) => markSelected(board, laneFrames(board, motion.transition, motion.step, motion.frame, motion.columns).map((item) => (motion.collapsed.includes(item.lane.key) ? { ...item, rows: [] } : item)), motion.selected)

// 이 값이 그려진 것과 다르면 blit 으로 고칠 수 없어 다시 그린다: swimlane 의 구성 · 차례, 막대 행 수, 머리 줄 반전.
const layoutOf = (lanes: LaneFrame[]) => lanes.map((item) => `${item.lane.key}:${item.rows.length}:${item.isFlashing}`).join(' ')

const headKey = (item: LaneFrame) => `head:${item.lane.key}`
const barKey = (item: LaneFrame) => `bar:${item.lane.key}`

// 그려진 Raster 전부의 key 와 cells. 막대는 카드가 있는 행에만 있다.
const rastersOf = (lanes: LaneFrame[]) => lanes.flatMap((item) => [
  { key: headKey(item), cells: packCells([[item.head]]) },
  ...(item.rows.length > 0 ? [{ key: barKey(item), cells: packCells(item.rows) }] : []),
])

// 주기 타이머를 가진 상태(Motion · Polling). timer 는 periodMs 가 0 일 때만 null 이다.
type Periodic = { timer: Timer | null; periodMs: number }

const stopPeriod = (holder: Periodic) => {
  holder.timer?.cancel()
  holder.timer = null
  holder.periodMs = 0
}

// 주기가 같으면 그대로 두고, 0 이면 끄고, 아니면 걸린 타이머를 끊고 새 주기로 건다.
const setPeriod = ($: EngineInterface, holder: Periodic, ms: number, run: () => void) => {
  if (ms == holder.periodMs) return
  stopPeriod(holder)
  if (ms == 0) return
  holder.timer = $.clock.every(ms, run)
  holder.periodMs = ms
}

// 재배치 중이면 짧은 간격, 움직이는 판정의 카드가 있으면 긴 간격이고, 둘 다 아니면 타이머를 끈다.
// 가려진 grid 칸은 타이머를 끈다. 다시 보이는 것은 pane-grid 의 shown 을 받는 state.set hook 이 알린다(결정 8).
const syncTimer = ($: EngineInterface, motion: Motion, board: Board) => {
  const hiddenMs = motion.requestId == PANE ? HIDDEN_CHECK_MS : 0
  const ms = motion.layout == null ? 0 : motion.isHidden ? hiddenMs : motion.transition ? TRANSITION_FRAME_MS : hasMovingCards(board) ? STATUS_FRAME_MS : 0
  setPeriod($, motion, ms, () => void advance($, motion))
}

// 프레임에서 cells 가 바뀐 Raster 만 blit 한다. 구성이 그려진 것과 다르거나(재배치의 시작과 끝) blit 이 거절되면 다시 그린다.
const paint = async ($: EngineInterface, motion: Motion, board: Board) => {
  if (motion.layout == null) return
  const lanes = currentLanes(board, motion)
  if (layoutOf(lanes) != motion.layout) return $.ui.invalidate('ui.render')
  for (const { key, cells } of rastersOf(lanes)) {
    if (motion.painted.get(key) == cells) continue
    const result = await $.ui.blit({ requestId: motion.requestId, key, cells })
    if (result.deny) return $.ui.invalidate('ui.render')
    motion.painted.set(key, cells)
  }
}

// 그린 곳이 열려 있는지와 보이는지. 자기 pane 은 $.ui.panes() 로, grid 칸은 pane-grid 의 layout · shown 으로 정한다.
// $.ui.panes() 에는 이 mod 가 연 pane 만 나오므로 grid pane 은 그 목록으로 판정할 수 없다.
const drawnAt = async ($: EngineInterface, motion: Motion) => {
  if (motion.requestId == PANE) {
    const pane = (await $.ui.panes()).find((item) => item.id == PANE)
    return { isOpen: pane != undefined, isShown: pane?.isShown == true }
  }
  const placement = await readPlacement($, PLUGIN)
  if (!placement || placement.requestId != motion.requestId) return { isOpen: false, isShown: false }
  return { isOpen: true, isShown: (await readShownTab($)) == placement.tab }
}

// 가려지면 재배치를 끊고 타이머를 syncTimer 의 가려진 주기로 맞춘다(자기 pane 은 HIDDEN_CHECK_MS, grid 칸은 끈다).
// 가려졌다가 다시 보이면 다시 그린다. 처리했으면 true 이고, 부른 쪽은 그때 프레임을 진행하지 않는다.
const followVisibility = async ($: EngineInterface, motion: Motion, board: Board, isShown: boolean) => {
  if (!isShown) {
    motion.transition = null
    motion.isHidden = true
    syncTimer($, motion, board)
    return true
  }
  if (!motion.isHidden) return false
  motion.isHidden = false
  syncTimer($, motion, board)
  await $.ui.invalidate('ui.render')
  return true
}

// 탭이 다시 보일 때 엔진은 ui.render 를 실행하지 않고 지난 결과를 쓰며 그 전환을 알리는 이벤트도 없다. 그래서 숨어 있는 동안 HIDDEN_CHECK_MS 마다 확인하고, 다시 보이면 다시 그린다.
// pane 이 닫혔으면 타이머를 끈다. 다시 열면 엔진이 ui.render 를 실행하고 그 훅이 타이머를 켠다.
const advance = async ($: EngineInterface, motion: Motion) => {
  const drawn = await drawnAt($, motion)
  const current = await read($, view)
  if (!drawn.isOpen || current.kind != 'ok') {
    motion.transition = null
    motion.isHidden = false
    return stopPeriod(motion)
  }
  if (await followVisibility($, motion, current.board, drawn.isShown)) return
  motion.elapsedMs += motion.periodMs
  motion.frame = Math.floor(motion.elapsedMs / STATUS_FRAME_MS)
  if (motion.transition) motion.step += 1
  if (motion.transition && motion.step >= motion.transition.total) motion.transition = null
  syncTimer($, motion, current.board)
  await paint($, motion, current.board)
}

// 재생 중에 새 변경이 오면 재생하던 것의 마지막 상태에서 새 재배치를 시작한다. 보이지 않는 pane 과 Text 로 그린 pane 은 재생하지 않는다.
const beginTransition = async ($: EngineInterface, motion: Motion, board: Board) => {
  const { isShown } = await drawnAt($, motion)
  const plan = motion.last && motion.layout != null && isShown ? planTransition(motion.last, board) : null
  motion.last = board
  if (!plan) return
  motion.transition = plan
  motion.step = 0
}

// locale 은 session.start 와, refresh 가 세션 root 나 찾은 보드가 바뀐 것을 본 때 locale 명령으로 정한다. 정하기 전에 쓰는 값은 en 이다.
// synced: 마지막으로 syncSession 을 실행했을 때의 세션 root 와 찾은 보드의 root(보드가 없으면 null). 실행하기 전에는 null 이다.
// boardRoot 가 undefined 이면 아직 board 를 읽지 않은 것이다. session.start 는 board 를 실행하기 전에 syncSession 을 실행하므로 보드를 모른다.
// outboxError: deliverExecutorOutbox 가 마지막으로 알린 실패 글. 같은 실패를 주기마다 다시 알리지 않으려고 두고, 꺼내기가 성공하면 null 로 돌린다.
type Polling = { timer: Timer | null; periodMs: number; locale: Locale; motion: Motion; synced: { root: string; boardRoot: string | null | undefined } | null; outboxError: string | null }

const skillArgv = ($: EngineInterface, args: string[]) => ['node', `${$.plugin.root}/${SKILL_BIN}`, ...args]

// 스킬 명령은 세션의 project root 에서 실행하고 CLAUDE_CODE_SESSION_ID 에 이 세션의 id 를 넣는다.
// 그 디렉터리 위에 보드가 없으면 명령이 그 id 로 이 세션을 메인 세션으로 등록한 보드를 찾는다(lib/root.mjs 의 findCallerRootOrNull).
const runSkill = async ($: EngineInterface, argv: string[], timeoutMs: number) =>
  $.process.run(argv, { cwd: await $.session.root(), env: { CLAUDE_CODE_SESSION_ID: await $.session.id() }, timeoutMs })

// outbox 명령이 내는 배열의 항목(lib/outbox.mjs). to 는 SendMessage 가 받는 이름, line 은 uk comment 가 낸 줄이다.
type OutboxMessage = { to: string; text: string; line: string }

// 이 세션의 outbox 를 꺼내 $.session.send 로 보내고, 모델에게 붙일 알림을 돌려준다. 꺼낼 것이 없으면 null.
// outbox 는 카드 세션의 uk comment 만 적으므로(lib/commands/comment.mjs) 다른 세션에서는 늘 비어 있다.
// 보내는 글(text)을 그대로 보낸다. 그 글을 쓴 것이 이 세션 자신이라 받는 쪽에 보낸 세션으로 나오는 것이 사실과 같다. 실행기 카드 세션의 글은 deliverExecutorOutbox 가 넘기지 않는다.
const deliverOutbox = async ($: EngineInterface, text: PaneText) => {
  const ran = await runSkill($, skillArgv($, ['outbox', '--session', await $.session.id()]), 30000).catch((error) => ({ exitCode: -1, stdout: '', stderr: String(error?.message ?? error) }))
  if (ran.exitCode == 3) return null
  if (ran.exitCode != 0) return text.outboxFailed(ran.stderr.trim() || text.exitCode(ran.exitCode))
  const messages = JSON.parse(ran.stdout) as OutboxMessage[]
  if (messages.length == 0) return null
  const lines: string[] = []
  for (const message of messages) {
    const sent = await $.session.send({ to: message.to, text: message.text }).catch((error) => ({ isDelivered: false as const, reason: String(error?.message ?? error) }))
    lines.push(sent.isDelivered ? text.outboxSent(message.line) : text.outboxNotSent(message.line, sent.reason))
  }
  return text.outboxReport(lines)
}

// outbox --executors 가 내는 배열의 항목(lib/commands/outbox.mjs). from 은 보낸 실행기 카드 세션의 이름(k<id>)이고, ref 는 코멘트를 가리키는 `k<id> c<n> [<kind>]` 다.
// ref 가 null 이면(형식이 맞지 않거나 0.27.0 이 ref 없이 적은 항목) prompt 에 executorNoRef 를 적는다. 그 코멘트는 uk inbox 로 읽는다.
// delivery 는 그 명령이 정한 다루는 방법이다(lib/commands/outbox.mjs 의 deliveryOf). main: 이 세션 앞, session: to 세션에 보낸다, held: 보내지 않고 prompt 에 적는다.
// session 인 항목은 ref 가 늘 있다(그 명령이 ref 가 null 이면 held 로 낸다). 실행기 세션이 쓴 글(코멘트 첫 줄)은 항목에 없다. 보내는 글은 이 값과 inbox 명령으로만 만든다.
type ExecutorMessage = { from: string; to: string } & ({ delivery: 'main'; ref: string | null } | { delivery: 'held'; ref: string | null } | { delivery: 'session'; ref: string })

// 이 세션이 보드의 메인 세션이면 실행기 카드 세션의 outbox 를 꺼내 보낸다. 메인 세션이 아니면 명령이 [] 를 낸다. 2026-12-11 사용자 결정(claude-peer 카드 보고 경로 2번).
// 실행기 카드 세션(claude-peer · peer-bridge 가 띄운 세션)은 Claude Code 세션이 아니라 이 mod 가 없다. 그래서 Claude Code 카드 세션의 tool.call 훅이 자기 outbox 로 하는 일을 메인 세션의 이 mod 가 주기마다 한다.
// 이 세션 앞(to 가 main)인 것은 $.prompt.submit 으로 이 세션에 넣는다. $.session.send 는 자기 session id 를 「no live session on this machine has id …」로 거절했다(2026-12-11 Claude Code 2.1.341 실측).
// prompt 에는 uk 가 검사한 값(카드 세션 이름 · ref · 받는 이름)만 적고 코멘트 글은 넣지 않는다. 코멘트 글은 메인 세션이 uk inbox 의 stdout 으로 읽는다.
// $.session.send 의 reason 도 넣지 않는다. 그 글에는 받는 이름이 들어갈 수 있고, 받는 이름은 실행기 세션이 outbox 파일에 직접 쓸 수 있는 값이다(0.28.1 보안 검토).
// 받는 이름은 uk outbox --executors 가 글자 · 숫자 · `_.:-` 64자 이하만 낸다(lib/outbox.mjs 의 isRecipient).
// $.prompt.submit 의 글은 대화 기록에 role user 로 남고 「it starts this turn in the user's place」 가 붙었다(같은 날 대화 기록 실측). 실행기 세션이 쓴 글을 넣으면
// Claude Code 카드 세션의 코멘트(세션 간 메시지로 온다)와 달리 그 글이 사용자 지시와 같은 자리에 놓인다. 0.27.0 은 코멘트 첫 줄을 넣었고 보안 검토가 이것을 지적했다.
// $.prompt.submit 은 세션이 idle 이면 바로 턴을 열고, 턴이 도는 중이면 그 턴이 끝난 뒤 따로 턴을 열었다(같은 날 실측). 그래서 끝날 때까지 기다리는 동안 다음 주기가 새로 꺼낸 것은 따로 넣는다.
// 다른 세션 앞인 것은 uk 가 이 보드의 Claude Code 카드 세션 앞이고 ref 가 있다고 본 것(delivery session)만 $.session.send 로 알린다. 보내는 글은 uk 가 검사한 값
// (보낸 카드 세션 이름 · ref · 받는 이름)과 inbox 명령으로 만들고, 코멘트 글은 받는 세션이 uk inbox 로 읽는다. 0.31.0 까지는 실행기 세션이 쓴 코멘트 첫 줄을 보내
// 받는 쪽에는 그 글이 메인 세션이 보낸 메시지로 왔고, 받는 이름은 글자 형식만 보아 보드와 상관없는 세션에도 보냈다(2026-12-16 kanban-main 보안 검토).
// held 인 것과 보내지 못한 것은 그 prompt 에 「보내지 못함」으로 적는다. 넣을 줄이 없으면 prompt 를 넣지 않는다.
// 명령이 실패하면 outbox 는 그대로 남아 다음 주기에 다시 꺼낸다. 실패는 사람에게 $.ui.notify 로 알리고, 같은 글은 꺼내기가 한 번 성공할 때까지 다시 알리지 않는다.
// 꺼낸 뒤 prompt 를 넣지 못하면(세션이 끝남 · 훅이 거절) 그 알림은 사라지지만 코멘트는 카드에 있다.
const deliverExecutorOutbox = async ($: EngineInterface, polling: Polling) => {
  const text = TEXT[polling.locale]
  const ran = await runSkill($, skillArgv($, ['outbox', '--executors', '--session', await $.session.id()]), 30000).catch((error) => ({ exitCode: -1, stdout: '', stderr: String(error?.message ?? error) }))
  if (ran.exitCode == 3) return
  if (ran.exitCode != 0) return notifyOnce($, polling, text.executorFailed(ran.stderr.trim() || text.exitCode(ran.exitCode)))
  polling.outboxError = null
  // 읽을 명령은 전체 경로로 적는다. uk 는 SKILL.md 가 정한 줄임말이라 PATH 에 없고, 스킬을 열지 않은 세션은 uk inbox 를 종료 코드 127 로 실행하지 못했다(2026-12-11 시험 세션).
  const inbox = skillArgv($, ['inbox']).join(' ')
  const lines: string[] = []
  for (const message of JSON.parse(ran.stdout) as ExecutorMessage[]) {
    if (message.delivery == 'main') {
      lines.push(text.executorReport(message.from, message.ref ?? text.executorNoRef))
      continue
    }
    if (message.delivery == 'held') {
      lines.push(text.executorNotSent(message.from, message.ref ?? text.executorNoRef, message.to))
      continue
    }
    const sent = await $.session.send({ to: message.to, text: text.executorRelay(message.from, message.ref, `${inbox} ${message.to}`) }).catch((error) => ({ isDelivered: false as const, reason: String(error?.message ?? error) }))
    if (!sent.isDelivered) lines.push(text.executorNotSent(message.from, message.ref, message.to))
  }
  if (lines.length == 0) return
  const submitted = await $.prompt.submit({ text: text.executorPrompt(lines, inbox) }).catch((error) => ({ drop: String(error?.message ?? error) }))
  if (submitted.drop != null) await notifyOnce($, polling, text.executorDropped(submitted.drop))
}

const notifyOnce = async ($: EngineInterface, polling: Polling, message: string) => {
  if (polling.outboxError == message) return
  polling.outboxError = message
  await $.ui.notify(message, { title: TITLE }).catch(() => null)
}

// board 를 한 번 실행한 결과. reading 은 실행하기 전의 값이라 여기서 나오지 않는다.
type BoardRun = Exclude<BoardView, { kind: 'reading' }>

const refresh = async ($: EngineInterface, polling: Polling): Promise<BoardRun> => {
  const text = TEXT[polling.locale]
  const refreshedAt = await $.clock.now()
  const argv = skillArgv($, ['board', '--json'])
  const ran = await runSkill($, argv, 60000).catch((error) => ({ exitCode: -1, stdout: '', stderr: text.notRun(argv.join(' '), String(error?.message ?? error)) }))
  const result: BoardRun = ran.exitCode == 3
    ? { kind: 'none' }
    : ran.exitCode == 0
      ? { kind: 'ok', board: JSON.parse(ran.stdout), refreshedAt }
      : { kind: 'error', message: ran.stderr.trim() || text.exitCode(ran.exitCode), refreshedAt }
  if (result.kind != 'error') await followRoot($, polling, result.kind == 'ok' ? result.board.root : null)
  if (result.kind == 'ok') await beginTransition($, polling.motion, result.board)
  await update($, view, () => result)
  return result
}

// board · flow 를 실행한 결과로 세션 root 나 찾은 보드가 바뀐 것을 잡는다. 명령이 실패한 결과로는 부르지 않는다.
// session.start 뒤 처음 읽었고 root 가 그대로면 syncSession 을 다시 실행하지 않고 boardRoot 만 적는다.
// 같은 root · 같은 세션 id 로 실행한 locale 명령은 board 와 같은 차례(lib/root.mjs 의 findCallerRootOrNull)로 보드를 찾아 locale 을 정했으므로 다시 실행해도 결과가 같다.
const followRoot = async ($: EngineInterface, polling: Polling, boardRoot: string | null) => {
  const root = await $.session.root()
  const synced = polling.synced
  if (synced?.root == root && typeof synced.boardRoot == 'undefined') synced.boardRoot = boardRoot
  else if (synced?.root != root || synced?.boardRoot != boardRoot) await syncSession($, polling, boardRoot)
}

type FlowRun = Exclude<FlowView, { kind: 'reading' }>

const refreshFlow = async ($: EngineInterface, polling: Polling): Promise<FlowRun> => {
  const text = TEXT[polling.locale]
  const refreshedAt = await $.clock.now()
  const argv = skillArgv($, ['flow', '--json'])
  const ran = await runSkill($, argv, 60000).catch((error) => ({ exitCode: -1, stdout: '', stderr: text.notRun(argv.join(' '), String(error?.message ?? error)) }))
  const result: FlowRun = ran.exitCode == 3
    ? { kind: 'none' }
    : ran.exitCode == 0
      ? { kind: 'ok', flow: JSON.parse(ran.stdout), refreshedAt }
      : { kind: 'error', message: ran.stderr.trim() || text.exitCode(ran.exitCode), refreshedAt }
  if (result.kind != 'error') await followRoot($, polling, result.kind == 'ok' ? result.flow.root : null)
  await setFlowView($, result)
  return result
}

// 노드 상세의 recover Button. 판정이 resume · restart 인 카드에만 그린다(docs/session-flow-view.md 7절). 결과의 마지막 줄을 상세 아래에 적고 flow 를 다시 읽는다.
// 상세는 보드 모니터에도 있으므로 보드 모니터가 열려 있으면 board 도 다시 읽는다.
const recoverCard = async ($: EngineInterface, polling: Polling, id: number) => {
  const text = TEXT[polling.locale]
  const argv = skillArgv($, ['recover', `k${id}`])
  const ran = await runSkill($, argv, 120000).catch((error) => ({ exitCode: -1, stdout: '', stderr: text.notRun(argv.join(' '), String(error?.message ?? error)) }))
  const lastLine = `${ran.stdout}\n${ran.stderr}`.split('\n').map((line) => line.trim()).filter((line) => line != '').at(-1)
  await setFlowNotice($, { id, text: `${text.exitCode(ran.exitCode)}${lastLine == undefined ? '' : ` · ${lastLine}`}` })
  await refreshFlow($, polling)
  if (await isOpenView($, PANE, PLUGIN)) await refresh($, polling)
}

// 카드 파일을 운영체제의 기본 앱(open)이나 파일 관리자(reveal)로 여는 명령. 앞 명령이 실패하면 다음 명령을 실행한다.
// isExitIgnored: explorer.exe 는 창을 열어도 종료 코드 1 로 끝나므로 종료 코드로 성공을 가르지 않는다.
// 셸(cmd /c start)을 거치지 않는다. 카드 파일 이름은 제목에서 만들므로 & · % · ^ 같은 cmd.exe 의 메타 문자가 들어갈 수 있다(2026-11-27 보안 리뷰).
// 2026-11-27 macOS(open · open -R)만 실행해 확인했다. Windows · WSL · Linux 명령은 각 운영체제의 명령 문서와 freedesktop FileManager1 규격에서 가져왔고 실행하지 않았다.
// Linux 의 reveal 은 FileManager1.ShowItems 를 받는 파일 관리자(Nautilus · Dolphin 등)가 그 파일을 고른 채 열고, 받지 않으면 xdg-open 으로 폴더만 연다.
type FileCommand = { argv: string[]; isExitIgnored?: true }

const fileCommands = (platform: string | undefined, path: string, action: FileAction): FileCommand[] => {
  const folder = path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')))
  if (platform == 'macos') return [{ argv: action == 'open' ? ['open', path] : ['open', '-R', path] }]
  if (platform == 'windows') return [{ argv: action == 'open' ? ['explorer.exe', path] : ['explorer.exe', `/select,${path}`], isExitIgnored: true }]
  if (action == 'open') return [{ argv: ['xdg-open', path] }]
  const uri = `file://${path.split('/').map(encodeURIComponent).join('/')}`
  return [
    { argv: ['dbus-send', '--session', '--print-reply', '--dest=org.freedesktop.FileManager1', '--type=method_call', '/org/freedesktop/FileManager1', 'org.freedesktop.FileManager1.ShowItems', `array:string:${uri}`, 'string:'] },
    { argv: ['xdg-open', folder] },
  ]
}

// WSL 은 Windows 의 explorer.exe 로 연다. 경로는 wslpath -w 로 Windows 경로(\\wsl.localhost\… 또는 C:\…)로 바꾼다.
const wslCommands = async ($: EngineInterface, path: string, action: FileAction): Promise<FileCommand[]> => {
  const converted = await $.process.run(['wslpath', '-w', path])
  const windowsPath = converted.stdout.trim()
  return [{ argv: action == 'open' ? ['explorer.exe', windowsPath] : ['explorer.exe', `/select,${windowsPath}`], isExitIgnored: true }]
}

// 노드 상세의 열기 · 위치 보기 Button. 실패하면 마지막 명령의 오류를 그 카드의 상세 아래에 적는다. 성공하면 아무것도 적지 않는다.
const openCardFile = async ($: EngineInterface, polling: Polling, id: number, path: string, action: FileAction) => {
  const text = TEXT[polling.locale]
  const { platform, isHosted } = await $.session.info()
  if (isHosted) return setFlowNotice($, { id, text: text.fileHosted })
  const commands = platform == 'wsl' ? await wslCommands($, path, action).catch(() => []) : fileCommands(platform, path, action)
  let failure = ''
  for (const command of commands) {
    const ran = await $.process.run(command.argv).catch((error) => ({ exitCode: -1, stdout: '', stderr: String(error?.message ?? error) }))
    if (ran.exitCode == 0 || (command.isExitIgnored && ran.exitCode != -1)) return setFlowNotice($, null)
    failure = text.fileFailed(command.argv[0] ?? '', ran.stderr.trim() || text.exitCode(ran.exitCode))
  }
  await setFlowNotice($, { id, text: failure || text.fileFailed('wslpath', text.exitCode(-1)) })
}

// 주기는 board · flow 가 낸 interval_seconds 다(같은 config 값이다). 보드가 없으면 멈추고(다시 찾는 것은 turn.start 가 한다), 명령이 실패하면 마지막 주기를 그대로 둔다.
const schedule = ($: EngineInterface, polling: Polling, result: BoardRun | FlowRun) => {
  if (result.kind == 'error') return
  const ms = result.kind == 'ok' ? ('board' in result ? result.board : result.flow).interval_seconds * 1000 : 0
  setPeriod($, polling, ms, () => void tick($, polling))
}

// 자기 pane 이나 grid 칸이 열려 있는 view 의 명령만 실행한다. 가려져 있어도 실행하고, 다시 보일 때 view 를 읽은 그림이 다시 그려진다.
// flow 는 보드 모니터의 툴팁 · 상세도 쓰므로 두 view 중 하나라도 열려 있으면 실행한다.
const isOpenView = async ($: EngineInterface, pane: string, memberId: string) => (await $.ui.panes()).some((item) => item.id == pane) || (await readPlacement($, memberId)) != undefined

// 실행기 카드 세션의 outbox 는 pane 이 닫혀 있어도 꺼낸다. 기다리지 않는 것은 그 $.prompt.submit 이 이 세션의 턴이 끝날 때까지 기다릴 수 있기 때문이다.
const tick = async ($: EngineInterface, polling: Polling) => {
  void deliverExecutorOutbox($, polling)
  const isBoardOpen = await isOpenView($, PANE, PLUGIN)
  const results = [
    ...(isBoardOpen ? [await refresh($, polling)] : []),
    ...(isBoardOpen || (await isOpenView($, FLOW_PANE, FLOW_MEMBER)) ? [await refreshFlow($, polling)] : []),
  ]
  const first = results[0]
  if (first) schedule($, polling, first)
}

// locale 명령이 실패하면(node 가 없는 등) en 으로 둔다. 실패한 이유는 다음 board 실행이 pane 에 낸다.
const resolveLocale = async ($: EngineInterface): Promise<Locale> => {
  const ran = await runSkill($, skillArgv($, ['locale']), 30000).catch(() => null)
  const value = ran?.exitCode == 0 ? ran.stdout.trim() : ''
  return value in TEXT ? (value as Locale) : 'en'
}

// 세션 root 와 찾은 보드에 따라 정하는 값(locale · 슬래시 명령 description · 접은 swimlane)을 다시 정한다.
// mod 에는 세션 root 가 바뀐 것을 알리는 이벤트가 없으므로 그 바뀜은 refresh 가 polling.synced 와 비교해 잡는다.
const syncSession = async ($: EngineInterface, polling: Polling, boardRoot: string | null | undefined) => {
  polling.locale = await resolveLocale($)
  await $.command.register({ name: COMMAND, description: TEXT[polling.locale].description })
  await $.command.register({ name: FLOW_COMMAND, description: TEXT[polling.locale].flowDescription })
  await loadCollapsedLanes($)
  await loadFlowSettings($)
  polling.synced = { root: await $.session.root(), boardRoot }
}

// board 를 읽고 주기를 맞춘 뒤, 보드가 있고 grid 칸이 없으면 자기 pane 을 연다. 읽은 결과와 칸을 돌려주고 command.run 이 그 값으로 문구를 고른다.
// 툴팁 · 상세에 쓰는 flow 는 기다리지 않는다. 큰 보드에서 몇 초가 걸리고(2026-11-27 poieve 4.9초), 읽으면 그 그림이 다시 그려진다.
const start = async ($: EngineInterface, polling: Polling) => {
  const result = await refresh($, polling)
  schedule($, polling, result)
  if (result.kind == 'none') return { result, placement: undefined }
  void refreshFlow($, polling)
  const placement = await readPlacement($, PLUGIN)
  if (!placement) await $.ui.open({ id: PANE, title: TITLE })
  return { result, placement }
}

// /kanban-flow: flow 를 읽고 주기를 맞춘 뒤, 보드가 있고 grid 칸이 없으면 세션 흐름 pane 을 연다.
const startFlow = async ($: EngineInterface, polling: Polling) => {
  const result = await refreshFlow($, polling)
  schedule($, polling, result)
  if (result.kind == 'none') return { result, placement: undefined }
  const placement = await readPlacement($, FLOW_MEMBER)
  if (!placement) await $.ui.open({ id: FLOW_PANE, title: FLOW_TITLE })
  return { result, placement }
}

// pane-grid 의 member id 와 그 자리의 자기 pane.
// $ 를 넘기는 함수를 값에 두지 않는다. claude plugin validate(2.1.329)는 $ 를 $.이름(...) 꼴이나 이름 있는 함수의 인자로만 받는다.
type Member = { memberId: string; pane: string; title: string }

const MEMBERS: Member[] = [
  { memberId: PLUGIN, pane: PANE, title: TITLE },
  { memberId: FLOW_MEMBER, pane: FLOW_PANE, title: FLOW_TITLE },
]

// 그 member id 가 그리는 view 의 kind.
const viewKind = async ($: EngineInterface, member: Member) => (member.memberId == PLUGIN ? (await read($, view)).kind : await readFlowKind($))

// pane-grid 가 layout 을 쓸 때마다 member id 마다 실행한다. 칸이 생겼으면 자기 pane 을 닫고, 칸이 없어진 그때만 다시 연다.
// 칸이 없는 채로 배치만 바뀔 때는 열지 않는다. 사람이 닫아 둔 pane 을 다시 열지 않기 위해서다.
const placeOwnPane = async ($: EngineInterface, member: Member, layout: unknown, previous: unknown) => {
  const isPlaced = placementIn(layout, member.memberId) != undefined
  const isOpen = (await $.ui.panes()).some((pane) => pane.id == member.pane)
  if (isPlaced && isOpen) return $.ui.close({ id: member.pane })
  if (isPlaced || isOpen || placementIn(previous, member.memberId) == undefined) return
  const kind = await viewKind($, member)
  if (kind == 'none' || kind == 'reading') return
  await $.ui.open({ id: member.pane, title: member.title })
}

// pane-grid 가 shown 을 쓸 때마다 실행한다. 이 mod 가 grid 칸에 그리고 있을 때만 재생을 멈추거나 다시 시작한다.
const followShown = async ($: EngineInterface, motion: Motion, shown: unknown) => {
  if (motion.requestId == PANE || motion.layout == null) return
  const current = await read($, view)
  if (current.kind != 'ok') return
  const placement = await readPlacement($, PLUGIN)
  const isShown = placement != undefined && placement.requestId == motion.requestId && shown == placement.tab
  await followVisibility($, motion, current.board, isShown)
}

// $.ui.resolve(e) 가 주는 요소 표와 pane 의 글. 아래 그리기 함수들이 drawBoard 에서 받는다.
type Ui = ReturnType<EngineInterface['ui']['resolve']>
type PaneText = (typeof TEXT)[Locale]

// 그릴 너비 · 접은 swimlane 으로 재생 상태를 맞추고 그릴 swimlane 을 돌려준다.
// 차례를 바꾸면 프레임 · 타이머 상태가 바뀐다: columns · collapsed · selected → currentLanes → layout → painted → 재배치 끊기 → syncTimer. legendRows · chartRows 가 쓰는 motion.columns 도 여기서 정한다.
const stageMotion = async ($: EngineInterface, motion: Motion, board: Board, columns: number, hasRaster: boolean) => {
  motion.columns = Math.max(1, columns)
  motion.collapsed = await read($, collapsedLanes)
  motion.selected = await read($, boardSelected)
  const lanes = currentLanes(board, motion)
  const fits = motion.columns <= MAX_RASTER_COLUMNS && lanes.every((item) => item.rows.length <= MAX_RASTER_ROWS)
  motion.layout = hasRaster && fits ? layoutOf(lanes) : null
  motion.painted = new Map(rastersOf(lanes).map(({ key, cells }) => [key, cells]))
  if (motion.layout == null) motion.transition = null
  syncTimer($, motion, board)
  return lanes
}

// 범례 줄: 열마다의 카드 수, 그 아래 run.status 칸의 판정 기호. runColorValue 는 run.status 열의 색이다.
const legendRows = ({ Text }: Ui, board: Board, text: PaneText, columns: number, runColorValue: number) => {
  const prefix = `${board.run_status}: `
  const columnItems: LegendItem[] = board.columns.map((column) => ({ cell: plainCell(columnColor(column.index)), label: `${column.status} ${column.count}` }))
  const verdictItems: LegendItem[] = VERDICTS.map((verdict) => ({ cell: sessionCell(verdict, 0, 0, runColorValue), label: text[verdict] }))
  const legendItem = (item: LegendItem) => <Text><Text {...cellProps(item.cell)}>{item.cell.glyph}</Text><Text dimColor>{item.label} </Text></Text>
  return [
    legendLines('', columnItems, columns).map((items) => <Text wrap="truncate-end">{items.map(legendItem)}</Text>),
    legendLines(prefix, verdictItems, columns).map((items, index) => (
      <Text wrap="truncate-end">
        {index == 0 ? <Text dimColor>{prefix}</Text> : null}
        {items.map(legendItem)}
      </Text>
    )),
  ]
}

// 그래프 줄: 이름(같은 폭으로 맞춤) · sparkline · 요약. sparkline 은 pane 폭에서 이름과 요약을 뺀 만큼 최근 값부터 그린다.
// 그 아래 run.status 카드의 마지막 활동 줄을 둔다. 카드가 없으면 그 줄은 없다.
const chartRows = ({ Text }: Ui, board: Board, text: PaneText, columns: number, refreshedAt: number, runColorValue: number) => {
  const { metrics } = board
  const labelWidth = Math.max(...[text.finishedLabel, text.createdLabel, text.activityLabel].map(displayWidth))
  const label = (name: string) => `${name}${' '.repeat(labelWidth - displayWidth(name))} `
  const totals = windowTotals(metrics)
  const net = totals.created - totals.finished
  const finishedSummary = text.finishedSummary(metrics.days.at(-1)?.finished ?? 0, totals.finished, metrics.window_days)
  const createdSummary = text.createdSummary(metrics.days.at(-1)?.created ?? 0, totals.created, metrics.window_days, `${net > 0 ? '+' : ''}${net}`)
  const lastActivity = metrics.last_activity_at == null ? null : text.age(ageOf(refreshedAt - Date.parse(metrics.last_activity_at)))
  const activitySummary = text.activitySummary(metrics.hours.at(-1) ?? 0, lastActivity)
  const sparkWidth = (summary: string) => Math.max(0, columns - labelWidth - 1 - displayWidth(summary) - 1)
  const { shownDays, dayMax } = sharedDays(metrics.days, [sparkWidth(finishedSummary), sparkWidth(createdSummary)])
  const shownHours = metrics.hours.slice(Math.max(0, metrics.hours.length - sparkWidth(activitySummary)))
  const chartRow = (name: string, values: number[], max: number, color: string | undefined, summary: string) => (
    <Text wrap="truncate-end">
      <Text dimColor>{label(name)}</Text>
      {sparkRuns(sparkline(values, max)).map((run) => <Text color={run.isZero ? undefined : color} dimColor={run.isZero}>{run.text}</Text>)}
      <Text dimColor> {summary}</Text>
    </Text>
  )
  const runColor = cellProps(plainCell(runColorValue)).color
  const running = stalestFirst(metrics.running)
  const runningText = running.map((card) => `k${card.id} ${card.last_activity_at == null ? '-' : text.age(ageOf(refreshedAt - Date.parse(card.last_activity_at)))}`).join(' · ')
  return [
    chartRow(text.finishedLabel, shownDays.map((day) => day.finished), dayMax, 'success', finishedSummary),
    chartRow(text.createdLabel, shownDays.map((day) => day.created), dayMax, undefined, createdSummary),
    chartRow(text.activityLabel, shownHours, Math.max(...shownHours, 0), runColor, activitySummary),
    running.length == 0 ? null : <Text wrap="truncate-end"><Text dimColor>{text.runningPrefix(board.run_status)}</Text>{runningText}</Text>,
  ]
}

// 막대 칸의 카드 hover 묶음. 세션 흐름 view 의 노드(flow-k<id>)와 다른 이름이라 두 pane 의 툴팁이 함께 켜지지 않는다. 묶음은 여러 site 에 걸쳐 켜진다(BoxHoverProps.scope).
const boardScope = (id: number) => `board-k${id}`

// swimlane 하나: 머리 줄(상태 기호 · 접기 기호와 id · 제목 · 끝낸 수/전체 수 · 예상 일수)과 막대. Raster 는 터미널에서만 있고, 없거나 stageMotion 이 layout 을 null 로 정했으면 Text 로 그린다.
// 고른 카드가 접은 swimlane 에 있으면 막대 칸이 없으므로 머리 줄에 `◆ k<id>` 를 덧붙인다. 접힘 상태는 바꾸지 않는다.
const laneBlock = ($: EngineInterface, { Box, Button, Text }: Ui, board: Board, item: LaneFrame, motion: Motion, text: PaneText, windowDays: number, Raster: Elements['terminal']['Raster'] | null) => {
  const { lane, head, rows, isFlashing } = item
  const collapsedCard = motion.collapsed.includes(lane.key) ? lane.cards.find((card) => card.id == motion.selected) : undefined
  const mark = collapsedCard ? selectedCell(board, collapsedCard) : null
  const laneEta = () => {
    if (lane.total - lane.finished <= 0) return ''
    const days = etaDays(lane, windowDays)
    return days == null ? text.etaStalled(windowDays) : text.eta(days)
  }
  const textRows = () => rows.map((row) => <Text wrap="truncate-end">{colorRuns(row).map((run) => <Text color={run.color} backgroundColor={run.backgroundColor}>{run.text}</Text>)}</Text>)
  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        {Raster && motion.layout != null ? <Raster key={headKey(item)} columns={1} rows={1} cells={packCells([[head]])} /> : <Text {...cellProps(head)}>{head.glyph}</Text>}
        <Text> </Text>
        {/* width 0: 제목 길이가 flexbox 의 축소 비율에 들어가면 끝낸 수/전체 수의 폭이 소수점 아래로 줄어 그 글이 다음 줄로 넘어간다. */}
        <Button key={`toggle:${lane.key}`} plain dimColor={!lane.is_running} onPress={() => void toggleLane($, lane.key)}>
          <Text inverse={isFlashing}>{motion.collapsed.includes(lane.key) ? COLLAPSED_GLYPH : EXPANDED_GLYPH} {lane.id == null ? text.noMilestone : `k${lane.id}`}</Text>
        </Button>
        <Box width={0} flexGrow={1}>
          <Text wrap="truncate-end" inverse={isFlashing} dimColor={!lane.is_running}>{lane.id == null ? '' : ` ${lane.title ?? ''}`}</Text>
        </Box>
        {mark ? [<Text> </Text>, <Text {...cellProps(mark)}>{mark.glyph}</Text>, <Text> k{collapsedCard?.id}</Text>] : null}
        <Text dimColor> {lane.finished}/{lane.total}{laneEta()}</Text>
      </Box>
      {rows.length == 0 ? null : Raster && motion.layout != null ? <Raster key={barKey(item)} columns={motion.columns} rows={rows.length} cells={packCells(rows)} /> : textRows()}
    </Box>
  )
}

// 막대 칸 중 카드가 있는 칸의 자리. 줄은 drawBoard 가 그리는 Box 의 맨 위에서 세고, laneTop 은 swimlane 머리 줄의 줄이다.
type CardSpot = { id: number; top: number; left: number }

const cardSpots = (lanes: LaneFrame[], laneTop: number) => lanes.reduce(({ spots, top }: { spots: CardSpot[]; top: number }, item) => ({
  spots: [...spots, ...item.rows.flatMap((row, y) => row.flatMap((cell, x) => (cell.id == null ? [] : [{ id: cell.id, top: top + 1 + y, left: x }])))],
  top: top + 1 + item.rows.length,
}), { spots: [], top: laneTop })

// 자기 pane 과 grid 칸이 함께 쓰는 그리기 함수. requestId 는 그리는 pane 의 id, columns 는 그릴 너비, actions 는 상세의 Button 이 부르는 함수다.
// 그리는 pane 이 바뀌면 앞 pane 의 가려짐(isHidden)을 지운다. 새 pane 이 가려졌는지는 다음 advance 가 다시 정한다.
// 막대 칸의 hover 툴팁과 상세는 flow 명령의 카드 값(readFlowCards)으로 그린다. 그 값이 아직 없으면 툴팁도 상세도 없다.
// Raster 위에 칸마다 빈 Box(1×1)를 겹쳐 hover 묶음에 넣고, 툴팁 안의 Button 으로 상세를 연다. 빈 Box 는 아무것도 그리지 않아 Raster 와 그 blit 이 그대로 보인다.
// Raster 는 칸마다 누르는 것을 받지 않고, Button 은 글자를 그려 칸을 덮으므로 상세를 여는 Button 은 툴팁 안에 둔다.
const drawBoard = async ($: EngineInterface, e: Parameters<EngineInterface['ui']['resolve']>[0], polling: Polling, requestId: string, columns: number, actions: CardActions) => {
  const ui = $.ui.resolve(e)
  const { Box, Text } = ui
  const Raster = e.surface == 'terminal' ? $.ui.resolve(e).Raster : null
  const { motion } = polling
  if (motion.requestId != requestId) motion.isHidden = false
  motion.requestId = requestId
  const text = TEXT[polling.locale]
  const current = await read($, view)
  if (current.kind != 'ok') {
    motion.layout = null
    stopPeriod(motion)
  }
  if (current.kind == 'reading') return <Text dimColor>{text.reading}</Text>
  if (current.kind == 'none') return <Text dimColor>{text.noBoardHere}</Text>
  if (current.kind == 'error') {
    return (
      <Box flexDirection="column">
        <Text color="error">{text.failedAt(clockText(current.refreshedAt))}</Text>
        <Text>{current.message}</Text>
        <Text dimColor>{text.reload(COMMAND)}</Text>
      </Box>
    )
  }
  const { board } = current
  const lanes = await stageMotion($, motion, board, columns, Raster != null)
  const cards = sum(board.columns.map((column) => column.count))
  const milestones = board.lanes.filter((lane) => lane.id != null).length
  const runColorValue = statusColor(board, board.run_status)
  const flowCards = await readFlowCards($)
  const selectedId = await read($, boardSelected)
  const selectedCard = selectedId == null ? undefined : flowCards?.get(selectedId)
  const notice = await read($, boardSearchNotice)
  const legend = legendRows(ui, board, text, motion.columns, runColorValue).flat()
  const charts = chartRows(ui, board, text, motion.columns, current.refreshedAt, runColorValue).filter((row) => row != null)
  // 검색 입력은 머리 줄 바로 아래다. autoFocus 는 이 칸이 키보드를 받을 때(pane 에 포커스 · 클릭)만 그 자리에서 시작하고 prompt 의 키보드를 빼앗지 않는다(InputProps.autoFocus).
  // autoFocus 는 자기 pane(requestId PANE)에서만 준다. grid 칸은 pane-grid 의 grid pane 이 키보드를 받을 때마다 포커스가 여기서 시작해, 사람이 치는 grid hotkey(z · x 등)가 검색 글자가 된다.
  // 2026-12-16 시험 mod 실측(2.1.346): 한 pane 에 hotkey k · z Button 과 Input 을 두면, 포커스가 Input 에 있을 때(autoFocus 든 Tab 이든) k2 는 Input 으로 갔고 hotkey 는 불리지 않았다. 포커스가 없을 때 z 는 hotkey 를 눌렀다.
  // top 의 원소는 한 줄씩이다. cardSpots 가 top.length 로 막대 칸의 줄을 센다.
  const { Input } = ui
  const top = [
    <Text dimColor wrap="truncate-end">{text.header(clockText(current.refreshedAt), cards, milestones, board.interval_seconds)}</Text>,
    <Input key="board-search" label={text.searchLabel} placeholder={text.searchPlaceholder} submitLabel={text.searchSubmit} autoFocus={requestId == PANE ? true : undefined} onSubmit={(value: string) => void searchBoardCard($, value)} />,
    ...(notice ? [<Text color="warning" wrap="truncate-end">{searchNoticeText(text, notice)}</Text>] : []),
    ...legend,
    <Text> </Text>,
    ...charts,
    <Text> </Text>,
  ]
  const { spots, top: lanesEnd } = cardSpots(lanes, top.length)
  const detail = selectedCard ? await cardDetail($, ui, selectedCard, motion.columns, current.refreshedAt, polling.locale, actions) : null
  const totalRows = lanesEnd + (detail ? 1 + detail.height : 0)
  const shown = flowCards == null ? [] : spots.flatMap((spot) => {
    const card = flowCards.get(spot.id)
    return card ? [{ spot, card }] : []
  })
  const triggers = shown.map(({ spot }) => <Box key={`board-hover:k${spot.id}`} position="absolute" top={spot.top} left={spot.left} width={1} height={1} hover={{ scope: boardScope(spot.id) }} />)
  const tooltips = shown.map(({ spot, card }) => cardTooltip(ui, card, { scope: boardScope(spot.id), top: spot.top, left: spot.left, nodeHeight: 1, totalRows, columns: motion.columns }, current.refreshedAt, polling.locale, { key: `board-detail:k${spot.id}`, onPress: () => void selectBoardCard($, spot.id) }))
  return (
    <Box flexDirection="column">
      {top}
      {lanes.map((item) => laneBlock($, ui, board, item, motion, text, board.metrics.window_days, Raster))}
      {triggers}
      {detail ? [<Text> </Text>, ...detail.elements] : null}
      {tooltips}
    </Box>
  )
}

// 타이머는 모듈을 다시 읽으면 엔진이 버린다. 그래서 상태도 register 가 돌 때마다 새로 만든다.
export const register: Register = (on) => {
  const polling: Polling = { timer: null, periodMs: 0, locale: 'en', motion: newMotion(), synced: null, outboxError: null }

  on('session.start', async ($, e, next) => {
    await syncSession($, polling, undefined)
    void start($, polling)
    return next(e)
  })

  // 보드가 없던 세션은 turn 마다 다시 찾는다. `/cd` 로 보드가 있는 디렉터리에 옮겼거나, 그 사이 보드가 이 세션을 메인 세션으로 등록했을 수 있다.
  // mod 에는 디렉터리를 옮긴 것을 알리는 이벤트가 없다(CwdChanged 는 settings 의 hook 이벤트다).
  on('turn.start', async ($, e, next) => {
    if ((await read($, view)).kind == 'none') void start($, polling)
    if ((await readFlowKind($)) == 'none' && (await isOpenView($, FLOW_PANE, FLOW_MEMBER))) void startFlow($, polling)
    return next(e)
  })

  // `/kanban-board k785` 는 pane 을 지금처럼 연 뒤 보드 pane 의 검색 입력과 같은 해석(searchBoardCard)으로 그 카드를 고른다. 인자가 없으면 고르지 않는다.
  on('command.run', { command: COMMAND }, async ($, e) => {
    // 문구는 start 뒤에 고른다. start 의 refresh 가 root 나 찾은 보드가 바뀐 것을 보면 syncSession 이 locale 을 바꾸기 때문이다.
    const { result, placement } = await start($, polling)
    const text = TEXT[polling.locale]
    if (result.kind == 'none') return { text: text.noBoard }
    const opened = placement ? text.inGrid(placement.tab) : result.kind == 'ok' ? text.opened(result.board.root, result.board.interval_seconds) : text.failed(result.message)
    if (e.args.trim() == '') return { text: opened }
    const { notice, selected } = await searchBoardCard($, e.args)
    const searched = [selected == null ? null : text.searchSelected(selected), notice ? searchNoticeText(text, notice) : null].filter((part) => part != null)
    return { text: [opened, ...searched].join('. ') }
  })

  on('command.run', { command: FLOW_COMMAND }, async ($) => {
    const { result, placement } = await startFlow($, polling)
    const text = TEXT[polling.locale]
    if (result.kind == 'none') return { text: text.noBoard }
    if (placement) return { text: text.flowInGrid(placement.tab) }
    return { text: result.kind == 'ok' ? text.flowOpened(result.flow.root) : text.flowFailed(result.message) }
  })

  // 이 세션의 모델(subagent 포함)이 SendMessage 도구로 보낸 메시지를 message-log 명령으로 적는다(docs/session-flow-view.md 3.2 절).
  // origin.kind 가 plugin 인 것($.session.send, 위 outbox 전달)은 적지 않는다. 그 보고는 카드 코멘트에 이미 있다.
  // 보드가 없으면 명령이 종료 코드 3 으로 끝나고 아무것도 적지 않는다. 기록이 실패해도 보낸 결과는 그대로 돌려준다.
  on('session.send', async ($, e, next) => {
    const sent = await next(e)
    if (!sent.isDelivered || e.origin.kind != 'model') return sent
    const input = JSON.stringify(e.agentId == null ? { to: e.to, text: e.text } : { to: e.to, text: e.text, agent_id: e.agentId })
    await $.process.run(skillArgv($, ['message-log', '--session', await $.session.id()]), { cwd: await $.session.root(), stdin: input, timeoutMs: 30000 }).catch(() => null)
    return sent
  })

  // delegate 스킬의 금지 1 을 도구가 지킨다. 판정은 guard 명령이 갖고, 이 훅은 종료 코드만 본다.
  // 1 이면 거절하지 않고 사용자에게 묻는다. 사용자가 직접 하라고 한 작업은 그 질문에서 허용한다. 0 · 3(보드 없음)이면 그대로 넘긴다.
  // guard 를 실행하지 못하면(process.run 이 시작 실패 · 30000 ms 초과로 reject) 엔진은 실패한 훅을 건너뛰어 도구가 그대로 실행되므로, guard.mjs 의 「세션을 찾지 못하면 묻는다(막는 쪽)」와 같게 .catch 에서 묻는다. next 를 이미 불렀으면(판정이 끝났으면) 그 결과를 둔다.
  on('classic.PreToolUse', { tool: GUARDED_TOOLS }, async ($, e, next) => {
    const path = e.tool == 'NotebookEdit' ? e.notebook_path : e.tool == 'Edit' || e.tool == 'Write' ? e.file_path : null
    if (path == null) return next(e)
    const ran = await runSkill($, skillArgv($, ['guard', path, '--session', await $.session.id()]), 30000)
    if (ran.exitCode != 1) return next(e)
    return { ask: ran.stderr.trim() }
  }).catch(($, e, next) => (next.called ? next(e) : { ask: TEXT[polling.locale].notRun(`${SKILL_BIN} guard`, next.error.message ?? next.error.kind) }))

  // 카드 세션의 progress · question · result 보고를 AI 의 판단 없이 메인 세션에 보낸다. uk comment 가 outbox 에 적은 메시지를 그 Bash 호출이 끝난 자리에서 꺼내 보낸다.
  // 2026-11-19 사용자 지시. 그 전에는 uk comment 가 낸 SendMessage 줄을 AI 가 SendMessage 도구로 보내야 했고, rea_cathode 의 카드 k291 세션은 [result] 를 두 번 남기고 한 번도 보내지 않았다.
  // 보낸 결과는 context 로 모델에 붙인다. 모델은 「보냄」 줄을 다시 보내지 않고 「보내지 못함」 줄만 SendMessage 도구로 보낸다.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const result = await next(e)
    if (result.deny != null || !SEND_LINE.test(result.text ?? '')) return result
    const report = await deliverOutbox($, TEXT[polling.locale])
    return report == null ? result : { ...result, context: [...(result.context ?? []), report] }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => drawBoard($, e, polling, PANE, e.props.bodyColumns, { recover: (id) => recoverCard($, polling, id), file: (id, path, action) => openCardFile($, polling, id, path, action) }))

  on('ui.render', { component: 'Pane', requestId: FLOW_PANE }, async ($, e) => drawFlow($, e, polling.locale, e.props.bodyColumns, { recover: (id) => recoverCard($, polling, id), file: (id, path, action) => openCardFile($, polling, id, path, action) }))

  // pane-grid 의 grid pane: 빈 칸의 선택지에 이 mod 의 Button 을 더하고, 자기 칸이 이 pane 에 있으면 그 칸을 그린다(규약 §3.3 · §3.5).
  // pane-grid 보다 먼저 로드되면 fillSlot 이 pane-grid 가 그린 slot 을 채우고, 뒤에 로드되면 `cell:<이름>` Box 를 next(e) 뒤에 덧붙인다.
  // Claude Code 2.1.325 부터 matcher 에 plugin 이 없으면 ui.render 의 plugin 을 이 hook 을 등록한 plugin 으로 채운다. 비교 값은 pane 을 연 plugin 이고
  // grid pane 은 pane-grid 가 열므로, plugin: 'pane-grid' 가 없으면 이 hook 은 grid pane 에서 불리지 않는다(docs/add-pane-grid-cell.md 「Why plugin: 'pane-grid'」).
  // member id 가 두 개(보드 모니터 `uhd-kanban`, 세션 흐름 `uhd-kanban.flow`)라 docs/add-pane-grid-cell.md 「A mod with two or more panes」 대로 member id 마다 앞 member id 가 돌려준 트리에 실행한다.
  // 두 칸 모두 hover 툴팁이 있어 hoversKey Box 를 둔다. pane-grid 0.6.0 은 그 칸이 활성이 아닐 때 제목 줄만 덮는다.
  on('ui.render', { component: 'Pane', requestId: /^grid-/, plugin: 'pane-grid' }, async ($, e, next) => {
    const below = await next(e)
    const { Box, Button } = $.ui.resolve(e)
    const draw = async (memberId: string, columns: number) => (memberId == PLUGIN
      ? [<Box key={hoversKey(PLUGIN)} />, await drawBoard($, e, polling, e.requestId, columns, { recover: (id) => recoverCard($, polling, id), file: (id, path, action) => openCardFile($, polling, id, path, action) })]
      : [<Box key={hoversKey(FLOW_MEMBER)} />, await drawFlow($, e, polling.locale, columns, { recover: (id) => recoverCard($, polling, id), file: (id, path, action) => openCardFile($, polling, id, path, action) })])
    const appended: RenderElement[] = []
    let tree = below
    for (const { memberId } of MEMBERS) {
      const placement = await readPlacement($, memberId)
      tree = offerChoice(tree, memberId, placement, (choice) => <Button key={choice.key} plain label={choice.label} hotkey={choice.hotkey} onPress={() => {}} />)
      appended.push(<Box key={offerKey(memberId)} />)
      if (!placement || placement.requestId != e.requestId) continue
      const columns = placement.columns > 0 ? placement.columns : e.props.bodyColumns
      const cell = <Box key={`cell:${memberId}`} flexDirection="column">{await draw(memberId, columns)}</Box>
      const filled = fillSlot(tree, memberId, cell)
      if (filled) tree = filled
      else appended.push(cell)
    }
    return <Box flexDirection="column">{tree}{appended}</Box>
  })

  // matcher 의 참조는 hooks/pane-grid.ts 의 GRID_LAYOUT · GRID_SHOWN 과 같다. 엔진은 $.state.get 의 참조 상수를 export 하지 못하게 해서 여기 다시 적는다.
  // pane-grid 의 값은 이 mod 의 계약(types/index.d.ts)에 없으므로(결정 9) matcher 를 never 로 넘기고, 엔진이 계약 없는 값의 쓰기에 붙이는 StateWrite 로 읽는다.
  on('state.set', { plugin: 'pane-grid' as never, key: 'layout' as never }, async ($, e, next) => {
    const write = e as StateWrite
    const result = await next(e)
    for (const member of MEMBERS) await placeOwnPane($, member, write.value, write.previous)
    return result
  })

  on('state.set', { plugin: 'pane-grid' as never, key: 'shown' as never }, async ($, e, next) => {
    const write = e as StateWrite
    const result = await next(e)
    await followShown($, polling.motion, write.value)
    return result
  })
}

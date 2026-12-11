// 작업 열마다 카드 수와, milestone 마다 소속 카드(swimlane)를 낸다. run.status 열 카드에는 세션 판정을 붙인다. 보드 모니터 mod 가 monitor.interval_seconds 마다 --json 으로 부른다.
// swimlane 은 카드마다 collection 이 있어야 하고 끝낸 수는 아카이브까지 세므로 readBoard 로 모든 카드를 읽는다.
// metrics 는 pane 의 그래프(처리량 · 유입 · 활동)에 쓰는 값이고, lane 의 recent_finished 는 metrics.window_days 안에 끝난 소속 카드 수다. 세는 규칙은 metrics.mjs 가 갖는다.
// 규칙 검사는 하지 않는다. 위반은 uhd-kanban check 가 알린다.
// lock 안에서 읽는다. 남이 쓰는 중에 읽으면 renumber 의 임시 이름(.renumber-k<id>.md)과 반쯤 쓴 파일을 위반으로 보고 ENOENT 로 죽었다(2026-11-11 실측: renumber 반복 중 check 80번 중 66번 거짓 위반, board --json 100번 중 2번 ENOENT).
// uhd-kanban board [--json]

import { stripControl } from '../control.mjs'
import { viewBoard } from '../edit.mjs'
import { t } from '../i18n.mjs'
import { boardLanes, isWork } from '../lanes.mjs'
import { boardMetrics, recentFinished } from '../metrics.mjs'
import { COLLECTION_TYPE, loadProject, milestoneStatuses } from '../project.mjs'
import { sessionLists } from '../executors/index.mjs'
import { cardSession } from '../sessions.mjs'
import { SWITCH } from '../args.mjs'

// --json 은 제어 문자를 \u001b 로 escape 해서 bin 의 write 를 지나고, pane 이 JSON.parse 로 되돌려 Text 에 넘긴다. 그래서 여기서 뺀다.
const laneTitle = (title) => (typeof title == 'string' ? stripControl(title) : title ?? null)

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { json: SWITCH }, positional: 0 }

export const run = async ({ flags }) => {
  const project = loadProject()
  const { config } = project
  const runStatus = config.run.status
  const board = await viewBoard(project)
  const running = board.cards.filter((card) => card.status == runStatus)
  const lists = sessionLists({ all: true })
  const verdicts = new Map(running.map((card) => [card.id, cardSession(card, lists).verdict]))
  const cardView = ({ id, status }) => (verdicts.has(id) ? { id, status, session: verdicts.get(id) } : { id, status })
  const nowMs = Date.now()
  const { running: runningMilestone } = milestoneStatuses(config)
  const result = {
    root: project.root,
    interval_seconds: config.monitor.interval_seconds,
    run_status: runStatus,
    // index: config.json 의 columns 안의 차례. pane 이 이 값으로 색을 고르므로 milestone 만 받는 열을 빼도 색이 바뀌지 않는다.
    columns: config.columns.flatMap((column, index) => (column.types.some((type) => type != COLLECTION_TYPE)
      ? [{ status: column.status, dir: column.dir, index, count: board.cards.filter((card) => card.status == column.status && isWork(card)).length }]
      : [])),
    metrics: boardMetrics(project, board, nowMs),
    lanes: boardLanes(project, board, verdicts).map(({ milestone, cards, members, finished, total }) => ({
      key: milestone ? `k${milestone.id}` : 'none',
      id: milestone?.id ?? null,
      title: laneTitle(milestone?.data.title),
      status: milestone?.status ?? null,
      is_running: milestone != null && milestone.status == runningMilestone,
      finished,
      total,
      recent_finished: recentFinished(members, nowMs),
      cards: cards.map(cardView),
    })),
  }
  if (flags.json == true) {
    console.log(JSON.stringify(result))
    return 0
  }
  result.columns.forEach((column) => {
    const counts = column.status == runStatus ? Object.entries(Object.groupBy(running, (card) => verdicts.get(card.id))).map(([verdict, cards]) => `${verdict} ${cards.length}`) : []
    console.log(t('board.column', { dir: column.dir, count: column.count, verdicts: counts }))
  })
  result.lanes.forEach((lane) => console.log(t('board.lane', lane)))
  return 0
}

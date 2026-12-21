// 보드를 milestone 마다 묶는다. 보드 모니터의 swimlane(board 명령)과 milestone 어긋남 알림(check 명령)이 함께 쓴다.

import { COLLECTION_TYPE, endedStatuses, initialStatus, milestoneStatuses } from './project.mjs'

export const isWork = (card) => card.data.type != COLLECTION_TYPE

// 막대 칸의 차례: 끝난 열(columns 차례) → 나머지 열의 역순. 끝난 카드가 막대의 왼쪽에 모인다.
// run.status 열 안에서는 세션 판정이 done 인 카드 → live 인 카드 → 나머지 차례다. done 이 in-review 쪽, 나머지가 to-do 쪽이라 막대가 to-do 에서 done 까지 진행 차례로 쌓인다.
const SESSION_ORDER = ['done', 'live']
const finishOrder = (config) => {
  const statuses = config.columns.map((column) => column.status)
  const ended = endedStatuses(config)
  return [...statuses.filter((status) => ended.includes(status)), ...statuses.filter((status) => !ended.includes(status)).reverse()]
}

// 묶음의 진행 정도. milestone 은 열림 · 닫힘만 열로 갖고 진행은 소속 카드의 열에서 계산한다(project.mjs 의 LEGACY_STATUSES planned · active, 0.48.0).
// finished: 소속 카드가 하나 이상이고 모두 끝났다(아카이브 포함). 메인 세션이 목표를 마쳤으면 milestone 을 닫는다.
// not_started: 소속 카드가 모두 활성이고 type 의 처음 열(initial)에 있다. 소속 카드가 없는 milestone 도 여기다.
// started: 나머지.
const progressOf = (config, members, finished) => {
  if (members.length > 0 && finished == members.length) return 'finished'
  return members.every((card) => card.kind == 'active' && card.status == initialStatus(config, card.data.type)) ? 'not_started' : 'started'
}

// verdicts: 카드 id → 세션 판정. board 명령이 넘기고, 넘기지 않으면 열 안의 차례는 보드 차례 그대로다.
// 반환: [{ milestone, cards, members, finished, total, progress }]. 차례는 시작한 milestone(started · finished) → 시작 전 milestone(not_started) → 소속이 없는 카드이고,
// 소속이 없는 묶음의 milestone 은 null 이다. 같은 진행 정도 안에서는 열린 열(columns 의 역순)과 열 안의 차례다. 0.47.0 까지 active 열을 planned 열보다 앞에 둔 차례와 같다.
// cards 는 열 안의 작업 카드이고 members 는 거기에 아카이브한 소속 카드를 더한 것이다. finished · total 은 members 를 센다. 여러 milestone 에 속한 카드는 묶음마다 든다.
// 소속이 없는 묶음은 collection 이 빈 카드다. 닫은 milestone 은 묶지 않으므로 그 milestone 에만 속한 카드는 어느 묶음에도 들지 않는다.
// 그래서 끝나지 않은 소속 카드가 있는 milestone 은 닫지 않고(cards.mjs 의 checkMove), 이미 그런 카드는 milestoneNotices 가 알린다.
export const boardLanes = (project, { cards, archived }, verdicts = new Map()) => {
  const { config } = project
  const ended = endedStatuses(config)
  const rank = (card) => {
    const at = SESSION_ORDER.indexOf(verdicts.get(card.id))
    return at == -1 ? SESSION_ORDER.length : at
  }
  const work = finishOrder(config).flatMap((status) => {
    const inColumn = cards.filter((card) => card.status == status && isWork(card))
    return status == config.run.status ? inColumn.toSorted((a, b) => rank(a) - rank(b)) : inColumn
  })
  const past = archived.filter(isWork)
  const milestones = milestoneStatuses(config).open.toReversed().flatMap((status) => cards.filter((card) => card.status == status && !isWork(card)))
  const collection = (card) => card.data.collection ?? []
  const lane = (milestone, isMember) => {
    const inLane = work.filter(isMember)
    const pastMembers = past.filter(isMember)
    const members = [...pastMembers, ...inLane]
    const finished = pastMembers.length + inLane.filter((card) => ended.includes(card.status)).length
    return { milestone, cards: inLane, members, finished, total: members.length, progress: progressOf(config, members, finished) }
  }
  const lanes = milestones.map((milestone) => lane(milestone, (card) => collection(card).includes(milestone.id)))
    .toSorted((a, b) => Number(a.progress == 'not_started') - Number(b.progress == 'not_started'))
  const rest = lane(null, (card) => collection(card).length == 0)
  return rest.total > 0 ? [...lanes, rest] : lanes
}

// uk check 가 알리는 milestone. finished: 열린 milestone 인데 소속 카드가 모두 끝났다(메인 세션이 닫을지 정한다).
// closedOnly: 끝나지 않은 작업 카드인데 collection 의 milestone 이 모두 닫혔거나 아카이브됐다. 보드 모니터의 어느 행에도 들지 않는다.
// 반환: { finished: [lane], closedOnly: [{ card, milestones }] }. 닫는 열이 없으면 finished 는 빈 목록이다.
export const milestoneNotices = (project, board) => {
  const { open, finished: done } = milestoneStatuses(project.config)
  const ended = endedStatuses(project.config)
  const openIds = new Set(board.cards.filter((card) => !isWork(card) && open.includes(card.status)).map((card) => card.id))
  const collection = (card) => card.data.collection ?? []
  return {
    finished: done == null ? [] : boardLanes(project, board).filter((lane) => lane.milestone != null && lane.progress == 'finished'),
    closedOnly: board.cards
      .filter((card) => isWork(card) && !ended.includes(card.status) && collection(card).length > 0 && !collection(card).some((id) => openIds.has(id)))
      .map((card) => ({ card, milestones: collection(card) })),
  }
}

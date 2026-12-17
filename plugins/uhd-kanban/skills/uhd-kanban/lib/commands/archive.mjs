// archive.columns 열의 카드 중 그 열에 들어간 시각에서 archive.after_days 일이 지난 카드를 `kanban/<archive.dir>/<YYYY-MM>/` 로 옮긴다.
// 들어간 시각은 status_history 의 마지막 항목이다. editBoard 는 위반이 없는 보드에서만 실행되므로 그 항목은 지금 열이다(lib/board.mjs 의 historyProblems).
// status_history 가 없는 카드(그 키보다 먼저 만든 카드)는 completed_at 을 쓰고, 둘 다 없으면 옮기지 않고 알린다.
// completed_at 은 done 같은 resolved 열에만 적히므로(project.mjs 의 completedStatuses) cancelled 카드의 날짜는 status_history 로만 안다.
// 파일 이름의 순서 번호는 들어간 시각의 날짜(이 Mac 의 시간대)로 바뀐다.
// uhd-kanban archive [--dry-run]

import { join, relative } from 'node:path'
import { moveFile } from '../cards.mjs'
import { forgetCards } from '../delivery.mjs'
import { editBoard } from '../edit.mjs'
import { archiveMonth, archivedName, localDate } from '../filename.mjs'
import { lastEntry } from '../history.mjs'
import { t } from '../i18n.mjs'
import { DAY_MS, timeOf } from '../time.mjs'
import { SWITCH } from '../args.mjs'

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { 'dry-run': SWITCH }, positional: 0 }

const enteredAt = (card) => lastEntry(card.data)?.at ?? card.data.completed_at ?? null

export const run = async ({ flags }) => {
  const dryRun = flags['dry-run'] == true
  return editBoard(async ({ project, board }) => {
    const { columns, after_days: afterDays, dir } = project.config.archive
    const targets = board.cards.filter((card) => columns.includes(card.status))
    const missing = targets.filter((card) => enteredAt(card) == null)
    const due = targets.filter((card) => !missing.includes(card) && Date.now() - timeOf(enteredAt(card)) >= afterDays * DAY_MS)
    for (const card of due) {
      const date = localDate(new Date(enteredAt(card)))
      const target = join(project.boardPath, dir, archiveMonth(date), archivedName({ date, id: card.id, title: card.data.title }))
      if (!dryRun) moveFile(project, card.path, target)
      console.log(`${dryRun ? '(dry-run) ' : ''}k${card.id} → ${relative(project.root, target)}`)
    }
    // 아카이브한 카드의 코멘트는 전달하지 않으므로 그 카드의 전달 기록을 지운다(lib/delivery.mjs).
    if (!dryRun) forgetCards(project, due.map((card) => card.id))
    console.log(t(dryRun ? 'archive.summaryDry' : 'archive.summary', { count: due.length, days: afterDays, columns }))
    if (missing.length == 0) return 0
    console.error(t('archive.missing', { paths: missing.map((card) => card.relPath) }))
    return 1
  })
}

// uhd-kanban merge <k id> [--dry-run]
// 메인 세션이 검토한 Claude Code 카드 세션의 worktree 브랜치를 프로젝트 루트 checkout 의 지금 브랜치에 fast-forward 로 합친다.
// 2026-12-11 사용자 결정(카드 세션의 커밋을 main 에 합치는 쪽은 메인 세션의 uk merge). 격리된 카드 세션은 `git -C <공유 checkout>` 을
// 「redirects git to the shared checkout」 으로 거절당해 스스로 합치지 못했다(switch_claude_code_api, peer-bridge-project-structure 세션 보고).
// 카드 세션의 worktree 는 대화 기록의 마지막 cwd 로 찾는다(lib/sessions.mjs 의 cardSession). claude agents --json 의 cwd 는 저장소 root 였다.
// fast-forward 만 한다. 지금 브랜치가 그 브랜치의 조상이 아니면 합치지 않고, 카드 세션이 그 worktree 에서 rebase 하라고 알린다. 충돌을 푸는 것은 변경을 아는 카드 세션의 일이다.
// 합친 커밋은 카드 frontmatter 의 commits 에 더한다(uk flow 가 센다). 카드 이동 · worktree 와 세션 정리는 하지 않는다.

import { realpathSync } from 'node:fs'
import { SWITCH, UsageError, cardId } from '../args.mjs'
import { findCard, updateCard } from '../cards.mjs'
import { editBoard } from '../edit.mjs'
import { ProjectError } from '../errors.mjs'
import { sessionLists } from '../executors/index.mjs'
import { git, gitRun } from '../git.mjs'
import { t } from '../i18n.mjs'
import { linkedWorktree } from '../root.mjs'
import { cardSession } from '../sessions.mjs'

const branchOf = (dir) => {
  const result = gitRun(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
  return result.status == 0 ? result.stdout.trim() : null
}

// ancestor 가 descendant 의 조상(같은 커밋 포함)인가. merge-base --is-ancestor 는 아니면 종료 코드 1 이다.
const isAncestor = (dir, ancestor, descendant) => gitRun(dir, ['merge-base', '--is-ancestor', ancestor, descendant]).status == 0

// 카드 세션이 일한 linked worktree 의 루트와 브랜치. 프로젝트 루트 저장소의 linked worktree 가 아니면 던진다.
const cardWorktree = (project, card, cwd) => {
  if (cwd == null) throw new ProjectError(t('merge.noWorktree', { id: card.id, session: card.data.session }))
  const linked = linkedWorktree(cwd)
  if (linked == null || linked.main != realpathSync.native(project.root)) throw new ProjectError(t('merge.notWorktree', { id: card.id, path: cwd, root: project.root }))
  const branch = branchOf(linked.top)
  if (branch == null) throw new ProjectError(t('merge.detached', { path: linked.top }))
  const changes = git(linked.top, ['status', '--porcelain']).split('\n').filter((line) => line != '')
  if (changes.length > 0) throw new ProjectError(t('merge.dirty', { path: linked.top, count: changes.length }))
  return { path: linked.top, branch }
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { 'dry-run': SWITCH }, positional: 1 }

export const run = async ({ positional, flags }) => {
  if (positional[0] == null) throw new UsageError(t('merge.usage'))
  const id = cardId(positional[0])
  return editBoard(async ({ project, board }) => {
    const card = findCard(board, id)
    if (!card.data.session) throw new ProjectError(t('merge.noSession', { id }))
    if (card.data.session_executor != null) throw new ProjectError(t('merge.executorCard', { id, executor: card.data.session_executor }))
    if (card.status == project.config.run.status) throw new ProjectError(t('merge.running', { id, status: card.status }))
    const { path, branch } = cardWorktree(project, card, cardSession(card, sessionLists({ all: true })).cwd)
    const target = branchOf(project.root)
    if (target == null) throw new ProjectError(t('merge.detached', { path: project.root }))
    if (isAncestor(project.root, branch, 'HEAD')) {
      console.log(t('merge.already', { id, branch, target }))
      return 0
    }
    if (!isAncestor(project.root, 'HEAD', branch)) throw new ProjectError(t('merge.diverged', { id, branch, target, path }))
    const commits = git(project.root, ['rev-list', '--reverse', `HEAD..${branch}`]).trim().split('\n')
    if (flags['dry-run'] == true) {
      console.log(t('merge.dryRun', { id, branch, target, count: commits.length }))
      return 0
    }
    const merged = gitRun(project.root, ['merge', '--ff-only', branch])
    if (merged.status != 0) throw new ProjectError(t('merge.failed', { branch, target, status: merged.status, stderr: (merged.stderr ?? '').trim() || '-' }))
    const recorded = Array.isArray(card.data.commits) ? card.data.commits : []
    updateCard(card, { commits: [...recorded, ...commits.filter((commit) => !recorded.includes(commit))] }, card.body)
    console.log(t('merge.done', { id, branch, target, count: commits.length, head: commits.at(-1).slice(0, 7) }))
    console.log(`# ${t('merge.next', { path })}`)
    return 0
  })
}

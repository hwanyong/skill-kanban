// uhd-kanban merge <k id> [--worktree <path>] [--dry-run]
// 메인 세션이 검토한 카드 세션의 worktree 브랜치를 프로젝트 루트 checkout 의 지금 브랜치에 fast-forward 로 합친다.
// 2026-12-11 사용자 결정(카드 세션의 커밋을 main 에 합치는 쪽은 메인 세션의 uk merge). 격리된 카드 세션은 `git -C <공유 checkout>` 을
// 「redirects git to the shared checkout」 으로 거절당해 스스로 합치지 못했다(switch_claude_code_api, peer-bridge-project-structure 세션 보고).
// 합칠 worktree 는 세 가지 중 앞의 것으로 고른다.
// ① --worktree 를 주면 그 경로다. 브랜치가 worktree-k<id>- 로 시작해야 한다(lib/sessions.mjs 의 worktreeBranchPrefix). 다른 카드의 worktree 를 합치지 않기 위해서다.
// ② 실행기 카드(session_executor 가 있음)는 프로젝트 루트의 git worktree list 에서 브랜치가 worktree-k<id>- 로 시작하고 아직 합치지 않은 것이 하나일 때 그것이다.
//    실행기 카드 세션은 프로젝트 루트를 cwd 로 띄우고 worktree 를 그 이름으로 직접 만든다(lib/prompt.mjs 의 prompt.worktreeAdd). 그래서 대화 기록의 cwd 로 찾지 않는다.
// ③ Claude Code 카드는 대화 기록의 마지막 cwd 다(lib/sessions.mjs 의 cardSession). claude agents --json 의 cwd 는 저장소 root 였다.
// fast-forward 만 한다. 지금 브랜치가 그 브랜치의 조상이 아니면 합치지 않고, 카드 세션이 그 worktree 에서 rebase 하라고 알린다. 충돌을 푸는 것은 변경을 아는 카드 세션의 일이다.
// 합친 커밋은 카드 frontmatter 의 commits 에 더한다(uk flow 가 센다). 카드 이동 · worktree 와 세션 정리는 하지 않는다.

import { realpathSync } from 'node:fs'
import { SWITCH, UsageError, VALUE, cardId, stringFlag } from '../args.mjs'
import { findCard, updateCard } from '../cards.mjs'
import { editBoard } from '../edit.mjs'
import { ProjectError } from '../errors.mjs'
import { sessionLists } from '../executors/index.mjs'
import { git, gitRun, worktrees } from '../git.mjs'
import { t } from '../i18n.mjs'
import { linkedWorktree } from '../root.mjs'
import { cardSession, worktreeBranchPrefix } from '../sessions.mjs'

const branchOf = (dir) => {
  const result = gitRun(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
  return result.status == 0 ? result.stdout.trim() : null
}

// ancestor 가 descendant 의 조상(같은 커밋 포함)인가. merge-base --is-ancestor 는 아니면 종료 코드 1 이다.
const isAncestor = (dir, ancestor, descendant) => gitRun(dir, ['merge-base', '--is-ancestor', ancestor, descendant]).status == 0

// 카드 세션이 일한 linked worktree 의 루트와 브랜치. 프로젝트 루트 저장소의 linked worktree 가 아니면 던진다.
// prefix 를 주면(①②) 브랜치가 그것으로 시작해야 한다. 없는 경로도 linkedWorktree 가 null 이라 merge.notWorktree 로 끝난다.
const cardWorktree = (project, card, cwd, prefix) => {
  if (cwd == null) throw new ProjectError(t('merge.noWorktree', { id: card.id, session: card.data.session }))
  const linked = linkedWorktree(cwd)
  if (linked == null || linked.main != realpathSync.native(project.root)) throw new ProjectError(t('merge.notWorktree', { id: card.id, path: cwd, root: project.root }))
  const branch = branchOf(linked.top)
  if (branch == null) throw new ProjectError(t('merge.detached', { path: linked.top }))
  if (prefix != null && !branch.startsWith(prefix)) throw new ProjectError(t('merge.otherCard', { id: card.id, path: linked.top, branch, prefix }))
  const changes = git(linked.top, ['status', '--porcelain']).split('\n').filter((line) => line != '')
  if (changes.length > 0) throw new ProjectError(t('merge.dirty', { path: linked.top, count: changes.length }))
  return { path: linked.top, branch }
}

// 실행기 카드의 worktree(②). 브랜치가 prefix 로 시작하는 것 중 prunable(디렉터리를 지웠다)과 이미 지금 브랜치의 조상인 것(합쳤다)을 뺀다.
// 하나일 때만 고른다. 없거나 여럿이면 어느 것을 합칠지는 메인 세션이 카드의 [result] 코멘트를 읽고 --worktree 로 정한다.
const executorWorktree = (project, card, prefix) => {
  const ref = `refs/heads/${prefix}`
  const candidates = worktrees(project.root)
    .filter((entry) => entry.branch != null && entry.branch.startsWith(ref) && !entry.prunable && !isAncestor(project.root, entry.branch, 'HEAD'))
    .map((entry) => ({ path: entry.path, branch: entry.branch.slice('refs/heads/'.length) }))
  if (candidates.length == 0) throw new ProjectError(t('merge.noCandidate', { id: card.id, prefix, root: project.root }))
  if (candidates.length > 1) throw new ProjectError(t('merge.candidates', { id: card.id, prefix, worktrees: candidates }))
  return candidates[0].path
}

// 합칠 worktree 의 디렉터리와 브랜치 접두어 검사(파일 머리의 ①②③). ③ 은 대화 기록이 그 세션의 것이므로 접두어를 보지 않는다.
const chooseWorktree = (project, card, given) => {
  const prefix = worktreeBranchPrefix(card.id)
  if (given != null) return { dir: given, prefix }
  if (card.data.session_executor != null) return { dir: executorWorktree(project, card, prefix), prefix }
  return { dir: cardSession(card, sessionLists({ all: true })).cwd, prefix: null }
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { 'dry-run': SWITCH, worktree: VALUE }, positional: 1 }

export const run = async ({ positional, flags }) => {
  if (positional[0] == null) throw new UsageError(t('merge.usage'))
  const id = cardId(positional[0])
  return editBoard(async ({ project, board }) => {
    const card = findCard(board, id)
    if (!card.data.session) throw new ProjectError(t('merge.noSession', { id }))
    if (card.status == project.config.run.status) throw new ProjectError(t('merge.running', { id, status: card.status }))
    const { dir, prefix } = chooseWorktree(project, card, stringFlag(flags, 'worktree'))
    const { path, branch } = cardWorktree(project, card, dir, prefix)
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

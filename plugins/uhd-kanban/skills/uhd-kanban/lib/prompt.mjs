// claude --bg 세션에 넘길 프롬프트. 카드 본문(`## Comments` 앞)을 그대로 앞에 두고, 카드를 다루는 명령을 뒤에 붙인다.
// 뒤에 붙이는 글은 보드의 locale(config.json)로 쓴다. 명령을 부른 터미널의 언어가 아니라 카드 세션이 읽을 언어다.
// ultracode 카드는 본문 첫 줄이 ultracode 이므로 프롬프트 첫 줄도 ultracode 다. 뒤에 붙이는 글에는 그 낱말을 넣지 않는다.

import { join } from 'node:path'
import { commentKey } from './delivery.mjs'
import { kindText, t, translator } from './i18n.mjs'
import { ProjectError } from './errors.mjs'
import { finishStatus } from './project.mjs'
import { BOARD_DIR } from './root.mjs'
import { sessionName, worktreeBranchPrefix } from './sessions.mjs'

// [result] 를 남긴 뒤 카드를 run.finish 의 열로 옮기라는 줄. 그 type 이 run.finish 에 없으면 옮기지 않고 메인 세션이 옮긴다.
const finishLine = (project, card, cli) => {
  const status = finishStatus(project.config, card.data.type)
  if (status == null) return ''
  return translator(project.locale)('prompt.finish', { cli, id: card.id, status })
}

// 세션이 Bash 로 그대로 실행하는 명령의 인자 하나. 셸이 따로 읽는 글자가 없으면 그대로 두고, 있으면 작은따옴표로 감싼다(Python shlex.quote 와 같은 규칙).
// 그래서 보통 경로는 0.39.0 까지의 출력과 같고, 공백이나 따옴표가 든 경로도 한 인자로 읽힌다.
export const shellQuote = (value) => (/^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`)

const cliFor = (skillRoot) => `node ${shellQuote(join(skillRoot, 'bin', 'uhd-kanban.mjs'))}`

// 받는 세션이 코멘트를 읽는 uk inbox 명령. refs 는 commentKey 목록이다.
// key 는 부른 세션의 디렉터리에서 찾는 보드가 아닌 보드의 boardKey 다(lib/recipients.mjs). 세션에 넣는 알림은 루트 대신 이 값을 적는다.
// board 는 보드 루트다. peer-bridge 피어인 메인에 보내는 알림(lib/bridge.mjs)만 쓴다. 그 루트는 그 메인을 등록한 보드의 것이다.
export const inboxReadCommand = (skillRoot, name, { board = null, key = null, refs = [] } = {}) =>
  [cliFor(skillRoot), 'inbox', shellQuote(name), ...(board == null ? [] : ['--board', shellQuote(board)]), ...(key == null ? [] : ['--board-key', key]), ...(refs.length == 0 ? [] : ['--refs', refs.join(',')])].join(' ')

// 세션에 넣는 코멘트 알림(docs/comment-delivery.md 4절 불변식 2). uk 가 검사한 값(카드 id · 코멘트 번호 · kind · 보낸 이름)과 읽을 명령만 적고 코멘트 글은 넣지 않는다.
// 글은 받는 세션이 --refs 를 준 uk inbox 의 stdout 으로 읽는다. --refs 는 「답함」과 상관없이 그 코멘트를 내므로, 답함 판정(lib/commands/inbox.mjs)이 틀려도 전달한 코멘트를 읽는다.
// delivered 는 lib/delivery.mjs 의 pending 이 낸 { items, earlier } 다. 쓰는 곳은 uk inbox --pull · --turn 의 stdout 과 uk run · uk recover 의 프롬프트이고, 보드의 locale 로 쓴다.
// key 는 받는 세션의 디렉터리에서 찾는 보드가 아닐 때 그 보드의 boardKey 다. 읽을 명령에 --board-key 로 적는다.
export const deliveryText = (project, skillRoot, name, { items, earlier }, key = null) => {
  const text = translator(project.locale)
  const lines = earlier.length == 0 ? [] : [text('delivery.earlier', { name, count: earlier.length, command: inboxReadCommand(skillRoot, name, { key }) })]
  if (items.length == 0) return lines.join('\n')
  const refs = items.map(({ card, comment }) => commentKey(card, comment))
  const refLines = items.map(({ card, comment }) => `- k${card.id} c${comment.n} [${kindText(comment.kind, project.locale)}] from=${comment.from}`)
  return [...lines, text('delivery.items', { name, count: items.length, command: inboxReadCommand(skillRoot, name, { key, refs }) }), ...refLines].join('\n')
}

// 프롬프트 끝에 붙이는 코멘트 알림. 전달할 코멘트가 없으면 빈 글이다.
const commentsBlock = (project, skillRoot, name, items) => (items.length == 0 ? '' : `\n\n${deliveryText(project, skillRoot, name, { items, earlier: [] })}`)

// 카드 파일의 글로브. 카드를 옮기면 열 디렉터리와 순서 번호가 바뀌므로 경로 대신 이것을 준다.
// 순서 번호 자리는 order.width 자리 숫자로 고정한다. `*-k<id>-*.md` 는 제목에 그 id 를 적은 다른 카드(`0020-k2-k1-후속.md`)와도 맞고,
// 글로브 문법으로는 「길이가 정해지지 않은 숫자」를 적을 수 없다. 아카이브한 카드(`<YYYY-MM-DD>-k<id>-…`)와는 맞지 않는다.
const cardGlob = (project, card) => join(project.root, BOARD_DIR, '*', `${'[0-9]'.repeat(project.config.order.width)}-k${card.id}-*.md`)

// Claude Code 카드 세션에 주는 시작 커밋 줄. 세션은 EnterWorktree 로 worktree 를 만들고(switch_claude_code_api k10 의 대화 기록: 두 번째 도구 호출이 EnterWorktree)
// 그 시작 커밋은 --settings 의 worktree.baseRef(lib/session-settings.mjs)가 정한다. 이 줄은 그 worktree 에 run 할 때의 HEAD 가 있는지 세션이 확인하게 한다.
// 격리된 세션은 `git -C <공유 checkout>` 을 거절당해 main 에 합치지 못했으므로(같은 날 보고) 합치는 것은 메인 세션의 uk merge 라고 함께 적는다.
// 검사는 그 명령 하나로 실행하라고 적는다. 2026-12-12 haiku 세션(2.1.341, EnterWorktree 로 격리)에서 단독 명령과 `&& echo ok` 는 실행됐고,
// `; echo rc=$?` 를 붙인 형태는 「names git in a form too complex to verify」로 거절됐다. 단독 명령은 조상이면 출력 없이, 아니면 도구 결과 `Exit code 1` 로 끝났다.
// 0.29.0 의 문구로 띄운 switch_claude_code_api k13 은 `; echo rc=$?` 를 붙여 거절당하고 rev-parse 비교로 대신했다.
// commit 이 null 이면(git 저장소가 아니거나 커밋이 없음) 줄을 넣지 않는다.
const worktreeLine = (project, card, commit, cli) => (commit == null ? '' : translator(project.locale)('prompt.worktree', { commit, cli, id: card.id }))

// 실행기 카드 세션(service: 태그)에 주는 worktree 줄. 실행기 카드 세션은 프로젝트 루트를 cwd 로 띄우므로(lib/commands/run.mjs 가 launchCard 에 project.root 를 넘긴다)
// 세션이 worktree 를 만들지 않으면 프로젝트 루트 checkout 의 파일을 고친다. 그래서 만드는 명령 · 경로 · 브랜치 이름을 이 줄이 정한다.
// 브랜치 접두어(lib/sessions.mjs 의 worktreeBranchPrefix)는 uk merge 가 그 카드의 worktree 를 고르는 기준이다. 경로는 [progress] · [result] 에 적게 해 메인 세션이 --worktree 로 준다.
// commit 이 null 이면(git 저장소가 아니거나 커밋이 없음) 줄을 넣지 않는다.
const worktreeAddLine = (project, card, commit, cli) => (commit == null ? '' : translator(project.locale)('prompt.worktreeAdd', {
  commit,
  root: project.root,
  dir: join(project.root, '.claude', 'worktrees', sessionName(card.id)),
  branch: worktreeBranchPrefix(card.id),
  cli,
  id: card.id,
}))

// service 는 카드의 service: 태그 값이다(profiles.mjs 의 runSpec). 있으면 실행기 카드 세션이라 시작 커밋 줄 대신 worktree 를 만드는 줄을 넣는다.
// commit 은 run 을 부를 때 프로젝트 루트의 HEAD(lib/git.mjs 의 headCommit)다.
// items 는 그 카드 세션 앞으로 온 코멘트(lib/delivery.mjs 의 addressed)다. 새 대화는 아무 코멘트도 보지 않았으므로 모두 적는다.
export const startPrompt = (project, card, { skillRoot, reportTo, service, commit, items }) => {
  const main = card.main.trim()
  if (main == '') throw new ProjectError(t('prompt.emptyBody', { id: card.id }))
  const cli = cliFor(skillRoot)
  const text = translator(project.locale)
  return text('prompt.start', {
    main,
    id: card.id,
    glob: cardGlob(project, card),
    root: project.root,
    cli,
    reportTo,
    session: sessionName(card.id),
    delivery: text('prompt.delivery'),
    finish: finishLine(project, card, cli),
    worktree: service == null ? worktreeLine(project, card, commit, cli) : worktreeAddLine(project, card, commit, cli),
    comments: commentsBlock(project, skillRoot, sessionName(card.id), items),
  })
}

// 검토에서 돌아온 카드는 [result] 뒤의 코멘트가 고칠 것이다.
// 실행기 카드(session_executor 가 있음)는 프로젝트 루트를 --cwd 로 띄우고 worktree 는 세션이 git worktree add 로 따로 만든다(prompt.worktreeAdd).
// 그래서 recover 가 다시 띄우는 디렉터리가 그 worktree 가 아닐 수 있으므로, 첫 [progress] 에 적은 worktree 에서 고치라는 줄을 붙인다.
// commit 은 recover 를 부를 때 프로젝트 루트의 HEAD(lib/git.mjs 의 headCommit)다. null 이면 git 저장소가 아니므로 그 줄을 넣지 않는다.
// items 는 그 카드 세션의 전달 기록에 없는 코멘트(lib/delivery.mjs 의 pending)다.
export const resumePrompt = (project, card, { skillRoot, commit, items }) => {
  const text = translator(project.locale)
  return text('prompt.resume', {
    cli: cliFor(skillRoot),
    session: sessionName(card.id),
    glob: cardGlob(project, card),
    worktree: card.data.session_executor != null && commit != null ? text('prompt.resumeWorktree') : '',
    finish: finishLine(project, card, cliFor(skillRoot)),
    comments: commentsBlock(project, skillRoot, sessionName(card.id), items),
  })
}

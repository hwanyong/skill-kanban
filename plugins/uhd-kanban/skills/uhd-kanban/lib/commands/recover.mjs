// run.status 열의 카드마다 세션 상태를 보고, 멈춘 세션을 카드의 실행기로 이어 간다(Claude Code 는 `claude --bg --resume <session>`). 판정은 sessions.mjs 의 cardSession 이다.
// id 로 준 카드가 다른 열(검토에서 돌아온 in-review 카드 등)에 있으면 이어 갈 때 run 과 같이 run.status 열로 옮긴다. 그래야 run.max_parallel 이 그 세션을 센다.
// 2026-10-29 실측: `--bg --resume` 은 이전 대화를 이어받은 새 session id 로 떴다. 그래서 카드의 session 을 새 id 로 고쳐 적는다.
// 체크포인트는 카드의 [progress] 코멘트다. 이어 간 세션에 그 코멘트를 읽으라고 프롬프트로 준다.
// 그 카드 세션의 전달 기록(lib/delivery.mjs)에 없는 코멘트의 번호와 읽을 명령을 프롬프트 끝에 적고, 띄운 뒤 기록에 더한다. 이어 간 세션은 같은 대화라 기록을 이어 쓴다.
// 기록이 없으면 지금 코멘트를 하나씩 적지 않고 기록한다. 프롬프트가 이미 마지막 [progress] 뒤의 코멘트를 읽으라고 한다.
// uhd-kanban recover [<k id>…] [--dry-run] [--force]   id 를 주지 않으면 run.status 열의 카드 전부.
// --force 는 끝난(state done) 세션도 이어 간다. 세션이 끝났는데 카드에 작업이 남은 때다. 이어 감 판정과 같이 run.max_parallel 에 센다.
// 재부팅으로 pid 없이 state failed 가 된 세션은 --force 없이 이어 간다(lib/executors/claude-code.mjs 의 classify).

import { relative } from 'node:path'
import { SWITCH, cardId } from '../args.mjs'
import { assignCard, launchCard } from '../assign.mjs'
import { checkMove, findCard } from '../cards.mjs'
import { readBoard } from '../board.mjs'
import { USER } from '../comments.mjs'
import { editBoard } from '../edit.mjs'
import { t, translator } from '../i18n.mjs'
import { reportName } from '../main.mjs'
import { CALLER_EXECUTOR, executorFor, sessionLists } from '../executors/index.mjs'
import { candidateProblems, candidateSpec, choiceOf, profilesName, routeOf, runSpec, serviceOf } from '../profiles.mjs'
import { ProjectError } from '../errors.mjs'
import { ROUTE_MARK } from '../services.mjs'
import { maxParallel } from '../project.mjs'
import { resumePrompt } from '../prompt.mjs'
import { headCommit } from '../git.mjs'
import { cardSession, hasRoom, runningCards, sessionName } from '../sessions.mjs'
import { deliver, pending, turnCommand } from '../delivery.mjs'

// 이어 가지 않는 판정. 메시지는 recover.<판정> 키에 있다.
const SKIPPED = ['live', 'pending', 'done', 'unknown']

// card 를 status 열로 옮길 수 없으면 그 이유. 세션을 띄우기 전에 보고, 옮길 수 없는 카드는 띄우지 않는다.
const movable = (project, board, card, status) => {
  try {
    checkMove(project, board, card, status)
    return null
  } catch (error) {
    if (!(error instanceof ProjectError)) throw error
    return error.message
  }
}

// card 의 실행 인자(profiles.mjs 의 runSpec · candidateSpec)와 실행 설정(그 카드 실행기의 launchSettings).
// 프로필이나 settings 가 틀린 카드는 그 카드 하나의 실패로 보고 다음 카드로 넘어가려고 오류 문구를 돌려준다.
// 세션을 띄운 서비스(session_service, 없으면 Claude Code)와 지금 service: 태그가 다르면 이어 가지 않는다. 이어 가기는 띄운 실행기만 할 수 있다.
// 같으면 executorFor 의 실행기가 그 세션을 띄운 실행기이고, 그 실행기로 띄우지 못하면 executorFor 가 던진다.
// route 카드(service:@<route>)는 후보를 다시 고르지 않고 uk run 이 적은 고른 후보(choiceOf: session_service · session_model · session_effort)로 run 값을 만든다.
// 그 기록이 없으면 route 가 아닌 태그로 띄운 세션이므로 서비스가 바뀐 것과 같이 알린다. 기록한 uk 프로필 · effort 가 지금 표에 없으면 그 카드 하나의 문제다.
// route 태그를 뺀 카드에는 기록이 없다(uk set 이 지운다). 그 카드는 route 가 아닌 카드와 같이 session_service 와 지금 태그로 본다.
// 반환의 choice 는 assignCard 에 넘겨 기록을 다시 적는 값이고, route 카드가 아니면 null 이다.
const specOf = (project, card) => {
  const recorded = card.data.session_service ?? null
  const route = routeOf(card)
  const choice = route == null ? null : choiceOf(card)
  const current = route == null ? serviceOf(card) : `${ROUTE_MARK}${route}`
  if (route == null ? recorded != current : choice == null) return { problem: t('recover.serviceChanged', { recorded, current, id: card.id }) }
  const problems = choice == null ? [] : candidateProblems(project.profiles, choice, profilesName(project))
  if (problems.length > 0) return { problem: t('recover.choiceInvalid', { id: card.id, problems }) }
  try {
    const spec = choice == null ? runSpec(card, project) : candidateSpec(project, choice)
    const executor = executorFor(spec.service)
    return { spec, choice, settings: executor.launchSettings(project, spec) }
  } catch (error) {
    if (!(error instanceof ProjectError)) throw error
    return { problem: error.message }
  }
}

// 이어 갈 세션을 띄운다(lib/assign.mjs 의 launchCard). 띄우지 못하면(실행 파일이 PATH 에 없음 · 띄우기 명령의 실패) 그 카드 하나의 실패로 보고
// 다음 카드로 넘어가려고 오류 문구를 돌려준다. 실패 이유는 실행기 · 서비스마다 달라서(예: 한 서비스의 CLI 만 PATH 에 없음) 한 카드에서 멈추면 열의 다른 카드를 이어 가지 못한다.
const relaunch = async (...args) => {
  try {
    return { launched: await launchCard(...args) }
  } catch (error) {
    if (!(error instanceof ProjectError)) throw error
    return { problem: error.message }
  }
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { 'dry-run': SWITCH, force: SWITCH }, positional: Infinity }

export const run = async ({ positional, flags }, { skillRoot }) => {
  const ids = positional.map((ref) => cardId(ref))
  const dryRun = flags['dry-run'] == true
  const force = flags.force == true
  return editBoard(async ({ project, board }) => {
    const status = project.config.run.status
    const targets = ids.length > 0 ? ids.map((id) => findCard(board, id).id) : board.cards.filter((card) => card.status == status).map((card) => card.id)
    const lists = sessionLists({ all: true })
    const callers = lists(CALLER_EXECUTOR)
    const from = reportName(project, callers) ?? USER
    const counts = { live: 0, pending: 0, done: 0, unknown: 0, resumed: 0, waiting: 0, failed: 0 }
    // run.status 열에서 멈춘(restart) 세션은 이미 센 것을 바꿔 띄우므로 수가 늘지 않는다. 그 밖의 이어 가는 세션은 하나씩 늘린다.
    let running = runningCards(project, board, lists).length
    for (const id of targets) {
      // 앞 카드를 옮기면서 열을 다시 매겼으면 이 카드의 경로도 바뀌었으므로 차례마다 보드를 다시 읽는다.
      const current = await readBoard(project)
      const card = findCard(current, id)
      const sessionId = card.data.session
      const found = cardSession(card, lists)
      const { executor, session, transcript, otherHost } = found
      // 세션이 일하던 디렉터리(worktree)에서 이어 간다. root 에서 이어 가면 대화가 root 로 복사되고 세션이 root 에서 파일을 고친다(sessions.mjs 의 lastTurn).
      const cwd = found.cwd ?? project.root
      const verdict = force && found.verdict == 'done' ? 'resume' : found.verdict
      if (verdict == 'none') {
        counts.failed += 1
        console.log(t('recover.noSession', { id: card.id }))
        continue
      }
      if (SKIPPED.includes(verdict)) {
        counts[verdict] += 1
        console.log(`k${card.id} ${verdict != 'unknown' ? t(`recover.${verdict}`) : otherHost && session?.remote == null ? t('recover.otherHost', { host: otherHost }) : executor.unknownNote(session)}: ${sessionId} state=${session?.state ?? '-'} status=${session?.status ?? '-'} pid=${session?.pid ?? '-'}`)
        continue
      }
      // 다른 기계의 세션은 끝났어도 대화 기록과 서비스 세션이 그 기계에 있어 여기서 이어 가지 못한다. remote 가 있는 항목은 실행기가 그 기계에서 이어 간다(docs/executor-contract.md 2.3절).
      const unresumable = otherHost && session?.remote == null ? t('recover.otherHostEnded', { host: otherHost }) : !transcript ? executor.transcriptMissing(sessionId) : session ? executor.resumeProblem(session) : null
      if (unresumable) {
        counts.failed += 1
        console.log(t('recover.unresumable', { id: card.id, reason: unresumable }))
        continue
      }
      const counted = verdict == 'restart' && card.status == status
      if (!counted && !hasRoom(project, running)) {
        counts.waiting += 1
        console.log(t('recover.waiting', { id: card.id, max: maxParallel(project.config) }))
        continue
      }
      const moveProblem = card.status == status ? null : movable(project, current, card, status)
      if (moveProblem) {
        counts.failed += 1
        console.log(t('recover.cannotMove', { id: card.id, status, problem: moveProblem }))
        continue
      }
      const { spec, choice, settings, problem } = specOf(project, card)
      if (problem) {
        counts.failed += 1
        console.log(t('recover.cannotRun', { id: card.id, problem }))
        continue
      }
      const launch = { name: sessionName(card.id), resume: sessionId, model: spec.model, effort: spec.effort, settings, turn: turnCommand(skillRoot, card.id) }
      const comments = pending(project, current, launch.name)
      const tr = translator(project.locale)
      const why = verdict == 'restart' ? tr('recover.whyRestart', { startedAt: executor.startedAt(session), toolPending: found.toolPending }) : session ? `state ${session.state}${found.verdict == 'done' ? ', --force' : ''}` : tr('recover.whyMissing', { list: executor.cli.list })
      if (dryRun) {
        if (!counted) running += 1
        counts.resumed += 1
        console.log(`(dry-run) k${card.id} ${why} → ${cwd == project.root ? '' : `cd ${relative(project.root, cwd)}; `}${verdict == 'restart' ? `${executor.stopCommand(session)}; ` : ''}${executor.command(launch, cwd)}${card.status == status ? '' : ` · ${card.status} → ${status}`}`)
        continue
      }
      if (verdict == 'restart') executor.stop(session)
      const { launched, problem: launchProblem } = await relaunch(project, callers, executor, launch, resumePrompt(project, card, { skillRoot, commit: headCommit(project.root), items: comments.items }), cwd)
      if (launchProblem) {
        counts.failed += 1
        console.log(t('recover.cannotRun', { id: card.id, problem: launchProblem }))
        continue
      }
      deliver(project, launch.name, [...comments.earlier, ...comments.items])
      if (!counted) running += 1
      counts.resumed += 1
      const { shortId, session: resumed, isConfirmed } = launched
      const text = tr('recover.assigned', { why, resume: executor.cli.resume, sessionId, resumed: resumed?.sessionId ?? `${shortId}(${tr('recover.notFound', { list: executor.cli.list })})` })
      const moved = assignCard(project, current, card, status, { executor, service: spec.service, choice, from, text, session: resumed })
      console.log(`k${card.id} ${t('recover.resumed', { why })}: ${shortId} ${resumed?.sessionId ?? ''}${moved ? ` ${card.status} → ${status}: ${relative(project.root, moved.path)}` : ''}`)
      if (!isConfirmed && resumed) console.log(executor.unconfirmedNote(card.id, resumed))
    }
    console.log(t(dryRun ? 'recover.summaryDry' : 'recover.summary', { total: targets.length, ...counts }))
    return counts.failed + counts.waiting + counts.unknown > 0 ? 1 : 0
  })
}

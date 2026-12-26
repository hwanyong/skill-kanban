// 카드 본문을 프롬프트로 카드의 실행기(lib/executors/index.mjs)로 세션을 띄우고, 카드를 run.status 열로 옮기고, session 에 세션 id 를 적는다.
// 카드 세션이 보고할 이름은 lib/main.mjs 의 reportName 이다. 등록된 메인 세션이 부르면 역할 이름 main 이다.
// 모델 · effort 는 카드의 model: · effort: 태그를 프로필 표(profiles.json, 형식 2 · 3 보드는 profiles.v2.json)로 바꾼 값이다. 태그가 없으면 그 서비스의 기본값이다. 세션 이름은 k<id> 다.
// run.env 와 settings 파일을 넘기는 방법은 실행기의 launchSettings · launch 가 갖는다. Claude Code 는 settings 파일과 run.env 를 합쳐 --settings 로 넘긴다(lib/session-settings.mjs).
// [assign] 코멘트에 model · effort 와 함께 그 settings 파일 경로를 적는다.
// route 카드(service:@<route>)는 lock 밖에서 그 route 의 후보마다 pbridge doctor 를 실행해 첫 후보를 고르고(lib/routes.mjs), lock 안에서 카드의 route 와 후보 목록이
// 고를 때와 같은지 다시 본 뒤 그 후보로 띄운다. 고른 후보는 카드 frontmatter 의 session_model · session_effort 에, 고른 후보와 넘어간 후보는 [assign] 코멘트에 적는다.
// 프롬프트 끝에 그 카드 세션 앞으로 온 코멘트의 번호와 읽을 명령을 적고(lib/prompt.mjs 의 deliveryText), 띄운 뒤 그 카드 세션의 전달 기록을 그 코멘트로 바꾼다(lib/delivery.mjs).
// 새 대화는 앞 세션이 받은 코멘트를 보지 않았으므로 기록을 이어 쓰지 않는다. 띄우기 전에 남긴 코멘트도 이렇게 전달한다.
// 카드의 앞 세션이 다른 기계에서 띄운 것이고 그 기계의 상태를 여기서 확인하지 못하면(cardSession 의 otherHost 나 항목의 remote 가 있는 unknown) 띄우지 않는다. --assume-ended 는 사람이 그 세션이 끝났다고 확인했을 때 이 검사만 건너뛴다.
// 그 기계가 꺼졌거나 없어졌을 때 카드를 다시 실행할 방법이 이것이다. --force 에 넣지 않는 것은 의존성을 건너뛰려던 사람이 같은 카드의 세션을 둘 띄우지 않게 하려는 것이다.
// uhd-kanban run <k id> [--dry-run] [--force] [--assume-ended]   --force 는 의존성 검사를 건너뛴다.

import { relative } from 'node:path'
import { SWITCH, UsageError, cardId } from '../args.mjs'
import { assignCard, launchCard } from '../assign.mjs'
import { checkMove, findCard } from '../cards.mjs'
import { USER } from '../comments.mjs'
import { addressed, deliver, turnCommand } from '../delivery.mjs'
import { editBoard } from '../edit.mjs'
import { forceNote, t, translator } from '../i18n.mjs'
import { reportName } from '../main.mjs'
import { CALLER_EXECUTOR, executorFor, sessionLists } from '../executors/index.mjs'
import { runSpec } from '../profiles.mjs'
import { assertSameRoute, choiceLines, chooseRoute } from '../routes.mjs'
import { ProjectError } from '../errors.mjs'
import { UNLIMITED, maxParallel } from '../project.mjs'
import { startPrompt } from '../prompt.mjs'
import { headCommit } from '../git.mjs'
import { RUNNING_VERDICTS, cardSession, hasRoom, runningCards, sessionName } from '../sessions.mjs'

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { 'dry-run': SWITCH, force: SWITCH, 'assume-ended': SWITCH }, positional: 1 }

export const run = async ({ positional, flags }, { skillRoot }) => {
  if (positional[0] == null) throw new UsageError(t('run.usage'))
  const id = cardId(positional[0])
  const force = flags.force == true
  const dryRun = flags['dry-run'] == true
  const chosen = await chooseRoute(id, { dryRun })
  const routeLines = chosen == null ? [] : choiceLines(chosen)
  routeLines.forEach((line) => console.log(line))
  return editBoard(async ({ project, board }) => {
    const card = findCard(board, id)
    const spec = assertSameRoute(project, card, chosen) ?? runSpec(card, project)
    const executor = executorFor(spec.service)
    const settings = executor.launchSettings(project, spec)
    const status = project.config.run.status
    const blocking = card.status == status ? [] : checkMove(project, board, card, status, { force })
    const lists = sessionLists({ all: true })
    const previous = cardSession(card, lists)
    if (RUNNING_VERDICTS.includes(previous.verdict)) {
      const isRemote = previous.session?.remote != null
      if (previous.verdict != 'unknown' || (previous.otherHost == null && !isRemote)) throw new ProjectError(t('run.stillRunning', { id, session: card.data.session, state: previous.session.state }))
      if (flags['assume-ended'] != true) throw new ProjectError(isRemote ? t('run.remoteUnconfirmed', { id, session: card.data.session, reason: previous.executor.unknownNote(previous.session) }) : t('run.otherHost', { id, session: card.data.session, host: previous.otherHost }))
    }
    // 이 카드의 앞 세션은 위에서 끝난 것으로 보았으므로 세지 않는다.
    const running = runningCards(project, board, lists).filter((item) => item.id != id)
    if (!hasRoom(project, running.length)) throw new ProjectError(t('run.full', { max: maxParallel(project.config), ids: running.map((item) => `k${item.id}`), unlimited: UNLIMITED }))
    const callers = lists(CALLER_EXECUTOR)
    const from = reportName(project, callers) ?? USER
    const name = sessionName(id)
    const items = addressed(project, board, name)
    const prompt = startPrompt(project, card, { skillRoot, reportTo: from, service: spec.service, commit: headCommit(project.root), items })
    const launch = { name, resume: null, model: spec.model, effort: spec.effort, settings, turn: turnCommand(skillRoot, id), service: spec.service, on: spec.on, provider: spec.provider, profile: spec.profile }
    if (dryRun) {
      console.log(`(dry-run) ${executor.command(launch, project.root)}${spec.ultracode ? ' (ultracode)' : ''}\n${prompt}`)
      return 0
    }
    const { shortId, session, isConfirmed } = await launchCard(project, callers, executor, launch, prompt, project.root)
    if (!session) throw new ProjectError(t('run.notFound', { shortId, list: executor.cli.list, stop: executor.cli.stop }))
    deliver(project, name, items, { replace: true })
    const text = translator(project.locale)('run.assigned', { launch: executor.cli.launch, session: session.sessionId, label: `${spec.label}${settings.source ? ` settings=${settings.source}` : ''}${spec.ultracode ? ' ultracode' : ''}${chosen == null ? '' : ` route=@${chosen.route}: ${routeLines.join('; ')}`}` })
    const moved = assignCard(project, board, card, status, { executor, service: spec.service, choice: chosen?.candidate ?? null, from, text, session, force })
    const path = moved?.path ?? card.path
    console.log(`k${id} ${shortId} ${session.sessionId} ${relative(project.root, path)}${forceNote(blocking)}`)
    if (!isConfirmed) console.log(executor.unconfirmedNote(id, session))
    return 0
  })
}

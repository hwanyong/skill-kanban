// route 카드(service:@<route>)를 띄울 후보를 고른다. 프로필 표 routes.<route> 의 후보마다 차례대로 `pbridge doctor --json --runtime <rt>` 를 실행해
// 그 시점에 일을 받을 수 있는 첫 후보를 고른다. 2026-12-16 kanban-main 사용자 결정(「넣는다: doctor 형식이 정해진 뒤」).
// doctor 의 인자 · 출력 형식의 원본은 peer-bridge docs/03-interface-spec.md 의 `pbridge doctor` 이고, uk 가 넘기는 인자와 판정 규칙은 docs/executor-contract.md 8절이다.
// uk 가 doctor 출력에서 읽는 값은 schema_version, results[0] 의 status · reason · summary, status 가 warn 일 때 details.groups[] 의 blocked · models 뿐이다.
// cc 의 effective · sources 와 codex 의 overall_status · failing_checks 는 읽지 않는다. codex 는 overall_status 가 warning 이어도 결과 status 가 ok 였다(2026-12-16 실측).
// doctor 가 판정을 내지 못한 경우(실행 파일 없음 · 제한 시간 초과(DOCTOR_TIMEOUT_MS) · 종료 코드 0 · 1 밖 · stdout 이 JSON 아님 · schema_version 이 없거나 다름)는 다음 후보로 넘어가지 않고 명시적으로 실패한다.
// 판이 맞지 않는 것을 다음 후보로 감추지 않으려는 것이다.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findCard } from './cards.mjs'
import { viewCheckedBoard } from './edit.mjs'
import { ProjectError } from './errors.mjs'
import { PBRIDGE } from './executors/peer-bridge.mjs'
import { t } from './i18n.mjs'
import { candidatePath, candidateSpec, isObject, routeOf } from './profiles.mjs'
import { loadProject } from './project.mjs'
import { saveSessionSettings, sessionSettings } from './session-settings.mjs'
import { DOCTOR_RUNTIMES } from './services.mjs'
import { spawnCommand } from './spawn-target.mjs'

// Claude Code 후보의 doctor runtime. 서비스 후보는 DOCTOR_RUNTIMES 의 값이다.
const CLAUDE_RUNTIME = 'cc'

// uk 가 읽는 doctor 출력의 형식 판(schema_version)과 그 형식을 처음 낸 peer-bridge 판.
// schema_version 은 peer-bridge 55fa554 에서 들어갔고 그 커밋은 0.10.0 출시(604dc7c) 뒤 · 0.11.0 출시(e007853) 앞이다. 0.10.0 의 doctor 는 --settings · --cwd 도 받지 않는다.
const DOCTOR_SCHEMA = 1
const DOCTOR_SINCE = '0.11.0'

// results[] 항목의 status 값. ok 는 고르고, warn 은 agy 의 model group 을 보고 정하고(warnReason), 나머지는 넘어간다.
const STATUSES = ['ok', 'warn', 'blocked', 'missing', 'error']

// doctor 의 정상 종료 코드. 1 은 결과에 blocked · missing · error 가 있을 때다. 그 밖의 값은 doctor 자체가 실패한 것이다.
const DOCTOR_EXITS = [0, 1]

// doctor 를 기다리는 시간(ms). runtime 마다 pbridge doctor 가 차례로 실행하는 하위 명령의 제한 시간 합에 DOCTOR_MARGIN_MS 를 더했다.
// 제한 시간은 peer-bridge 0.11.1 src/runtime/doctor.mjs 의 run · probeHttp 값이다. 모든 runtime 이 `--version`(15초)을 먼저 실행하고,
// cc 는 `claude auth status --json`(30초)과 base_url 의 HTTP 확인(3초), agy 는 `agy usage --json` · `agy models`(함께 실행, 30초), codex 는 `codex doctor`(90초)를 실행한다.
// 하위 명령은 그 제한 시간에 끝나므로 이 시간을 넘는 것은 pbridge 자체가 끝나지 않는 경우다. 그때 spawnSync 가 pbridge 에 SIGTERM 을 보내고 routes.doctorTimeout 으로 끝난다.
// peer-bridge 가 이 제한 시간을 바꾸면 이 표도 다시 맞춘다. 다시 읽는 방법은 docs/executor-contract.md 8절에 있다.
// 여유 5초는 lib/bridge.mjs 의 TIMEOUT_MS(pbridge send 의 30초 + 5초)와 같은 값이다. node 시작과 JSON 출력에 쓰는 시간이다.
const DOCTOR_MARGIN_MS = 5000
const DOCTOR_TIMEOUT_MS = {
  [CLAUDE_RUNTIME]: 15000 + 30000 + 3000 + DOCTOR_MARGIN_MS,
  agy: 15000 + 30000 + DOCTOR_MARGIN_MS,
  codex: 15000 + 90000 + DOCTOR_MARGIN_MS,
}

const parseOutput = (command, stdout) => {
  try {
    return JSON.parse(stdout)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw new ProjectError(t('routes.doctorJson', { command, message: error.message }))
  }
}

const formatError = (command, field) => new ProjectError(t('routes.doctorFormat', { command, field, schema: DOCTOR_SCHEMA }))

// `pbridge doctor --json --runtime <runtime> <args>` 를 실행하고 { command, entry } 를 돌려준다. entry 는 results[0] 이다. 후보마다 runtime 하나만 주므로 결과도 하나다.
// DOCTOR_TIMEOUT_MS 안에 끝나지 않으면 판정을 내지 못한 것이므로 다음 후보로 넘어가지 않고 끝난다.
const doctor = (runtime, args) => {
  const argv = ['doctor', '--json', '--runtime', runtime, ...args]
  const command = `${PBRIDGE} ${argv.join(' ')}`
  const timeout = DOCTOR_TIMEOUT_MS[runtime]
  const result = spawnCommand(PBRIDGE, argv, { encoding: 'utf8', timeout })
  if (result.error?.code == 'ENOENT') throw new ProjectError(t('routes.noBin', { bin: PBRIDGE, version: DOCTOR_SINCE }))
  if (result.error?.code == 'ETIMEDOUT') throw new ProjectError(t('routes.doctorTimeout', { command, seconds: timeout / 1000 }))
  if (result.error) throw result.error
  if (!DOCTOR_EXITS.includes(result.status)) throw new ProjectError(t('routes.doctorExit', { command, status: result.status ?? result.signal, stderr: (result.stderr ?? '').trim().split('\n')[0] || '-' }))
  const output = parseOutput(command, result.stdout)
  if (!isObject(output)) throw formatError(command, 'stdout')
  if (!Object.hasOwn(output, 'schema_version')) throw new ProjectError(t('routes.doctorVersion', { command, version: DOCTOR_SINCE }))
  if (!Number.isInteger(output.schema_version) || output.schema_version != DOCTOR_SCHEMA) throw formatError(command, `schema_version=${JSON.stringify(output.schema_version)}`)
  const entry = Array.isArray(output.results) ? output.results[0] : null
  if (!isObject(entry) || !STATUSES.includes(entry.status)) throw formatError(command, `results[0].status=${JSON.stringify(entry?.status ?? null)}`)
  return { command, entry }
}

// warn 판정. agy 는 일부 model group 만 막혔을 때 warn 을 낸다. 그 후보의 모델 값이 막히지 않은 group(blocked 가 false)의 models 에 있을 때만 고른다.
// models 가 null 인 group 은 `agy models` 가 실패한 것이라 그 모델이 어느 group 인지 확인할 수 없으므로 넘어간다.
// 반환: 넘어가는 이유. 고르면 null 이다. details.groups 가 객체 배열이 아니면 모르는 형식으로 끝낸다.
const warnReason = (command, entry, model) => {
  const groups = entry.details?.groups
  if (!Array.isArray(groups) || !groups.every(isObject)) throw formatError(command, 'results[0].details.groups')
  const open = groups.filter((group) => group.blocked == false)
  if (open.some((group) => Array.isArray(group.models) && group.models.includes(model))) return null
  const summary = entry.summary ?? '-'
  if (open.some((group) => group.models == null)) return t('routes.warnModelsNull', { model, summary })
  return t('routes.warnModel', { model, summary })
}

// doctor 결과 하나로 그 후보를 넘어가는 이유를 낸다. null 이면 고른다. blocked · missing · error 는 doctor 의 reason · summary 를 그대로 적는다.
const skipReason = (command, entry, model) => {
  if (entry.status == 'ok') return null
  if (entry.status == 'warn') return warnReason(command, entry, model)
  return `(${entry.reason ?? '-'}) ${entry.summary ?? '-'}`
}

// 후보의 doctor runtime. Claude Code 후보는 CLAUDE_RUNTIME, 서비스 후보는 DOCTOR_RUNTIMES 의 값이다.
const runtimeOf = (spec) => (spec.service == null ? CLAUDE_RUNTIME : DOCTOR_RUNTIMES[spec.service])

// 후보 하나의 doctor 인자(--runtime 뒤). cc 는 그 후보로 띄울 때 넘길 settings 파일과 보드 루트를 준다. uk run 은 모든 카드를 보드 루트에서 띄운다(lib/commands/run.mjs).
// codex 는 uk 프로필의 provider 를 준다. codex 프로필(profile)은 doctor 가 받지 않으므로(`codex doctor` 가 -p 를 거절한다) 그 후보의 ok 는 프로필의 provider 까지 확인한 것이 아니다.
const doctorArgs = (project, spec, settingsPath) => [
  ...(settingsPath == null ? [] : ['--settings', settingsPath, '--cwd', project.root]),
  ...(spec.provider ? ['--provider', spec.provider] : []),
]

// Claude Code 후보의 doctor. 그 후보로 띄울 때 넘길 합친 settings(lib/session-settings.mjs 의 sessionSettings)를 파일로 넘긴다.
// 실제 run 은 띄울 때 넘길 파일(saveSessionSettings 의 경로)을 그대로 넘긴다. dry-run 은 그 파일을 쓰지 않으므로 같은 내용을 0700 임시 디렉터리 안에 0600 으로 써서 넘기고 doctor 뒤에 지운다.
// 넘긴 파일이 없으면 doctor 가 blocked(reason config)를 낸다(2026-12-16 실측, docs/executor-contract.md 8절).
// 반환: doctor 의 값에 settingsPath(합친 settings 의 내용 해시 경로)를 더한 것. assertSameRoute 가 띄울 때의 settings 와 같은지 이 값으로 본다.
const claudeDoctor = (project, spec, dryRun) => {
  const settings = sessionSettings(project, spec)
  if (!dryRun) {
    saveSessionSettings(settings)
    return { ...doctor(CLAUDE_RUNTIME, doctorArgs(project, spec, settings.path)), settingsPath: settings.path }
  }
  const dir = mkdtempSync(join(tmpdir(), 'uhd-kanban-doctor-'))
  try {
    const path = join(dir, 'settings.json')
    writeFileSync(path, settings.json, { mode: 0o600 })
    return { ...doctor(CLAUDE_RUNTIME, doctorArgs(project, spec, path)), settingsPath: settings.path }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// 메시지 · [assign] 코멘트에 적는 후보: 위치와 서비스 · uk 프로필 · effort.
const candidateText = (route, index, candidate) => `${candidatePath(route, index)}(${[candidate.service ?? 'Claude Code', `model:${candidate.model}`, ...(candidate.effort == null ? [] : [`effort:${candidate.effort}`])].join(' ')})`

const skippedLine = (route, { index, candidate, status, reason }) => t('routes.skipped', { candidate: candidateText(route, index, candidate), status, reason })

// 후보를 차례대로 보고 첫 후보를 고른다. 반환: { index, candidate, status, skipped, spec, settingsPath }. skipped 는 앞에서 넘어간 후보의 { index, candidate, status, reason } 목록이다.
// spec 은 doctor 로 확인한 그 후보의 run 값(candidateSpec)이고, settingsPath 는 Claude Code 후보의 합친 settings 경로(서비스 후보는 null)다. assertSameRoute 가 둘을 대조한다.
// Claude Code 후보는 run 값과 settings 를 만드는 단계에서 실패할 수 있다(settings 파일 없음 · gateway 검사). 그 실패는 다음 후보로 넘어가지 않고 그대로 끝난다.
// 고를 후보가 없으면 후보마다 한 줄(위치 · status · 이유)을 적은 ProjectError 로 끝난다.
const chooseCandidate = (project, route, dryRun) => {
  const skipped = []
  for (const [index, candidate] of project.profiles.routes[route].entries()) {
    const spec = candidateSpec(project, candidate)
    const { command, entry, settingsPath = null } = spec.service == null ? claudeDoctor(project, spec, dryRun) : doctor(runtimeOf(spec), doctorArgs(project, spec, null))
    const reason = skipReason(command, entry, spec.model)
    if (reason == null) return { index, candidate, status: entry.status, skipped, spec, settingsPath }
    skipped.push({ index, candidate, status: entry.status, reason })
  }
  throw new ProjectError(t('routes.none', { route, lines: skipped.map((item) => skippedLine(route, item)) }))
}

// uk run 이 lock 밖에서 부른다. 보드를 lock 안에서 한 번 읽어 카드의 route 를 보고, lock 을 놓은 뒤 후보를 고른다.
// doctor 는 후보 하나에 0.16 ~ 2.56초 걸렸다(2026-12-16 실측, docs/executor-contract.md 8절). lock 안에서 고르면 그동안 다른 uk 명령이 lock 을 기다리고,
// 30초(lib/lock.mjs 의 WAIT_MS)를 넘으면 그 명령이 lock.timeout 으로 실패한다. 실행기 카드 세션의 `uk inbox --turn` 도 그 명령 가운데 하나다.
// 반환: route 카드가 아니면 null, 맞으면 { route, candidates, index, candidate, status, skipped, spec, settingsPath }. candidates 는 고를 때의 후보 목록이다(assertSameRoute).
export const chooseRoute = async (id, { dryRun }) => {
  const project = loadProject()
  const card = findCard(await viewCheckedBoard(project), id)
  const route = routeOf(card)
  if (route == null) return null
  return { route, candidates: project.profiles.routes[route], ...chooseCandidate(project, route, dryRun) }
}

// lock 안에서 다시 읽은 카드가 고를 때와 같은 route 를 가리키고, 그 route 의 후보 목록이 고를 때와 같은지 본다. chosen 은 chooseRoute 의 반환값이다.
// 후보 목록이 같아도 고른 후보의 run 값과 Claude Code 후보의 합친 settings 는 고르는 동안 바뀔 수 있다(uk 프로필의 model 값 · settings 파일 · run.env).
// 그래서 지금 표로 run 값과 settings 경로(내용 해시)를 다시 만들어 doctor 로 확인한 값과 비교한다. 다르면 doctor 가 본 것과 다른 것을 띄우게 되므로 띄우지 않는다.
// 반환: route 카드가 아니면 null, 맞으면 다시 만든 run 값(uk run 이 그대로 띄운다).
export const assertSameRoute = (project, card, chosen) => {
  const route = routeOf(card)
  const changed = () => new ProjectError(t('routes.changed', { id: card.id }))
  if (route != (chosen?.route ?? null)) throw changed()
  if (route == null) return null
  if (JSON.stringify(project.profiles.routes?.[route]) != JSON.stringify(chosen.candidates)) throw changed()
  const spec = candidateSpec(project, chosen.candidate)
  if (JSON.stringify(spec) != JSON.stringify(chosen.spec)) throw changed()
  if (spec.service == null && sessionSettings(project, spec).path != chosen.settingsPath) throw changed()
  return spec
}

// 고른 후보와 넘어간 후보를 한 줄씩. uk run 이 stdout 에 내고 [assign] 코멘트에 적는다.
export const choiceLines = (chosen) => [
  ...chosen.skipped.map((item) => skippedLine(chosen.route, item)),
  t('routes.chosen', { candidate: candidateText(chosen.route, chosen.index, chosen.candidate), status: chosen.status }),
]

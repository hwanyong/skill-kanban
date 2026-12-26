// 실행기 상태 계약 v1(docs/executor-contract.md)을 따르는 실행기의 세션 상태 읽기와 카드 세션 띄우기.
// 읽는 것은 실행 파일의 `cards --json [--all]` 출력과 그 항목의 transcriptPath 가 가리키는 JSONL 뿐이다(1절). 실행 파일이 없거나 출력이 계약과 다르면 명시적으로 실패한다.
// 반환하는 값은 lib/executors/claude-code.mjs 의 export 중 stopCommand · stop · startedAt 을 뺀 것이다. 계약 실행기의 판정에는 restart 가 없어 recover 가 세 가지를 부르지 않는다.

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { isSessionId, sessionById } from '../agents.mjs'
import { ProjectError } from '../errors.mjs'
import { sameHost } from '../host.mjs'
import { t } from '../i18n.mjs'
import { isObject } from '../profiles.mjs'
import { runEnv } from '../project.mjs'
import { recordedServices } from '../services.mjs'
import { spawnCommand } from '../spawn-target.mjs'
import { isoSeconds } from '../time.mjs'

const CONTRACT_VERSION = 1

// 2절 표의 status 값.
const STATUSES = ['busy', 'idle']

const isText = (value) => typeof value == 'string' && value != ''
const isPath = (value) => typeof value == 'string' && isAbsolute(value)
const nullable = (check) => (value) => value == null || check(value)

// 항목 필드마다 값 검사(2절 표). 모든 필드가 있어야 한다. 값이 null 일 수 있는 필드도 키는 있다.
// service 는 recordedServices 로 받는다. 목록의 지난 항목은 지난 실행의 기록이므로 지원을 뺀 서비스도 받는다. 새로 띄우는 것은 serviceTagProblem 이 막는다.
// 받지 않으면 실행기 상태에 지난 세션 하나만 남아 있어도 목록 전체가 executors.cardsInvalid 로 거절된다.
const fieldChecks = (name) => ({
  schemaVersion: (value) => Number.isInteger(value) && value == CONTRACT_VERSION,
  executor: (value) => typeof value == 'string' && value == name,
  service: (value) => typeof value == 'string' && recordedServices(name).includes(value),
  host: nullable(isText),
  sessionId: isSessionId,
  shortId: isText,
  name: isText,
  cwd: isPath,
  pid: nullable(Number.isInteger),
  state: isText,
  status: (value) => value == null || STATUSES.includes(value),
  startedAt: Number.isInteger,
  endedAt: nullable(Number.isInteger),
  exitReason: nullable(isText),
  detail: nullable((value) => typeof value == 'string'),
  model: nullable((value) => typeof value == 'string'),
  effort: nullable((value) => typeof value == 'string'),
  transcriptPath: nullable(isPath),
  resumedFrom: nullable(isSessionId),
  serviceSessionId: nullable((value) => typeof value == 'string'),
  costUsd: nullable(Number.isFinite),
})

// 다른 컴퓨터에 띄운 세션의 항목에만 있는 remote(2.3절). 확인한 적이 없으면 confirmedAt · lastState 가 null 이다.
const isRemote = (value) => isObject(value) && isText(value.name) && isText(value.cwd) && nullable(Number.isInteger)(value.confirmedAt) && nullable(isText)(value.lastState)

// 항목 하나의 틀린 필드 이름. 없는 필드도 틀린 것이다. remote 는 없어도 된다.
const badFields = (checks, entry) => [
  ...Object.entries(checks).filter(([key, check]) => !Object.hasOwn(entry, key) || !check(entry[key])).map(([key]) => key),
  ...(entry.remote == null || isRemote(entry.remote) ? [] : ['remote']),
]

// 항목마다 위반 한 줄. schemaVersion 이 다르면 다른 필드는 이 판의 표로 볼 수 없으므로 그 줄만 낸다.
const entryProblems = (checks, list) => list.flatMap((entry, index) => {
  if (entry == null || typeof entry != 'object' || Array.isArray(entry)) return [t('executors.entryNotObject', { index })]
  if (!checks.schemaVersion(entry.schemaVersion)) return [t('executors.schemaVersion', { index, value: JSON.stringify(entry.schemaVersion), version: CONTRACT_VERSION })]
  const fields = badFields(checks, entry)
  return fields.length == 0 ? [] : [t('executors.badFields', { index, sessionId: JSON.stringify(entry.sessionId), fields })]
})

const parseList = (command, stdout) => {
  try {
    return JSON.parse(stdout)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw new ProjectError(t('executors.cardsJson', { command, message: error.message }))
  }
}

// `<bin> cards --json [--all]` 의 항목 배열. all 이면 끝난 항목까지 낸다.
const readSessions = (name, bin, all) => {
  const args = ['cards', '--json', ...(all ? ['--all'] : [])]
  const command = `${bin} ${args.join(' ')}`
  const result = spawnCommand(bin, args, { encoding: 'utf8' })
  if (result.error?.code == 'ENOENT') throw new ProjectError(t('executors.noBin', { executor: name, bin }))
  if (result.error) throw result.error
  if (result.status != 0) throw new ProjectError(t('executors.cardsFailed', { command, status: result.status, stderr: (result.stderr ?? '').trim().split('\n')[0] || '-' }))
  const list = parseList(command, result.stdout)
  if (!Array.isArray(list)) throw new ProjectError(t('executors.cardsNotArray', { command }))
  const problems = entryProblems(fieldChecks(name), list)
  if (problems.length > 0) throw new ProjectError(t('executors.cardsInvalid', { command, problems }))
  return list
}

// 5절 표: state → 판정. 표에 없는 state 는 unknown 이다.
const VERDICTS = { working: 'live', idle: 'live', done: 'done', blocked: 'done', failed: 'resume', stopped: 'resume' }

// 감독 프로세스가 있다는 state. pid 를 확인해야 믿을 수 있다.
const ACTIVE_STATES = ['working', 'idle']

// session 은 목록의 항목(없으면 null)이다. 다른 기계의 항목이 working · idle 이면 pid 를 확인하지 못한 기록이므로 unknown 이다(3절).
// 끝난 state 는 그 세션의 감독 프로세스나 그 기계의 실행기가 적은 마지막 값이라 다른 기계의 것도 그대로 판정한다.
// remote 가 있는 항목은 실행기가 그 기계에 확인한 state 를 낸 것이라 working · idle 도 그대로 판정한다. 확인하지 못하면 실행기가 state 를 unknown 으로 내고, 표에 없는 값이라 unknown 이 된다(2.3절).
// restart · pending 판정은 생기지 않는다. Claude Code 데몬이 다시 띄우는 세션이 없기 때문이다.
const classify = (session) => {
  if (session == null) return 'resume'
  if (!sameHost(session.host) && session.remote == null && ACTIVE_STATES.includes(session.state)) return 'unknown'
  return Object.hasOwn(VERDICTS, session.state) ? VERDICTS[session.state] : 'unknown'
}

// name 은 1절 머리 표의 executor 값, bin 은 그 실행 파일이다.
const hasEnv = (settings) => Object.keys(settings.env).length > 0

// 띄우기 명령의 `--json` stdout 한 줄. sessionId 가 UUID 가 아니거나 shortId 가 문자열이 아니면 null.
const launchedOf = (stdout) => {
  try {
    const value = JSON.parse(stdout)
    return isSessionId(value?.sessionId) && typeof value.shortId == 'string' ? value : null
  } catch {
    return null
  }
}

// 띄우기 인자는 두 실행기가 같이 받는 것이다(docs/executor-contract.md 7절): --name · --prompt-file · --cwd · --model · --effort · --resume · --env-json · --between-turns · --json.
// stdout 은 한 줄 JSON `{"sessionId","shortId","statePath","transcriptPath"}` 이고 launch 한 곳에서만 읽는다. 종료 코드는 0 성공 · 2 인자 오류 · 1 그 밖이다.
// 프롬프트 파일과 env 파일은 띄우기 명령이 반환하기 전에 읽으므로 반환한 뒤 지운다. --resume 으로 띄운 세션은 이전 between-turns 를 물려받지 않으므로 recover 도 --between-turns 를 넘긴다.
// --idle-poll · --idle-timeout · --between-turns-timeout 은 실행기의 기본값을 쓴다. Claude Code settings 파일(run.settings · 프로필의 settings)은 쓰지 않는다.
// launch · stop 은 띄우기 · 멈추기 하위 명령의 argv 이고, serviceArgs(spec) 는 그 실행기만 받는 띄우기 인자다.
// resumeProblem(session, list) 는 그 실행기가 --resume 을 거절하는 세션 항목이면 이유를, 아니면 null 을 낸다. list 는 세션 목록 명령이다.
// reconnect(session) 는 remote 가 있는 세션의 상태를 확인하지 못했을 때 그 컴퓨터에 다시 연결하는 명령이다. 다른 컴퓨터에 띄우지 않는 실행기는 주지 않는다.
export const contractExecutor = ({ name, bin, launch: launchCommand, stop: stopCommand, serviceArgs, resumeProblem = () => null, reconnect = null }) => {
  const list = `${bin} cards --json --all`
  const launchLine = `${bin} ${launchCommand.join(' ')}`
  // spec: { name, resume, model, effort, settings, turn, service, on, provider, profile }. settings 는 launchSettings 의 값, turn 은 lib/delivery.mjs 의 turnCommand 값이다.
  // service · on · provider · profile 은 run 만 넣는다. recover 는 언제나 resume 이 있어 serviceArgs 가 그 값을 읽지 않는다.
  // files: { prompt, env } 는 띄울 때 쓴 파일 경로(env 는 run.env 가 비면 null).
  const launchArgs = (spec, cwd, files) => [
    ...launchCommand, ...serviceArgs(spec), '--name', spec.name, '--prompt-file', files.prompt, '--cwd', cwd,
    ...(spec.model ? ['--model', spec.model] : []),
    ...(spec.effort ? ['--effort', spec.effort] : []),
    ...(spec.resume ? ['--resume', spec.resume] : []),
    ...(files.env ? ['--env-json', files.env] : []),
    '--between-turns', JSON.stringify(spec.turn),
    '--json',
  ]
  const executor = {
    name,
    // run · recover 의 메시지와 [assign] 코멘트에 적는 명령 이름.
    cli: { list, launch: launchLine, resume: `${launchLine} --resume`, stop: `${bin} ${stopCommand.join(' ')}` },
    sessions: ({ all = false } = {}) => readSessions(name, bin, all),
    classify,
    // 이 기계의 세션과 remote 가 있는 세션에 classify 가 unknown 을 낸 이유. 그 밖의 다른 기계의 세션은 recover 가 cardSession 의 otherHost 로 먼저 가른다.
    unknownNote: (session) => (session.remote != null ? t('executors.remoteUnconfirmed', { name: session.remote.name, command: reconnect?.(session) ?? list }) : t('executors.unknownState', { state: JSON.stringify(session.state), command: list })),
    // launch 의 isConfirmed 가 false 일 때 run · recover 가 띄운 카드 줄 다음에 출력하는 글. session 은 spawned 의 값이다.
    unconfirmedNote: (id, session) => t('executors.launchUnconfirmed', { id, name: session.remote?.name ?? '-', command: reconnect?.(session) ?? list }),
    // 대화 기록(jsonl)의 경로. 세션 항목의 transcriptPath 이고, 항목이 없거나 값이 null 이거나 그 파일이 없으면 null 이다. lists 는 lib/executors/index.mjs 의 sessionLists 값이다.
    transcriptPath: (sessionId, lists) => {
      const path = sessionById(lists(executor), sessionId)?.transcriptPath ?? null
      return path != null && existsSync(path) ? path : null
    },
    // transcriptPath 가 null 일 때 recover 가 출력하는 이유.
    transcriptMissing: (sessionId) => t('executors.transcriptMissing', { sessionId, command: list }),
    // 세션 항목만 보고 아는, 이어 가지 못하는 이유. recover 가 띄우기 명령을 실행하기 전에 본다.
    resumeProblem: (session) => resumeProblem(session, list),
    // 카드 하나의 실행 설정. source 는 [assign] 코멘트에 적는 settings 파일 경로이고 쓰지 않으므로 null, env 는 config.json 의 run.env 다(--env-json 으로 넘긴다).
    launchSettings: (project) => ({ source: null, env: runEnv(project.config) }),
    // launch 가 실행하는 명령을 run · recover 의 dry-run 출력에 적는 문자열. 파일 자리에는 무엇이 들어가는지만 적는다.
    command: (spec, cwd) => {
      const files = { prompt: `<${t('run.prompt')}>`, env: hasEnv(spec.settings) ? '<run.env>' : null }
      return `${bin} ${launchArgs(spec, cwd, files).map((arg) => (arg.startsWith('[') ? `'${arg}'` : arg)).join(' ')}`
    },
    // 띄우기 명령을 실행하고 { shortId, sessionId, isConfirmed } 를 돌려준다. isConfirmed 가 false 면 다른 컴퓨터에 보냈지만 답을 받지 못한 것이다(7절. 종료 코드는 0). 띄우지 못하면 stdout · stderr 를 오류 메시지에 그대로 넣는다.
    // 프롬프트 파일과 env 파일은 0700 임시 디렉터리 안에 0600 으로 쓰고, 성공 · 실패와 상관없이 반환 전에 지운다.
    launch: (spec, prompt, cwd) => {
      const dir = mkdtempSync(join(tmpdir(), 'uhd-kanban-launch-'))
      try {
        const files = { prompt: join(dir, 'prompt.md'), env: hasEnv(spec.settings) ? join(dir, 'env.json') : null }
        writeFileSync(files.prompt, prompt, { mode: 0o600 })
        if (files.env) writeFileSync(files.env, JSON.stringify(spec.settings.env), { mode: 0o600 })
        const result = spawnCommand(bin, launchArgs(spec, cwd, files), { cwd, encoding: 'utf8' })
        if (result.error?.code == 'ENOENT') throw new ProjectError(t('executors.noBin', { executor: name, bin }))
        if (result.error) throw result.error
        const launched = result.status == 0 ? launchedOf(result.stdout) : null
        if (!launched) throw new ProjectError(t('executors.launchFailed', { command: launchLine, status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() }))
        return { sessionId: launched.sessionId, shortId: launched.shortId, isConfirmed: launched.confirmed !== false }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    // 띄운 세션 항목. 띄우기 명령이 pid 를 적은 뒤 반환하므로 다시 읽기를 기다리지 않는다. 목록에 없으면 null.
    spawned: ({ sessionId }) => sessionById(executor.sessions({ all: true }), sessionId),
    // 계약의 startedAt 은 세션 동안 바뀌지 않으므로 그대로 적는다.
    recordedStart: (session) => isoSeconds(session.startedAt),
  }
  return executor
}

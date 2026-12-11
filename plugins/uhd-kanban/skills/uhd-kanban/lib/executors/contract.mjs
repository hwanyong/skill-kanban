// 실행기 상태 계약 v1(docs/executor-contract.md)을 따르는 실행기의 세션 상태 읽기.
// 읽는 것은 실행 파일의 `cards --json [--all]` 출력과 그 항목의 transcriptPath 가 가리키는 JSONL 뿐이다(1절). 실행 파일이 없거나 출력이 계약과 다르면 명시적으로 실패한다.
// 반환하는 값은 lib/executors/claude-code.mjs 의 export 중 판정에 쓰는 것(name · cli.list · sessions · classify · unknownNote · transcriptPath · transcriptMissing)이다.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { sessionById } from '../agents.mjs'
import { ProjectError } from '../errors.mjs'
import { sameHost } from '../host.mjs'
import { t } from '../i18n.mjs'
import { isSessionId } from '../outbox.mjs'
import { SERVICE_EXECUTORS } from '../services.mjs'

const CONTRACT_VERSION = 1

// 2절 표의 status 값.
const STATUSES = ['busy', 'idle']

const isText = (value) => typeof value == 'string' && value != ''
const isPath = (value) => typeof value == 'string' && isAbsolute(value)
const nullable = (check) => (value) => value == null || check(value)

// 항목 필드마다 값 검사(2절 표). 모든 필드가 있어야 한다. 값이 null 일 수 있는 필드도 키는 있다.
const fieldChecks = (name) => ({
  schemaVersion: (value) => Number.isInteger(value) && value == CONTRACT_VERSION,
  executor: (value) => typeof value == 'string' && value == name,
  service: (value) => typeof value == 'string' && Object.hasOwn(SERVICE_EXECUTORS, value) && SERVICE_EXECUTORS[value] == name,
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

// 항목 하나의 틀린 필드 이름. 없는 필드도 틀린 것이다.
const badFields = (checks, entry) => Object.entries(checks).filter(([key, check]) => !Object.hasOwn(entry, key) || !check(entry[key])).map(([key]) => key)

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
  const result = spawnSync(bin, args, { encoding: 'utf8' })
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

// session 은 목록의 항목(없으면 null)이다. 다른 기계의 항목은 pid 를 확인하지 못한 기록이므로 unknown 이다(3절).
// restart · pending 판정은 생기지 않는다. Claude Code 데몬이 다시 띄우는 세션이 없기 때문이다.
const classify = (session) => {
  if (session == null) return 'resume'
  if (!sameHost(session.host)) return 'unknown'
  return Object.hasOwn(VERDICTS, session.state) ? VERDICTS[session.state] : 'unknown'
}

// name 은 1절 머리 표의 executor 값, bin 은 그 실행 파일이다.
export const contractExecutor = ({ name, bin }) => {
  const list = `${bin} cards --json --all`
  const executor = {
    name,
    cli: { list },
    sessions: ({ all = false } = {}) => readSessions(name, bin, all),
    classify,
    // classify 가 unknown 을 낸 세션을 recover 가 이어 가지 않는 이유. 다른 기계의 항목과 계약에 없는 state 를 가른다.
    unknownNote: (session) => (sameHost(session.host) ? t('executors.unknownState', { state: JSON.stringify(session.state), command: list }) : t('executors.otherHost', { host: session.host })),
    // 대화 기록(jsonl)의 경로. 세션 항목의 transcriptPath 이고, 항목이 없거나 값이 null 이거나 그 파일이 없으면 null 이다. lists 는 lib/executors/index.mjs 의 sessionLists 값이다.
    transcriptPath: (sessionId, lists) => {
      const path = sessionById(lists(executor), sessionId)?.transcriptPath ?? null
      return path != null && existsSync(path) ? path : null
    },
    // transcriptPath 가 null 일 때 recover 가 출력하는 이유.
    transcriptMissing: (sessionId) => t('executors.transcriptMissing', { sessionId, command: list }),
  }
  return executor
}

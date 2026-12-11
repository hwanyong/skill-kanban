// claude-peer 실행기. 카드 세션을 `claude-peer card` 로 띄우고, 상태는 실행기 상태 계약으로 읽는다(lib/executors/contract.mjs).
// 띄우기 인자는 두 실행기가 같이 받는 것이다(docs/executor-contract.md 7절):
// `claude-peer card --name <k id> --prompt-file <경로> --cwd <경로> [--model <값>] [--effort <값>] [--resume <이전 sessionId>] [--env-json <경로>] --between-turns '<JSON argv>' --json`.
// stdout 은 한 줄 JSON `{"sessionId","shortId","statePath","transcriptPath"}` 이고, 이 파일의 launch 한 곳에서만 읽는다.
// 종료 코드는 0 성공 · 2 사용법 오류(env 파일 권한 포함) 또는 API 키 없음 · 1 그 밖이다.
// 프롬프트 파일과 env 파일은 card 가 반환하기 전에 읽으므로(2026-12-10 claude-peer 세션 확인) 반환한 뒤 지운다.
// --resume 으로 띄운 세션은 이전 between-turns 를 물려받지 않으므로 recover 도 --between-turns 를 넘긴다.
// --idle-poll · --idle-timeout · --between-turns-timeout 은 claude-peer 의 기본값을 쓴다.
// claude-peer 는 Claude Code 가 아니어서 Claude Code settings 파일(run.settings · 프로필의 settings)을 쓰지 않는다.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sessionById } from '../agents.mjs'
import { ProjectError } from '../errors.mjs'
import { t } from '../i18n.mjs'
import { isSessionId } from '../outbox.mjs'
import { runEnv } from '../project.mjs'
import { isoSeconds } from '../time.mjs'
import { contractExecutor } from './contract.mjs'

const BIN = 'claude-peer'

const reader = contractExecutor({ name: 'claude-peer', bin: BIN })
export const { name, sessions, classify, unknownNote, transcriptPath, transcriptMissing } = reader

// run · recover 의 메시지와 [assign] 코멘트에 적는 명령 이름.
export const cli = { ...reader.cli, launch: `${BIN} card`, resume: `${BIN} card --resume`, stop: `${BIN} stop` }

// 카드 하나의 실행 설정. source 는 run · recover 의 [assign] 코멘트에 적는 settings 파일 경로이고 claude-peer 는 쓰지 않으므로 null 이다.
// env 는 config.json 의 run.env 이고 --env-json 파일로 넘긴다. 비어 있으면 그 인자를 넘기지 않는다.
export const launchSettings = (project) => ({ source: null, env: runEnv(project.config) })

// spec: { name, resume, model, effort, settings, turn }. settings 는 launchSettings 의 값, turn 은 lib/turns.mjs 의 turnCommand 값이다.
// files: { prompt, env } 는 띄울 때 쓴 파일 경로(env 는 run.env 가 비면 null).
const launchArgs = ({ name: sessionName, resume, model, effort, turn }, cwd, files) => [
  'card', '--name', sessionName, '--prompt-file', files.prompt, '--cwd', cwd,
  ...(model ? ['--model', model] : []),
  ...(effort ? ['--effort', effort] : []),
  ...(resume ? ['--resume', resume] : []),
  ...(files.env ? ['--env-json', files.env] : []),
  '--between-turns', JSON.stringify(turn),
  '--json',
]

const hasEnv = (settings) => Object.keys(settings.env).length > 0

// launch 가 실행하는 명령을 run · recover 의 dry-run 출력에 적는 문자열. 파일 자리에는 무엇이 들어가는지만 적는다.
export const command = (spec, cwd) => {
  const files = { prompt: `<${t('run.prompt')}>`, env: hasEnv(spec.settings) ? '<run.env>' : null }
  return `${BIN} ${launchArgs(spec, cwd, files).map((arg) => (arg.startsWith('[') ? `'${arg}'` : arg)).join(' ')}`
}

// `--json` 의 stdout 한 줄. sessionId 가 UUID 가 아니거나 shortId 가 문자열이 아니면 null.
const launchedOf = (stdout) => {
  try {
    const value = JSON.parse(stdout)
    return isSessionId(value?.sessionId) && typeof value.shortId == 'string' ? value : null
  } catch {
    return null
  }
}

// `claude-peer card` 를 실행하고 { shortId, sessionId } 를 돌려준다. 띄우지 못하면 stdout · stderr 를 오류 메시지에 그대로 넣는다.
// 프롬프트 파일과 env 파일은 0700 임시 디렉터리 안에 0600 으로 쓰고, 성공 · 실패와 상관없이 반환 전에 지운다.
export const launch = (spec, prompt, cwd) => {
  const dir = mkdtempSync(join(tmpdir(), 'uhd-kanban-launch-'))
  try {
    const files = { prompt: join(dir, 'prompt.md'), env: hasEnv(spec.settings) ? join(dir, 'env.json') : null }
    writeFileSync(files.prompt, prompt, { mode: 0o600 })
    if (files.env) writeFileSync(files.env, JSON.stringify(spec.settings.env), { mode: 0o600 })
    const result = spawnSync(BIN, launchArgs(spec, cwd, files), { cwd, encoding: 'utf8' })
    if (result.error?.code == 'ENOENT') throw new ProjectError(t('executors.noBin', { executor: name, bin: BIN }))
    if (result.error) throw result.error
    const launched = result.status == 0 ? launchedOf(result.stdout) : null
    if (!launched) throw new ProjectError(t('executors.launchFailed', { command: cli.launch, status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() }))
    return { sessionId: launched.sessionId, shortId: launched.shortId }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// 띄운 세션 항목. card 가 pid 를 적은 뒤 반환하므로 다시 읽기를 기다리지 않는다. 목록에 없으면 null.
export const spawned = ({ sessionId }) => sessionById(sessions({ all: true }), sessionId)

// 계약의 startedAt 은 세션 동안 바뀌지 않으므로 그대로 적는다.
export const recordedStart = (session) => isoSeconds(session.startedAt)

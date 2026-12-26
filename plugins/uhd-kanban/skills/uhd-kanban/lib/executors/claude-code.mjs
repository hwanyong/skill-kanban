// Claude Code 실행기. 카드 세션을 `claude --bg` 로 띄우고 `claude agents --json` 으로 상태를 읽는다.
// 실행기 모듈은 같은 이름의 export 를 갖는다(lib/executors/index.mjs 가 고른다):
// name · sessions(목록) · launchSettings(project, spec: 실행 설정) · command(spec, cwd: dry-run 줄) · launch(띄우기, { shortId, sessionId } 반환) · spawned(launch 의 반환값으로 띄운 세션 항목) · stopCommand · stop · classify(판정) ·
// recordedStart(카드의 session_started_at) · startedAt · transcriptPath · transcriptMissing(대화 기록이 없을 때의 이유) · resumeProblem(대화 기록 말고 이어 가지 못하는 이유) · unknownNote(unknown 판정의 이유) ·
// cli(메시지 · 코멘트에 적는 명령 이름: launch · resume · list · stop).
// Claude Code 가 아닌 서비스의 실행기는 docs/executor-contract.md 의 계약으로 읽는다(lib/executors/contract.mjs). 이 실행기는 그 계약을 쓰지 않고 claude CLI 를 직접 부른다.
// 2026-10-29 실측(2.1.312): `claude agents --json` 의 항목마다 pid · id(짧은 id) · cwd · kind · startedAt · sessionId · name · status · state 가 있다. pid · status 는 프로세스가 있을 때만 있다.

import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { claudeConfigDir, readAgents } from '../agents.mjs'
import { t } from '../i18n.mjs'
import { ProjectError } from '../errors.mjs'
import { saveSessionSettings, sessionSettings } from '../session-settings.mjs'
import { spawnCommand } from '../spawn-target.mjs'
import { isoSeconds } from '../time.mjs'

export const name = 'claude-code'

// run · recover 의 메시지와 [assign] 코멘트에 적는 명령 이름.
export const cli = { launch: 'claude --bg', resume: 'claude --bg --resume', list: 'claude agents --json --all', stop: 'claude stop' }

// all 이면 끝난 백그라운드 세션까지 낸다(`--all`).
export const sessions = ({ all = false } = {}) => {
  const list = readAgents({ all })
  if (!Array.isArray(list)) throw new ProjectError(t('sessions.notArray'))
  return list
}

// run · recover 가 띄우는 세션은 모두 권한 확인 없이 돈다(2026-10-29 사용자 지시). 카드 세션은 백그라운드라 확인 창에 답할 사람이 없다.
// 2026-10-29 실측(2.1.312): `claude --bg --dangerously-skip-permissions` 로 띄운 세션의 대화 기록에 permissionMode bypassPermissions 가 적혔다.
const BACKGROUND_ARGS = ['--bg', '--dangerously-skip-permissions']

// 카드 하나의 실행 설정. settings 파일과 run.env 를 합쳐 --settings 로 넘긴다(lib/session-settings.mjs). 파일은 launch 가 쓰므로 dry-run 은 쓰지 않는다.
export const launchSettings = (project, spec) => sessionSettings(project, spec)

// spec: { name, resume, model, effort, settings, turn, service, provider, profile }. resume 은 이어 갈 session id(없으면 새 세션), settings 는 launchSettings 의 값이다.
// turn(between-turns 명령 argv) · service · provider · profile 은 쓰지 않는다. Claude Code 카드 세션은 코멘트를 보드 모니터 mod 의 uk inbox --pull 로 받고, service 는 null 이다.
// model · effort 가 없으면 그 플래그를 넘기지 않는다. claude 가 자기 기본값으로 띄운다.
const launchArgs = ({ name: sessionName, resume, model, effort, settings }) => [
  ...(resume ? ['--resume', resume] : []),
  '-n', sessionName,
  ...(model ? ['--model', model] : []),
  ...(effort ? ['--effort', effort] : []),
  ...settings.args,
]

// launch 가 실행하는 명령을 run · recover 의 dry-run 출력에 적는 문자열. 프롬프트 자리에는 run.prompt 메시지를 적는다.
export const command = (spec) => `claude ${[...BACKGROUND_ARGS, ...launchArgs(spec)].join(' ')} <${t('run.prompt')}>`

// `claude --bg` 를 실행하고 세션의 짧은 id 를 돌려준다. 2026-10-29 실측: stdout 에 `claude stop <짧은 id>` 줄이 있다.
// 띄우지 못하면(예: `Workspace not trusted`) stdout · stderr 를 오류 메시지에 그대로 넣는다. 반환: { shortId, sessionId }. sessionId 는 출력에 없어 null 이고 spawned 가 찾는다.
// 프롬프트는 `--` 뒤에 둔다. 카드 본문이 `-` 로 시작하면(마크다운 목록) claude 가 그 줄을 옵션으로 읽는다.
export const launch = (spec, prompt, cwd) => {
  saveSessionSettings(spec.settings)
  const result = spawnCommand('claude', [...BACKGROUND_ARGS, ...launchArgs(spec), '--', prompt], { cwd, encoding: 'utf8' })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
  const match = /claude stop (\S+)/.exec(output)
  if (result.status != 0 || !match) throw new ProjectError(t('sessions.launchFailed', { status: result.status, output }))
  return { shortId: match[1], sessionId: null }
}

// 짧은 id 로 세션 항목을 찾는다. 항목의 id 와 같거나 sessionId 가 그것으로 시작하면 같은 세션으로 본다.
const findSession = (list, shortId) => list.find((session) => session.id == shortId || session.sessionId?.startsWith(shortId)) ?? null

// 2026-11-11 실측(2.1.322): 띄운 직후 세션 항목에는 pid 가 없고 startedAt 이 띄운 시각이었다. 프로세스가 뜨자 pid 가 생기고 startedAt 이
// 프로세스 시작 시각으로 바뀌었다(0.68초 뒤). pid 가 생기기 전 값을 적으면 두 시각이 초 경계를 넘을 때 session_started_at 이 1초 달라지고,
// classify 가 다시 뜬 세션으로 본다. 그래서 pid 가 생길 때까지 목록을 다시 읽는다.
const SPAWN_WAIT_MS = 10 * 1000
const SPAWN_POLL_MS = 250

// 띄운 세션 항목. pid 가 생길 때까지 기다리고, SPAWN_WAIT_MS 안에 생기지 않으면 pid 없는 항목을 그대로 돌려준다. 목록에 없으면 null.
export const spawned = async ({ shortId }) => {
  const deadline = Date.now() + SPAWN_WAIT_MS
  for (;;) {
    const session = findSession(sessions({ all: true }), shortId)
    if (!session || session.pid != null || Date.now() > deadline) return session
    await sleep(SPAWN_POLL_MS)
  }
}

// stop 이 실행하는 명령을 recover 의 dry-run 출력에 적는 문자열.
export const stopCommand = (session) => `${cli.stop} ${session.id}`

export const stop = (session) => {
  const result = spawnCommand('claude', ['stop', session.id], { encoding: 'utf8' })
  if (result.status != 0) throw new ProjectError(t('sessions.stopFailed', { shortId: session.id, status: result.status, output: `${result.stdout}${result.stderr}`.trim() }))
}

// 세션 항목의 startedAt(밀리초)을 카드에 적는 ISO 8601 문자열로 바꾼다.
export const startedAt = (session) => isoSeconds(session.startedAt)

// 띄운 세션을 카드에 적을 때의 session_started_at. pid 가 없으면(spawned 가 기다리다 그만둔 때) startedAt 이 띄운 시각이므로 비운다.
// classify 는 빈 값이면 다시 뜬 것으로 보지 않는다.
export const recordedStart = (session) => (session.pid != null ? startedAt(session) : null)

// 2026-10-29 실측(2.1.312, `kill -9` 시험 두 번): 데몬이 강제 종료된 백그라운드 세션을 새 pid · 새 startedAt 으로 다시 띄웠다.
// 포그라운드 도구 실행 중에 죽인 세션은 status busy 로 그 턴을 이어 갔다. 턴을 끝내고 백그라운드 작업을 기다리던 세션은
// 그 작업이 stopped 됐다는 알림을 user 줄로 받고 답하지 않은 채 status idle 로 멈췄다. 다시 뜨기 전 2초 동안은 pid · status 없이 state working 이었다.
// `claude stop` 뒤에는 pid 없이 state stopped 였다. 일을 마친 세션은 state done 이었다.
// idle 은 질문을 남기고 답을 기다리는 세션과 같아 보이므로, 다시 떴고(startedAt 이 기록과 다르다) 마지막 줄이 user 이거나 결과 없는 도구 호출일 때만 멈춘 것으로 본다.
// 답을 기다리는 세션의 마지막 줄은 stop_reason end_turn 인 assistant 줄이라 둘 다 아니다.
// 2026-11-05 Mac Studio 재부팅(2.1.318): 카드 세션 k91 이 pid 없이 state failed 로 남았다. 실행 파일에서 읽은 조건은 이렇다. 데몬이 다시 떴을 때
// 세션 프로세스가 없으면 state failed(detail "process gone while supervisor was down")로 적고, ~/.claude/jobs/<짧은 id>/state.json 에 reapedMidWorkAt 을 적는다.
// 마지막 갱신이 48시간(172800000 ms)보다 오래됐으면 failed 대신 stopped 로 적는다. 이 세션에 `claude stop` 을 실행해도 state 는 failed 그대로였다.
// claude agents --json 은 detail · reapedMidWorkAt 을 내지 않으므로 pid 없는 state failed 를 모두 이어 갈 세션으로 본다.
// 실행 파일에는 데몬이 세션을 다시 띄우는 동안 state failed 를 적는 분기(detail 끝의 "; respawning")도 있다. 그 동안 recover 가 띄우면 같은 대화의 세션이 둘이 된다. 이 분기의 길이는 재지 않았다.
// 같은 날 k91 은 `claude --bg --resume` 으로 새 세션 e831a4dd 를 16:09:50Z 에 띄운 뒤, 16:35:42Z 에 원래 세션 c5fe7506 이 새 pid 로 다시 떴다.
// 두 세션이 같은 worktree 를 cwd 로 함께 돌았다. 무엇이 c5fe7506 을 다시 띄웠는지는 확인하지 못했다.
// 재부팅 재현(2.1.318): CLAUDE_CONFIG_DIR 를 따로 준 데몬에서 도구 실행 중인 세션과 데몬을 함께 SIGKILL 하고 데몬을 다시 띄우자 k91 과 같이 state failed · reapedMidWorkAt 이 됐다.
// `claude respawn <짧은 id>` 는 같은 session id · 같은 worktree 로 띄웠지만, 끊긴 도구 호출을 다시 하지 않고 status idle 로 3분 넘게 남았다. 프롬프트를 줄 수 없어 recover 는 쓰지 않는다.
// k91 의 c5fe7506 도 다시 뜬 뒤 status idle 이었고, 대화 기록의 마지막 줄은 재부팅 전(10:20:17Z)의 assistant Bash tool_use 였다. 다시 뜬 뒤에는 줄이 더해지지 않았다.
// 그래서 다시 뜬 세션이 idle 이고 마지막 줄이 결과 없는 도구 호출이면 restart 다(2026-11-05 사용자 결정).
// 반환: live(돈다) · resume(이어 간다) · restart(stop 한 뒤 이어 간다) · pending(다시 뜨는 중) · done(끝났다) · unknown(아래 표에 없는 state).
// pid 가 없고 stopped · done 이 아닌 세션의 state 마다 판정. 표에 없는 값은 unknown 이다. Claude Code 가 새 state 를 쓰기 시작하면 pending 처럼 기다리지 않고 그 값을 그대로 보이게 한다.
// 2026-11-06 실측(2.1.318): 카드 세션 k100 이 [결과] · [질문] 을 남기고 턴을 끝낸 뒤 pid 없이 state blocked 였다. ~/.claude/jobs/<짧은 id>/state.json 은
// tempo blocked, detail · needs 에 사람이 할 확인, output.result 에 결과 요약을 적었다. 사람의 답을 기다리며 끝난 세션이므로 done 과 같이 판정한다.
// recover 는 --force 일 때만 이어 간다(답을 남긴 뒤 메인 세션이 이어 가게 한다). run.max_parallel 에 세지 않는다.
const EXITED_VERDICTS = { failed: 'resume', working: 'pending', blocked: 'done' }

// session 은 목록의 항목(없으면 null), recorded 는 카드의 session_started_at, turn 은 lib/sessions.mjs 의 lastTurn 값이다.
export const classify = (session, recorded, turn) => {
  if (session == null || session.state == 'stopped') return 'resume'
  if (session.state == 'done') return 'done'
  if (session.pid == null) return EXITED_VERDICTS[session.state] ?? 'unknown'
  const respawned = recorded != null && startedAt(session) != recorded
  if (respawned && session.status == 'idle' && (turn.role == 'user' || turn.toolPending)) return 'restart'
  return 'live'
}

// 이 기계의 세션에 classify 가 unknown 을 낸 이유. recover 가 그 세션을 이어 가지 않을 때 출력한다.
export const unknownNote = () => t('recover.unknown')

// 대화 기록의 기준 디렉터리. 프로젝트마다 그 아래에 디렉터리가 하나씩 있다.
const transcriptsDir = () => join(claudeConfigDir(), 'projects')

// 대화 기록(jsonl)의 경로. <설정 디렉터리>/projects/<프로젝트>/<sessionId>.jsonl 을 한 단계만 찾는다. 없으면 null.
// 세션 목록을 쓰지 않으므로 끝난 세션도 목록을 읽지 않고 찾는다.
export const transcriptPath = (sessionId) => {
  const base = transcriptsDir()
  if (!existsSync(base)) return null
  const dir = readdirSync(base, { withFileTypes: true }).find((entry) => entry.isDirectory() && existsSync(join(base, entry.name, `${sessionId}.jsonl`)))
  return dir ? join(base, dir.name, `${sessionId}.jsonl`) : null
}

// transcriptPath 가 null 일 때 recover 가 출력하는 이유.
export const transcriptMissing = (sessionId) => t('sessions.transcriptMissing', { sessionId, base: transcriptsDir() })

// 세션 항목만 보고 아는, 이어 가지 못하는 이유. 없으면 null. Claude Code 세션은 대화 기록이 있으면 `claude --bg --resume` 으로 이어 가므로 언제나 null 이다.
export const resumeProblem = () => null

#!/usr/bin/env node
// uhd-kanban 명령의 진입점. 하위 명령을 lib/commands/*.mjs 에 넘긴다.
// 종료 코드: 0 성공 · 1 규칙 위반이나 실행 실패 · 2 사용법 오류 · 3 부른 디렉터리 위에 보드(.uhd-kanban/config.json)가 없다.

import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { NoProjectError, ProjectError } from '../lib/errors.mjs'
import { UsageError, parseArgs, wantsHelp } from '../lib/args.mjs'
import { stripOutputControl } from '../lib/control.mjs'
import { t } from '../lib/i18n.mjs'
import { UNLIMITED } from '../lib/project.mjs'

const COMMANDS = {
  init: 'init.mjs',
  check: 'check.mjs',
  new: 'new.mjs',
  move: 'move.mjs',
  order: 'order.mjs',
  renumber: 'renumber.mjs',
  set: 'set.mjs',
  show: 'show.mjs',
  archive: 'archive.mjs',
  comment: 'comment.mjs',
  inbox: 'inbox.mjs',
  main: 'main.mjs',
  merge: 'merge.mjs',
  run: 'run.mjs',
  recover: 'recover.mjs',
  board: 'board.mjs',
  flow: 'flow.mjs',
  guard: 'guard.mjs',
  'message-log': 'message-log.mjs',
  migrate: 'migrate.mjs',
  locale: 'locale.mjs',
  skill: 'skill.mjs',
}

// 제목 · 코멘트 · 파일 이름은 다른 사람이 만든 카드 파일에서 온다. 명령마다 console 을 따로 부르므로 모든 출력이 지나는 write 에서 제어 문자를 뺀다.
const guardWrite = (stream) => {
  const write = stream.write.bind(stream)
  stream.write = (chunk, ...rest) => write(typeof chunk == 'string' ? stripOutputControl(chunk) : chunk, ...rest)
}
guardWrite(process.stdout)
guardWrite(process.stderr)

const USAGE = t('usage', { unlimited: UNLIMITED })

const [name, ...rest] = process.argv.slice(2)
const file = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : null

// process.exit 는 pipe 로 받는 stderr 에 아직 쓰이지 않은 바이트를 버리므로(macOS 에서 65536 바이트를 넘는 오류 문구가 잘렸다) 종료 코드를 반환해 process.exitCode 에 둔다.
const main = async () => {
  // `uk --help` · `uk -h` 는 사용법을 stdout 에 내고 0 으로 끝난다. 명령 없이 부르면 사용법 오류(2)다.
  if (!file && wantsHelp([name])) {
    console.log(USAGE)
    return 0
  }
  if (!file) {
    console.error(name ? `${t('bin.unknown', { name })}\n${USAGE}` : USAGE)
    return 2
  }
  const skillRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
  // import() 는 모듈 지정자로 URL 을 받는다. 파일 경로를 주면 Windows 에서 `C:\…` 의 `c:` 를 URL scheme 으로 읽어
  // ERR_UNSUPPORTED_ESM_URL_SCHEME 으로 거절했다(2026-12-17 Windows 11 ARM64 · Node 26.10.0 에서 모든 명령이 시작하자마자 종료 코드 1).
  const { run, ARGS } = await import(new URL(`../lib/commands/${file}`, import.meta.url).href)
  try {
    // 인자를 run 보다 먼저 검사한다. 도움말 요청이면 명령을 실행하지 않는다.
    const args = parseArgs(rest, ARGS)
    if (args.help) {
      console.log(USAGE)
      return 0
    }
    return await run(args, { skillRoot })
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`${error.message}\n${USAGE}`)
      return 2
    }
    if (!(error instanceof ProjectError)) throw error
    console.error(error.message)
    return error instanceof NoProjectError ? 3 : 1
  }
}

process.exitCode = await main()

// 메인 세션이 프로젝트 파일을 직접 고치려는지 판정한다. 보드 모니터 mod 의 도구 호출 훅이 Edit · Write · NotebookEdit 앞에서 부른다.
// 규칙은 delegate 스킬(skills/delegate/SKILL.md)의 「메인 세션이 하지 않는 것」 1 이다. 메인 세션은 작업을 카드로 맡기고 직접 고치지 않는다.
// uhd-kanban guard <경로> [--session <session id>]
// 판정할 세션은 --session 이고, 없으면 CLAUDE_CODE_SESSION_ID 다. 보드 모니터 mod 는 --session 을 넘긴다.
// --session 은 지우지 않는다. 세션은 hooks 모듈을 띄울 때 한 번 읽고 이 명령은 부를 때마다 플러그인 폴더에서 읽으므로, 옛 hooks 모듈이 이 명령의 새 판을 부른다.
// 2026-11-11 0.15.0 작업 중 --session 을 지웠더니, 그 전에 뜬 카드 세션 k126(rea_cathode)의 옛 훅이 넘긴 id 가 무시되었다.
// mod 의 프로세스에는 CLAUDE_CODE_SESSION_ID 가 없어 세션을 찾지 못했고, 프로젝트 파일 Edit 마다 승인 창이 떴다.
// 종료 코드 0: 고쳐도 된다(카드 세션 · 프로젝트 밖 · kanban/ · .uhd-kanban/). 1: 메인 세션이 프로젝트 파일을 고치려 한다(이유는 stderr). 3: 보드가 없다.

import { existsSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { callerSessionId, sessionById } from '../agents.mjs'
import { UsageError, VALUE, stringFlag } from '../args.mjs'
import { t } from '../i18n.mjs'
import { ProjectError } from '../errors.mjs'
import { findRoot } from '../project.mjs'
import { BOARD_DIR, SETTINGS_DIR, findRootOrNull } from '../root.mjs'
import { CALLER_EXECUTOR } from '../executors/index.mjs'
import { isCardSessionName } from '../sessions.mjs'

// 경로는 문자열이 아니라 디렉터리 정체성(statSync 의 dev · ino)으로 비교한다. 대소문자를 가리지 않는 볼륨에서는 대소문자 · Unicode 정규화(NFC · NFD)만 다른
// 경로가 같은 디렉터리인데, 0.31.0 까지는 경로 문자열을 비교해 그런 경로를 프로젝트 밖으로 보고 허용(0)했다.
// 2026-12-16 실측: 로컬 APFS 의 git 이 아닌 보드에서 `<dir>/G032/src/a.ts` · `<dir>/G032/SRC/new.ts` 가 0(kanban-main 재현). realpathSync(JS 구현)는 대소문자를
// 적힌 대로 두고 realpathSync.native 는 디스크 표기로 바꿨다. SMB(~/LOCAL)에서는 realpathSync.native 와 git rev-parse 도 적힌 표기를 돌려줘
// git 보드 · git 이 아닌 보드 모두 0 이었고, 두 표기의 dev · ino 는 같았다. 표기를 바로잡는 방법으로는 막을 수 없어 정체성으로 비교한다.
// statSync 는 symlink 를 따라가므로 bigint 로 읽어 큰 ino 도 그대로 비교한다. 없는 경로는 undefined 다.
const statOf = (path) => statSync(path, { bigint: true, throwIfNoEntry: false })

const sameEntry = (a, b) => a != null && b != null && a.dev == b.dev && a.ino == b.ino

// 새로 만들 파일은 아직 없으므로 있는 상위 디렉터리에서 루트를 찾는다.
const existingDir = (path) => {
  let dir = dirname(path)
  while (!existsSync(dir) && dirname(dir) != dir) dir = dirname(dir)
  return dir
}

// 그 경로가 든 프로젝트의 루트. 보드가 없는 곳이면 null. git worktree 안이면 주 worktree 의 루트다(root.mjs).
const rootOf = (path) => findRootOrNull(existingDir(path))

// 디렉터리 부분만 실제 경로로 바꾼다. 파일 자신은 realpath 하지 않으므로 프로젝트 안의 파일이 밖을 가리키는 symlink 이면 지금처럼 묻는다.
// symlink 를 풀려고 쓴다. 판정은 이 표기가 아니라 정체성으로 하므로 realpathSync.native 의 대소문자 처리에 기대지 않는다.
const physicalPath = (path) => {
  const dir = existingDir(path)
  return join(realpathSync.native(dir), relative(dir, path))
}

// path 의 있는 상위 디렉터리를 올라가며 정체성이 rootStat 인 디렉터리를 찾는다. 반환: { base, path } 이고, 파일 시스템 루트까지 없으면 null(프로젝트 밖).
// base 는 path 의 표기 그대로인 상위 디렉터리라 relative(base, path) 가 프로젝트 안의 경로다.
const locate = (path, rootStat) => {
  for (let dir = existingDir(path); ; dir = dirname(dir)) {
    if (sameEntry(statOf(dir), rootStat)) return { base: dir, path }
    if (dirname(dir) == dir) return null
  }
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { session: VALUE }, positional: 1 }

export const run = async ({ positional, flags }) => {
  if (positional[0] == null) throw new UsageError(t('guard.usage'))
  const found = findRoot()
  const rootStat = statOf(found)
  const given = resolve(positional[0])
  // findRoot 는 process.cwd()·git 이 준 경로이고 Edit 의 file_path 는 symlink 를 지난 경로일 수 있다.
  // 2026-11-11 재현: git 아닌 보드에서 link/proj/src/a.ts 가 0(허용), git 보드에서 link/proj/kanban/x.md 가 1(물음).
  // 적힌 경로로 먼저 찾고, 밖이면 실제 경로(physicalPath)로 다시 찾는다. 적힌 경로는 밖인데 실제로는 안인 경우(/tmp/x → proj/src)를 위해서다.
  // 늘 실제 경로로 바꾸면 프로젝트 안의 디렉터리가 밖을 가리키는 symlink 일 때(project/vendor → /elsewhere) 그 아래 편집이 물음(1)에서 허용(0)으로 바뀐다.
  const located = locate(given, rootStat) ?? locate(physicalPath(given), rootStat)
  // 경로 판정이 세션 목록보다 먼저다. 프로젝트 밖 · kanban/ · .uhd-kanban/ 경로는 claude agents --json 을 부르지 않는다.
  if (located == null) return 0
  const { base, path } = located
  // 그 경로가 든 보드가 이 보드가 아니면(보드 안에 자기 보드가 있는 하위 폴더) 그 보드의 일이다.
  const owner = rootOf(path)
  if (owner == null || !sameEntry(statOf(owner), rootStat)) return 0
  const inside = relative(base, path)
  const [first] = inside.split(sep)
  const top = statOf(join(base, first))
  if ([BOARD_DIR, SETTINGS_DIR].some((name) => sameEntry(top, statOf(join(found, name))))) return 0
  const sessionId = stringFlag(flags, 'session') ?? callerSessionId()
  const name = sessionId ? sessionById(CALLER_EXECUTOR.sessions(), sessionId)?.name : null
  if (isCardSessionName(name)) return 0
  // 세션을 찾지 못하면 메인 세션으로 보고 묻는다(막는 쪽). 그때는 찾지 못한 id 를 이유에 적는다.
  throw new ProjectError(name ? t('guard.denied', { name, path: inside }) : t('guard.unknownSession', { session: sessionId ?? '-', path: inside }))
}

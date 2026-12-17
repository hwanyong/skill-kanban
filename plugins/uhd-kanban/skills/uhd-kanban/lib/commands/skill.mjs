// Claude Code 가 아닌 에이전트(Antigravity · Codex)가 uhd-kanban 기본 기능을 쓰는 스킬(SKILL.md + scripts/uk.mjs)을 설치 · 갱신 · 제거한다.
// 두 에이전트가 함께 읽는 폴더에 한 벌을 두므로, 이 세션의 이름(--from)은 설치할 때 정하지 않고 스킬을 읽는 에이전트가 고른다.
// 기존 Claude Code 플러그인(.claude-plugin · hooks · SKILL.md)은 건드리지 않는다.
// uhd-kanban skill [--scope global|project] [--dir <경로>] [--locale ko|en] [--remove]

import { chmodSync, existsSync, mkdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { SWITCH, UsageError, VALUE, stringFlag } from '../args.mjs'
import { ProjectError } from '../errors.mjs'
import { LOCALES, envLocale, t } from '../i18n.mjs'
import { configFile, findRootOrNull, readJsonOrNull } from '../root.mjs'

const SCOPES = ['global', 'project']
const SKILL_NAME = 'uhd-kanban'
// 이 명령이 쓴 파일의 표시. 쓸 때는 첫 값을 넣는다. 둘째 값은 0.25.0 의 `uk skill antigravity` 가 넣은 표시라서 그 파일도 이 명령이 갱신 · 제거한다.
const SKILL_MARKERS = ['<!-- uhd-kanban:agent-skill -->', '<!-- uhd-kanban:antigravity -->']
const SCRIPT_MARKERS = ['// uhd-kanban:agent-skill', '// uhd-kanban:antigravity']

export const ARGS = { flags: { scope: VALUE, dir: VALUE, locale: VALUE, remove: SWITCH }, positional: 0 }

const defaultLocale = () => {
  const root = findRootOrNull(process.cwd())
  const configured = root ? readJsonOrNull(configFile(root))?.locale : null
  return LOCALES.includes(configured) ? configured : envLocale()
}

// Antigravity · Codex 는 둘 다 ~/.agents/skills(전역)와 <프로젝트>/.agents/skills 를 읽는다.
const resolveTargetDir = ({ scope, dir }) => {
  if (dir != null) return resolve(dir)
  const base = scope == 'project' ? (findRootOrNull(process.cwd()) ?? process.cwd()) : homedir()
  return join(base, '.agents', 'skills', SKILL_NAME)
}

const hasMarker = (path, markers) => {
  const text = readFileSync(path, 'utf8')
  return markers.some((marker) => text.includes(marker))
}

const assertManaged = (path, markers) => {
  if (existsSync(path) && !hasMarker(path, markers)) throw new ProjectError(t('skill.unmanaged', { path }))
}

const removeEmptyDir = (dir) => {
  if (!existsSync(dir)) return
  try {
    rmdirSync(dir)
  } catch (error) {
    if (!['ENOTEMPTY', 'EEXIST', 'ENOENT'].includes(error.code)) throw error
  }
}

const launcherScript = (skillRoot) => {
  const fallbackCli = join(skillRoot, 'bin', 'uhd-kanban.mjs')
  const preferInstalled = /[/\\]plugins[/\\]cache[/\\]/.test(skillRoot)
  return `#!/usr/bin/env node
${SCRIPT_MARKERS[0]}
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const FALLBACK_CLI = ${JSON.stringify(fallbackCli)}
const PREFER_INSTALLED = ${JSON.stringify(preferInstalled)}

const installedCli = () => {
  const claudeDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
  const file = join(claudeDir, 'plugins', 'installed_plugins.json')
  if (!existsSync(file)) return null
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    const installPath = data?.plugins?.['uhd-kanban@skill-kanban']?.[0]?.installPath
    if (typeof installPath != 'string' || installPath == '') return null
    const cli = join(installPath, 'skills', 'uhd-kanban', 'bin', 'uhd-kanban.mjs')
    return existsSync(cli) ? cli : null
  } catch {
    return null
  }
}

const candidates = PREFER_INSTALLED ? [installedCli(), FALLBACK_CLI] : [FALLBACK_CLI, installedCli()]
const cli = candidates.find((path) => typeof path == 'string' && existsSync(path))
if (!cli) {
  console.error(\`uhd-kanban CLI not found (fallback: \${FALLBACK_CLI})\`)
  process.exitCode = 1
} else {
  const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { stdio: 'inherit' })
  if (result.error) {
    console.error(result.error.message)
    process.exitCode = 1
  } else {
    process.exitCode = result.status ?? 1
  }
}
`
}

// 설치하는 SKILL.md. 이 세션의 이름(--from · uk inbox 에 쓰는 이름)은 그 스킬을 읽는 에이전트가 표에서 고른다.
// 같은 파일을 두 에이전트가 읽으므로 이름을 설치할 때 정하지 않는다.
const agentSkillMd = ({ launcherPath, locale }) => {
  const frontmatter = `---
name: uhd-kanban
description: >-
  Manage project kanban boards (kanban/*.md) via uhd-kanban CLI alongside Claude Code.
  Create, update, move, order, comment, check, archive cards, and inspect board/inbox/flow.
  Triggers: "칸반", "카드 만들어", "k123 옮겨", "보드 확인", "인박스 확인", "kanban", "create a card", "move k123", "check inbox", "board".
---
${SKILL_MARKERS[0]}`

  if (locale == 'ko') {
    return `${frontmatter}

# uhd-kanban

이 프로젝트의 \`kanban/\` 마크다운 칸반 보드를 읽고 조작한다. Claude Code 가 아닌 에이전트(Antigravity · Codex)가 함께 읽는 스킬이다. 파일 잠금(\`.uhd-kanban/lock/\`)을 사용하므로 Claude Code 세션과 동시에 보드를 다뤄도 안전하다.

모든 명령은 아래 \`uk\` 런처로 실행한다:

\`\`\`text
uk = node "${launcherPath}"
\`\`\`

## 이 세션의 이름

\`uk comment\` 의 \`--from\` 과 \`uk inbox\` 에 쓰는 이름이다.

| 이 세션 | 이름 |
|---|---|
| uk 가 띄운 카드 세션(셸에 \`UK_SESSION_ID\` 가 있고 프롬프트가 「이 작업은 uhd-kanban 카드 k<id> 다」로 시작한다) | \`k<id>\`. \`uk comment\` 에 \`--from\` 을 주지 않는다. uk 가 정한다 |
| Antigravity | \`antigravity\` |
| Codex | \`codex\` |

## 필수 규칙

1. **파일·열·순서·frontmatter는 반드시 \`uk\` 명령으로만 바꾼다.** 파일을 직접 옮기거나 이름을 바꾸지 않는다.
2. **카드 세션이 아니면 \`uk comment\` 에 \`--from <이 세션의 이름>\` 을 준다.** 이 셸에는 \`CLAUDE_CODE_SESSION_ID\`가 없으므로 \`--from\`을 생략하면 종료 코드 2 로 끝난다.
3. **\`uk comment\` 뒤에 따로 알리지 않는다.** \`uk comment\`는 카드 \`.md\`에 코멘트를 쓰기만 하고, 받는 세션이 보드에서 그 코멘트를 가져간다. 에이전트의 메시지 도구(예: Antigravity 의 \`send_message\`)에 \`main\`이나 \`k123\` 같은 이름을 넘기지 않는다. 출력의 \`#\` 줄은 받는 이름에 대한 안내다.
4. **\`uk inbox\`는 받는 이름을 항상 명시한다.** 예: \`uk inbox <이 세션의 이름>\` 또는 \`uk inbox main\`.
5. **카드 본문(\`## Comments\` 앞)을 직접 고쳤으면 \`uk check\`를 실행한다.** 종료 코드 0이 나와야 한다.
6. **본문·코멘트에 \`ultracode\` 단어를 그대로 적지 않는다.** 백틱이나 따옴표로 감싸서 쓴다.
7. **세션을 띄우는 명령 · 훅 내부 명령:** \`uk run\`·\`uk recover\`는 카드 세션(\`claude --bg\`, \`service:\` 태그 카드는 그 실행기)을 띄우는 명령이므로 사용자가 명시적으로 요청할 때만 실행한다. \`guard\`·\`inbox --pull\`·\`inbox --turn\`·\`message-log\`·\`main --set\`은 Claude Code 훅 · 실행기 내부 전용이므로 호출하지 않는다.

## 자주 쓰는 명령

자리는 \`--top\` · \`--bottom\`(기본) · \`--before <k id>\` · \`--after <k id>\`. 카드는 \`k123\` 또는 \`123\`으로 가리킨다. 세부 플래그는 \`uk <명령> --help\`로 확인한다.

| 명령 | 용도 |
|---|---|
| \`uk init [--dir <경로>] [--locale ko\\|en]\` | 새 프로젝트에 \`.uhd-kanban/\`과 \`kanban/\` 초기화 |
| \`uk show <k id>\` | 카드 파일(frontmatter · 본문 · 코멘트) 읽기. 카드 파일을 경로나 셸 글로브로 열지 않는다 |
| \`uk board [--json]\` | 열별 카드 수, 진행 중 세션 상태, milestone 진행률 조회 |
| \`uk flow [--json]\` | milestone 묶음별 의존 관계(\`depends_on\`), 최근 결과·메시지 조회 |
| \`uk check\` | \`config.json\`·프로필 표(\`profiles.json\`, 형식 2 · 3 보드는 \`profiles.v2.json\`) 및 모든 카드 규칙 검증 |
| \`uk new --type <task\\|bug\\|decision\\|milestone> --title <제목> [--status] [--priority] [--tags a,b] [--depends k1] [--collection k1] [--body-file <경로>] [자리]\` | 새 카드 생성 |
| \`uk set <k id> [--title] [--priority] [--add-tag a,b] [--remove-tag a,b] [--add-depends k1] [--remove-depends k1] [--add-collection k1] [--remove-collection k1]\` | 카드 메타데이터 수정 |
| \`uk move <k id> <status> [자리] [--force]\` | 카드를 다른 열로 이동 |
| \`uk order <k id> <자리>\` | 같은 열 안에서 카드 순서 변경 |
| \`uk renumber <status>\` | 열의 순서 번호 다시 매기기 |
| \`uk comment <k id> --kind <kind> --to <이름>[,<이름>] [--re c<번호>] --from <이 세션의 이름> (--text <글> \\| --text-file <경로>)\` | 카드에 코멘트 추가 (\`kind\`: \`progress\`, \`question\`, \`answer\`, \`result\`, \`handoff\`, \`decision\` 등). \`question\` 에 답할 때는 \`--re c<그 question 번호>\` 를 붙인다. 카드 세션은 \`--from\` 을 뺀다 |
| \`uk inbox <이 세션의 이름> [--all] [--kind a,b]\` | 답하지 않은 \`question\` 확인. \`--all\` 은 모든 kind 의 코멘트 (\`main\` 앞으로 온 코멘트는 \`uk inbox main\`) |
| \`uk main\` | 현재 등록된 메인(Claude Code 세션 또는 peer-bridge 피어) 이름 확인 |
| \`uk merge <k id> [--worktree <path>] [--dry-run]\` | 검토한 카드 세션의 worktree 브랜치를 지금 브랜치에 fast-forward 로 합침. 실행기 카드는 [result] 에 적힌 worktree 경로를 --worktree 로 줌. 사용자가 요청할 때만 |
| \`uk archive [--dry-run]\` | 완료 후 보관 기간이 지난 카드 아카이브 |
| \`uk locale\` | 현재 보드 출력 언어 확인 |
`
  }

  return `${frontmatter}

# uhd-kanban

Read and update the project's \`kanban/\` markdown board. Agents other than Claude Code (Antigravity and Codex) both read this skill. File locking (\`.uhd-kanban/lock/\`) makes it safe to work on the board alongside Claude Code sessions.

Run all commands via the \`uk\` launcher:

\`\`\`text
uk = node "${launcherPath}"
\`\`\`

## This session's name

The name used for \`--from\` in \`uk comment\` and for \`uk inbox\`.

| This session | Name |
|---|---|
| A card session started by uk (the shell has \`UK_SESSION_ID\` and the prompt starts with "This task is uhd-kanban card k<id>.") | \`k<id>\`. Do not pass \`--from\` to \`uk comment\`; uk sets it |
| Antigravity | \`antigravity\` |
| Codex | \`codex\` |

## Required Rules

1. **Always use \`uk\` commands to change frontmatter, columns, order, or filenames.** Never rename or move card files manually.
2. **Outside a card session, pass \`--from <this session's name>\` to \`uk comment\`.** These shells lack \`CLAUDE_CODE_SESSION_ID\`, so omitting \`--from\` ends with exit code 2.
3. **Do not notify anyone after \`uk comment\`.** \`uk comment\` only writes the comment to the card \`.md\` file, and the receiving session takes it from the board. Never pass \`main\` or \`k123\` to the agent's message tool (for example Antigravity's \`send_message\`). The \`#\` lines in its output are notes about the receiving names.
4. **Always pass a recipient name to \`uk inbox\`.** E.g. \`uk inbox <this session's name>\` or \`uk inbox main\`.
5. **Run \`uk check\` after editing card body text** above \`## Comments\` (must exit 0).
6. **Wrap the literal word \`ultracode\` in backticks or quotes** in bodies and comments.
7. **Session-starting and hook-internal commands:** \`uk run\` and \`uk recover\` start card sessions (\`claude --bg\`, or the executor for \`service:\` tagged cards), so run them only when the user explicitly asks to delegate the work to a card session. Do not call Claude Code hook and executor internals (\`guard\`, \`inbox --pull\`, \`inbox --turn\`, \`message-log\`, \`main --set\`).

## Common Commands

Positions: \`--top\` · \`--bottom\` (default) · \`--before <k id>\` · \`--after <k id>\`. Cards accept \`k123\` or \`123\`. Run \`uk <command> --help\` for full options.

| Command | Purpose |
|---|---|
| \`uk init [--dir <path>] [--locale ko\\|en]\` | Initialize \`.uhd-kanban/\` and \`kanban/\` in a project |
| \`uk show <k id>\` | Read a card file (frontmatter, body, comments). Do not open card files by a path or a shell glob |
| \`uk board [--json]\` | Show column counts, running session states, and milestone progress |
| \`uk flow [--json]\` | Show milestone dependency graphs, recent results, and messages |
| \`uk check\` | Validate \`config.json\`, the profile table (\`profiles.json\`; \`profiles.v2.json\` on a format 2 or 3 board), and all cards |
| \`uk new --type <task\\|bug\\|decision\\|milestone> --title <title> [--status] [--priority] [--tags a,b] [--depends k1] [--collection k1] [--body-file <path>] [position]\` | Create a new card |
| \`uk set <k id> [--title] [--priority] [--add-tag a,b] [--remove-tag a,b] [--add-depends k1] [--remove-depends k1] [--add-collection k1] [--remove-collection k1]\` | Update card metadata |
| \`uk move <k id> <status> [position] [--force]\` | Move card to another column |
| \`uk order <k id> <position>\` | Reorder card within its column |
| \`uk renumber <status>\` | Renumber sequence prefixes in a column |
| \`uk comment <k id> --kind <kind> --to <name>[,<name>] [--re c<n>] --from <this session's name> (--text <text> \\| --text-file <path>)\` | Append comment (\`kind\`: \`progress\`, \`question\`, \`answer\`, \`result\`, \`handoff\`, \`decision\`, etc.). When answering a \`question\`, add \`--re c<its number>\`. A card session leaves out \`--from\` |
| \`uk inbox <this session's name> [--all] [--kind a,b]\` | Check unanswered \`question\` comments; \`--all\` lists comments of every kind (use \`uk inbox main\` for main's inbox) |
| \`uk main\` | Show the registered main (a Claude Code session or a peer-bridge peer) |
| \`uk merge <k id> [--worktree <path>] [--dry-run]\` | Fast-forward the current branch to the worktree branch of a reviewed card session. For an executor card, give the worktree path from its [result] with --worktree. Only when the user asks |
| \`uk archive [--dry-run]\` | Archive completed cards past retention days |
| \`uk locale\` | Show board output locale |
`
}

export const run = async ({ flags }, { skillRoot }) => {
  if (flags.scope != null && flags.dir != null) throw new UsageError(t('skill.scopeAndDir'))

  const scope = stringFlag(flags, 'scope') ?? 'global'
  if (!SCOPES.includes(scope)) throw new UsageError(t('skill.scope', { value: scope, scopes: SCOPES }))

  const dir = stringFlag(flags, 'dir')
  const targetDir = resolveTargetDir({ scope, dir })
  const skillPath = join(targetDir, 'SKILL.md')
  const scriptsDir = join(targetDir, 'scripts')
  const scriptPath = join(scriptsDir, 'uk.mjs')

  if (flags.remove == true) {
    if (!existsSync(skillPath) && !existsSync(scriptPath)) {
      throw new ProjectError(t('skill.notInstalled', { path: targetDir }))
    }
    assertManaged(skillPath, SKILL_MARKERS)
    assertManaged(scriptPath, SCRIPT_MARKERS)
    if (existsSync(skillPath)) unlinkSync(skillPath)
    if (existsSync(scriptPath)) unlinkSync(scriptPath)
    removeEmptyDir(scriptsDir)
    removeEmptyDir(targetDir)
    console.log(t('skill.removed', { path: targetDir }))
    return 0
  }

  const locale = stringFlag(flags, 'locale') ?? defaultLocale()
  if (!LOCALES.includes(locale)) {
    throw new UsageError(t('skill.locale', { value: locale, locales: LOCALES }))
  }

  const existed = existsSync(skillPath)
  assertManaged(skillPath, SKILL_MARKERS)
  assertManaged(scriptPath, SCRIPT_MARKERS)

  mkdirSync(scriptsDir, { recursive: true })
  writeFileSync(scriptPath, launcherScript(skillRoot), 'utf8')
  try {
    chmodSync(scriptPath, 0o755)
  } catch {
    // Windows 등 chmod 미지원 환경은 무시한다.
  }
  writeFileSync(skillPath, agentSkillMd({ launcherPath: scriptPath, locale }), 'utf8')

  console.log(t(existed ? 'skill.updated' : 'skill.installed', { path: targetDir, locale }))
  return 0
}

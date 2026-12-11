// Antigravity 에서 uhd-kanban 기본 기능을 쓰기 위한 전용 스킬(SKILL.md + scripts/uk.mjs)을 설치 · 갱신 · 제거한다.
// 기존 Claude Code 플러그인(.claude-plugin · hooks · SKILL.md)은 건드리지 않는다.
// uhd-kanban skill antigravity [--scope global|project] [--dir <경로>] [--from <이름>] [--locale ko|en] [--remove]

import { chmodSync, existsSync, mkdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { SWITCH, UsageError, VALUE, stringFlag } from '../args.mjs'
import { USER, isName } from '../comments.mjs'
import { ProjectError } from '../errors.mjs'
import { LOCALES, envLocale, t } from '../i18n.mjs'
import { configFile, findRootOrNull, readJsonOrNull } from '../root.mjs'
import { isCardSessionName } from '../sessions.mjs'

const TARGET = 'antigravity'
const SCOPES = ['global', 'project']
const DEFAULT_FROM = 'antigravity'
const SKILL_NAME = 'uhd-kanban'
const SKILL_MARKER = '<!-- uhd-kanban:antigravity -->'
const SCRIPT_MARKER = '// uhd-kanban:antigravity'

export const ARGS = { flags: { scope: VALUE, dir: VALUE, from: VALUE, locale: VALUE, remove: SWITCH }, positional: 1 }

const defaultLocale = () => {
  const root = findRootOrNull(process.cwd())
  const configured = root ? readJsonOrNull(configFile(root))?.locale : null
  return LOCALES.includes(configured) ? configured : envLocale()
}

const resolveTargetDir = ({ scope, dir }) => {
  if (dir != null) return resolve(dir)
  const base = scope == 'project' ? (findRootOrNull(process.cwd()) ?? process.cwd()) : homedir()
  return join(base, '.agents', 'skills', SKILL_NAME)
}

const hasMarker = (path, marker) => readFileSync(path, 'utf8').includes(marker)

const assertManaged = (path, marker) => {
  if (existsSync(path) && !hasMarker(path, marker)) throw new ProjectError(t('skill.unmanaged', { path }))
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
${SCRIPT_MARKER}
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

const antigravitySkillMd = ({ launcherPath, from, locale }) => {
  const frontmatter = `---
name: uhd-kanban
description: >-
  Manage project kanban boards (kanban/*.md) via uhd-kanban CLI alongside Claude Code.
  Create, update, move, order, comment, check, archive cards, and inspect board/inbox/flow.
  Triggers: "칸반", "카드 만들어", "k123 옮겨", "보드 확인", "인박스 확인", "kanban", "create a card", "move k123", "check inbox", "board".
---
${SKILL_MARKER}`

  if (locale == 'ko') {
    return `${frontmatter}

# uhd-kanban (Antigravity)

이 프로젝트의 \`kanban/\` 마크다운 칸반 보드를 읽고 조작한다. 파일 잠금(\`.uhd-kanban/lock/\`)을 사용하므로 Claude Code 세션과 동시에 보드를 다뤄도 안전하다.

모든 명령은 아래 \`uk\` 런처로 실행한다:

\`\`\`text
uk = node "${launcherPath}"
\`\`\`

## 필수 규칙

1. **파일·열·순서·frontmatter는 반드시 \`uk\` 명령으로만 바꾼다.** 파일을 직접 옮기거나 이름을 바꾸지 않는다.
2. **코멘트는 \`uk comment\`를 쓰고 \`--from ${from}\`을 명시한다.** Antigravity 셸에는 \`CLAUDE_CODE_SESSION_ID\`가 없으므로 \`--from\`을 생략하면 실패한다. 예외: uk 가 띄운 카드 세션(셸에 \`UK_SESSION_ID\` 가 있고 프롬프트가 「이 작업은 uhd-kanban 카드 k<id> 다」로 시작한다)에서는 \`--from\` 을 주지 않는다. uk 가 그 카드의 이름 \`k<id>\` 로 정한다.
3. **\`uk comment\` 출력의 \`SendMessage to=...\` 줄은 무시한다.** 코멘트는 이미 카드 \`.md\`에 저장되었다. Antigravity의 \`send_message\` 도구에 \`main\`이나 \`k123\` 같은 이름을 넘기지 않는다.
4. **\`uk inbox\`는 받는 이름을 항상 명시한다.** 예: \`uk inbox ${from}\` 또는 \`uk inbox main\`. 카드 세션은 \`uk inbox k<id>\` 다.
5. **카드 본문(\`## Comments\` 앞)을 직접 고쳤으면 \`uk check\`를 실행한다.** 종료 코드 0이 나와야 한다.
6. **본문·코멘트에 \`ultracode\` 단어를 그대로 적지 않는다.** 백틱이나 따옴표로 감싸서 쓴다.
7. **Claude Code 전용 기능 주의:** \`uk run\`·\`uk recover\`는 카드 세션(\`claude --bg\`, \`service:\` 태그 카드는 그 실행기)을 띄우는 명령이므로 사용자가 명시적으로 요청할 때만 실행한다. \`guard\`·\`outbox\`·\`message-log\`·\`main --set\`은 Claude Code 훅 내부 전용이므로 호출하지 않는다.

## 자주 쓰는 명령

자리는 \`--top\` · \`--bottom\`(기본) · \`--before <k id>\` · \`--after <k id>\`. 카드는 \`k123\` 또는 \`123\`으로 가리킨다. 세부 플래그는 \`uk <명령> --help\`로 확인한다.

| 명령 | 용도 |
|---|---|
| \`uk init [--dir <경로>] [--locale ko\\|en]\` | 새 프로젝트에 \`.uhd-kanban/\`과 \`kanban/\` 초기화 |
| \`uk board [--json]\` | 열별 카드 수, 진행 중 세션 상태, milestone 진행률 조회 |
| \`uk flow [--json]\` | milestone 묶음별 의존 관계(\`depends_on\`), 최근 결과·메시지 조회 |
| \`uk check\` | \`config.json\`·프로필 표(\`profiles.v2.json\`, 형식 1 보드는 \`profiles.json\`) 및 모든 카드 규칙 검증 |
| \`uk new --type <task\\|bug\\|decision\\|milestone> --title <제목> [--status] [--priority] [--tags a,b] [--depends k1] [--collection k1] [--body-file <경로>] [자리]\` | 새 카드 생성 |
| \`uk set <k id> [--title] [--priority] [--add-tag a,b] [--remove-tag a,b] [--add-depends k1] [--remove-depends k1] [--add-collection k1] [--remove-collection k1]\` | 카드 메타데이터 수정 |
| \`uk move <k id> <status> [자리] [--force]\` | 카드를 다른 열로 이동 |
| \`uk order <k id> <자리>\` | 같은 열 안에서 카드 순서 변경 |
| \`uk renumber <status>\` | 열의 순서 번호 다시 매기기 |
| \`uk comment <k id> --kind <kind> --to <이름>[,<이름>] --from ${from} (--text <글> \\| --text-file <경로>)\` | 카드에 코멘트 추가 (\`kind\`: \`progress\`, \`question\`, \`answer\`, \`result\`, \`handoff\`, \`decision\` 등) |
| \`uk inbox ${from} [--all] [--kind a,b]\` | 미응답 코멘트 확인 (\`main\` 앞으로 온 코멘트는 \`uk inbox main\`) |
| \`uk main\` | 현재 등록된 Claude Code 메인 세션 이름 확인 |
| \`uk archive [--dry-run]\` | 완료 후 보관 기간이 지난 카드 아카이브 |
| \`uk locale\` | 현재 보드 출력 언어 확인 |
`
  }

  return `${frontmatter}

# uhd-kanban (Antigravity)

Read and update the project's \`kanban/\` markdown board safely alongside Claude Code sessions using file locking (\`.uhd-kanban/lock/\`).

Run all commands via the \`uk\` launcher:

\`\`\`text
uk = node "${launcherPath}"
\`\`\`

## Required Rules

1. **Always use \`uk\` commands to change frontmatter, columns, order, or filenames.** Never rename or move card files manually.
2. **Pass \`--from ${from}\` to \`uk comment\`.** Antigravity shells lack \`CLAUDE_CODE_SESSION_ID\`, so omitting \`--from\` fails. Exception: in a card session started by uk (the shell has \`UK_SESSION_ID\` and the prompt starts with "This task is uhd-kanban card k<id>."), do not pass \`--from\`; uk uses the card's name \`k<id>\`.
3. **Ignore \`SendMessage to=...\` lines in \`uk comment\` output.** The comment is already saved in the card \`.md\` file; never pass \`main\` or \`k123\` to Antigravity's \`send_message\` tool.
4. **Always pass a recipient name to \`uk inbox\`.** E.g. \`uk inbox ${from}\` or \`uk inbox main\`. A card session uses \`uk inbox k<id>\`.
5. **Run \`uk check\` after editing card body text** above \`## Comments\` (must exit 0).
6. **Wrap the literal word \`ultracode\` in backticks or quotes** in bodies and comments.
7. **Claude Code-specific commands:** \`uk run\` and \`uk recover\` start card sessions (\`claude --bg\`, or the executor for \`service:\` tagged cards), so run them only when the user explicitly asks to delegate the work to a card session. Do not call Claude Code hook internals (\`guard\`, \`outbox\`, \`message-log\`, \`main --set\`).

## Common Commands

Positions: \`--top\` · \`--bottom\` (default) · \`--before <k id>\` · \`--after <k id>\`. Cards accept \`k123\` or \`123\`. Run \`uk <command> --help\` for full options.

| Command | Purpose |
|---|---|
| \`uk init [--dir <path>] [--locale ko\\|en]\` | Initialize \`.uhd-kanban/\` and \`kanban/\` in a project |
| \`uk board [--json]\` | Show column counts, running session states, and milestone progress |
| \`uk flow [--json]\` | Show milestone dependency graphs, recent results, and messages |
| \`uk check\` | Validate \`config.json\`, the profile table (\`profiles.v2.json\`; \`profiles.json\` on a format 1 board), and all cards |
| \`uk new --type <task\\|bug\\|decision\\|milestone> --title <title> [--status] [--priority] [--tags a,b] [--depends k1] [--collection k1] [--body-file <path>] [position]\` | Create a new card |
| \`uk set <k id> [--title] [--priority] [--add-tag a,b] [--remove-tag a,b] [--add-depends k1] [--remove-depends k1] [--add-collection k1] [--remove-collection k1]\` | Update card metadata |
| \`uk move <k id> <status> [position] [--force]\` | Move card to another column |
| \`uk order <k id> <position>\` | Reorder card within its column |
| \`uk renumber <status>\` | Renumber sequence prefixes in a column |
| \`uk comment <k id> --kind <kind> --to <name>[,<name>] --from ${from} (--text <text> \\| --text-file <path>)\` | Append comment (\`kind\`: \`progress\`, \`question\`, \`answer\`, \`result\`, \`handoff\`, \`decision\`, etc.) |
| \`uk inbox ${from} [--all] [--kind a,b]\` | Check unanswered comments (use \`uk inbox main\` for main's inbox) |
| \`uk main\` | Show currently registered Claude Code main session |
| \`uk archive [--dry-run]\` | Archive completed cards past retention days |
| \`uk locale\` | Show board output locale |
`
}

export const run = async ({ positional, flags }, { skillRoot }) => {
  const target = positional[0]
  if (target != TARGET) throw new UsageError(t('skill.target', { target: target ?? '-' }))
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
    assertManaged(skillPath, SKILL_MARKER)
    assertManaged(scriptPath, SCRIPT_MARKER)
    if (existsSync(skillPath)) unlinkSync(skillPath)
    if (existsSync(scriptPath)) unlinkSync(scriptPath)
    removeEmptyDir(scriptsDir)
    removeEmptyDir(targetDir)
    console.log(t('skill.removed', { path: targetDir }))
    return 0
  }

  const from = stringFlag(flags, 'from') ?? DEFAULT_FROM
  if (!isName(from) || from == USER || from == 'main' || isCardSessionName(from)) {
    throw new UsageError(t('skill.badFrom', { name: from }))
  }

  const locale = stringFlag(flags, 'locale') ?? defaultLocale()
  if (!LOCALES.includes(locale)) {
    throw new UsageError(t('skill.locale', { value: locale, locales: LOCALES }))
  }

  const existed = existsSync(skillPath)
  assertManaged(skillPath, SKILL_MARKER)
  assertManaged(scriptPath, SCRIPT_MARKER)

  mkdirSync(scriptsDir, { recursive: true })
  writeFileSync(scriptPath, launcherScript(skillRoot), 'utf8')
  try {
    chmodSync(scriptPath, 0o755)
  } catch {
    // Windows 등 chmod 미지원 환경은 무시한다.
  }
  writeFileSync(skillPath, antigravitySkillMd({ launcherPath: scriptPath, from, locale }), 'utf8')

  console.log(t(existed ? 'skill.updated' : 'skill.installed', { path: targetDir, from, locale }))
  return 0
}

// 프로젝트 루트에 `.uhd-kanban/`(config.json · profiles.v2.json · .gitignore)과 `kanban/` 을 만든다. 보드 형식은 BOARD_FORMAT(format.mjs)이다.
// 이미 `.uhd-kanban/` 이 있으면 아무것도 바꾸지 않고 종료 코드 1 로 끝난다.
// 보드가 겹치게 되면(root.mjs 의 overlappingBoards) 아무것도 바꾸지 않고 종료 코드 1 로 끝난다. 보드는 가장 가까운 것이 쓰이므로 겹치면 어느 보드를 쓰는지가 부른 디렉터리에 따라 갈린다.
// git worktree 안이고 주 worktree 쪽에 보드가 있으면(root.mjs 의 shadowingBoard) 아무것도 바꾸지 않고 종료 코드 1 로 끝난다. uk 는 git worktree 안에서 주 worktree 의 보드를 쓰므로 여기 만든 보드는 쓰이지 않는다.
// config.json 의 locale 은 --locale 로 정하고, 없으면 지금 환경 변수(LC_ALL → LC_MESSAGES → LANG)로 정한다. 그 뒤로는 환경 변수와 무관하게 이 값을 쓴다.
// .gitignore 는 loadProject 가 쓴다(root.mjs 의 syncIgnoreFile). 이미 있는 보드도 다음 uk 실행에서 같은 내용으로 고쳐진다.
// 열 디렉터리는 카드가 처음 들어갈 때 만든다. 쓰지 않는 상태의 빈 디렉터리를 남기지 않으려는 것이다.
// config.json 의 ids.start(첫 카드 번호)는 --id-start 로 정하고, 없으면 templates/config.json 의 값(1)이다.
// uhd-kanban init [--dir <경로>] [--locale ko|en] [--id-start <k id>]

import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { UsageError, VALUE, cardId, stringFlag } from '../args.mjs'
import { LOCALES, envLocale, t, translator } from '../i18n.mjs'
import { BOARD_FORMAT } from '../format.mjs'
import { formatConfig, idStart, loadProject, readJson } from '../project.mjs'
import { BOARD_DIR, SETTINGS_DIR, configFile, ignoreFile, overlappingBoards, profilesFile, shadowingBoard } from '../root.mjs'

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { dir: VALUE, locale: VALUE, 'id-start': VALUE }, positional: 0 }

export const run = async ({ flags }, { skillRoot }) => {
  const root = resolve(stringFlag(flags, 'dir') ?? process.cwd())
  const locale = stringFlag(flags, 'locale') ?? envLocale()
  if (!LOCALES.includes(locale)) throw new UsageError(t('init.locale', { value: flags.locale, locales: LOCALES }))
  const tr = translator(locale)
  const start = flags['id-start'] == null ? null : cardId(flags['id-start'], '--id-start')
  const settings = join(root, SETTINGS_DIR)
  if (existsSync(settings)) {
    console.error(tr('init.exists', { path: settings }))
    return 1
  }
  const { ancestor, children, home } = overlappingBoards(root)
  if (home) {
    console.error(tr('init.home', { path: root }))
    return 1
  }
  if (ancestor != null) {
    console.error(tr('init.ancestor', { path: root, ancestor }))
    return 1
  }
  if (children.length > 0) {
    console.error(tr('init.children', { path: root, children }))
    return 1
  }
  const shadow = shadowingBoard(root)
  if (shadow != null) {
    console.error(tr('init.worktree', { path: root, board: shadow }))
    return 1
  }
  mkdirSync(settings, { recursive: true })
  const template = readJson(join(skillRoot, 'templates', 'config.json'))
  writeFileSync(configFile(root), formatConfig({ format: BOARD_FORMAT, locale, ...template, ...(start == null ? {} : { ids: { ...template.ids, start } }) }))
  copyFileSync(join(skillRoot, 'templates', 'profiles.json'), profilesFile(root, BOARD_FORMAT))
  mkdirSync(join(root, BOARD_DIR), { recursive: true })
  const project = loadProject(root)
  console.log(tr('init.created', { files: [configFile(root), profilesFile(root, BOARD_FORMAT), ignoreFile(root)].map((path) => relative(root, path)).concat(`${BOARD_DIR}/`), locale }))
  console.log(tr('init.columns', { count: project.config.columns.length, dirs: project.config.columns.map((column) => column.dir) }))
  console.log(tr('init.idStart', { start: idStart(project.config) }))
  return 0
}

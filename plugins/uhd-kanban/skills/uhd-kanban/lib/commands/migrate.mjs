// 옛 보드를 지금 형식(format.mjs 의 BOARD_FORMAT)으로 바꾼다.
// 바꾸는 것:
// 1. 0.4.0 까지 만든 보드: 코멘트 kind 를 한국어 낱말에서 영어 id 로 바꾸고 config.json 에 locale 을 넣는다.
//    config.json 의 comments.kinds(LEGACY_KINDS 표 · RUN_KINDS 에 없는 것을 더한다) · locale(없으면 ko),
//    열 디렉터리와 archive.dir 의 모든 카드 파일에서 `## Comments` 아래 머리 줄 `### c<n> [<kind>]` 의 kind.
// 2. 형식 1 보드: profiles.json 을 profiles.v2.json 으로 옮기고 config.json 에 format 을 적는다. 옮기기 전에 그 표를 validateProfiles 로 검사한다.
// 3. 형식 2 의 프로필 표에 services 가 없으면 templates/profiles.json 의 services 를 더한다. 0.23.1 까지의 init 이 만든 profiles.json 에는 services 가 없어,
//    더하지 않으면 옮긴 보드에서만 service: 태그가 tags.serviceNoTable 로 거절된다. 새 보드는 init 이 그 템플릿을 복사하므로 같은 표를 갖는다.
// 보드가 옛 config.json 으로는 loadProject 를 통과하지 못하므로 config.json 을 직접 읽는다. 쓰기 전에 모든 파일의 새 내용을 계산하고 검사한다.
// 다시 실행해도 바꿀 것이 없으면 아무것도 쓰지 않는다. 카드 → 프로필 표 옮기기 → 프로필 표의 services → config.json 차례로 쓰므로, 중간에 끊겨도 다시 실행하면 이어서 바꾼다.
// uhd-kanban migrate [--dry-run]

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { cardPaths } from '../board.mjs'
import { moveFile } from '../cards.mjs'
import { renameKinds } from '../comments.mjs'
import { t } from '../i18n.mjs'
import { LEGACY_KINDS, RUN_KINDS, kindId } from '../kinds.mjs'
import { withLock } from '../lock.mjs'
import { ProjectError } from '../errors.mjs'
import { validateProfiles } from '../profiles.mjs'
import { BOARD_FORMAT, LEGACY_FORMAT, boardFormat } from '../format.mjs'
import { findRoot, formatConfig, readJson, validateConfig } from '../project.mjs'
import { BOARD_DIR, SETTINGS_DIR, configFile, profilesFile } from '../root.mjs'
import { SWITCH } from '../args.mjs'

// 0.4.0 까지의 프롬프트와 출력은 한국어였다.
const LEGACY_LOCALE = 'ko'

// 형식 1 의 profiles.json 을 옮길지 정한다. 반환: 옮길 경로 { from, to } 이거나, 이미 옮겼으면 null.
// 끊긴 migrate 를 다시 실행하면 profiles.json 은 없고 profiles.v2.json 만 있다. 둘 다 있거나 둘 다 없으면 어느 것이 표인지 몰라 멈춘다.
const profilesMove = (root) => {
  const from = profilesFile(root, LEGACY_FORMAT)
  const to = profilesFile(root, BOARD_FORMAT)
  if (existsSync(from) && existsSync(to)) throw new ProjectError(t('migrate.profilesBoth', { from, to }))
  if (!existsSync(from) && !existsSync(to)) throw new ProjectError(t('migrate.profilesMissing', { from, to }))
  if (!existsSync(from)) return null
  const problems = validateProfiles(readJson(from), BOARD_FORMAT, relative(root, from))
  if (problems.length > 0) throw new ProjectError(t('project.invalid', { path: from, problems }))
  return { from, to }
}

// 프로필 표 글에 templates/profiles.json 의 services 를 더한 글. 이미 services 가 있으면 null.
// 사용자가 고친 줄 모양을 그대로 두려고 표 끝의 `}` 앞에 템플릿의 services 글을 끼운다. 결과는 run 이 쓰기 전에 validateProfiles 로 검사한다.
const SERVICES_KEY = '"services": '
const withServices = (text, skillRoot) => {
  if (Object.hasOwn(JSON.parse(text), 'services')) return null
  const template = readFileSync(join(skillRoot, 'templates', 'profiles.json'), 'utf8')
  const services = template.slice(template.indexOf(SERVICES_KEY), template.lastIndexOf('}')).trimEnd()
  return `${text.slice(0, text.lastIndexOf('}')).trimEnd()},\n  ${services}\n}\n`
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { 'dry-run': SWITCH }, positional: 0 }

export const run = async ({ flags }, { skillRoot }) => {
  const dryRun = flags['dry-run'] == true
  const root = findRoot()
  const settingsPath = join(root, SETTINGS_DIR)
  const configPath = configFile(root)
  return withLock(settingsPath, async () => {
    const config = readJson(configPath)
    // 이 판보다 새 형식이면 내려 쓰지 않는다.
    if (boardFormat(config) > BOARD_FORMAT) throw new ProjectError(t('project.invalid', { path: configPath, problems: [t('config.formatNewer', { value: config.format, supported: BOARD_FORMAT })] }))
    const kinds = config?.comments?.kinds
    if (!Array.isArray(kinds) || kinds.some((kind) => typeof kind != 'string')) throw new ProjectError(t('project.invalid', { path: configPath, problems: [t('config.kinds')] }))
    const nextKinds = [...new Set([...kinds.map(kindId), ...RUN_KINDS])]
    const { format, locale, ...rest } = config
    const next = { format: BOARD_FORMAT, locale: locale ?? LEGACY_LOCALE, ...rest, comments: { ...config.comments, kinds: nextKinds } }
    const problems = validateConfig(next)
    if (problems.length > 0) throw new ProjectError(t('project.invalid', { path: configPath, problems }))
    const boardPath = join(root, BOARD_DIR)
    const cards = cardPaths(boardPath, config).map((path) => {
      const text = readFileSync(path, 'utf8')
      return { path, text, ...renameKinds(text, LEGACY_KINDS) }
    })
    const unknown = cards.flatMap((card) => card.kinds.filter((kind) => !nextKinds.includes(kind)).map((kind) => `${relative(root, card.path)}: [${kind}]`))
    if (unknown.length > 0) throw new ProjectError(t('migrate.unknownKinds', { items: unknown }))
    const move = profilesMove(root)
    const profilesPath = profilesFile(root, BOARD_FORMAT)
    const servicesText = withServices(readFileSync(move?.from ?? profilesPath, 'utf8'), skillRoot)
    const servicesProblems = servicesText == null ? [] : validateProfiles(JSON.parse(servicesText), BOARD_FORMAT, relative(root, profilesPath))
    if (servicesProblems.length > 0) throw new ProjectError(t('project.invalid', { path: profilesPath, problems: servicesProblems }))
    const changed = cards.filter((card) => card.count > 0)
    const configText = formatConfig(next)
    const configChanged = configText != readFileSync(configPath, 'utf8')
    const headers = changed.reduce((sum, card) => sum + card.count, 0)
    const kindsChanged = locale == null || nextKinds.join() != kinds.join()
    if (kindsChanged) console.log(t('migrate.config', { before: kinds, after: nextKinds, locale: next.locale }))
    if (move) console.log(t(dryRun ? 'migrate.formatDry' : 'migrate.format', { from: format ?? LEGACY_FORMAT, to: BOARD_FORMAT, profiles: relative(root, move.from), next: relative(root, move.to) }))
    if (servicesText != null) console.log(t(dryRun ? 'migrate.servicesDry' : 'migrate.services', { path: relative(root, profilesPath) }))
    console.log(t(dryRun ? 'migrate.summaryDry' : 'migrate.summary', { cards: changed.length, total: cards.length, headers, config: configChanged }))
    if (dryRun) return 0
    changed.forEach((card) => writeFileSync(card.path, card.body))
    if (move) moveFile({ root, boardPath }, move.from, move.to)
    if (servicesText != null) writeFileSync(profilesPath, servicesText)
    if (configChanged) writeFileSync(configPath, configText)
    return 0
  })
}

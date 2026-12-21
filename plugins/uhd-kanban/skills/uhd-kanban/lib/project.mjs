// 프로젝트 루트를 찾고 `.uhd-kanban/config.json` 을 읽어 검증한다. 루트를 찾는 규칙은 root.mjs 가 갖는다.

import { existsSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { LOCALES, configLocale, kindText, t } from './i18n.mjs'
import { NoProjectError, ProjectError } from './errors.mjs'
import { ID, ID_PATTERN } from './ids.mjs'
import { LEGACY_KINDS, RUN_KINDS, kindId } from './kinds.mjs'
import { BOARD_FORMAT, LEGACY_FORMAT, boardFormat } from './format.mjs'
import { validateProfiles } from './profiles.mjs'
import { BOARD_DIR, SETTINGS_DIR, configFile, findCallerRootOrNull, otherProfilesFile, profilesFile, rememberBoard, syncIgnoreFile } from './root.mjs'

// order.width(파일 이름의 순서 번호 자릿수)의 범위.
const MIN_ORDER_WIDTH = 3
const MAX_ORDER_WIDTH = 8

// monitor.interval_seconds 의 하한. 갱신마다 `claude agents --json` 과 node 프로세스가 하나씩 돈다.
const MIN_MONITOR_SECONDS = 10

// run.max_parallel 이 없을 때의 동시 실행 수와 무제한 값. 이 키보다 먼저 만든 보드의 config.json 에는 키가 없으므로 없으면 기본값을 쓴다.
const DEFAULT_MAX_PARALLEL = 3
export const UNLIMITED = -1

// run · recover 가 동시에 돌리는 카드 세션의 최대 수. UNLIMITED 이면 제한이 없다.
export const maxParallel = (config) => config.run.max_parallel ?? DEFAULT_MAX_PARALLEL

// run · recover 가 카드 세션에 넣는 환경 변수(이름 → 값). 키가 없으면 넣지 않는다. 넣는 방법은 카드 실행기의 launchSettings · launch 가 갖는다(lib/executors/).
export const runEnv = (config) => config.run.env ?? {}

// 새 카드에 줄 가장 작은 id. 이 키보다 먼저 만든 보드의 config.json 에는 ids 가 없으므로 없으면 1 이다.
// 카드 파일을 옮겨 오지 않은 새 보드가 옛 보드의 번호(문서에 적힌 k1 ~ k420 등)와 겹치지 않게 하려는 것이다(2026-11-27 doghoodie 요청).
const DEFAULT_ID_START = 1
export const idStart = (config) => config.ids?.start ?? DEFAULT_ID_START

// 환경 변수 이름 규칙. POSIX 의 portable 이름(영문자 · 숫자 · 밑줄, 숫자로 시작하지 않음)이다.
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

// initial · run.finish · dependencies.abandoned 가 없을 때의 값. 이 키보다 먼저 만든 보드에는 키가 없다.
// columns 를 바꾼 보드에서 없는 status 를 가리키지 않도록, 쓰기 전에 그 보드의 columns 에 맞는 것만 남긴다.
const DEFAULT_INITIAL = { task: 'to-do', bug: 'to-do', decision: 'to-do', milestone: 'open' }
const DEFAULT_FINISH = { task: 'in-review', bug: 'in-review', decision: 'in-review' }
const DEFAULT_ABANDONED = ['cancelled']

// 없앤 열의 status → 그 열의 카드를 합친 열의 status. 이 열이 남은 보드는 uk check 가 알리고, uk migrate 가 열을 없애고 그 열의 카드와
// status_history 항목을 합친 열로 옮긴다.
// - implemented(0.45.0 까지): decision 의 마지막 열이 implemented(반영할 코드가 있는 결정)와 done(반영할 코드가 없는 결정) 두 가지였고,
//   끝난 카드를 다루는 코드(archive.columns · completed_at)는 implemented 를 끝난 열로 보지 않았다. 0.46.0 에서 done 에 합쳤다(2026-12-21 사용자 결정).
// - decided(0.46.0 까지): decision 만 task · bug 와 다른 열을 지났다. 0.47.0 부터 decision 도 [result] 뒤 in-review 로 가고, 메인 세션이 검토해
//   반영 카드를 만든 뒤 done 으로 옮긴다(2026-12-21 사용자 결정). decided 는 dependencies.resolved 에 있어 기다리는 카드를 막지 않았으므로
//   그 열의 카드는 같은 뜻인 done 에 합친다.
// - planned · active(0.47.0 까지): milestone 이 소속 카드의 진행을 열로 따로 저장했다(소속 카드가 run.status 로 가면 uk 가 active 로 옮겼다).
//   0.48.0 부터 milestone 의 열은 열림(open)과 닫힘(done) 두 가지이고, 진행 정도는 소속 카드의 열에서 계산한다(lanes.mjs 의 boardLanes,
//   2026-12-21 사용자 결정 「B 열림 · 닫힘 + 진행 계산」 · 「open 새 이름」).
export const LEGACY_STATUSES = { implemented: 'done', decided: 'done', planned: 'open', active: 'open' }

// 합칠 열이 config.json 에 없을 때 uk migrate 가 만들 열의 status → 디렉터리. 만든 열은 그 열로 합치는 없앤 열 가운데 columns 의 첫 열 자리에
// 놓이고, 합치는 열들이 받던 type 을 받는다. 템플릿의 6-planned 자리에 6-open 이 놓여 그 뒤 열(8-cancelled)의 columns 차례(pane 의 열 색)가 그대로다.
export const LEGACY_NEW_COLUMNS = { open: '6-open' }

// 없앤 열 가운데 run.finish 가 가리키던 열 → 그 열이 받던 type 이 [result] 뒤에 갈 열. 카드와 status_history 는 LEGACY_STATUSES 대로 옮기고,
// run.finish 의 값만 이 열로 바꾼다. uk migrate 는 이 열의 types 에 없앤 열이 받던 type 을 더한다(템플릿의 in-review 는 task · bug · decision 을 받는다).
export const LEGACY_FINISH = { decided: 'in-review' }

// config.json 에 남은, 없앤 열. 반환: [{ column, target, finish }]. target 은 합칠 열, finish 는 run.finish 를 바꿀 열이고 config 에 없으면 null 이다.
// LEGACY_FINISH 에 없는 열의 finish 는 target 이다. config 에 없는 합칠 열이 LEGACY_NEW_COLUMNS 에 있으면 target 은 uk migrate 가 만들 열({ dir, status, types })이고
// created 가 true 다.
export const legacyColumns = (config) => {
  const legacy = config.columns.filter((column) => Object.hasOwn(LEGACY_STATUSES, column.status))
  const created = (status) => (Object.hasOwn(LEGACY_NEW_COLUMNS, status)
    ? { dir: LEGACY_NEW_COLUMNS[status], status, types: [...new Set(legacy.filter((column) => LEGACY_STATUSES[column.status] == status).flatMap((column) => column.types))], created: true }
    : null)
  const columnOf = (status) => config.columns.find((item) => item.status == status) ?? created(status)
  return legacy.map((column) => ({
    column,
    target: columnOf(LEGACY_STATUSES[column.status]),
    finish: columnOf(LEGACY_FINISH[column.status] ?? LEGACY_STATUSES[column.status]),
  }))
}

const allows = (config, status, type) => config.columns.some((column) => column.status == status && column.types.includes(type))

const validDefaults = (config, defaults) => Object.fromEntries(Object.entries(defaults).filter(([type, status]) => allows(config, status, type)))

// type 마다 카드 세션이 [result] 를 남긴 뒤 카드를 옮길 status. 없는 type 은 옮기지 않는다.
const finishStatuses = (config) => config.run.finish ?? validDefaults(config, DEFAULT_FINISH)

export const finishStatus = (config, type) => {
  const finish = finishStatuses(config)
  return Object.hasOwn(finish, type) ? finish[type] : null
}

// 다시 끝나지 않는 status. 이 열의 카드를 depends_on 에 둔 카드는 --force 없이 dependencies.gate 열로 옮길 수 없다.
export const abandonedStatuses = (config) => config.dependencies.abandoned ?? DEFAULT_ABANDONED.filter((status) => config.columns.some((column) => column.status == status))

// 끝난 status. 이 열의 카드는 다시 진행되지 않는다.
export const endedStatuses = (config) => [...config.dependencies.resolved, ...abandonedStatuses(config)]

// completed_at 을 적는 status: archive.columns 가운데 dependencies.resolved 인 열. 템플릿에서는 done 하나다.
// abandoned 열(cancelled)은 resolved 와 겹칠 수 없으므로(config.abandonedResolved) archive.columns 에 넣어도 completed_at 을 적지 않는다.
// 그래서 보드 모니터 그래프의 끝난 카드(metrics.mjs)에 cancelled 로 끝난 카드가 들지 않는다(2026-11-04 사용자 결정 「done 만」).
export const completedStatuses = (config) => config.archive.columns.filter((status) => config.dependencies.resolved.includes(status))

// uk new 가 --status 없이 type 의 카드를 둘 status. 없는 type 은 --status 로 준다.
// columns 의 차례로 정하지 않는다. done 이 milestone 을 받으면 open 보다 앞에 있다.
export const initialStatus = (config, type) => {
  const initial = config.initial ?? validDefaults(config, DEFAULT_INITIAL)
  return Object.hasOwn(initial, type) ? initial[type] : null
}

// collection 은 카드가 속한 milestone 카드의 id 목록이다(Nimbalyst 의 items 를 옮긴 키).
export const COLLECTION_TYPE = 'milestone'

// milestone 을 받는 열. open: 끝나지 않은 열(columns 차례, 열린 milestone). finished: milestone 을 받는 dependencies.resolved 의 열(닫은 milestone).
// 템플릿에서는 open 과 done 이다. 진행 정도는 열이 아니라 소속 카드의 열에서 계산한다(lanes.mjs 의 boardLanes).
export const milestoneStatuses = (config) => {
  const statuses = config.columns.filter((column) => column.types.includes(COLLECTION_TYPE)).map((column) => column.status)
  const ended = endedStatuses(config)
  return { open: statuses.filter((status) => !ended.includes(status)), finished: statuses.find((status) => config.dependencies.resolved.includes(status)) ?? null }
}

// cwd 에서 보드를 찾지 못했다는 오류. 종료 코드 3 이다(bin/uhd-kanban.mjs).
export const noRootError = (cwd) => new NoProjectError(t('project.noRoot', { cwd, settings: SETTINGS_DIR }))

// cwd 위에 보드가 없으면 부른 세션을 띄운 디렉터리에서 다시 찾는다(root.mjs 의 findCallerRootOrNull).
export const findRoot = (cwd = process.cwd()) => {
  const root = findCallerRootOrNull(cwd)
  if (root == null) throw noRootError(cwd)
  return root
}

export const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new ProjectError(t('project.badJson', { path, message: error.message }))
  }
}

// config.json 을 templates/config.json 과 같은 모양으로 쓴다. 최상위 키마다 한 줄이고, 객체 목록(columns)은 항목마다 한 줄이다.
// JSON.stringify(config, null, 2) 는 열 하나를 여러 줄로 풀어 사람이 열 차례를 한눈에 보지 못한다. init 과 migrate 가 쓴다.
const inline = (value) => {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`
  if (value == null || typeof value != 'object') return JSON.stringify(value)
  const entries = Object.entries(value)
  return entries.length == 0 ? '{}' : `{ ${entries.map(([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`).join(', ')} }`
}

export const formatConfig = (config) => {
  const lines = Object.entries(config).map(([key, value]) => {
    const head = `  ${JSON.stringify(key)}: `
    const rows = Array.isArray(value) && value.some((item) => item != null && typeof item == 'object')
    return rows ? `${head}[\n${value.map((item) => `    ${inline(item)}`).join(',\n')}\n  ]` : `${head}${inline(value)}`
  })
  return `{\n${lines.join(',\n')}\n}\n`
}

// 명령이 받은 kind 를 id 로 바꾸고 comments.kinds 에 있는지 본다. 반환: kind id.
export const assertKind = (project, kind) => {
  const id = kindId(kind)
  const kinds = project.config.comments.kinds
  if (!kinds.includes(id)) throw new ProjectError(t('kind.notAllowed', { kind, kinds: kinds.map((item) => kindText(item)) }))
  return id
}

// 열 dir: <순서 번호>-<id>.
const COLUMN_DIR = new RegExp(`^\\d+-${ID_PATTERN}$`)

// status · type · archive.dir 의 이름. ID.test 는 문자열이 아닌 값을 문자열로 바꿔 보므로(true → 'true') 형을 먼저 본다.
const isName = (value) => typeof value == 'string' && ID.test(value)

const isPositiveInteger = (value) => Number.isInteger(value) && value > 0

// initial · run.finish 처럼 type 이름 → status 이름인 객체를 본다. 없으면(null) 기본값을 쓰므로 문제가 아니다.
const typeStatusProblems = (columns, key, map) => {
  if (map == null) return []
  if (typeof map != 'object' || Array.isArray(map)) return [t('config.typeStatusObject', { key })]
  return Object.entries(map)
    .filter(([type, status]) => !columns.some((column) => column?.status == status && column?.types?.includes?.(type)))
    .map(([type, status]) => t('config.typeStatusBad', { key, type, status }))
}

// run.env 를 본다. 없으면(null) 넣지 않으므로 문제가 아니다.
const envProblems = (env) => {
  if (env == null) return []
  if (typeof env != 'object' || Array.isArray(env)) return [t('config.runEnvObject', { value: JSON.stringify(env) })]
  return Object.entries(env).flatMap(([name, value]) => [
    ...(ENV_NAME.test(name) ? [] : [t('config.runEnvName', { name: JSON.stringify(name) })]),
    ...(typeof value == 'string' ? [] : [t('config.runEnvValue', { name, value: JSON.stringify(value) })]),
  ])
}

// dependencies · archive 의 status 이름 배열을 본다. columns 에 없는 status 를 하나씩 알린다.
const statusListProblems = (statuses, key, list) => !Array.isArray(list)
  ? [t('config.statusList', { key })]
  : list.filter((status) => !statuses.has(status)).map((status) => t('config.unknownStatus', { key, status }))

// 0.4.0 까지의 한국어 kind 가 남았으면 migrate 를 알린다. 그 밖의 형식 위반은 형식만 알린다.
const kindProblems = (kinds) => {
  if (!Array.isArray(kinds) || kinds.length == 0 || kinds.some((kind) => typeof kind != 'string')) return [t('config.kinds')]
  const legacy = kinds.filter((kind) => Object.hasOwn(LEGACY_KINDS, kind))
  const malformed = kinds.filter((kind) => !Object.hasOwn(LEGACY_KINDS, kind) && !ID.test(kind))
  return [
    ...(legacy.length > 0 ? [t('config.kindsLegacy', { kinds: legacy })] : []),
    ...malformed.map((kind) => t('config.kindMalformed', { kind })),
    ...(legacy.length > 0 ? [] : RUN_KINDS.filter((kind) => !kinds.includes(kind)).map((kind) => t('config.runKindMissing', { kind }))),
  ]
}

// 문제를 하나씩 멈추지 않고 모두 모아 한 번에 알린다.
export const validateConfig = (config) => {
  const problems = []
  const format = config?.format
  if (format !== undefined && (!Number.isInteger(format) || format < LEGACY_FORMAT)) problems.push(t('config.format', { value: JSON.stringify(format) }))
  else if (format > BOARD_FORMAT) problems.push(t('config.formatNewer', { value: format, supported: BOARD_FORMAT }))
  const columns = Array.isArray(config?.columns) ? config.columns : []
  if (columns.length == 0) problems.push(t('config.columnsEmpty'))
  const dirs = new Set()
  const statuses = new Set()
  columns.forEach((column, index) => {
    const at = `columns[${index}]`
    if (typeof column?.dir != 'string' || !COLUMN_DIR.test(column.dir)) problems.push(t('config.columnDir', { at, dir: column?.dir }))
    if (!isName(column?.status)) problems.push(t('config.columnStatus', { at, status: column?.status }))
    if (dirs.has(column?.dir)) problems.push(t('config.columnDirDup', { at, dir: column?.dir }))
    if (statuses.has(column?.status)) problems.push(t('config.columnStatusDup', { at, status: column?.status }))
    dirs.add(column?.dir)
    statuses.add(column?.status)
    const types = column?.types
    if (!Array.isArray(types) || types.length == 0 || types.some((type) => !isName(type))) problems.push(t('config.columnTypes', { at }))
  })
  if (config?.locale != null && !LOCALES.includes(config.locale)) problems.push(t('config.locale', { value: JSON.stringify(config.locale), locales: LOCALES }))
  const order = config?.order ?? {}
  if (!Number.isInteger(order.width) || order.width < MIN_ORDER_WIDTH || order.width > MAX_ORDER_WIDTH) problems.push(t('config.orderWidth', { min: MIN_ORDER_WIDTH, max: MAX_ORDER_WIDTH, value: order.width }))
  if (!isPositiveInteger(order.step)) problems.push(t('config.orderStep', { value: order.step }))
  const ids = config?.ids
  if (ids !== undefined && (ids == null || typeof ids != 'object' || Array.isArray(ids) || !isPositiveInteger(ids.start))) problems.push(t('config.idStart', { value: JSON.stringify(ids) }))
  const dependencies = config?.dependencies ?? {}
  for (const key of ['gate', 'resolved']) statusListProblems(statuses, `dependencies.${key}`, dependencies[key]).forEach((problem) => problems.push(problem))
  const abandoned = dependencies.abandoned
  const resolved = Array.isArray(dependencies.resolved) ? dependencies.resolved : []
  if (abandoned != null) statusListProblems(statuses, 'dependencies.abandoned', abandoned).forEach((problem) => problems.push(problem))
  if (Array.isArray(abandoned)) abandoned.filter((status) => resolved.includes(status)).forEach((status) => problems.push(t('config.abandonedResolved', { status })))
  kindProblems(config?.comments?.kinds).forEach((problem) => problems.push(problem))
  const archive = config?.archive ?? {}
  statusListProblems(statuses, 'archive.columns', archive.columns).forEach((problem) => problems.push(problem))
  if (!Number.isInteger(archive.after_days) || archive.after_days < 0) problems.push(t('config.afterDays', { value: archive.after_days }))
  if (!isName(archive.dir) || dirs.has(archive.dir)) problems.push(t('config.archiveDir', { value: archive.dir }))
  if (!statuses.has(config?.run?.status)) problems.push(t('config.runStatus', { value: config?.run?.status }))
  const parallel = config?.run?.max_parallel
  if (parallel != null && (!Number.isInteger(parallel) || (parallel < 1 && parallel != UNLIMITED))) problems.push(t('config.maxParallel', { unlimited: UNLIMITED, fallback: DEFAULT_MAX_PARALLEL, value: JSON.stringify(parallel) }))
  typeStatusProblems(columns, 'initial', config?.initial).forEach((problem) => problems.push(problem))
  typeStatusProblems(columns, 'run.finish', config?.run?.finish).forEach((problem) => problems.push(problem))
  envProblems(config?.run?.env).forEach((problem) => problems.push(problem))
  // run.settings 는 카드 세션에 넘길 Claude Code settings 파일 경로다(lib/session-settings.mjs). 파일이 있는지는 여기서 보지 않고 띄울 때 본다.
  // 경로가 이 Mac 의 파일을 가리키므로, 그 파일이 없는 Mac 에서도 check 와 다른 명령이 돌게 하려는 것이다.
  const settings = config?.run?.settings
  if (settings !== undefined && (typeof settings != 'string' || settings == '')) problems.push(t('config.runSettings', { value: JSON.stringify(settings) }))
  const interval = config?.monitor?.interval_seconds
  if (!Number.isInteger(interval) || interval < MIN_MONITOR_SECONDS) problems.push(t('config.interval', { min: MIN_MONITOR_SECONDS, value: interval }))
  return problems
}

export const loadProject = (cwd = process.cwd()) => {
  const root = findRoot(cwd)
  rememberBoard(root)
  syncIgnoreFile(root)
  const configPath = configFile(root)
  const config = readJson(configPath)
  const problems = validateConfig(config)
  if (problems.length > 0) throw new ProjectError(t('project.invalid', { path: configPath, problems }))
  const format = boardFormat(config)
  const profilesPath = profilesFile(root, format)
  const otherPath = otherProfilesFile(root, format)
  // 두 이름의 표가 함께 있으면 어느 것이 표인지 모른다. 형식 2 · 3 보드에 profiles.json 이 있으면 0.23.1 까지의 uk 가 그 파일로 보드를 읽는다(format.mjs).
  if (existsSync(profilesPath) && existsSync(otherPath)) throw new ProjectError(t('project.profilesBoth', { path: profilesPath, other: otherPath, format }))
  // migrate 는 프로필 표를 옮긴 뒤 config.json 에 format 을 적는다. 그 사이에 끊기면 형식 2 · 3 인데 profiles.json 만 있다.
  // 0.24.0 ~ 0.42.0 의 migrate 가 끊긴 형식 1 보드는 profiles.v2.json 만 있다.
  if (!existsSync(profilesPath) && existsSync(otherPath)) throw new ProjectError(t('project.migrateUnfinished', { path: otherPath, expected: profilesPath, format }))
  const profiles = readJson(profilesPath)
  const profileProblems = validateProfiles(profiles, format, relative(root, profilesPath))
  if (profileProblems.length > 0) throw new ProjectError(t('project.invalid', { path: profilesPath, problems: profileProblems }))
  return {
    root,
    config,
    format,
    profiles,
    profilesPath,
    locale: configLocale(config),
    boardPath: join(root, BOARD_DIR),
    settingsPath: join(root, SETTINGS_DIR),
    columnOf: (status) => config.columns.find((column) => column.status == status) ?? null,
  }
}

// 옛 보드를 지금 형식(format.mjs 의 BOARD_FORMAT)으로 바꾼다.
// 바꾸는 것:
// 1. 0.4.0 까지 만든 보드: 코멘트 kind 를 한국어 낱말에서 영어 id 로 바꾸고 config.json 에 locale 을 넣는다.
//    config.json 의 comments.kinds(LEGACY_KINDS 표 · RUN_KINDS 에 없는 것을 더한다) · locale(없으면 ko),
//    열 디렉터리와 archive.dir 의 모든 카드 파일에서 `## Comments` 아래 머리 줄 `### c<n> [<kind>]` 의 kind.
// 2. 형식 2 · 3 보드: 지난 이름 profiles.v2.json 의 프로필 표를 profiles.json 으로 옮긴다(format.mjs). 옮기기 전에 그 표를 validateProfiles 로 검사한다.
//    형식 1 보드의 profiles.json 은 그 자리에 둔다. 어느 형식이든 config.json 에 format 을 적는다.
// 3. 프로필 표에 services 가 없으면 templates/profiles.json 의 services 를 더한다. 0.23.1 까지의 init 이 만든 profiles.json 에는 services 가 없어,
//    더하지 않으면 옮긴 보드에서만 service: 태그가 tags.serviceNoTable 로 거절된다. 새 보드는 init 이 그 템플릿을 복사하므로 같은 표를 갖는다.
// 4. 형식 2 까지의 보드: question 코멘트마다 0.41.0 까지의 inbox 가 답으로 본 뒤 코멘트(comments.mjs 의 guessedReply)의 머리 줄 re 에 그 question 의 번호를 더하고
//    형식 3 이상은 답함을 re 로만 세므로, 적지 않으면 답한 question 이 다시 답하지 않은 것으로 목록에 나온다(docs/comment-delivery.md 5.4).
//    형식으로 한 번만 하는 것은, 형식 3 이상에서 다시 추정하면 --re 를 빠뜨린 답까지 답함으로 세기 때문이다.
// 5. 0.39.0 까지 쓰던 전달 파일(.uhd-kanban/ 의 outbox/ · delivered/ · turns/): 기록은 delivered.json 에 옮기고 세 디렉터리를 지운다(lib/delivery.mjs 의 legacyPlan · clearLegacy).
//    형식과 상관없이 그 디렉터리가 있으면 한다. 파일을 지우는 일이라 읽는 형식이 바뀌지 않으므로 형식을 올리지 않는다.
//    outbox 의 알림은 전달하지 않고 지운다. 0.40.0 부터 받는 세션이 delivered.json 에 없는 코멘트를 보드에서 가져가므로 그 알림이 가리키던 코멘트도 그때 전달된다.
// 6. 템플릿에서 없앤 열(project.mjs 의 LEGACY_STATUSES: 0.45.0 까지의 implemented, 0.46.0 까지의 decided 는 done 으로, 0.47.0 까지의 milestone 열
//    planned · active 는 open 으로): config.json 에서 그 열을 빼고, 다른 키(dependencies · archive.columns · initial · run.status)에 적힌 그 status 를
//    합칠 열의 status 로 바꾼다. 합칠 열 open 이 config 에 없으면 LEGACY_NEW_COLUMNS 의 디렉터리(6-open)로 만든다. run.finish 의 값은 LEGACY_FINISH 의 열
//    (decided → in-review)로 바꾸고 그 열의 types 에 없앤 열이 받던 type 을 더한다. 모든 카드의 status_history 에서 그 status 를 합칠 열의 status 로 바꾸고
//    (history.mjs 의 renameStatuses), 그 열의 카드는 합칠 열의 맨 아래로 옮긴다. 형식과 상관없이 그 열이 있으면 한다. 옛 uk 도 열이 적은 보드를 읽으므로 형식을 올리지 않는다.
//    그대로 두면 열을 지운 보드에서 그 status 의 항목이 든 카드가 uk check 의 card.historyStatus 위반이 되고, 위반이 있는 보드에서는 카드를 바꾸는 명령이 멈춘다.
// 보드가 옛 config.json 으로는 loadProject 를 통과하지 못하므로 config.json 을 직접 읽는다. 쓰기 전에 모든 파일의 새 내용을 계산하고 검사한다.
// 다시 실행해도 바꿀 것이 없으면 아무것도 쓰지 않는다. 카드 → 카드 열 옮기기 → 프로필 표 옮기기 → 프로필 표의 services → 전달 파일 → config.json 차례로 쓰므로,
// 중간에 끊겨도 다시 실행하면 이어서 바꾼다. 옮길 카드는 내용을 먼저 써서, 옮기기 전에 끊겨도 다시 실행할 때 status_history 에 항목을 두 번 적지 않는다.
// uhd-kanban migrate [--dry-run]

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { isSessionId } from '../agents.mjs'
import { cardPaths } from '../board.mjs'
import { cardText, moveFile } from '../cards.mjs'
import { addReplies, checkComments, guessedReply, renameKinds } from '../comments.mjs'
import { clearLegacy, legacyPlan } from '../delivery.mjs'
import { activeName, parseName } from '../filename.mjs'
import { FrontmatterError, parse } from '../frontmatter.mjs'
import { HISTORY_KEY, appendStatus, lastEntry, parseHistory, renameStatuses } from '../history.mjs'
import { t } from '../i18n.mjs'
import { LEGACY_KINDS, QUESTION_KIND, RUN_KINDS, kindId } from '../kinds.mjs'
import { addressNames } from '../main.mjs'
import { withLock } from '../lock.mjs'
import { ProjectError } from '../errors.mjs'
import { validateProfiles } from '../profiles.mjs'
import { BOARD_FORMAT, LEGACY_FORMAT, boardFormat, hasReplies } from '../format.mjs'
import { LEGACY_FINISH, LEGACY_STATUSES, completedStatuses, findRoot, formatConfig, legacyColumns, readJson, validateConfig } from '../project.mjs'
import { BOARD_DIR, SETTINGS_DIR, configFile, otherProfilesFile, profilesFile } from '../root.mjs'
import { now } from '../time.mjs'
import { SWITCH } from '../args.mjs'

// 0.4.0 까지의 프롬프트와 출력은 한국어였다.
const LEGACY_LOCALE = 'ko'

// 지난 이름 profiles.v2.json 의 프로필 표를 profiles.json 으로 옮길지 정한다. 반환: 옮길 경로 { from, to } 이거나, 옮길 것이 없으면 null.
// 형식 2 · 3 보드와, 0.24.0 ~ 0.42.0 의 migrate 가 끊긴 형식 1 보드는 profiles.v2.json 만 있다. 형식 1 보드와 이 판의 migrate 가 끊긴 보드는 profiles.json 만 있다.
// 둘 다 있거나 둘 다 없으면 어느 것이 표인지 몰라 멈춘다.
const profilesMove = (root) => {
  const from = otherProfilesFile(root, BOARD_FORMAT)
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

// 바꿔 쓸 본문과 re 를 더한 question 수. 0.41.0 까지의 inbox 와 같게, 값 규칙을 통과하고 kind 가 kinds 에 있는 코멘트(checkComments)만 본다.
// question 의 받는 이름이 여럿이면 어느 이름으로든 답으로 본 뒤 코멘트 중 번호가 가장 작은 것에 적는다. addressed 는 받는 이름을 inbox 가 같은 받는 쪽으로 보는 이름들로 바꾼다.
// 반환: { body, questions }.
const replyBody = (body, kinds, addressed) => {
  const { comments } = checkComments(body, kinds)
  const replies = new Map()
  let questions = 0
  comments.filter((comment) => comment.kind == QUESTION_KIND).forEach((question) => {
    const reply = question.to.map((name) => guessedReply(comments, question, addressed(name))).filter((found) => found != null).sort((a, b) => a.n - b.n)[0]
    if (reply == null || reply.re.includes(question.n)) return
    replies.set(reply.n, [...(replies.get(reply.n) ?? []), question.n])
    questions += 1
  })
  return { body: addReplies(body, replies).body, questions }
}

// 활성 카드의 session → 그 카드 세션 이름 k<id>. 0.38.0 까지의 turns/<session id>.json 을 그 이름의 기록으로 옮길 때 쓴다(lib/delivery.mjs 의 legacyPlan).
// 아카이브한 카드는 뺀다. uk archive 가 그 카드 세션의 기록을 지우기 때문이다(forgetCards). frontmatter 를 읽지 못한 카드는 찾을 수 없어 건너뛴다.
const cardSessions = (cards, archivePath) => new Map(cards.filter((card) => !card.path.startsWith(`${archivePath}${sep}`)).flatMap((card) => {
  try {
    const { data } = parse(card.text)
    return isSessionId(data.session) && Number.isInteger(data.id) ? [[data.session, `k${data.id}`]] : []
  } catch (error) {
    if (error instanceof FrontmatterError) return []
    throw error
  }
}))

// 바뀐 줄 수. renameKinds · addReplies 는 머리 줄만 그 자리에서 바꾸므로 줄 수가 같다.
const changedLines = (before, after) => {
  const lines = after.split('\n')
  return before.split('\n').filter((line, index) => line != lines[index]).length
}

// 키가 있을 때만 그 값을 change 로 바꾼 새 객체. 키를 새로 만들지 않는다. 그 키보다 먼저 만든 보드의 config.json 에는 initial · run.finish 등이 없다.
const replaced = (object, key, change) => (object != null && typeof object == 'object' && Object.hasOwn(object, key) ? { ...object, [key]: change(object[key]) } : object)

// 없앤 열(project.mjs 의 LEGACY_STATUSES)을 뺀 config. 그 status 를 적은 목록 · 표의 값은 합칠 열의 status 로, run.finish 의 값은 finish 열
// (project.mjs 의 legacyColumns)의 status 로 바꾸고, finish 열의 types 에 없앤 열이 받던 type 을 더한다. 없앤 열이 없으면 config 그대로다.
// 합칠 열 · finish 열이 없거나 합칠 열이 없앤 열의 type 을 받지 않으면 그 열의 카드나 카드 세션이 옮길 곳이 없으므로 멈춘다.
// config 에 없는 합칠 열 가운데 project.mjs 의 LEGACY_NEW_COLUMNS 에 있는 열은 만든다. 그 열로 합치는 없앤 열 가운데 columns 의 첫 열 자리에 놓고,
// 그 디렉터리를 다른 열이 쓰고 있으면 멈춘다.
const mergeColumns = (config) => {
  // columns 가 목록이 아닌 config 는 validateConfig 가 알린다.
  if (!Array.isArray(config.columns)) return config
  const legacy = legacyColumns(config)
  const blocked = legacy.flatMap(({ column, target, finish }) => [
    ...(target == null || column.types.some((type) => !target.types.includes(type)) ? [{ status: column.status, target: LEGACY_STATUSES[column.status], types: column.types }] : []),
    ...(finish == null && Object.hasOwn(LEGACY_FINISH, column.status) ? [{ status: column.status, target: LEGACY_FINISH[column.status], types: column.types }] : []),
  ])
  if (blocked.length > 0) throw new ProjectError(t('migrate.statusTarget', { items: blocked }))
  // 여러 없앤 열이 같은 열로 합쳐지므로(planned · active → open) 만들 열은 status 마다 한 번 본다.
  const created = [...new Map(legacy.filter(({ target }) => target.created).map(({ target }) => [target.status, target])).values()]
  const taken = created.filter((target) => config.columns.some((column) => column.dir == target.dir))
  if (taken.length > 0) throw new ProjectError(t('migrate.statusDir', { items: taken.map(({ status, dir }) => ({ status, dir })) }))
  if (legacy.length == 0) return config
  const merged = new Map(legacy.map(({ column, target }) => [column.status, target.status]))
  const finished = new Map(legacy.map(({ column, finish }) => [column.status, finish.status]))
  const renameList = (list) => (Array.isArray(list) ? [...new Set(list.map((status) => merged.get(status) ?? status))] : list)
  const renameMap = (names) => (map) => (map != null && typeof map == 'object' && !Array.isArray(map) ? Object.fromEntries(Object.entries(map).map(([type, status]) => [type, names.get(status) ?? status])) : map)
  const columns = config.columns.flatMap((column) => {
    if (merged.has(column.status)) {
      const { target } = legacy.find((item) => item.column === column)
      const first = legacy.find((item) => item.target.status == target.status)
      return target.created && first.column === column ? [{ dir: target.dir, status: target.status, types: target.types }] : []
    }
    const types = [...new Set([...column.types, ...legacy.filter(({ finish }) => finish.status == column.status).flatMap((item) => item.column.types)])]
    return [types.length == column.types.length ? column : { ...column, types }]
  })
  const steps = [
    (next) => replaced(next, 'initial', renameMap(merged)),
    (next) => replaced(next, 'dependencies', (dependencies) => ['gate', 'resolved', 'abandoned'].reduce((value, key) => replaced(value, key, renameList), dependencies)),
    (next) => replaced(next, 'archive', (archive) => replaced(archive, 'columns', renameList)),
    (next) => replaced(next, 'run', (run) => replaced(replaced(run, 'status', (status) => merged.get(status) ?? status), 'finish', renameMap(finished))),
  ]
  return steps.reduce((next, step) => step(next), { ...config, columns })
}

// 없앤 열의 카드를 합칠 열의 맨 아래에 놓을 자리. 없앤 열 안의 차례를 지킨다. 반환: 카드 경로 → { dir, order, status }(합칠 열의 디렉터리 · 순서 번호 · status).
// 합칠 열의 마지막 순서 번호 뒤로 order.step 간격이 order.width 자리를 넘으면 멈춘다. uk renumber 로 그 열을 다시 매긴 뒤 다시 실행한다.
const mergedPaths = (paths, config, boardPath) => {
  const { step, width } = config.order
  const inDir = (dir) => paths
    .filter((path) => dirname(path) == join(boardPath, dir))
    .map((path) => ({ path, name: parseName(basename(path)) }))
    .filter(({ name }) => name?.kind == 'active')
    .sort((a, b) => a.name.order - b.name.order)
  // 같은 열에 합치는 없앤 열이 여럿이면(0.45.0 까지의 보드는 decided · implemented 를 함께 done 에 합친다) columns 차례로 앞 열의 카드 뒤에 잇는다.
  // 새로 만드는 열(open)은 columns 의 역순(active → planned)으로 잇는다. 0.47.0 까지 보드 모니터가 active milestone 행을 planned 행보다 앞에 그렸고,
  // 0.48.0 의 boardLanes 는 시작한 milestone 사이를 열 안의 차례로 그리므로 이 차례가 그 행 차례를 잇는다.
  const legacy = legacyColumns(config)
  const sources = [...legacy.filter(({ target }) => !target.created), ...legacy.filter(({ target }) => target.created).toReversed()]
  const lastOrders = new Map()
  return new Map(sources.flatMap(({ column, target }) => {
    const moving = inDir(column.dir)
    const last = lastOrders.get(target.dir) ?? inDir(target.dir).at(-1)?.name.order ?? 0
    if (last + step * moving.length > 10 ** width - 1) throw new ProjectError(t('migrate.statusOverflow', { status: column.status, target: target.status, count: moving.length, step, width }))
    lastOrders.set(target.dir, last + step * moving.length)
    return moving.map(({ path }, index) => [path, { dir: join(boardPath, target.dir), order: last + step * (index + 1), status: target.status }])
  }))
}

// 카드 하나의 status_history 에서 없앤 열의 status 를 바꾸고, 합칠 열로 옮길 카드(place)는 그 열에 들어간 항목을 덧붙인 파일 글.
// completed_at 은 cards.mjs 의 entryFields 와 같은 뜻으로 맞춘다: 마지막 항목이 completedStatuses 의 열이면 그 항목의 시각이다. 합친 열에 들어간 시각은
// 없앤 열에 들어간 시각이므로(history.mjs 의 renameStatuses), 그 카드는 그때 끝난 카드로 센다. 옮기기만 하는 카드는 옮긴 시각에 들어간 것으로 적고 updated_at 도 그 시각으로 적는다.
// 반환: { text, title, history: status_history 를 바꿨나 }. 바꿀 것이 없으면 text 가 null 이다.
const mergedText = (text, path, { rename, completed, place, at }) => {
  try {
    const { data, body } = parse(text)
    const renamed = renameStatuses(data, rename)
    const history = renamed ?? data[HISTORY_KEY]
    if (place != null && parseHistory(data).problems.length > 0) throw new ProjectError(t('migrate.statusCard', { path, message: t('migrate.statusHistory') }))
    const entering = place != null && lastEntry({ [HISTORY_KEY]: history })?.status != place.status
    if (renamed == null && !entering) return { text: null, title: data.title, history: false }
    const nextHistory = entering ? appendStatus({ [HISTORY_KEY]: history }, place.status, at) : history
    const last = lastEntry({ [HISTORY_KEY]: nextHistory })
    const completedAt = completed.includes(last.status) ? { completed_at: last.at } : {}
    const updatedAt = entering ? { updated_at: at } : {}
    return { text: cardText({ ...data, ...updatedAt, ...completedAt, [HISTORY_KEY]: nextHistory }, body), title: data.title, history: renamed != null }
  } catch (error) {
    // frontmatter 를 읽지 못한 카드는 status_history 를 알 수 없다. 옮길 카드가 아니면 그대로 두고 uk check 가 알린다.
    if (!(error instanceof FrontmatterError)) throw error
    if (place != null) throw new ProjectError(t('migrate.statusCard', { path, message: error.message }))
    return { text: null, title: null, history: false }
  }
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
    const next = mergeColumns({ format: BOARD_FORMAT, locale: locale ?? LEGACY_LOCALE, ...rest, comments: { ...config.comments, kinds: nextKinds } })
    const problems = validateConfig(next)
    if (problems.length > 0) throw new ProjectError(t('project.invalid', { path: configPath, problems }))
    const boardPath = join(root, BOARD_DIR)
    const replying = !hasReplies(boardFormat(config))
    // 등록된 메인 세션(.uhd-kanban/main.json)을 받는 이름마다 한 번만 읽는다(main.mjs 의 addressNames).
    const names = new Map()
    const addressed = (name) => names.get(name) ?? names.set(name, addressNames({ root }, name)).get(name)
    // 옛 config 의 열과 mergeColumns 가 새로 만든 열의 카드를 함께 읽는다. 열을 만드는 단계가 카드를 옮기다 끊긴 뒤 다시 실행하면 새 열에 이미 옮긴 카드가 있고,
    // 그 카드의 순서 번호 뒤로 나머지를 놓아야 한다.
    const newColumns = next.columns.filter((column) => !config.columns.some((item) => item.dir == column.dir))
    const cards = cardPaths(boardPath, { ...config, columns: [...config.columns, ...newColumns] }).map((path) => {
      const text = readFileSync(path, 'utf8')
      const renamed = renameKinds(text, LEGACY_KINDS)
      const replied = replying ? replyBody(renamed.body, nextKinds, addressed) : { body: renamed.body, questions: 0 }
      return { path, text, kinds: renamed.kinds, body: replied.body, questions: replied.questions, count: changedLines(text, replied.body), replyHeaders: changedLines(renamed.body, replied.body) }
    })
    const unknown = cards.flatMap((card) => card.kinds.filter((kind) => !nextKinds.includes(kind)).map((kind) => `${relative(root, card.path)}: [${kind}]`))
    if (unknown.length > 0) throw new ProjectError(t('migrate.unknownKinds', { items: unknown }))
    // 6. 없앤 열. cardPaths 는 옛 config 로 읽었으므로 없앤 열의 카드도 들어 있다.
    const places = mergedPaths(cards.map((card) => card.path), config, boardPath)
    const statuses = new Set(next.columns.map((column) => column.status))
    const rename = (status) => (!statuses.has(status) && Object.hasOwn(LEGACY_STATUSES, status) ? LEGACY_STATUSES[status] : status)
    const merging = { rename, completed: completedStatuses(next), at: now() }
    const merged = cards.map((card) => {
      const place = places.get(card.path) ?? null
      const result = mergedText(card.body, relative(root, card.path), { ...merging, place })
      const target = place == null ? null : join(place.dir, activeName({ order: place.order, id: parseName(basename(card.path)).id, title: result.title }, config.order.width))
      return { ...card, final: result.text ?? card.body, history: result.history, target }
    })
    const moves = merged.filter((card) => card.target != null)
    const legacyList = legacyColumns(config)
    const merges = legacyList.map(({ column, target, finish }, index) => ({
      status: column.status,
      target: target.status,
      // config 에 없던 합칠 열은 그 열로 합치는 첫 줄에서 한 번 알린다.
      created: target.created == true && legacyList.findIndex((item) => item.target.status == target.status) == index,
      dir: column.dir,
      targetDir: target.dir,
      cards: moves.filter((card) => dirname(card.path) == join(boardPath, column.dir)).length,
      finish: finish.status == target.status ? null : finish.status,
      added: column.types.filter((type) => !finish.types.includes(type)),
    }))
    const historyCards = merged.filter((card) => card.history).length
    const move = profilesMove(root)
    const profilesPath = profilesFile(root, BOARD_FORMAT)
    const servicesText = withServices(readFileSync(move?.from ?? profilesPath, 'utf8'), skillRoot)
    const servicesProblems = servicesText == null ? [] : validateProfiles(JSON.parse(servicesText), BOARD_FORMAT, relative(root, profilesPath))
    if (servicesProblems.length > 0) throw new ProjectError(t('project.invalid', { path: profilesPath, problems: servicesProblems }))
    const legacy = legacyPlan(settingsPath, cardSessions(cards, join(boardPath, config.archive.dir)))
    const legacyDirs = Object.entries(legacy.files).filter(([, files]) => files != null).map(([name, files]) => ({ name, count: files.length }))
    const changed = cards.filter((card) => card.count > 0)
    const configText = formatConfig(next)
    const configChanged = configText != readFileSync(configPath, 'utf8')
    const headers = changed.reduce((sum, card) => sum + card.count, 0)
    const kindsChanged = locale == null || nextKinds.join() != kinds.join()
    if (kindsChanged) console.log(t('migrate.config', { before: kinds, after: nextKinds, locale: next.locale }))
    if (move) console.log(t(dryRun ? 'migrate.formatDry' : 'migrate.format', { from: format ?? LEGACY_FORMAT, to: BOARD_FORMAT, profiles: relative(root, move.from), next: relative(root, move.to) }))
    if (servicesText != null) console.log(t(dryRun ? 'migrate.servicesDry' : 'migrate.services', { path: relative(root, profilesPath) }))
    const replied = cards.filter((card) => card.questions > 0)
    if (replying) console.log(t(dryRun ? 'migrate.repliesDry' : 'migrate.replies', { from: format ?? LEGACY_FORMAT, to: BOARD_FORMAT, questions: replied.reduce((sum, card) => sum + card.questions, 0), headers: replied.reduce((sum, card) => sum + card.replyHeaders, 0), cards: replied.length }))
    if (legacyDirs.length > 0) console.log(t(dryRun ? 'migrate.legacyDry' : 'migrate.legacy', { files: legacyDirs, moved: legacy.moved }))
    if (merges.length > 0 || historyCards > 0) console.log(t(dryRun ? 'migrate.statusDry' : 'migrate.status', { merges, history: historyCards }))
    console.log(t(dryRun ? 'migrate.summaryDry' : 'migrate.summary', { cards: changed.length, total: cards.length, headers, config: configChanged }))
    if (dryRun) return 0
    merged.filter((card) => card.final != card.text).forEach((card) => writeFileSync(card.path, card.final))
    moves.forEach((card) => moveFile({ root, boardPath }, card.path, card.target))
    if (move) moveFile({ root, boardPath }, move.from, move.to)
    if (servicesText != null) writeFileSync(profilesPath, servicesText)
    if (legacyDirs.length > 0) clearLegacy(settingsPath, legacy)
    if (configChanged) writeFileSync(configPath, configText)
    return 0
  })
}

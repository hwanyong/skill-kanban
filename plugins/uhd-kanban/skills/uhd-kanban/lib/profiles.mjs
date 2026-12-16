// `.uhd-kanban/profiles.v2.json`(형식 1 보드는 profiles.json)은 카드 태그의 프로필 이름(`model:deep`)을 실제 값(`--model opus`)으로 바꾸는 표다.
// models · effort 는 Claude Code 카드의 표이고, services.<이름> 은 service: 태그 카드의 표다(serviceProblems).
// 모델 이름이 바뀌면 이 표만 고친다. 카드의 태그는 그대로 둔다.
// models.<프로필>.cli 는 `claude --model` 값, agent 는 Agent 도구의 model 값, ultracode 는 그 모델에서 ultracodeKeywordTrigger 가
// 걸리는 것을 확인했는지다(true 확인함 · false 걸리지 않음 · null 재지 않음). null 인 프로필에는 run 이 ultracode 카드를 띄우지 않는다.
// 확인 방법: 그 모델로 `claude --bg` 에 첫 줄이 ultracode 인 프롬프트를 주고, 대화 기록 jsonl 에 attachment type workflow_keyword_request 가 생기는지 본다.
// 2026-10-29 실측(2.1.312): sonnet · fable · opus · opus[1m] · haiku 모두 생겼다. 그 세션에서 Workflow 도구를 실제로 부르는 것까지는 재지 않았다.
// settings 는 그 프로필로 띄우는 카드 세션에 넘길 Claude Code settings 파일 경로다(없어도 된다). 로컬 LLM gateway 처럼 모델과 함께 정해지는 실행 환경을 적는다.
// 있으면 config.json 의 run.settings 대신 쓴다. 파일을 읽어 넘기는 것은 lib/session-settings.mjs 의 sessionSettings 다.

import { relative } from 'node:path'
import { t } from './i18n.mjs'
import { hasTriggerLine, bareBodyKeywordLines } from './ultracode.mjs'
import { ProjectError } from './errors.mjs'
import { hasServices } from './format.mjs'
import { ID } from './ids.mjs'
import { MODEL_OPTION_SERVICES, RETIRED_SERVICES, SERVICE_EXECUTORS, SERVICE_TAG, serviceTagProblem } from './services.mjs'

const MODEL_TAG = 'model:'
const EFFORT_TAG = 'effort:'
const ULTRACODE_TAG = 'ultracode'

const isNullableString = (value) => value == null || (typeof value == 'string' && value != '')

const isObject = (value) => value != null && typeof value == 'object' && !Array.isArray(value)

const isLevelList = (list) => Array.isArray(list) && list.every((level) => typeof level == 'string' && level != '')

// services: 서비스 이름(lib/services.mjs 의 SERVICE_EXECUTORS) → { models: { <프로필>: <그 서비스에 넘길 모델 값> }, effort: [<그 서비스가 받는 effort 값>] }.
// 프로필 이름은 models 와 같은 규칙이다. 모델 값 · effort 값은 실행기가 바꾸지 않고 서비스에 넘기므로 여기서 맞는 값만 둔다.
// effort 가 빈 배열이면 그 서비스의 카드는 effort: 태그를 쓰지 못한다.
// services.<이름>.models.<uk 프로필> 의 값: { model, provider, profile }. model 은 그 서비스에 넘길 모델 값이다.
// provider(codex 의 model_provider id)와 profile(codex 프로필 이름, `codex exec -p`)은 MODEL_OPTION_SERVICES 의 서비스만 적고 없어도 된다(MODEL_OPTIONS).
// 두 값은 TOML bare key 글자(영문자 · 숫자 · _ · -)다. pbridge 가 그 밖의 값을 종료 코드 2 로 거절하므로(docs/executor-contract.md 7절) 보드를 읽을 때 먼저 알린다.
// profile 의 파일이 있는지는 보지 않는다. run.env 가 CODEX_HOME 을 바꿀 수 있어, 그 env 를 받는 pbridge 가 파일이 없으면 종료 코드 2 로 거절한다.
const MODEL_OPTIONS = ['provider', 'profile']
const SERVICE_MODEL_KEYS = ['model', ...MODEL_OPTIONS]
const CODEX_NAME = /^[A-Za-z0-9_-]+$/
const isOptionalName = (value) => value === undefined || (typeof value == 'string' && CODEX_NAME.test(value))
const isServiceModel = (value) => isObject(value) && Object.keys(value).every((key) => SERVICE_MODEL_KEYS.includes(key)) && typeof value.model == 'string' && value.model != '' && MODEL_OPTIONS.every((key) => isOptionalName(value[key]))

// services.<이름> 의 이름 위반. 지원을 뺀 서비스(RETIRED_SERVICES)는 그 항목을 지우라고 알린다. file 은 메시지에 적는 프로필 표 파일이다.
const serviceNameProblems = (name, file) => {
  if (Object.hasOwn(SERVICE_EXECUTORS, name)) return []
  if (!Object.hasOwn(RETIRED_SERVICES, name)) return [t('profiles.serviceName', { name, known: Object.keys(SERVICE_EXECUTORS) })]
  const { program, version } = RETIRED_SERVICES[name]
  return [t('profiles.serviceRetired', { name, program, version, file })]
}

const serviceProblems = (services, format, file) => {
  if (services === undefined) return []
  if (!hasServices(format)) return [t('profiles.servicesFormat', { format })]
  if (!isObject(services)) return [t('profiles.services')]
  return Object.entries(services).flatMap(([name, table]) => [
    ...serviceNameProblems(name, file),
    ...(isObject(table?.models) && Object.entries(table.models).every(([profile, value]) => ID.test(profile) && isServiceModel(value)) ? [] : [t('profiles.serviceModels', { name })]),
    ...(MODEL_OPTION_SERVICES.includes(name) ? [] : Object.entries(isObject(table?.models) ? table.models : {}).flatMap(([profile, value]) => MODEL_OPTIONS.filter((key) => value?.[key] !== undefined).map((key) => t('profiles.serviceOption', { name, profile, key, services: MODEL_OPTION_SERVICES })))),
    ...(isLevelList(table?.effort) ? [] : [t('profiles.serviceEffort', { name })]),
  ])
}

// format 은 보드 형식이다(format.mjs). services 는 hasServices 인 형식에서만 받는다. file 은 메시지에 적는 그 표의 파일 경로다.
export const validateProfiles = (profiles, format, file) => {
  const problems = []
  const models = profiles?.models
  if (models == null || typeof models != 'object' || Array.isArray(models) || Object.keys(models).length == 0) problems.push(t('profiles.models'))
  Object.entries(models ?? {}).forEach(([name, profile]) => {
    if (!ID.test(name)) problems.push(t('profiles.name', { name }))
    if (!isNullableString(profile?.cli) || !isNullableString(profile?.agent)) problems.push(t('profiles.cliAgent', { name }))
    if (![true, false, null].includes(profile?.ultracode ?? null)) problems.push(t('profiles.ultracode', { name }))
    if (profile?.settings !== undefined && (typeof profile.settings != 'string' || profile.settings == '')) problems.push(t('profiles.settings', { name }))
  })
  for (const key of ['cli', 'agent']) {
    const list = profiles?.effort?.[key]
    if (!isLevelList(list)) problems.push(t('profiles.effort', { key }))
  }
  return [...problems, ...serviceProblems(profiles?.services, format, file)]
}

// 메시지에 적는 프로필 표 파일. 보드 형식마다 이름이 다르다(root.mjs 의 profilesFile).
export const profilesName = (project) => relative(project.root, project.profilesPath)

const tagValues = (tags, prefix) => (tags ?? []).filter((tag) => tag.startsWith(prefix)).map((tag) => tag.slice(prefix.length))

// 카드의 service: 태그 값. 없으면 null 이고 그 카드는 Claude Code 로 띄운다. 둘 이상이면 tagProblems 가 위반으로 알리므로 첫 값을 쓴다.
export const serviceOf = (card) => tagValues(card.data.tags, SERVICE_TAG)[0] ?? null

// model: · effort: 태그를 대조할 표. Claude Code 카드는 models · effort.cli 이고, 서비스 카드는 services.<이름> 이다.
// models 의 값은 그 프로필의 항목(Claude Code 카드는 { cli, agent, ultracode }, 서비스 카드는 { model, provider, profile })이고, where 는 메시지에 적는 표의 위치다.
// 항목이 null 이면 tagProblems 가 모르는 프로필로 본다. cli 가 null 인 프로필(템플릿의 user)은 사람이 하는 카드의 태그라 받고, run 이 띄우지 않는다(runSpec 의 run.profileNoCli).
// e396a42 에서 값을 cli 로 바꿔 model:user 가 모르는 프로필로 걸렸다(2026-12-11 switch_claude_code_api 보드의 uk check · uk new 가 종료 코드 1).
const claudeTable = (profiles) => ({ models: profiles.models, effort: profiles.effort.cli, where: { models: 'models', effort: 'effort.cli' } })
const serviceTable = (profiles, service) => ({ ...profiles.services[service], where: { models: `services.${service}.models`, effort: `services.${service}.effort` } })

// service: 태그를 검사하고 model: · effort: 를 대조할 표를 고른다. 태그가 틀려 표를 고를 수 없으면 table 은 null 이다.
const tagTable = (data, project) => {
  const services = tagValues(data.tags, SERVICE_TAG)
  if (services.length == 0) return { table: claudeTable(project.profiles), problems: [] }
  const [service] = services
  const problems = [
    ...(services.length > 1 ? [t('tags.serviceCount', { count: services.length })] : []),
    ...((data.tags ?? []).includes(ULTRACODE_TAG) ? [t('tags.serviceUltracode', { service })] : []),
  ]
  const serviceProblem = serviceTagProblem(service)
  if (serviceProblem != null) return { table: null, problems: [...problems, serviceProblem] }
  if (!hasServices(project.format)) return { table: null, problems: [...problems, t('tags.serviceFormat', { service, format: project.format })] }
  if (!Object.hasOwn(project.profiles.services ?? {}, service)) return { table: null, problems: [...problems, t('tags.serviceNoTable', { service, file: profilesName(project) })] }
  return { table: serviceTable(project.profiles, service), problems }
}

// 카드 하나의 service · model · effort · ultracode 태그를 검사한다. main 은 `## Comments` 앞의 본문이다.
export const tagProblems = (data, main, project) => {
  const file = profilesName(project)
  const { table, problems } = tagTable(data, project)
  const models = tagValues(data.tags, MODEL_TAG)
  const efforts = tagValues(data.tags, EFFORT_TAG)
  if (models.length > 1) problems.push(t('tags.modelCount', { count: models.length }))
  if (table) models.filter((name) => !Object.hasOwn(table.models, name) || table.models[name] == null).forEach((name) => problems.push(t('tags.modelUnknown', { name, known: Object.keys(table.models), file, where: table.where.models })))
  if (efforts.length > 1) problems.push(t('tags.effortCount', { count: efforts.length }))
  if (table) efforts.filter((level) => !table.effort.includes(level)).forEach((level) => problems.push(t('tags.effortUnknown', { level, file, where: table.where.effort })))
  const tagged = (data.tags ?? []).includes(ULTRACODE_TAG)
  const triggered = hasTriggerLine(main)
  if (tagged && !triggered) problems.push(t('tags.ultracodeNoLine'))
  if (!tagged && triggered) problems.push(t('tags.ultracodeNoTag'))
  bareBodyKeywordLines(main).forEach((line) => problems.push(t('tags.bareKeyword', { line })))
  return problems
}

// run 이 쓰는 값. 태그가 규칙에 맞는다는 것은 readBoard 가 이미 확인했다. 여기서는 실행할 수 있는지만 본다.
// model: 태그가 없으면 model 이, effort: 태그가 없으면 effort 가 null 이다. 실행기가 그 값을 넘기지 않아 서비스가 자기 기본값으로 띄운다.
// ultracode 가 걸리는지는 모델마다 확인한 값이라, 모델을 모르는 기본값으로는 ultracode 카드를 띄우지 않는다.
// 서비스 카드의 run 값. 모델 값은 services.<이름>.models 에 있고, ultracode 와 Claude Code settings 파일은 쓰지 않는다(tagProblems 가 ultracode 태그를 거른다).
const serviceSpec = (card, project, service) => {
  const table = serviceTable(project.profiles, service)
  const [profileName = null] = tagValues(card.data.tags, MODEL_TAG)
  const [effort = null] = tagValues(card.data.tags, EFFORT_TAG)
  const entry = profileName == null ? null : table.models[profileName]
  const model = entry?.model ?? null
  const provider = entry?.provider ?? null
  const profile = entry?.profile ?? null
  const label = `service=${service} model=${model ?? t('run.default')}${profileName ? `(model:${profileName})` : ''}${provider ? ` provider=${provider}` : ''}${profile ? ` profile=${profile}` : ''} effort=${effort ?? t('run.default')}`
  return { service, ultracode: false, model, provider, profile, effort, label, settings: null }
}

export const runSpec = (card, project) => {
  const service = serviceOf(card)
  if (service != null) return serviceSpec(card, project, service)
  const { profiles } = project
  const file = profilesName(project)
  const [profileName = null] = tagValues(card.data.tags, MODEL_TAG)
  const profile = profileName == null || !Object.hasOwn(profiles.models, profileName) ? null : profiles.models[profileName]
  if (profile && profile.cli == null) throw new ProjectError(t('run.profileNoCli', { profile: profileName, file }))
  const ultracode = (card.data.tags ?? []).includes(ULTRACODE_TAG)
  if (ultracode && profile == null) throw new ProjectError(t('run.ultracodeNoModel', { id: card.id }))
  if (ultracode && profile.ultracode != true) throw new ProjectError(t('run.ultracodeUnverified', { profile: profileName, cli: profile.cli, value: profile.ultracode, file }))
  const [effort = null] = tagValues(card.data.tags, EFFORT_TAG)
  const model = profile?.cli ?? null
  const label = `model=${model ?? t('run.default')}${profileName ? `(model:${profileName})` : ''} effort=${effort ?? t('run.default')}`
  return { service: null, ultracode, model, provider: null, profile: null, effort, label, settings: profile?.settings ?? null }
}

// 카드를 Claude Code 가 아닌 서비스로 띄우는 service: 태그의 값과, 그 서비스의 카드 세션을 띄우는 실행기.
// service: 태그가 없는 카드는 Claude Code 로 띄운다(lib/executors/claude-code.mjs). 그래서 Claude Code 를 가리키는 값(cc 등)은 없다.
// 값마다 프로필 표의 services.<이름> 이 모델 · effort 를 정한다(lib/profiles.mjs). 실행기의 계약은 docs/executor-contract.md 다.

import { t } from './i18n.mjs'

export const SERVICE_TAG = 'service:'

// service: 태그 값이 이 글자로 시작하면 서비스가 아니라 프로필 표 routes 의 route 이름이다(`service:@<route>`, lib/profiles.mjs 의 routeOf).
// route 카드는 uk run 이 그 route 의 후보 가운데 그 시점에 일을 받을 수 있는 첫 후보로 띄운다(lib/routes.mjs).
export const ROUTE_MARK = '@'

// route 후보(프로필 표 routes 의 항목)가 받는 서비스 → 그 서비스의 `pbridge doctor --runtime` 값. service 가 없는 후보는 Claude Code 이고 runtime 은 cc 다(lib/routes.mjs).
// claude-peer 는 doctor 에 runtime 이 없어 받지 않는다(peer-bridge docs/03-interface-spec.md 의 `pbridge doctor`).
export const DOCTOR_RUNTIMES = { agy: 'agy', codex: 'codex' }

// 서비스 이름 → 실행기 이름(lib/executors/ 의 모듈이 export 하는 name).
// peer-bridge 가 띄우는 runtime 은 2026-12-11 에 cc · agy · codex · gemini 네 가지로 줄었다(paseo 공식 지원 철회, peer-bridge 조율 세션이 알림).
// 2026-12-14 peer-bridge 가 de10906 에서 Gemini CLI(gemini) 지원을 빼서 cc · agy · codex 세 가지가 됐고, uhd-kanban 도 0.31.0 에서 뺐다. cc 는 Claude Code 라 여기 없다.
export const SERVICE_EXECUTORS = { 'claude-peer': 'claude-peer', agy: 'peer-bridge', codex: 'peer-bridge' }

// 지원을 뺀 서비스 이름 → { program: 그 서비스의 프로그램 이름, version: 지원을 뺀 uhd-kanban 판, executor: 그 서비스를 띄우던 실행기 }.
// 보드에 그 이름이 남아 있으면(profiles 의 services.<이름> · 카드의 service: 태그) 「모르는 서비스」 대신 뺀 서비스라고 알린다. 둘 다 오류로 남긴다.
// 지난 실행의 기록(카드 frontmatter 의 session_service · 실행기 cards 목록의 항목)은 오류로 보지 않는다(recordedServices).
export const RETIRED_SERVICES = { gemini: { program: 'Gemini CLI', version: '0.31.0', executor: 'peer-bridge' } }

// service: 태그 값의 위반 문구. SERVICE_EXECUTORS 에 있으면 null 이다. 카드 검사(lib/profiles.mjs 의 tagTable)와 띄울 실행기 고르기(lib/executors/index.mjs 의 executorFor)가 쓴다.
export const serviceTagProblem = (service) => {
  if (Object.hasOwn(SERVICE_EXECUTORS, service)) return null
  const known = Object.keys(SERVICE_EXECUTORS)
  if (!Object.hasOwn(RETIRED_SERVICES, service)) return t('tags.serviceUnknown', { service, known })
  const { program, version } = RETIRED_SERVICES[service]
  return t('tags.serviceRetired', { service, program, version, known })
}

// 프로필 표의 services.<이름>.models.<uk 프로필> 에 provider · profile 을 적을 수 있는 서비스. 둘 다 pbridge 가 codex 에만 받는다(docs/executor-contract.md 7절).
// provider: codex 는 `codex exec -c model_provider=<id>` 로 provider 를 고르고, 대화를 시작한 provider 와 다른 provider 로 이어 가는 요청을
// `Cannot change this thread's model provider` 로 거절한다(2026-12-11 peer-bridge 조율 세션이 알림). 그래서 provider 는 모델과 함께 uk 프로필 하나에 묶는다.
// profile: codex 프로필(`codex exec -p <이름>`, $CODEX_HOME 의 프로필 파일). claude-switch 가 oMLX provider 표를 `$CODEX_HOME/ccswitch-omlx.config.toml` 프로필 파일에만 써서
// provider 만으로는 codex 가 그 provider 를 찾지 못했다(2026-12-16 peer-bridge-main 이 알림). pbridge 0.11.0 의 `card launch --profile` 이 받는다.
export const MODEL_OPTION_SERVICES = ['codex']

// 카드 세션을 띄울 컴퓨터를 고르는 태그(`on:<컴퓨터>`). 값은 `pbridge remote add` 로 등록한 이름이고 `pbridge card launch --on` 으로 넘긴다(docs/executor-contract.md 7절).
// 등록했는지는 pbridge 가 띄울 때 확인한다(없는 이름은 종료 코드 2). uk 는 이름의 글자만 본다. 글자 규칙은 pbridge 의 것이다(peer-bridge docs/03-interface-spec.md 8절).
export const ON_TAG = 'on:'
export const COMPUTER_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/
// on: 태그를 받는 서비스. 다른 컴퓨터에 띄우는 것은 pbridge 뿐이다.
export const REMOTE_SERVICES = ['agy', 'codex']

// 실행기 이름. UK_EXECUTOR 와 카드 frontmatter 의 session_executor 값이다.
export const EXECUTOR_NAMES = [...new Set(Object.values(SERVICE_EXECUTORS))]

// 그 실행기가 지금 맡는 서비스.
const executorServices = (executor) => Object.keys(SERVICE_EXECUTORS).filter((name) => SERVICE_EXECUTORS[name] == executor)

// 그 실행기가 남긴 기록에서 받는 service 값. 지금 맡는 서비스와, 그 실행기가 띄우던 지원을 뺀 서비스(RETIRED_SERVICES 의 executor)다.
// 기록은 지난 실행의 값이므로 지원을 뺀 서비스도 받는다. 새로 띄우는 것은 serviceTagProblem 이 막는다.
// 카드 frontmatter 의 session_service(sessionRecordProblems)와 실행기 cards 목록의 항목(lib/executors/contract.mjs 의 fieldChecks)이 쓴다.
// 기록을 오류로 보면 frontmatter 의 session_service 를 지우는 명령이 없어 그 카드가 보드의 쓰는 명령을 모두 막는다(lib/edit.mjs 의 보드 위반 검사).
export const recordedServices = (executor) => [
  ...executorServices(executor),
  ...Object.keys(RETIRED_SERVICES).filter((name) => RETIRED_SERVICES[name].executor == executor),
]

// 카드 frontmatter 의 session_executor · session_service 위반. run · recover 가 실행기로 띄운 카드에 둘을 함께 적고(lib/assign.mjs),
// Claude Code 로 띄운 카드에는 적지 않는다. 판정은 session_executor 의 실행기로 한다(lib/executors/index.mjs 의 sessionExecutor).
export const sessionRecordProblems = (data) => {
  const executor = data.session_executor
  const service = data.session_service
  if (executor == null && service == null) return []
  if (executor == null || service == null || !data.session) return [t('card.sessionRecord')]
  if (!EXECUTOR_NAMES.includes(executor)) return [t('card.sessionExecutor', { value: JSON.stringify(executor), executors: EXECUTOR_NAMES })]
  // 기록은 지난 실행의 값이므로 지원을 뺀 서비스도 받는다(recordedServices). 새로 띄우는 것은 serviceTagProblem 이 막는다. 메시지에는 지금 맡는 서비스만 적는다.
  if (recordedServices(executor).includes(service)) return []
  return [t('card.sessionService', { value: JSON.stringify(service), executor, services: executorServices(executor) })]
}

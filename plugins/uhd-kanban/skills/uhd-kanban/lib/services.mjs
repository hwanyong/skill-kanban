// 카드를 Claude Code 가 아닌 서비스로 띄우는 service: 태그의 값과, 그 서비스의 카드 세션을 띄우는 실행기.
// service: 태그가 없는 카드는 Claude Code 로 띄운다(lib/executors/claude-code.mjs). 그래서 Claude Code 를 가리키는 값(cc 등)은 없다.
// 값마다 프로필 표의 services.<이름> 이 모델 · effort 를 정한다(lib/profiles.mjs). 실행기의 계약은 docs/executor-contract.md 다.

import { t } from './i18n.mjs'

export const SERVICE_TAG = 'service:'

// 서비스 이름 → 실행기 이름(lib/executors/ 의 모듈이 export 하는 name).
export const SERVICE_EXECUTORS = { 'claude-peer': 'claude-peer', agy: 'peer-bridge', codex: 'peer-bridge', gemini: 'peer-bridge', paseo: 'peer-bridge' }

// 실행기 이름. UK_EXECUTOR 와 카드 frontmatter 의 session_executor 값이다.
export const EXECUTOR_NAMES = [...new Set(Object.values(SERVICE_EXECUTORS))]

// 카드 frontmatter 의 session_executor · session_service 위반. run · recover 가 실행기로 띄운 카드에 둘을 함께 적고(lib/assign.mjs),
// Claude Code 로 띄운 카드에는 적지 않는다. 판정은 session_executor 의 실행기로 한다(lib/executors/index.mjs 의 sessionExecutor).
export const sessionRecordProblems = (data) => {
  const executor = data.session_executor
  const service = data.session_service
  if (executor == null && service == null) return []
  if (executor == null || service == null || !data.session) return [t('card.sessionRecord')]
  if (!EXECUTOR_NAMES.includes(executor)) return [t('card.sessionExecutor', { value: JSON.stringify(executor), executors: EXECUTOR_NAMES })]
  const services = Object.keys(SERVICE_EXECUTORS).filter((name) => SERVICE_EXECUTORS[name] == executor)
  return services.includes(service) ? [] : [t('card.sessionService', { value: JSON.stringify(service), executor, services })]
}

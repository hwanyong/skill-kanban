// 카드를 Claude Code 가 아닌 서비스로 띄우는 service: 태그의 값과, 그 서비스의 카드 세션을 띄우는 실행기.
// service: 태그가 없는 카드는 Claude Code 로 띄운다(lib/executors/claude-code.mjs). 그래서 Claude Code 를 가리키는 값(cc 등)은 없다.
// 값마다 프로필 표의 services.<이름> 이 모델 · effort 를 정한다(lib/profiles.mjs). 실행기의 계약은 docs/executor-contract.md 다.

export const SERVICE_TAG = 'service:'

// 서비스 이름 → 실행기 이름(lib/executors/ 의 모듈이 export 하는 name).
export const SERVICE_EXECUTORS = { 'claude-peer': 'claude-peer', agy: 'peer-bridge', codex: 'peer-bridge', gemini: 'peer-bridge', paseo: 'peer-bridge' }

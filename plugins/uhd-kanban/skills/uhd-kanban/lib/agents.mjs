// `claude agents --json` 의 출력을 읽는다. 검증과 메시지는 부르는 쪽이 정한다.
// 메시지를 내지 않는다. root.mjs 가 i18n.mjs 보다 먼저 이 모듈을 부르기 때문이다(i18n.mjs 가 root.mjs 로 보드의 locale 을 읽는다).

import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'

// all 이면 끝난 백그라운드 세션까지 낸다(`--all`).
export const readAgents = ({ all = false } = {}) => JSON.parse(execFileSync('claude', ['agents', '--json', ...(all ? ['--all'] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))

// Claude Code 의 설정 디렉터리. CLAUDE_CONFIG_DIR 가 있으면 그 값이고 없으면 ~/.claude 다. 대화 기록 · jobs 가 그 아래에 있다.
export const claudeConfigDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')

// 실행기(peer-bridge · claude-peer)가 띄운 카드 세션의 session id 와 실행기 이름. 실행기가 카드 세션 프로세스의 env 에 넣는 환경 변수다(docs/executor-contract.md 7절). 없으면 null.
// 검사와 메시지는 lib/executors/index.mjs 의 callerOf 가 갖는다.
export const executorSessionId = () => process.env.UK_SESSION_ID ?? null
export const executorName = () => process.env.UK_EXECUTOR ?? null

// 이 CLI 를 부른 Claude Code 세션의 id. Claude Code 가 Bash 에 넣고, pane 은 $.process.run 의 env 로 넣는다.
// 실행기가 띄운 카드 세션(UK_SESSION_ID 가 있다)이 부르면 null 이다. 그 세션이 Claude Code 위에서 돌아(claude-peer) 이 변수를 물려받아도
// claude agents 목록의 세션이 아니므로, 이 값으로 이름 · 메인 세션 · 보드를 찾지 않는다.
export const callerSessionId = () => (executorSessionId() == null ? process.env.CLAUDE_CODE_SESSION_ID : null)

// Claude Code 의 session id(UUID). 카드 frontmatter 의 session · message-log 의 파일 이름 · 실행기 계약의 값을 이 형식으로 검사한다.
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isSessionId = (id) => SESSION_ID.test(id ?? '')

// `claude agents --json` 의 항목을 전체 session id 로 찾는다. 없으면 null. 짧은 id 로 찾는 것은 lib/executors/claude-code.mjs 의 findSession 이다.
export const sessionById = (sessions, id) => sessions.find((session) => session.sessionId == id) ?? null

// peer-bridge 실행기. 카드 세션을 `pbridge card launch` 로 띄우고, 상태는 `pbridge cards --json --all` 로 읽는다(lib/executors/contract.mjs).
// 인자 · 종료 코드의 원본은 peer-bridge 저장소의 docs/03-interface-spec.md 5.6절이다(2026-12-11 peer-bridge 2f1f697).
// 공통 인자에 더해 새 세션에만 --service(agy · codex)와 --on(on: 태그의 컴퓨터) · --provider · --profile(codex) 를 넘긴다. --resume 이면 모두 이전 세션의 값이고(이어 가기는 이전 세션이 돌던 컴퓨터에서 한다),
// --resume 과 --provider · --profile 을 함께 주면 pbridge 가 종료 코드 2 로 거절한다. provider · profile 은 그 codex 세션에 묶인 값이라 uk 는 기록하지 않는다.
// profile 은 codex 프로필 이름(`codex exec -p`)이다. pbridge 0.11.0 이 받고 모든 턴에 넘기며, --provider 와 함께 주면 -c model_provider 가 프로필의 값을 덮어쓴다.

import { t } from '../i18n.mjs'
import { contractExecutor } from './contract.mjs'

const serviceArgs = ({ resume, service, on, provider, profile }) => (resume ? [] : ['--service', service, ...(on ? ['--on', on] : []), ...(provider ? ['--provider', provider] : []), ...(profile ? ['--profile', profile] : [])])

// pbridge 는 서비스 세션 id(serviceSessionId)가 없는 세션의 --resume 을 종료 코드 2 로 거절한다(5.6절). 서비스가 세션을 만들기 전에 끝난 세션이다(예: 서비스 CLI 의 인증 실패).
const resumeProblem = (session, list) => (session.serviceSessionId == null ? t('executors.noServiceSession', { sessionId: session.sessionId, service: session.service, list }) : null)

// peer-bridge 의 실행 파일. lib/bridge.mjs 가 peer-bridge 피어인 메인 세션에 보낼 때도 쓴다.
export const PBRIDGE = 'pbridge'

export const peerBridge = contractExecutor({ name: 'peer-bridge', bin: PBRIDGE, launch: ['card', 'launch'], stop: ['card', 'stop'], serviceArgs, resumeProblem, reconnect: (session) => `${PBRIDGE} card wait ${session.shortId}` })

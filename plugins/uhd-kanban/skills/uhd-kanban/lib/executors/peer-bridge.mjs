// peer-bridge 실행기. 카드 세션을 `pbridge card launch` 로 띄우고, 상태는 `pbridge cards --json --all` 로 읽는다(lib/executors/contract.mjs).
// 인자 · 종료 코드의 원본은 peer-bridge 저장소의 docs/03-interface-spec.md 5.6절이다(2026-12-11 peer-bridge 2f1f697).
// 공통 인자에 더해 새 세션에만 --service(agy · codex · gemini)와 --provider(codex) 를 넘긴다. --resume 이면 둘 다 이전 세션의 값이고,
// --resume 과 --provider 를 함께 주면 pbridge 가 종료 코드 2 로 거절한다. provider 는 그 codex 대화에 묶인 값이라 uk 는 기록하지 않는다.

import { t } from '../i18n.mjs'
import { contractExecutor } from './contract.mjs'

const serviceArgs = ({ resume, service, provider }) => (resume ? [] : ['--service', service, ...(provider ? ['--provider', provider] : [])])

// pbridge 는 서비스 세션 id(serviceSessionId)가 없는 세션의 --resume 을 종료 코드 2 로 거절한다(5.6절). 서비스가 세션을 만들기 전에 끝난 세션이다(예: gemini 인증 실패).
const resumeProblem = (session, list) => (session.serviceSessionId == null ? t('executors.noServiceSession', { sessionId: session.sessionId, service: session.service, list }) : null)

// peer-bridge 의 실행 파일. lib/bridge.mjs 가 peer-bridge 피어인 메인 세션에 보낼 때도 쓴다.
export const PBRIDGE = 'pbridge'

export const peerBridge = contractExecutor({ name: 'peer-bridge', bin: PBRIDGE, launch: ['card', 'launch'], stop: ['card', 'stop'], serviceArgs, resumeProblem })

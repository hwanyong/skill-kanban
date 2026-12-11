// claude-peer 실행기. 카드 세션을 `claude-peer card` 로 띄우고, 상태는 `claude-peer cards --json --all` 로 읽는다(lib/executors/contract.mjs).
// 인자 · 종료 코드의 원본은 claude-peer 저장소다(docs/executor-contract.md 7절). service 값은 claude-peer 하나라 서비스 인자가 없다.
// claude-peer 는 Claude Code 가 아니라 Anthropic Messages API 를 직접 부르는 자체 에이전트라 Claude Code 플러그인과 훅을 읽지 않는다(2026-12-10 claude-peer 세션 확인).

import { contractExecutor } from './contract.mjs'

export const claudePeer = contractExecutor({ name: 'claude-peer', bin: 'claude-peer', launch: ['card'], stop: ['stop'], serviceArgs: () => [] })

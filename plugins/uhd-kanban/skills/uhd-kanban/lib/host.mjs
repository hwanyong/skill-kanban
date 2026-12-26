// 이 기계의 host 값과 같은 기계 판정(docs/executor-contract.md 2.1절). 실행기의 세션 항목 · 카드의 session_host · 보드 lock 의 주인이 이 기계의 것인지 가른다.
// 보드는 SMB 로 Mac 두 대가 공유하므로, 다른 기계에서 도는 세션은 pid 를 확인할 수 없어 uk 가 unknown 으로 판정한다(lib/executors/contract.mjs · lib/sessions.mjs).

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { hostname, platform } from 'node:os'
import { join } from 'node:path'

const HOSTNAME_PREFIX = 'hostname:'

// 기계 id 를 읽지 못한 기계의 host 값.
const hostnameValue = () => `${HOSTNAME_PREFIX}${hostname().toLowerCase()}`

// 명령의 stdout. 실행하지 못했거나 종료 코드가 0 이 아니면 빈 문자열이다.
const output = (command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  return result.status == 0 ? result.stdout : ''
}

// OS 마다 기계 id 를 읽는다(2.1절 표). 외부 명령은 절대 경로로 부른다. 읽지 못하면 null.
const READERS = {
  darwin: () => /"IOPlatformUUID" = "([^"]+)"/.exec(output('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']))?.[1] ?? null,
  linux: () => (existsSync('/etc/machine-id') ? readFileSync('/etc/machine-id', 'utf8') : null),
  win32: () => /MachineGuid\s+REG_SZ\s+(\S+)/.exec(output(join(process.env.SystemRoot ?? '', 'System32', 'reg.exe'), ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid']))?.[1] ?? null,
}

const readMachineId = () => {
  const value = READERS[platform()]?.()?.trim().toLowerCase()
  return value ? value : hostnameValue()
}

// 프로세스마다 한 번 읽는다.
let cached = null
export const machineId = () => (cached ??= readMachineId())

// 항목의 host 가 이 기계의 것인가. ① 이 기계의 id ② null(host 필드가 없던 상태 파일) ③ hostname: 에 이 기계의 hostname 을 붙인 값.
export const sameHost = (host) => host == null || host == machineId() || host == hostnameValue()

// 카드 frontmatter 의 session_host 에 적는 값: host 의 SHA-256 앞 12자리. 카드 파일은 저장소에 추적되어 공개될 수 있으므로 기계 id(macOS 는 하드웨어 UUID)를 그대로 적지 않는다.
// 쓰임이 같은 기계인지 비교하는 것뿐이라 해시로 충분하다. host 가 null 이면 이 기계다(2.1절).
const HOST_KEY_LENGTH = 12
export const hostKey = (host) => createHash('sha256').update(host ?? machineId()).digest('hex').slice(0, HOST_KEY_LENGTH)

// 카드의 session_host 가 이 기계의 것인가. 규칙은 sameHost 와 같다. null 은 이 키가 없던 판(0.48.0 까지)이 띄운 카드이고, 그 판과 같이 이 기계로 본다.
export const sameHostKey = (key) => key == null || [machineId(), hostnameValue()].some((host) => hostKey(host) == key)

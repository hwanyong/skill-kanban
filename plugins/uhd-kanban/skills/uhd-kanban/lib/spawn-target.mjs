// 외부 CLI(pbridge · claude-peer · claude)를 셸 없이 실행한다. 이 CLI 를 부르는 곳은 모두 spawnCommand · execCommand 를 쓴다.
// Windows 의 npm 전역 설치는 실행 파일 대신 cmd-shim 이 만든 <이름>.cmd 를 PATH 에 둔다. Node 의 child_process 는 셸 없이 부르면
// PATH 에서 .cmd 를 찾지 않고(ENOENT), .cmd 를 직접 부르면 CVE-2024-27980 수정 뒤로 EINVAL 로 거부한다.
// shell 옵션으로 cmd.exe 를 거치면 cmd.exe 가 인자 안의 & | < > % ^ 를 다시 해석하는데, 카드 본문(claude --bg 의 프롬프트) · 경로 · 세션 id 가 인자로 들어간다.
// 그래서 cmd.exe 를 거치지 않고, cmd-shim 의 마지막 줄에 적힌 실제 대상(.js · .mjs · .cjs 면 node 로)을 실행한다.
// peer-bridge 의 src/runtime/spawn-target.mjs(resolveSpawnTarget)가 AI CLI 를 띄울 때 같은 방법을 쓴다. 아래 두 가지 shim 꼴은 그 파일이 적은 것이다.
// macOS · Linux 에서는 이름과 인자를 그대로 넘긴다. git 은 Git for Windows 가 git.exe 를 두고 Node 가 셸 없이 PATH 에서 .exe 를 찾으므로 이 모듈을 쓰지 않는다.
// 메시지를 내지 않는다. agents.mjs 가 이 모듈을 쓰고 root.mjs 가 i18n.mjs 보다 먼저 agents.mjs 를 부르기 때문이다. 실패의 메시지는 부르는 쪽이 정한다.
// 2026-12-17 Windows 11 ARM64 · Node 26.10.0 · npm 11.19.1 실측: npm 이 만든 claude.cmd · pbridge.cmd 를 이 방법으로 실행했고, 카드 본문의
// `& | > < %PATH% !x! ^y "dq" 'sq' $(echo z)` 가 claude 의 인자에 그대로 들어갔다. 이 모듈 없이는 `claude agents --json` 이 spawnSync claude ENOENT 로,
// route 카드의 doctor 가 「pbridge is not on PATH」 로 끝났다.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'

const NODE_SCRIPT = /\.(mjs|cjs|js)$/i
const BATCH_FILE = /\.(cmd|bat)$/i

// cmd-shim 9.0.2(npm 11 동봉)가 쓰는 마지막 줄 두 가지(peer-bridge src/runtime/spawn-target.mjs 가 2026-12-10 에 그 모듈로 만든 .cmd 로 확인).
//   node 대상: `… & "%_prog%" <node 인자> "%dp0%\<대상>" %*`
//   직접 실행: `"%dp0%\<대상>" %*`
const SHIM_VIA_NODE = /"%_prog%"\s+(.*?)\s*"%dp0%\\([^"]+)"\s+%\*$/
const SHIM_DIRECT = /^"%dp0%\\([^"]+)"\s+%\*$/

// PATHEXT 가 없을 때 cmd.exe 가 쓰는 값.
const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD'

// Windows 의 PATH 에서 name 의 파일을 찾는다. 디렉터리마다 PATHEXT 의 확장자를 차례로 붙여 보고 처음 있는 파일을 돌려준다. 없으면 null 이다.
// 현재 디렉터리는 보지 않는다. 보드에 같은 이름의 파일이 있어도 그것을 실행하지 않으려는 것이다.
const findOnPath = (name) => {
  const dirs = (process.env.PATH ?? '').split(delimiter).filter((dir) => dir != '')
  const exts = (process.env.PATHEXT ?? DEFAULT_PATHEXT).split(';').filter((ext) => ext != '')
  return dirs.flatMap((dir) => exts.map((ext) => join(dir, `${name}${ext}`))).find((file) => existsSync(file)) ?? null
}

// npm cmd-shim 의 실제 대상. cmd-shim 이 아니면 null 이다.
const readShim = (file) => {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter((line) => line != '')
  const last = lines.at(-1) ?? ''
  const dir = dirname(file)
  const viaNode = SHIM_VIA_NODE.exec(last)
  if (viaNode && lines.includes('SET "_prog=node"')) return { viaNode: true, nodeArgs: viaNode[1].split(/\s+/).filter((arg) => arg != ''), target: join(dir, ...viaNode[2].split('\\')) }
  const direct = SHIM_DIRECT.exec(last)
  return direct ? { viaNode: false, nodeArgs: [], target: join(dir, ...direct[1].split('\\')) } : null
}

// 찾은 파일을 셸 없이 실행할 { command, args }.
// npm cmd-shim 이 아닌 .cmd · .bat 는 그대로 넘긴다. Node 가 셸 없이 실행하기를 EINVAL 로 거부하고, 부르는 쪽이 그 오류를 그대로 낸다. cmd.exe 로 실행하지 않는다.
// node 로 실행하는 shim 은 shim 옆에 node.exe 가 있으면 그것을, 없으면 uk 를 실행한 node 를 쓴다(cmd-shim 과 같은 순서).
const fileTarget = (file, args) => {
  if (NODE_SCRIPT.test(file)) return { command: process.execPath, args: [file, ...args] }
  if (!BATCH_FILE.test(file)) return { command: file, args }
  const shim = readShim(file)
  if (shim == null) return { command: file, args }
  if (!shim.viaNode) return fileTarget(shim.target, args)
  const localNode = join(dirname(file), 'node.exe')
  return { command: existsSync(localNode) ? localNode : process.execPath, args: [...shim.nodeArgs, shim.target, ...args] }
}

// name 을 셸 없이 실행할 { command, args }. Windows 에서 PATH 에 없으면 name 그대로 넘겨 spawnSync 가 ENOENT 를 내게 한다(부르는 쪽의 「실행 파일 없음」 메시지).
const spawnTarget = (name, args) => {
  if (process.platform != 'win32') return { command: name, args }
  const file = findOnPath(name)
  return file == null ? { command: name, args } : fileTarget(file, args)
}

// child_process 의 spawnSync · execFileSync 와 같은 인자 · 반환이다. name 은 PATH 에서 찾을 CLI 이름이다.
export const spawnCommand = (name, args, options) => {
  const target = spawnTarget(name, args)
  return spawnSync(target.command, target.args, options)
}

export const execCommand = (name, args, options) => {
  const target = spawnTarget(name, args)
  return execFileSync(target.command, target.args, options)
}

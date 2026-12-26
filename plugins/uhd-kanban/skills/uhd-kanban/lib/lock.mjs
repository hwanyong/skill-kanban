// 보드를 바꾸는 명령은 `.uhd-kanban/lock/` 디렉터리를 쥐어 한 번에 한 세션만 바꾸게 한다. lock 안의 owner.json 에 host · pid · 시각을 적는다.
// 같은 host 에서 pid 가 죽었거나, 잡은 지 STALE_MS 가 지난 lock 은 부수고 다시 잡는다.
// host 는 기계 id(lib/host.mjs 의 machineId)다. 0.48.0 까지는 os.hostname() 이라, hostname 이 같은 두 기계가 상대의 pid 를 자기 기계에서 찾아 쥐고 있는 lock 을 부술 수 있었다.
// 두 판이 섞이면 상대 판의 lock 은 다른 host 의 것으로 보여 pid 를 확인하지 않고 STALE_MS 뒤에 부순다. 쥐고 있는 lock 을 먼저 부수는 일은 없다.
//
// 2026-11-11 실측: SMB(~/LOCAL, Mac mini 의 smbd) 위에서 8개 프로세스 × 40회를 두 번 돌렸다. 한 프로세스만 성공을 받은 것은 두 가지였다.
// 같은 경로의 mkdir(40/40)과, 서로 다른 원본을 같은 대상으로 옮기는 rename(40/40. 진 쪽은 ENOTEMPTY 나 EEXIST)이다.
// 한 원본을 서로 다른 대상으로 옮기는 rename 은 디스크에서는 한 번만 일어났는데 성공을 받은 프로세스가 여럿이었다(40회 중 18회 · 34회).
// 그래서 승자는 이 두 가지로만 정한다.
// - 잡기: `lock.new-*` 임시 디렉터리에 owner.json 을 쓰고 lock 으로 rename 한다. owner.json 이 없는 lock 이 생기지 않는다.
//   rename 은 비어 있지 않은 디렉터리 위로는 실패하고 빈 디렉터리는 덮어쓴다. 0.17.0 까지의 mkdir 뒤 owner.json 을 쓰기 전에 죽어 남은 빈 lock 은 바로 회복된다.
//   Windows 는 빈 디렉터리 위로도 실패한다. 그곳에는 0.17.0 까지의 판이 남긴 lock 이 없다(Windows 는 0.41.0 부터 지원한다).
// - 놓기와 부수기: lock 을 치우는 쪽은 그 lock 의 identity(owner 의 host · pid · at) 로 이름 지은 `lock.break-<identity>` 를 mkdir 한 쪽 하나다.
//   쥔 뒤에 owner.json 을 다시 읽어 identity 가 같을 때만 lock 을 `lock.old-*` 로 옮기고 지운다.
//   그래서 남이 새로 잡은 lock 을 지우지 않고, 한 lock 을 옮기는 rename 은 한 프로세스만 한다.
// - break 디렉터리를 쥔 채 죽으면 BREAK_STALE_MS 뒤 그 디렉터리의 mtime 을 이름에 붙인 다음 세대를 mkdir 한다. 앞 세대는 지우지 않는다.
//   앞 세대를 지우면 그 이름을 다시 mkdir 한 프로세스와 다음 세대를 쥔 프로세스가 함께 쥐게 된다.
// rename 과 rmSync 사이에 죽으면 `.uhd-kanban/lock.new-*` · `lock.old-*` · `lock.break-*` 가 남는다. `.uhd-kanban/.gitignore`(root.mjs 의 syncIgnoreFile)가 추적에서 뺀다.
// 0.49.0 까지는 기다리는 동안 POLL_MS 마다 lock.new-* 를 만들고 지워, 기다리다 강제로 끝난 프로세스가 그것을 남겼다(2026-12-25 doghoodie 보드에 475개).
// 그래서 lock 이 비었을 때만 만들고, lock 을 놓은 프로세스가 STALE_MS 를 넘긴 lock.new-* · lock.old-* 를 지운다(sweep). lock.break-* 는 위의 이유로 지우지 않는다.
//
// 2026-12-17 Windows 11 ARM64(NTFS) · Node 26.10.0 실측: 같은 rename 을 8개 프로세스 × 40회 돌려 회마다 성공이 하나였고 진 280건은 모두 EPERM 이었다.
// 대상이 비어 있지 않은 디렉터리여도, 빈 디렉터리여도 EPERM 이다. 옮길 디렉터리 안의 파일을 다른 프로세스가 열고 있어도 rename 이 EPERM 으로 거절된다.
// 그래서 Windows 에서는 잡기의 EPERM 을 lock 이 있다는 뜻으로 읽고, 놓기의 EPERM 은 기다리는 프로세스가 inspect 에서 owner.json 을 읽는 동안이므로 다시 한다.
// 2026-12-26 두 Mac 실측: Mac Studio(SMB 클라이언트)와 Mac mini(그 디스크를 가진 서버)에서 프로세스 네 개씩이 한 lock 을 다퉜다.
// - 임계 구역에서 읽고 1을 더해 쓴 카운터가 성공한 횟수와 늘 같았다(고친 뒤 800/800 세 번). lock 을 빼면 같은 값을 읽은 프로세스가 여럿이었다.
// - 고치기 전에는 Mac Studio 의 잡기 rename 이 720번 중 29번 ENOENT 로 실패했다. 29번 모두 옮길 디렉터리는 그대로 있었고 lock 은 없거나 남의 것이었다. 그래서 그 ENOENT 는 진 것으로 보고 다시 한다.
// - Mac Studio 의 existsSync 가, Mac mini 가 방금 지운 파일을 있다고 낸 때가 있었다(2400번 중 8번. 이어서 open 하면 ENOENT 였다). lock 의 승자는 existsSync 로 정하지 않는다.

import { closeSync, existsSync, fstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { machineId } from './host.mjs'
import { t } from './i18n.mjs'
import { LockTimeoutError } from './errors.mjs'
import { LOCK_NAME, LOCK_SUFFIXES, readJsonOrNull } from './root.mjs'

const STALE_MS = 10 * 60 * 1000
const WAIT_MS = 30 * 1000
const POLL_MS = 200
// break 디렉터리는 owner.json 을 한 번 읽고 lock 을 옮기는 동안만 쥔다. 이만큼 남아 있으면 쥔 프로세스가 죽은 것으로 본다.
const BREAK_STALE_MS = 60 * 1000
const IS_WINDOWS = process.platform == 'win32'
// 명령 하나가 지우는 남은 디렉터리 수. SMB 위에서 하나를 지우는 데 요청이 여러 번 들어 한꺼번에 지우면 그 명령이 늦게 끝난다.
const SWEEP_MAX = 20
const SWEPT = [LOCK_SUFFIXES.acquire, LOCK_SUFFIXES.discard].map((suffix) => `${LOCK_NAME}.${suffix}-`)

const isAlive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code == 'EPERM'
  }
}

const statOrNull = (path) => {
  try {
    return statSync(path)
  } catch (error) {
    if (error.code == 'ENOENT') return null
    throw error
  }
}

// break 디렉터리 이름에 쓰는 lock 의 identity. owner.json 을 읽지 못하는 lock(0.17.0 까지의 판이 남긴 것, lock 이 파일인 것)은 mtime 이 identity 다.
const identityOf = (owner, mtimeMs) => (owner ? `${owner.host}-${owner.pid}-${owner.at}` : `mtime-${Math.trunc(mtimeMs)}`).replace(/[^A-Za-z0-9.-]/g, '_')

// 지금 lock 의 상태. 없으면 null.
const inspect = (dir) => {
  const stat = statOrNull(dir)
  if (!stat) return null
  const owner = readJsonOrNull(join(dir, 'owner.json'))
  return { owner, mtimeMs: stat.mtimeMs, identity: identityOf(owner, stat.mtimeMs) }
}

const isStale = ({ owner, mtimeMs }) => {
  if (owner == null) return Date.now() - mtimeMs > STALE_MS
  if (Date.now() - owner.at > STALE_MS) return true
  return owner.host == machineId() && !isAlive(owner.pid)
}

// 쓴 owner 를 돌려준다. lock 이 이미 있으면 null.
const tryAcquire = (dir) => {
  const tmp = mkdtempSync(`${dir}.${LOCK_SUFFIXES.acquire}-`)
  const owner = { host: machineId(), pid: process.pid, at: Date.now() }
  try {
    writeFileSync(join(tmp, 'owner.json'), JSON.stringify(owner))
    renameSync(tmp, dir)
    return owner
  } catch (error) {
    // 옮길 것이 그대로 있는데 ENOENT 면 lock 을 놓거나 잡는 다른 기계와 겹쳐 진 것이다(파일 머리의 2026-12-26 실측). 옮길 것이 없어졌으면 다른 원인이므로 던진다.
    const lostRace = error.code == 'ENOENT' && existsSync(join(tmp, 'owner.json'))
    rmSync(tmp, { recursive: true, force: true })
    // lock 이 파일이면 macOS 는 ENOTDIR 을 낸다. 그 lock 은 inspect 가 mtime 으로 보고 isStale 이 부순다.
    // Windows 는 lock 이 있으면 EPERM 을 낸다. 같은 부모 디렉터리에 mkdtemp 가 방금 성공했으므로 권한 거절이 아니다.
    if (lostRace || ['ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(error.code) || (IS_WINDOWS && error.code == 'EPERM')) return null
    throw error
  }
}

// identity 가 같은 lock 을 치울 권리를 mkdir 로 쥔다. 쥐었으면 그 디렉터리 경로, 남이 쥐고 있으면 null.
const claimBreak = (dir, identity) => {
  let path = `${dir}.${LOCK_SUFFIXES.claim}-${identity}`
  for (;;) {
    try {
      mkdirSync(path)
      return path
    } catch (error) {
      if (error.code != 'EEXIST') throw error
    }
    const stat = statOrNull(path)
    if (!stat) continue
    if (Date.now() - stat.mtimeMs <= BREAK_STALE_MS) return null
    path = `${path}-${Math.trunc(stat.mtimeMs)}`
  }
}

// lock 을 grave 로 옮긴다. Windows 에서 다른 프로세스가 owner.json 을 읽는 동안의 EPERM 은 잡기와 같은 간격과 한도로 다시 한다.
// break 디렉터리를 쥔 동안에는 lock 을 옮기는 프로세스가 이것 하나이고, lock 이 있는 동안 남이 새로 잡지 못하므로 다시 해도 옮기는 lock 이 바뀌지 않는다.
const moveAway = async (dir, grave) => {
  const deadline = Date.now() + WAIT_MS
  for (;;) {
    try {
      renameSync(dir, grave)
      return
    } catch (error) {
      if (!IS_WINDOWS || error.code != 'EPERM' || Date.now() > deadline) throw error
    }
    await sleep(POLL_MS)
  }
}

// lock 이 아직 identity 의 것이면 옮긴 뒤 지우고 true 를 돌려준다. 옮기는 것은 break 디렉터리를 쥔 쪽 하나다.
const discardIf = async (dir, identity) => {
  const breakPath = claimBreak(dir, identity)
  if (!breakPath) return false
  try {
    if (inspect(dir)?.identity != identity) return false
    const grave = `${dir}.${LOCK_SUFFIXES.discard}-${process.pid}-${Date.now()}`
    await moveAway(dir, grave)
    rmSync(grave, { recursive: true, force: true })
    return true
  } finally {
    rmdirSync(breakPath)
  }
}

// 디렉터리의 mtime(나노초). 열어서 fstat 한다. SMB 위의 stat 은 서버에 묻지 않고 이 기계의 캐시에서 답할 때가 있다.
// 2026-12-26 두 Mac 실측: Mac mini 가 디렉터리를 27번 바꾸는 동안 Mac Studio 의 stat 은 변화를 10번만 봤고 0.4 ~ 1.7초 늦었다. 열고 fstat 한 값은 27번 모두 0.1초 안에 봤다.
// Windows 는 여는 동안 다른 프로세스의 rename 이 EPERM 으로 거절되므로 stat 을 쓴다.
const freshMtime = (path) => {
  if (IS_WINDOWS) return statSync(path, { bigint: true }).mtimeNs
  const handle = openSync(path, 'r')
  try {
    return fstatSync(handle, { bigint: true }).mtimeNs
  } finally {
    closeSync(handle)
  }
}

const isHeld = (dir) => {
  try {
    freshMtime(dir)
    return true
  } catch (error) {
    if (error.code == 'ENOENT') return false
    throw error
  }
}

// lock 을 잡지 않고 읽는 쪽(edit.mjs 의 readSteady)이 읽기 전과 뒤에 부른다. 남이 lock 을 쥐고 있으면 null, 아니면 settingsPath 의 mtime 이다.
// lock 을 잡고 놓는 것은 settingsPath 안의 rename 이라 그때마다 이 값이 바뀐다. 그래서 두 값이 같으면 그 사이에 lock 을 쥔 프로세스가 없었다.
// mtime 을 먼저 읽는다. lock 을 먼저 보면 그 뒤에 잡은 lock 이 앞 값에 들어가 읽는 동안의 변경을 놓친다.
export const freeStamp = (settingsPath) => {
  const mtime = freshMtime(settingsPath)
  return isHeld(join(settingsPath, LOCK_NAME)) ? null : mtime
}

// 쥔 프로세스가 죽어 남은 lock.new-* · lock.old-* 를 지운다. 지우지 못해도 이 명령의 결과와 상관없으므로 넘어가고, 다음 명령이 다시 지운다.
const sweep = (settingsPath) => {
  try {
    readdirSync(settingsPath)
      .filter((name) => SWEPT.some((prefix) => name.startsWith(prefix)))
      .map((name) => join(settingsPath, name))
      .filter((path) => Date.now() - (statOrNull(path)?.mtimeMs ?? Infinity) > STALE_MS)
      .slice(0, SWEEP_MAX)
      .forEach((path) => rmSync(path, { recursive: true, force: true }))
  } catch (error) {
    if (error.code == null) throw error
  }
}

// lock 이 비어 보일 때만 잡아 본다. owner 를 읽지 못하면 놓는 중이거나 빈 lock 이므로 이때도 잡아 본다(파일 머리의 빈 디렉터리).
// work 를 lock 안에서 실행하고 반환값을 돌려준다. WAIT_MS 동안 잡지 못하면 LockTimeoutError 로 끝난다.
export const withLock = async (settingsPath, work) => {
  const dir = join(settingsPath, LOCK_NAME)
  const deadline = Date.now() + WAIT_MS
  let mine = null
  for (;;) {
    const current = inspect(dir)
    if (current?.owner == null) mine = tryAcquire(dir)
    if (mine) break
    const isBroken = current != null && isStale(current) && await discardIf(dir, current.identity)
    if (!isBroken && Date.now() > deadline) throw new LockTimeoutError(t('lock.timeout', { dir, seconds: WAIT_MS / 1000, owner: JSON.stringify(current?.owner ?? null) }))
    if (!isBroken) await sleep(POLL_MS)
  }
  try {
    return await work()
  } finally {
    // 10분을 넘겨 부서진 뒤 남이 다시 잡은 lock 은 identity 가 달라 지우지 않는다.
    await discardIf(dir, identityOf(mine))
    sweep(settingsPath)
  }
}

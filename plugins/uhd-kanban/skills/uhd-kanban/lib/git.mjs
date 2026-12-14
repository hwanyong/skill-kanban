// uk 가 git 을 부르는 곳. 카드 파일을 옮길 때 색인 갱신(lib/cards.mjs), 보드 루트 찾기(lib/root.mjs), 카드 시작 커밋(lib/commands/run.mjs · recover.mjs), 카드 브랜치 합치기(lib/commands/merge.mjs)가 쓴다.

import { execFileSync, spawnSync } from 'node:child_process'

// stdout 을 돌려준다. 종료 코드가 0 이 아니거나 git 이 없으면(ENOENT) 던진다. stderr 는 오류 객체에 담기고 터미널에 나가지 않는다.
export const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

// 종료 코드로 판정하는 명령(merge-base --is-ancestor 는 아니면 1)과 실패한 stderr 를 그대로 알릴 명령에 쓴다. 반환은 spawnSync 의 값({ status, stdout, stderr, error })이다.
export const gitRun = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' })

// cwd 의 HEAD 커밋(40자). git 저장소 밖이거나 커밋이 없으면 null.
export const headCommit = (cwd) => {
  try {
    return git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']).trim()
  } catch {
    return null
  }
}

// porcelain 항목 하나의 필드. `<이름> <값>` 은 값을, 값 없는 이름(`detached` · `bare` · 이유 없는 `locked` · `prunable`)은 빈 문자열을 둔다.
const fieldsOf = (record) => new Map(record.split('\0').map((field) => {
  const space = field.indexOf(' ')
  return space < 0 ? [field, ''] : [field.slice(0, space), field.slice(space + 1)]
}))

// cwd 저장소의 worktree 목록. 항목은 { path, branch, prunable } 이고 branch 는 `refs/heads/…` 전체 이름, detached 면 null 이다.
// prunable 은 디렉터리를 지웠지만 git worktree prune 전이라 목록에 남은 worktree 다.
// -z 는 필드 끝을 NUL 로 바꾸고 항목 끝에 NUL 하나를 더 둔다(2026-12-14 git 2.54.0 실측: `…\0branch refs/heads/main\0\0worktree …`). 경로에 줄바꿈이 있어도 나뉘지 않는다.
export const worktrees = (cwd) => git(cwd, ['worktree', 'list', '--porcelain', '-z'])
  .split('\0\0')
  .filter((record) => record != '')
  .map((record) => {
    const fields = fieldsOf(record)
    return { path: fields.get('worktree'), branch: fields.get('branch') ?? null, prunable: fields.has('prunable') }
  })

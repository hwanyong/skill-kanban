// 카드 파일 하나를 그대로 stdout 에 낸다(frontmatter · 본문 · ## Comments). 활성 카드와 아카이브한 카드에서 id 로 찾는다. 파일은 바꾸지 않는다.
// 카드 세션의 프롬프트(lib/prompt.mjs)가 카드 파일을 경로 대신 이 명령으로 읽게 한다. 경로를 주면 두 가지로 열지 못했다.
// ① 카드를 옮기면 열 디렉터리와 순서 번호가 바뀌어 경로가 바뀐다. 0.43.0 까지는 그래서 셸 글로브 `kanban/*/[0-9]…-k<id>-*.md` 를 줬다.
// ② ~/LOCAL(Mac mini 의 SMB 공유) 위의 한글 파일 이름은 NFD 로 저장돼 있고, zsh 는 글로브를 NFC 이름으로 펼친다. SMB 는 NFC 이름의 stat 에 ENOENT 를 낸다.
//    2026-12-17 plugin-pane-grid 보드 사본(SMB 위)의 k5 에서 그 글로브로 부른 `ls` 가 「No such file or directory」 로 끝났다. 같은 파일을 NFC 이름으로 Node statSync · python os.stat 하면
//    ENOENT 이고 open(readFileSync · python open)은 성공했다. NFD 이름은 둘 다 성공했다. 그래서 실패는 stat 하는 명령(ls · wc · grep)에서 난다.
//    같은 날 대화 기록에서 카드 경로의 「No such file or directory」 가 doghoodie 57개 중 30개 · poieve 90개 중 37개에 있었고, 그 도구 호출은 모두 Bash 였다.
// 이 명령은 readdir 이 낸 이름(lib/board.mjs 의 cardPath)으로 연다. 세션이 적는 것은 ASCII 인 카드 id 뿐이다.
// 파일 이름으로 그 카드만 찾아 읽는다. 찾기와 읽기를 lib/edit.mjs 의 readSteady 안에서 함께 해야 그 사이 옮긴 카드를 옛 경로로 열지 않는다.
// uhd-kanban show <k id>

import { readFileSync } from 'node:fs'
import { UsageError, cardId } from '../args.mjs'
import { cardPath } from '../board.mjs'
import { readSteady } from '../edit.mjs'
import { ProjectError } from '../errors.mjs'
import { t } from '../i18n.mjs'
import { loadProject } from '../project.mjs'

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: {}, positional: 1 }

export const run = async ({ positional }) => {
  if (positional[0] == null) throw new UsageError(t('show.usage'))
  const id = cardId(positional[0])
  const project = loadProject()
  const text = await readSteady(project, () => {
    const path = cardPath(project, id)
    if (path == null) throw new ProjectError(t('cards.notFound', { id }))
    return readFileSync(path, 'utf8')
  })
  process.stdout.write(text)
  return 0
}

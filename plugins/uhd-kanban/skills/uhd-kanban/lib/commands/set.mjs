// 카드의 제목 · 우선순위 · 태그 · depends_on · collection 을 바꾼다. 제목이 바뀌면 순서 번호(또는 아카이브 날짜)를 그대로 두고 파일 이름을 바꾼다.
// uhd-kanban set <k id> [--title <제목>] [--priority <값>] [--add-tag a,b] [--remove-tag c] [--add-depends k1] [--remove-depends k2] [--add-collection k3] [--remove-collection k4]
// 보드에 위반이 있어도 그 위반이 모두 이 카드의 것이면 받고, 쓴 뒤의 위반이 쓰기 전보다 적을 때만 쓴다(lib/edit.mjs 의 editCard · assertRepair).
// 지원을 뺀 service: 태그를 --remove-tag 로 빼는 것이 그 예다. 준 플래그의 필드만 바꾸고, 나머지 frontmatter 는 파일(card.raw) 그대로 둔다.

import { join, dirname, relative } from 'node:path'
import { ProjectError } from '../errors.mjs'
import { fieldProblems } from '../card-fields.mjs'
import { UsageError, VALUE, cardId, idsFrom, listFrom, stringFlag } from '../args.mjs'
import { assertFields, assertRefs, findCard, moveFile, updateCard } from '../cards.mjs'
import { assertRepair, editCard } from '../edit.mjs'
import { activeName, archivedName, titleSlug } from '../filename.mjs'
import { t } from '../i18n.mjs'
import { COLLECTION_TYPE, milestoneStatuses } from '../project.mjs'
import { choiceRecord, tagRoute } from '../profiles.mjs'

// 목록에서 remove 를 빼고 없는 add 를 뒤에 붙인다.
const edited = (list, add, remove) => [...list.filter((item) => !remove.includes(item)), ...add.filter((item) => !list.includes(item))]

// 고칠 목록의 지금 값. 파일에는 있는데 값 규칙에 걸려 card.data 에서 빠진 목록은 고칠 기준을 모르므로 거절한다. 그 필드는 카드 파일에서 직접 고친다.
const listOf = (card, key) => {
  if (card.raw[key] != null && card.data[key] == null) throw new ProjectError(t('set.invalidList', { id: card.id, key }))
  return card.data[key] ?? []
}

// 받는 플래그와 위치 인자 수(lib/args.mjs 의 parseArgs).
export const ARGS = { flags: { title: VALUE, priority: VALUE, 'add-tag': VALUE, 'remove-tag': VALUE, 'add-depends': VALUE, 'remove-depends': VALUE, 'add-collection': VALUE, 'remove-collection': VALUE }, positional: 1 }

export const run = async ({ positional, flags }) => {
  if (positional[0] == null) throw new UsageError(t('set.usage'))
  const id = cardId(positional[0])
  const title = stringFlag(flags, 'title')?.trim() ?? null
  if (title == '') throw new UsageError(t('set.emptyTitle'))
  const priority = stringFlag(flags, 'priority')
  const add = listFrom(flags['add-tag'])
  const remove = listFrom(flags['remove-tag'])
  // 인자 값은 lock 을 잡기 전에 카드 값 규칙으로 본다(lib/commands/new.mjs 와 같다).
  const invalid = [...(title == null ? [] : fieldProblems('title', title)), ...(priority == null ? [] : fieldProblems('priority', priority)), ...fieldProblems('tags', add)]
  if (invalid.length > 0) throw new UsageError(t('args.badValues', { problems: invalid }))
  const lists = {
    // isOpen: 더할 카드는 열린 milestone 이어야 한다(cards.mjs 의 assertRefs). 빼는 것은 닫은 milestone 에서도 된다.
    depends_on: { add: idsFrom(flags, 'add-depends'), remove: idsFrom(flags, 'remove-depends'), type: null, isOpen: false },
    collection: { add: idsFrom(flags, 'add-collection'), remove: idsFrom(flags, 'remove-collection'), type: COLLECTION_TYPE, isOpen: true },
  }
  const listChanged = Object.values(lists).some((list) => list.add.length + list.remove.length > 0)
  if (title == null && priority == null && add.length == 0 && remove.length == 0 && !listChanged) throw new UsageError(t('set.nothing'))
  const tagsChanged = add.length + remove.length > 0
  return editCard(id, async ({ project, board }) => {
    const card = findCard(board, id)
    Object.entries(lists).forEach(([key, list]) => assertRefs(board, list.add, { key, self: id, type: list.type, statuses: list.isOpen ? milestoneStatuses(project.config).open : null }))
    // 바꾸라고 준 목록만 고친다. collection 은 비면 키를 지우고, depends_on 은 new 와 같이 빈 목록으로 남긴다.
    const refs = Object.fromEntries(Object.entries(lists)
      .filter(([, list]) => list.add.length + list.remove.length > 0)
      .map(([key, list]) => {
        const value = edited(listOf(card, key), list.add, list.remove)
        return [key, value.length == 0 && key == 'collection' ? undefined : value]
      }))
    const tags = tagsChanged ? edited(listOf(card, 'tags'), add, remove) : card.data.tags
    // route 태그(service:@<route>)가 없는 카드는 그 route 로 고른 후보의 기록(session_model · session_effort)을 지운다. route 카드가 아닌 카드의 그 기록은 보드 위반이고
    // (lib/profiles.mjs 의 choiceRecordProblems) 그 키를 지우는 명령이 따로 없어, 남기면 보드의 쓰는 명령이 모두 막힌다. 다른 route 로 바꾸면 기록을 둔다.
    // tags 가 값 규칙에 걸려 빠졌으면 route 카드인지 모르므로 기록을 둔다.
    const isRouteKnown = tags != null || card.raw.tags == null
    const choice = isRouteKnown && tagRoute(tags ?? []) == null ? choiceRecord(null) : {}
    const changes = { ...(title == null ? {} : { title }), ...(priority == null ? {} : { priority }), ...(tagsChanged ? { tags } : {}), ...refs, ...choice }
    // 파일을 옮기기 전에 쓸 값을 본다. 값 규칙에 걸린 값이 파일에 남아 있으면(이 명령으로 고치지 않은 필드) 여기서 거절한다.
    assertFields({ ...card.raw, ...changes })
    const newTitle = changes.title ?? card.data.title
    const name = card.kind == 'active' ? activeName({ order: card.order, id, title: newTitle }, card.width) : archivedName({ date: card.date, id, title: newTitle })
    const target = join(dirname(card.path), name)
    assertRepair(project, card, { ...card, path: target, relPath: join(dirname(card.relPath), name), slug: titleSlug(newTitle), raw: { ...card.raw, ...changes } })
    // 실패할 수 있는 이동을 먼저 하고 내용은 옮긴 뒤 쓴다. moveFile 이 실패하면 카드는 옛 이름에 옛 내용 그대로 남는다(slugMismatch 위반을 남기지 않는다).
    moveFile(project, card.path, target)
    updateCard({ ...card, path: target }, changes, card.body)
    console.log(`k${id} ${relative(project.root, target)}`)
    return 0
  })
}

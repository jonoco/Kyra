/**
 * A text field for a trigger that suggests the names the game can raise,
 * matching on part of a name or on letters in order ("hsaw" finds herman-saw).
 * Any name can still be typed; one the game never raises is warned about
 * wherever it is used.
 */
import { KIND_ORDER, RegistryEntry, SourceKind } from '../eventRegistry'
import { fuzzyFilter } from './fuzzy'
import { registry } from './registry'
import { create } from './widgets'

const LIMIT = 12

const KIND_LABEL: Record<SourceKind, string> = {
  room: 'room', block: 'block', sprite: 'sprite', drop: 'drop', pickup: 'pickup', step: 'step', action: 'action'
}

const kindRank = (entry: RegistryEntry) => Math.min(...entry.sources.map(s => KIND_ORDER.indexOf(s.kind)))

/** The name with the letters that matched in bold */
const highlighted = (name: string, at: number[]) => {
  const parts: (Node | string)[] = []
  name.split('').forEach((letter, i) => parts.push(at.includes(i) ? create('mark', {}, letter) : letter))
  return parts
}

export interface PickerOptions {
  value: string
  placeholder?: string
  title?: string
  /** called with a chosen or typed name */
  onChoose: (name: string) => void
  /** leave the field empty after choosing, to be used for adding */
  clear?: boolean
}

export const triggerPicker = ({ value, placeholder, title, onChoose, clear }: PickerOptions) => {
  const input = create('input', { type: 'text', value, placeholder, title, spellcheck: false, autocomplete: 'off' })
  input.setAttribute('role', 'combobox')
  const list = create('ul', { className: 'picker-list', hidden: true })
  const root = create('div', { className: 'picker' }, input, list)

  let shown: RegistryEntry[] = []
  let highlight = 0
  let chosen = value

  const choose = (name: string) => {
    name = name.trim()
    list.hidden = true
    input.value = clear ? '' : name
    chosen = clear ? '' : name
    onChoose(name)
  }

  const refresh = () => {
    const query = input.value
    const entries = registry().entries
    // with nothing typed, what a player does comes first; the many drops would bury it
    shown = query.trim()
      ? fuzzyFilter(query, entries, e => e.name, LIMIT).map(m => ({ ...m.item, at: m.at } as RegistryEntry & { at: number[] }))
      : [...entries].sort((a, b) => kindRank(a) - kindRank(b) || a.name.localeCompare(b.name)).filter(e => kindRank(e) < KIND_ORDER.indexOf('drop')).slice(0, LIMIT)
    highlight = 0

    list.replaceChildren(...shown.map((entry, i) => {
      const [first] = entry.sources
      const more = entry.sources.length > 1 ? ` (+${entry.sources.length - 1} more)` : ''
      const item = create('li', {},
        create('span', { className: 'name' }, ...highlighted(entry.name, (entry as any).at ?? [])),
        create('small', {}, `${KIND_LABEL[first.kind]}: ${first.text}${more}`))
      item.setAttribute('role', 'option')
      // before the field loses focus, which would close the list
      item.addEventListener('mousedown', event => { event.preventDefault(); choose(entry.name) })
      item.addEventListener('mousemove', () => { highlight = i; mark() })
      return item
    }))
    if (!shown.length) list.replaceChildren(create('li', { className: 'none' }, 'No known name matches. Enter uses what is typed.'))
    list.hidden = false
    mark()
  }

  const mark = () => {
    ;[...list.children].forEach((item, i) => {
      item.setAttribute('aria-selected', String(shown.length > 0 && i === highlight))
    })
    ;(list.children[highlight] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' })
  }

  input.addEventListener('focus', refresh)
  input.addEventListener('input', refresh)
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (list.hidden) refresh()
      else if (shown.length) highlight = (highlight + (event.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length
      mark()
    } else if (event.key === 'Enter') {
      // the suggestion shown first is what typing meant, unless nothing is typed or suggested
      const typed = input.value.trim()
      const picked = typed && !list.hidden && shown.length ? shown[highlight].name : typed
      if (picked || !clear) choose(picked)
    } else if (event.key === 'Escape') {
      list.hidden = true
      input.value = chosen
    } else return

    event.preventDefault()
  })
  // leaving the field with a typed name uses it, as an ordinary field would
  input.addEventListener('blur', () => {
    list.hidden = true
    if (!clear && input.value.trim() !== chosen) choose(input.value)
  })

  return root
}

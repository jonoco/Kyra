/**
 * The right hand panel, for the events of the selected block
 */
import { ACTION_TYPES, RawAction } from '../actionSchema'
import items from '../items'
import { connections, roomBlocks, selectedBlock } from './blocks'
import { layersChanged } from './controls'
import { element, message } from './dom'
import { addAction, addEvent, blockEvents, moveAction, removeAction, removeEvent, setAction } from './events'
import { state } from './state'

const panel = element('inspector')

/** the panel is only rebuilt when this changes, so that typing keeps its focus */
let shown = ''

const signature = () => {
  const name = selectedBlock()?.name
  return JSON.stringify([name, name && blockEvents(name), roomBlocks().map(b => b.name)])
}

const create = <K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]
) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

const button = (text: string, title: string, onclick: () => void, disabled = false) =>
  create('button', { textContent: text, title, onclick, disabled })

const options = (names: string[], chosen?: string) => {
  // keep a value that is not on offer, rather than silently changing it
  const all = !chosen || names.includes(chosen) ? names : [chosen, ...names]
  return all.map(name => new Option(name, name, false, name === chosen))
}

/** Change the events, then redraw */
const restructure = (change: () => void) => {
  change()
  layersChanged()
}

/** Keep what a field now shows, without rebuilding the panel under the user */
const keep = (trigger: string, index: number, value: unknown) => {
  setAction(trigger, index, value)
  shown = signature()
  layersChanged()
}

/** The controls for one action's value */
const editor = (trigger: string, index: number, { type, value }: RawAction): Node[] => {
  // whatever else the value holds is kept, such as who is speaking
  const current: any = { ...value }
  const set = (key: string, next: unknown) => {
    current[key] = next
    keep(trigger, index, { ...current })
  }

  const number = (label: string, initial: number, onValue: (n: number) => void) =>
    create('label', { className: 'field' }, label, create('input', {
      type: 'number', value: String(initial),
      onchange: event => onValue(Math.round(Number((event.target as HTMLInputElement).value)))
    }))
  const choice = (label: string, key: string, names: string[]) =>
    create('label', { className: 'field' }, label,
      create('select', { onchange: event => set(key, (event.target as HTMLSelectElement).value) },
        ...options(names, current[key])))
  const position = () => create('div', { className: 'row' },
    number('x', current.x, n => set('x', n)),
    number('y', current.y, n => set('y', n)),
    button('Pick', 'Click the room to set x and y', () => {
      state.picking = (cell) => restructure(() => setAction(trigger, index, { ...current, x: cell.x, y: cell.y }))
      message('Click the room to set the position.')
    }))

  switch (type) {
    case 'say':
      return [create('textarea', {
        value: current.text || '', rows: 2, placeholder: 'What is said',
        onchange: event => set('text', (event.target as HTMLTextAreaElement).value)
      })]
    case 'wait':
      return [number('milliseconds', value, n => keep(trigger, index, n))]
    case 'addItem':
      return [choice('Item', 'item', Object.keys(items)), position()]
    case 'removeItem':
      return [choice('Item', 'item', Object.keys(items))]
    case 'killBlock':
      return [choice('Block', 'block', roomBlocks().map(b => b.name))]
    case 'move':
      return [position()]
    default: {
      // anything else is edited as it is written in the file
      const text = JSON.stringify(value) ?? ''
      return [create('textarea', {
        value: text, rows: 3, className: 'raw', spellcheck: false, title: 'The value, as JSON',
        onchange: event => {
          const field = event.target as HTMLTextAreaElement
          try {
            keep(trigger, index, field.value.trim() ? JSON.parse(field.value) : undefined)
          } catch {
            field.value = JSON.stringify(eventActions(trigger)[index].value) ?? ''
            message('Not changed: that is not valid JSON.')
          }
        }
      })]
    }
  }
}

const eventActions = (trigger: string) => state.events.find(e => e.trigger === trigger).actions

/** A starting value with everything the type needs */
const template = (type: string): RawAction => {
  const block = selectedBlock()
  const x = Math.round(block.x + block.width / 2)
  const y = Math.min(block.y + block.height, 199)
  const item = Object.keys(items)[0]

  const values: Record<string, unknown> = {
    say: { text: '' }, wait: 1000, addItem: { item, x, y }, removeItem: { item },
    killBlock: { block: block.name }, move: { x, y }, altRoom: state.room.name, signal: '',
    killSprite: { sprite: '' }, playAnim: { sprite: '', animName: 'on' }, togAnim: { sprite: '', animName: 'on', start: true },
    modAttr: { sprite: '', attr: 'alpha', value: 1 }, modMeta: { sprite: '', attr: '', value: 0 },
    modRoomMeta: { room: state.room.name, attr: '', value: 0 }, moveSprite: { sprite: '', path: [[x, y]] },
    putSprite: { sprite: '', x, y, layer: 'midground' }, sayAnim: { sprite: '', animName: 'on', text: '' },
    turn: { direction: 'left' }, quit: true
  }
  return { type, value: values[type] }
}

const card = (trigger: string, index: number, action: RawAction, count: number) =>
  create('div', { className: 'action' },
    create('header', {},
      create('strong', {}, `${index + 1}. ${action.type}`),
      button('↑', 'Earlier', () => restructure(() => moveAction(trigger, index, -1)), index === 0),
      button('↓', 'Later', () => restructure(() => moveAction(trigger, index, 1)), index === count - 1),
      button('×', 'Remove this action', () => restructure(() => removeAction(trigger, index)))),
    ...editor(trigger, index, action))

const title = (item: string) => item ? `Dropping ${item} on it` : 'Clicking it'

const eventSection = (name: string, { trigger, actions }: { trigger: string, actions: RawAction[] }) => {
  const type = create('select', { title: 'Type of action' }, ...options(ACTION_TYPES))

  return create('section', {},
    create('h2', {}, title(trigger.slice(name.length + 1))),
    ...actions.map((action, i) => card(trigger, i, action, actions.length)),
    create('div', { className: 'row' }, type,
      button('Add action', 'Add to the end', () => restructure(() => addAction(trigger, template(type.value))))),
    button('Remove event', 'Remove all of these actions', () => restructure(() => removeEvent(trigger))))
}

const build = () => {
  const block = selectedBlock()
  if (!block) return [create('p', {}, 'Select a block to see and edit what it does.')]

  const { name } = block
  const events = blockEvents(name)
  const sharing = state.rooms.filter(r => !r.alternate && r.name !== state.room.name &&
    state.lists.blocks[r.keys.blocks].some(b => b.name === name)).map(r => r.name)

  // items without an event of their own yet
  const item = create('select', { title: 'Item' },
    ...options(Object.keys(items).filter(i => !events.some(e => e.trigger === `${name}-${i}`))))

  // quests are shown, but not yet edited here
  const quests = connections(name).filter(c => c.source !== 'events.json')

  return [
    create('h1', {}, name),
    ...sharing.length ? [create('p', {}, `Events are shared with the block of the same name in ${sharing.join(', ')}.`)] : [],
    ...events.map(event => eventSection(name, event)),
    create('section', {},
      ...events.some(e => e.trigger === name) ? [] :
        [button('Add click event', 'Do something when clicked', () => restructure(() => addEvent(name)))],
      create('div', { className: 'row' }, item,
        button('Add item event', 'Do something when the item is dropped on it',
          () => restructure(() => addEvent(`${name}-${item.value}`))))),
    ...quests.map(({ item, source, actions }) => create('section', { className: 'quest' },
      create('h2', {}, title(item)),
      create('small', {}, `${source}. Edit in quests.json.`),
      create('ol', {}, ...actions.map(text => create('li', {}, text)))))
  ]
}

export const showEvents = () => {
  const next = signature()
  if (next === shown) return

  shown = next
  panel.replaceChildren(...build())
}

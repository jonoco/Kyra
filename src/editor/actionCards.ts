/**
 * The cards for editing a list of actions, shared by events and quest steps
 */
import { ACTION_TYPES, RawAction } from '../actionSchema'
import items from '../items'
import { roomBlocks, selectedBlock } from './blocks'
import { message } from './dom'
import { state } from './state'
import { button, create, options } from './widgets'

/** Where a list of actions is kept, and how to change it */
export interface ActionList {
  actions: () => RawAction[]
  add: (action: RawAction) => void
  set: (index: number, value: unknown) => void
  move: (index: number, by: number) => void
  remove: (index: number) => void
}

export interface Hooks {
  /** called after a change that alters the cards, so the panel is rebuilt */
  restructure: (change: () => void) => void
  /** called after a change made by typing in a field, which keeps the panel as it is */
  keep: (change: () => void) => void
  /** blocks an action may name */
  blocks: () => string[]
}

/** The controls for one action's value */
const editor = (list: ActionList, hooks: Hooks, index: number, { type, value }: RawAction): Node[] => {
  // whatever else the value holds is kept, such as who is speaking
  const current: any = { ...value }
  const set = (key: string, next: unknown) => {
    current[key] = next
    hooks.keep(() => list.set(index, { ...current }))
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
      state.picking = cell => hooks.restructure(() => list.set(index, { ...current, x: cell.x, y: cell.y }))
      message('Click the room to set the position.')
    }))

  switch (type) {
    case 'say':
      return [create('textarea', {
        value: current.text || '', rows: 2, placeholder: 'What is said',
        onchange: event => set('text', (event.target as HTMLTextAreaElement).value)
      })]
    case 'wait':
      return [number('milliseconds', value, n => hooks.keep(() => list.set(index, n)))]
    case 'addItem':
      return [choice('Item', 'item', Object.keys(items)), position()]
    case 'removeItem':
      return [choice('Item', 'item', Object.keys(items))]
    case 'killBlock':
      return [choice('Block', 'block', hooks.blocks())]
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
            const parsed = field.value.trim() ? JSON.parse(field.value) : undefined
            hooks.keep(() => list.set(index, parsed))
          } catch {
            field.value = JSON.stringify(list.actions()[index].value) ?? ''
            message('Not changed: that is not valid JSON.')
          }
        }
      })]
    }
  }
}

/** A starting value with everything the type needs */
const template = (type: string): RawAction => {
  const block = selectedBlock()
  const x = block ? Math.round(block.x + block.width / 2) : 160
  const y = block ? Math.min(block.y + block.height, 199) : 150
  const item = Object.keys(items)[0]

  const values: Record<string, unknown> = {
    say: { text: '' }, wait: 1000, addItem: { item, x, y }, removeItem: { item },
    killBlock: { block: block?.name ?? roomBlocks()[0]?.name ?? '' }, move: { x, y },
    altRoom: state.room.name, signal: '',
    killSprite: { sprite: '' }, playAnim: { sprite: '', animName: 'on' }, togAnim: { sprite: '', animName: 'on', start: true },
    modAttr: { sprite: '', attr: 'alpha', value: 1 }, modMeta: { sprite: '', attr: '', value: 0 },
    modRoomMeta: { room: state.room.name, attr: '', value: 0 }, moveSprite: { sprite: '', path: [[x, y]] },
    putSprite: { sprite: '', x, y, layer: 'midground' }, sayAnim: { sprite: '', animName: 'on', text: '' },
    turn: { direction: 'left' }, quit: true
  }
  return { type, value: values[type] }
}

const card = (list: ActionList, hooks: Hooks, index: number, action: RawAction, count: number) =>
  create('div', { className: 'action' },
    create('header', {},
      create('strong', {}, `${index + 1}. ${action.type}`),
      button('↑', 'Earlier', () => hooks.restructure(() => list.move(index, -1)), index === 0),
      button('↓', 'Later', () => hooks.restructure(() => list.move(index, 1)), index === count - 1),
      button('×', 'Remove this action', () => hooks.restructure(() => list.remove(index)))),
    ...editor(list, hooks, index, action))

/** A card for each action, then the controls to add another */
export const actionCards = (list: ActionList, hooks: Hooks): Node[] => {
  const actions = list.actions()
  const type = create('select', { title: 'Type of action' }, ...options(ACTION_TYPES))

  return [
    ...actions.map((action, i) => card(list, hooks, i, action, actions.length)),
    create('div', { className: 'row' }, type,
      button('Add action', 'Add to the end', () => hooks.restructure(() => list.add(template(type.value)))))
  ]
}

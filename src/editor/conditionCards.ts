/**
 * The rows for editing a list of conditions, shared by events and quest steps
 */
import { COMPARISONS, CONDITION_TYPES, ConditionType, RawCondition, typeOf } from '../conditions'
import type { EventCondition, ItemCondition, RoomCondition, StepCondition } from '../conditions'
import items from '../items'
import type { Hooks } from './actionCards'
import { state } from './state'
import { triggerPicker } from './triggerPicker'
import { button, create, options } from './widgets'

/** Where a list of conditions is kept, and how to change it */
export interface ConditionList {
  conditions: () => RawCondition[]
  add: (condition: RawCondition) => void
  /** replaces the whole condition */
  set: (index: number, condition: RawCondition) => void
  remove: (index: number) => void
}

const TYPE_LABEL: Record<ConditionType, string> = {
  step: 'quest step', event: 'event raised', room: 'player in room', item: 'player has item'
}

const stepsOf = (quest: string) => state.quests.find(q => q.name === quest)?.steps.map(s => s.step) ?? []

/** A starting value for a type of condition; `owner` is the quest it is written in, if any */
const template = (type: ConditionType, owner?: string): RawCondition => {
  switch (type) {
    case 'event': return { type, event: '', op: '==', count: 1 }
    case 'room': return { type, rooms: [state.room?.name ?? ''], is: true }
    case 'item': return { type, item: Object.keys(items)[0], has: true }
    default: {
      const quest = owner ?? state.quests[0]?.name ?? ''
      return { ...owner === undefined ? { type, quest } : {}, step: stepsOf(quest)[0] ?? '', complete: true }
    }
  }
}

const yesNo = (value: boolean, yes: string, no: string, onValue: (value: boolean) => void, title: string) =>
  create('select', { title, onchange: event => onValue((event.target as HTMLSelectElement).value === 'true') },
    new Option(yes, 'true', false, value), new Option(no, 'false', false, !value))

const row = (list: ConditionList, hooks: Hooks, owner: string | undefined, index: number, condition: RawCondition) => {
  const type = typeOf(condition)
  const set = (next: RawCondition) => hooks.keep(() => list.set(index, next))
  const reshape = (next: RawCondition) => hooks.restructure(() => list.set(index, next))

  const typeSelect = create('select', {
    title: 'What the condition looks at',
    onchange: event => reshape(template((event.target as HTMLSelectElement).value as ConditionType, owner))
  }, ...CONDITION_TYPES.map(t => new Option(TYPE_LABEL[t], t, false, t === type)))

  const fields: Node[] = []
  switch (type) {
    case 'step': {
      const step = condition as StepCondition
      const quest = step.quest ?? owner
      const quests = state.quests.map(q => q.name)
      // a step of the quest it is written in leaves the quest out
      const withQuest = (name: string, to: string): StepCondition => {
        const { quest: _, type: __, ...rest } = step
        return { ...name === owner ? {} : { type: 'step', quest: name }, ...rest, step: to }
      }
      fields.push(
        create('select', {
          title: 'The quest the step is in',
          onchange: event => {
            const name = (event.target as HTMLSelectElement).value
            reshape(withQuest(name, stepsOf(name)[0] ?? ''))
          }
        }, ...options(quests, quest)),
        create('select', {
          title: 'The step',
          onchange: event => set(withQuest(quest, (event.target as HTMLSelectElement).value))
        }, ...options(stepsOf(quest), step.step)),
        yesNo(step.complete, 'complete', 'not complete', complete => set({ ...step, complete }),
          'Whether that step must be complete or not yet complete'))
      break
    }
    case 'event': {
      const event = condition as EventCondition
      fields.push(
        triggerPicker({
          value: event.event, placeholder: 'Event (search names)', title: 'The event whose count is looked at',
          onChoose: name => set({ ...event, event: name })
        }),
        create('select', {
          title: 'Compared with the number of times it was raised, this time included',
          onchange: e => set({ ...event, op: (e.target as HTMLSelectElement).value as EventCondition['op'] })
        }, ...options([...COMPARISONS], event.op)),
        create('input', {
          type: 'number', min: '0', value: String(event.count), title: 'Times raised',
          onchange: e => set({ ...event, count: Math.max(0, Math.round(Number((e.target as HTMLInputElement).value))) })
        }))
      break
    }
    case 'room': {
      const room = condition as RoomCondition
      const free = state.rooms.map(r => r.name).filter((n, i, all) => all.indexOf(n) === i && !room.rooms.includes(n))
      fields.push(
        yesNo(room.is, 'in', 'not in', is => set({ ...room, is }), 'Whether the player must be in one of the rooms, or in none of them'),
        ...room.rooms.map(name => button(`${name} ×`, 'Remove this room',
          () => hooks.restructure(() => list.set(index, { ...room, rooms: room.rooms.filter(r => r !== name) })))),
        create('select', {
          title: 'Add a room',
          onchange: e => {
            const added = (e.target as HTMLSelectElement).value
            if (added) hooks.restructure(() => list.set(index, { ...room, rooms: [...room.rooms, added] }))
          }
        }, new Option('add room…', ''), ...options(free)))
      break
    }
    case 'item': {
      const item = condition as ItemCondition
      fields.push(
        yesNo(item.has, 'has', 'does not have', has => set({ ...item, has }), 'Whether the player must have the item, in the inventory or held'),
        create('select', {
          title: 'The item',
          onchange: e => set({ ...item, item: (e.target as HTMLSelectElement).value })
        }, ...options(Object.keys(items), item.item)))
      break
    }
  }

  return create('div', { className: 'row condition' }, typeSelect, ...fields,
    button('×', 'Remove this condition', () => hooks.restructure(() => list.remove(index))))
}

/** A row for each condition, then the controls to add another. `owner` is the quest the conditions are written in, if they are a quest step's */
export const conditionCards = (list: ConditionList, hooks: Hooks, owner?: string): Node[] => {
  const conditions = list.conditions()
  const type = create('select', { title: 'Type of condition' },
    ...CONDITION_TYPES.map(t => new Option(TYPE_LABEL[t], t)))

  return [
    ...conditions.length
      ? conditions.map((c, i) => row(list, hooks, owner, i, c))
      : [create('small', {}, 'Always.')],
    create('div', { className: 'row' }, type,
      button('Add condition', 'All conditions must hold for this to run',
        () => hooks.restructure(() => list.add(template(type.value as ConditionType, owner)))))
  ]
}

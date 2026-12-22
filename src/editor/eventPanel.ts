/**
 * The right hand panel, for the events of the selected block
 */
import { RawAction } from '../actionSchema'
import type { RawCondition } from '../conditions'
import items from '../items'
import { actionCards } from './actionCards'
import { conditionCards } from './conditionCards'
import { connections, roomBlocks, selectedBlock } from './blocks'
import { layersChanged } from './controls'
import {
  addAction, addCondition, addEvent, blockEvents, eventFor, eventsFor, PICKUP, pickupEvents, moveAction, removeAction, removeCondition,
  removeEvent, setAction, setCondition
} from './events'
import { keepInspector, showInspector } from './inspector'
import { state } from './state'
import { button, create, options } from './widgets'

const signature = () => {
  const name = selectedBlock()?.name
  return JSON.stringify(['blocks', name, name ? blockEvents(name) : pickupEvents(), roomBlocks().map(b => b.name)])
}

/** Change the events, then redraw */
const restructure = (change: () => void) => {
  change()
  layersChanged()
}

/** Keep what a field now shows, without rebuilding the panel under the user */
const keep = (change: () => void) => {
  change()
  keepInspector(signature())
  layersChanged()
}

const hooks = { restructure, keep, blocks: () => roomBlocks().map(b => b.name) }

const title = (item: string) => item ? `Dropping ${item} on it` : 'Clicking it'

const pickupTitle = (item: string) => `Picking up ${item}`

const eventSection = (name: string, event: { trigger: string }, heading = title) => {
  const { trigger } = event
  // a trigger has an event for each case, told apart by their conditions
  const n = eventsFor(trigger).indexOf(event as ReturnType<typeof eventFor>)
  const cases = eventsFor(trigger).length
  const list = {
    actions: () => eventFor(trigger, n).actions,
    add: (action: RawAction) => addAction(trigger, action, n),
    set: (index: number, value: unknown) => setAction(trigger, index, value, n),
    move: (index: number, by: number) => moveAction(trigger, index, by, n),
    remove: (index: number) => removeAction(trigger, index, n)
  }
  const conditions = {
    conditions: () => eventFor(trigger, n).conditions ?? [],
    add: (condition: RawCondition) => addCondition(trigger, n, condition),
    set: (index: number, condition: RawCondition) => setCondition(trigger, n, index, condition),
    remove: (index: number) => removeCondition(trigger, n, index)
  }

  return create('section', {},
    create('h2', {}, cases > 1 ? `${heading(trigger.slice(name.length + 1))} (event ${n + 1})` : heading(trigger.slice(name.length + 1))),
    create('h3', {}, 'Only when'),
    ...conditionCards(conditions, hooks),
    create('h3', {}, 'Then'),
    ...actionCards(list, hooks),
    button('Remove event', 'Remove all of these actions', () => restructure(() => removeEvent(trigger, n))),
    ...n === cases - 1 ? [button('Add another event', 'Do something different in other cases, set by conditions',
      () => restructure(() => addEvent(trigger)))] : [])
}

/** Events that belong to no block: those set off by picking up an item */
const buildPickups = () => {
  const events = pickupEvents()
  const item = create('select', { title: 'Item' },
    ...options(Object.keys(items).filter(i => !events.some(e => e.trigger === `${PICKUP}-${i}`))))

  return [
    create('p', {}, 'Select a block to see and edit what it does.'),
    create('h1', {}, 'Picking up items'),
    create('p', {}, 'These happen when the player takes an item from the floor of a room, wherever it is. Quest steps can listen too, with the trigger pickup-item.'),
    ...events.map(event => eventSection(PICKUP, event, pickupTitle)),
    create('section', {},
      create('div', { className: 'row' }, item,
        button('Add pickup event', 'Do something when the item is picked up',
          () => restructure(() => addEvent(`${PICKUP}-${item.value}`)))))
  ]
}

const build = () => {
  const block = selectedBlock()
  if (!block) return buildPickups()

  const { name } = block
  const events = blockEvents(name)
  const sharing = state.rooms.filter(r => !r.alternate && r.name !== state.room.name &&
    state.lists.blocks[r.keys.blocks].some(b => b.name === name)).map(r => r.name)

  // items without an event of their own yet
  const item = create('select', { title: 'Item' },
    ...options(Object.keys(items).filter(i => !events.some(e => e.trigger === `${name}-${i}`))))

  // quests are shown here, and edited in Quests mode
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
      create('small', {}, `${source}. Edit in Quests mode.`),
      create('ol', {}, ...actions.map(text => create('li', {}, text)))))
  ]
}

export const showEvents = () => {
  // the quest panel has the right hand side in quests mode
  if (state.mode === 'blocks') showInspector(signature(), build)
}

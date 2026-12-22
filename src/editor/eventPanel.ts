/**
 * The right hand panel, for the events of the selected block
 */
import { RawAction } from '../actionSchema'
import items from '../items'
import { actionCards } from './actionCards'
import { connections, roomBlocks, selectedBlock } from './blocks'
import { layersChanged } from './controls'
import { addAction, addEvent, blockEvents, eventFor, moveAction, removeAction, removeEvent, setAction } from './events'
import { keepInspector, showInspector } from './inspector'
import { state } from './state'
import { button, create, options } from './widgets'

const signature = () => {
  const name = selectedBlock()?.name
  return JSON.stringify(['blocks', name, name && blockEvents(name), roomBlocks().map(b => b.name)])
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

const eventSection = (name: string, { trigger }: { trigger: string }) => {
  const list = {
    actions: () => eventFor(trigger).actions,
    add: (action: RawAction) => addAction(trigger, action),
    set: (index: number, value: unknown) => setAction(trigger, index, value),
    move: (index: number, by: number) => moveAction(trigger, index, by),
    remove: (index: number) => removeAction(trigger, index)
  }

  return create('section', {},
    create('h2', {}, title(trigger.slice(name.length + 1))),
    ...actionCards(list, hooks),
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
  // the quest panel has the right hand side in quests mode
  if (state.mode === 'blocks') showInspector(signature(), build)
}

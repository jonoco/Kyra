/**
 * The event name registry for what is loaded in the editor. It is built afresh
 * each time it is wanted, so new blocks, rooms and steps are in it as soon as
 * they are made.
 */
import { buildRegistry, EventRegistry } from '../eventRegistry'
import items from '../items'
import { state } from './state'

export const registry = (): EventRegistry => {
  // an alternate room often has the blocks of the room
  const seen = new Set<string>()
  const rooms = state.rooms.flatMap(room => {
    if (seen.has(room.keys.blocks)) return []
    seen.add(room.keys.blocks)
    return [{ name: room.name, label: room.label, blocks: state.lists.blocks[room.keys.blocks].map(b => b.name) }]
  })
  // entering a room raises its name, whichever version it is
  for (const room of state.rooms) {
    if (!rooms.some(r => r.name === room.name)) rooms.push({ name: room.name, label: room.label, blocks: [] })
  }

  return buildRegistry({
    rooms,
    items: Object.keys(items),
    sprites: state.sprites.map(s => ({ name: s.name, clickable: Boolean(s.action), animations: Object.keys(s.animations ?? {}) })),
    steps: state.quests.flatMap(q => q.steps.map(s => s.step)),
    actions: [...state.events, ...state.quests.flatMap(q => q.steps)].flatMap(e => e.actions)
  })
}

export const NOTHING_RAISES = 'Nothing raises this: no room, block, sprite, item or action has this name.'

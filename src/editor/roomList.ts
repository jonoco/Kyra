/**
 * The room picker in the side panel
 */
import { element, report } from './dom'
import { markEventsSaved } from './events'
import { markQuestsSaved } from './quests'
import { markSpritesSaved } from './animations'
import { loadRoom } from './files'
import { readRooms } from './rooms'
import { layersDirty, state } from './state'

export const roomSelect = element<HTMLSelectElement>('room')

/** Read rooms.json and offer its rooms */
export const listRooms = async () => {
  const { rooms, lists, events, quests, sprites } = await readRooms()
  const asSaved = (list: Record<string, any[]>) =>
    Object.fromEntries(Object.entries(list).map(([key, value]) => [key, JSON.stringify(value)]))

  Object.assign(state, { rooms, lists, events, quests, sprites })
  state.saved = { doors: asSaved(lists.doors), blocks: asSaved(lists.blocks), sprites: asSaved(lists.sprites), items: asSaved(lists.items) }
  markEventsSaved()
  markQuestsSaved()
  markSpritesSaved()
  state.history = {
    doors: { past: [], future: [] }, blocks: { past: [], future: [] },
    sprites: { past: [], future: [] }, items: { past: [], future: [] }
  }
  roomSelect.replaceChildren(...state.rooms.map(r => new Option(r.label)))
}

/** Load the room at a place in the list, and remember it for next time */
export const openRoom = (index: number, selected: string = null) => {
  roomSelect.selectedIndex = index
  location.hash = String(index)
  state.selected = selected
  state.drawing = null
  state.picking = null
  return loadRoom(state.rooms[index])
}

/** Open a room, unless that would throw away painting the user wants to keep */
export const switchRoom = (index: number, selected: string = null) => {
  if (layersDirty() && !confirm('Discard unsaved changes to this room?')) {
    roomSelect.selectedIndex = state.rooms.indexOf(state.room)
    return
  }

  report(openRoom(index, selected))
}

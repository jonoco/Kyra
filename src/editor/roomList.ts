/**
 * The room picker in the side panel
 */
import { element, report } from './dom'
import { loadRoom } from './files'
import { readRooms } from './rooms'
import { layersDirty, state } from './state'

export const roomSelect = element<HTMLSelectElement>('room')

/** Read rooms.json and offer its rooms */
export const listRooms = async () => {
  const { rooms, doors } = await readRooms()
  state.rooms = rooms
  state.doors = doors
  state.savedDoors = Object.fromEntries(Object.entries(doors).map(([key, list]) => [key, JSON.stringify(list)]))
  state.doorHistory = { past: [], future: [] }
  roomSelect.replaceChildren(...state.rooms.map(r => new Option(r.label)))
}

/** Load the room at a place in the list, and remember it for next time */
export const openRoom = (index: number, door: string = null) => {
  roomSelect.selectedIndex = index
  location.hash = String(index)
  state.selectedDoor = door
  state.drawingDoor = null
  return loadRoom(state.rooms[index])
}

/** Open a room, unless that would throw away painting the user wants to keep */
export const switchRoom = (index: number, door: string = null) => {
  if (layersDirty() && !confirm('Discard unsaved changes to this room?')) {
    roomSelect.selectedIndex = state.rooms.indexOf(state.room)
    return
  }

  report(openRoom(index, door))
}

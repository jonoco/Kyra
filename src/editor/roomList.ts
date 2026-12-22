/**
 * The room picker in the side panel
 */
import { element } from './dom'
import { loadRoom } from './files'
import { readRooms } from './rooms'
import { state } from './state'

export const roomSelect = element<HTMLSelectElement>('room')

/** Read rooms.json and offer its rooms */
export const listRooms = async () => {
  state.rooms = await readRooms()
  roomSelect.replaceChildren(...state.rooms.map(r => new Option(r.label)))
}

/** Load the room at a place in the list, and remember it for next time */
export const openRoom = (index: number) => {
  roomSelect.selectedIndex = index
  location.hash = String(index)
  return loadRoom(state.rooms[index])
}

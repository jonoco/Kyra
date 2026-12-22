/**
 * The side panel's controls for doors
 */
import { layersChanged } from './controls'
import { addDoor, removeDoor, roomDoors, selectedDoor, startDoorChange, tidyDoor } from './doors'
import { element, message } from './dom'
import { switchRoom } from './roomList'
import { state } from './state'

const targetSelect = element<HTMLSelectElement>('doorTarget')
const returnBox = element<HTMLInputElement>('doorReturn')

/** The number fields, and the part of a door each one edits */
const FIELDS: Record<string, [(d: DoorData) => number, (d: DoorData, value: number) => void]> = {
  doorX: [d => d.x, (d, v) => { d.x = v }],
  doorY: [d => d.y, (d, v) => { d.y = v }],
  doorWidth: [d => d.width, (d, v) => { d.width = v }],
  doorHeight: [d => d.height, (d, v) => { d.height = v }],
  doorEntryX: [d => d.entry.x, (d, v) => { d.entry.x = v }],
  doorEntryY: [d => d.entry.y, (d, v) => { d.entry.y = v }],
  doorOffX: [d => d.offPoint.x, (d, v) => { d.offPoint.x = v }],
  doorOffY: [d => d.offPoint.y, (d, v) => { d.offPoint.y = v }]
}

export const selectDoor = (name: string) => {
  state.selectedDoor = name
  state.drawingDoor = null
  layersChanged()
}

/** Show the current room's doors and the selected one's numbers */
export const listDoors = () => {
  const doors = roomDoors()

  element('doorList').replaceChildren(...doors.map(door => {
    const button = document.createElement('button')
    button.textContent = `to ${door.name}`
    button.setAttribute('aria-pressed', String(door.name === state.selectedDoor))
    button.addEventListener('click', () => selectDoor(door.name))
    return button
  }))

  // rooms there is not already a door to
  const taken = new Set([state.room.name, ...doors.map(d => d.name)])
  const targets = state.rooms.filter(r => !r.alternate && !taken.has(r.name))
  const chosen = state.drawingDoor || targetSelect.value
  targetSelect.replaceChildren(...targets.map(r => new Option(r.label, r.name)))
  if (targets.some(r => r.name === chosen)) targetSelect.value = chosen
  element('doorAdd').setAttribute('aria-pressed', String(state.drawingDoor !== null))

  const door = selectedDoor()
  element('doorDetails').hidden = !door
  if (!door) return

  for (const [id, [read]] of Object.entries(FIELDS)) element<HTMLInputElement>(id).value = String(read(door))
  element('doorTitle').textContent = `Door to ${door.name}`
  element('doorOpen').textContent = `Open ${door.name}`
  element('doorAnimation').textContent = door.animation
    ? `Plays "${door.animation.exit}" leaving and "${door.animation.enter}" arriving.`
    : ''
}

export const deleteSelectedDoor = () => {
  const door = selectedDoor()
  if (!door) return

  removeDoor(door.name, returnBox.checked)
  layersChanged()
}

/** Finish drawing a new door's click area */
export const placeDoor = (rect: { x: number, y: number, width: number, height: number }) => {
  addDoor(state.drawingDoor, rect, returnBox.checked)
  state.drawingDoor = null
  message('')
  layersChanged()
}

element('doorAdd').addEventListener('click', () => {
  const target = targetSelect.value
  if (!target) return

  state.drawingDoor = state.drawingDoor ? null : target
  state.selectedDoor = null
  message(state.drawingDoor ? `Drag on the room to draw the click area of the door to ${target}.` : '')
  layersChanged()
})

element('doorDelete').addEventListener('click', deleteSelectedDoor)

element('doorOpen').addEventListener('click', () => {
  // arrive looking at the door that leads back
  const from = state.room.name
  switchRoom(state.rooms.findIndex(r => r.name === state.selectedDoor && !r.alternate), from)
})

for (const [id, [, write]] of Object.entries(FIELDS)) {
  element<HTMLInputElement>(id).addEventListener('change', event => {
    const door = selectedDoor()
    const value = Math.round(Number((event.target as HTMLInputElement).value))
    if (!door || !Number.isFinite(value)) return

    const done = startDoorChange()
    write(door, value)
    tidyDoor(door)
    done()
    layersChanged()
  })
}

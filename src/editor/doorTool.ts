/**
 * Moving doors about with the pointer
 */
import { layersChanged } from './controls'
import { placeDoor, selectDoor } from './doorPanel'
import { between, roomDoors, selectedDoor, startDoorChange, tidyDoor } from './doors'
import type { Cell } from './paint'
import { state } from './state'
import { view } from './view'

type Part = 'area' | 'entry' | 'off' | 'corner'

interface Drag {
  part: Part
  name: string
  from: Cell
  original: DoorData
  /** for a corner: the one opposite, which stays put */
  anchor?: Cell
  done: () => void
}

let drag: Drag = null

export const isDraggingDoor = () => drag !== null || state.doorBox !== null

const near = (a: Cell, b: Point) => {
  const reach = Math.max(2, 7 / view.zoom)
  return Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach
}

const corners = ({ x, y, width, height }: DoorData) => [
  { corner: { x, y }, anchor: { x: x + width, y: y + height } },
  { corner: { x: x + width, y }, anchor: { x, y: y + height } },
  { corner: { x, y: y + height }, anchor: { x: x + width, y } },
  { corner: { x: x + width, y: y + height }, anchor: { x, y } }
]

/** What is under the pointer, preferring the selected door and then small ones */
const find = (cell: Cell): { door: DoorData, part: Part, anchor?: Cell } => {
  const selected = selectedDoor()
  const doors = [...roomDoors()].sort((a, b) =>
    Number(b === selected) - Number(a === selected) || a.width * a.height - b.width * b.height)

  for (const door of doors) {
    if (near(cell, door.entry)) return { door, part: 'entry' }
    if (near(cell, door.offPoint)) return { door, part: 'off' }
  }
  if (selected) {
    const grabbed = corners(selected).find(c => near(cell, c.corner))
    if (grabbed) return { door: selected, part: 'corner', anchor: grabbed.anchor }
  }
  const door = doors.find(d => cell.x >= d.x && cell.y >= d.y && cell.x < d.x + d.width && cell.y < d.y + d.height)
  return door && { door, part: 'area' }
}

export const startDoorDrag = (cell: Cell) => {
  if (state.drawingDoor) {
    state.doorBox = { from: cell, to: cell }
    return
  }

  const found = find(cell)
  if (!found) {
    selectDoor(null)
    return
  }

  const { door, part, anchor } = found
  selectDoor(door.name)
  drag = { part, anchor, name: door.name, from: cell, original: structuredClone(door), done: startDoorChange() }
}

export const moveDoorDrag = (cell: Cell) => {
  if (state.doorBox) {
    state.doorBox.to = cell
    return
  }
  if (!drag) return

  const { part, original, from, anchor, name } = drag
  const door = roomDoors().find(d => d.name === name)
  const moved = (point: Point) => ({ x: point.x + cell.x - from.x, y: point.y + cell.y - from.y })

  if (part === 'entry') door.entry = moved(original.entry)
  else if (part === 'off') door.offPoint = moved(original.offPoint)
  else if (part === 'corner') Object.assign(door, between(anchor, cell))
  else Object.assign(door, moved(original))

  tidyDoor(door)
  layersChanged()
}

export const endDoorDrag = () => {
  if (state.doorBox) {
    const rect = between(state.doorBox.from, state.doorBox.to)
    state.doorBox = null
    // a click without a drag is not a door
    if (rect.width > 2 && rect.height > 2) placeDoor(rect)
    else layersChanged()
    return
  }
  if (!drag) return

  drag.done()
  drag = null
  layersChanged()
}

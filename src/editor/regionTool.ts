/**
 * Drawing and dragging doors and blocks with the pointer
 */
import { placeBlock } from './blockPanel'
import { layersChanged, selectRegion } from './controls'
import { placeDoor } from './doorPanel'
import { tidyDoor } from './doors'
import type { Cell } from './paint'
import { kind, state } from './state'
import { between, Region, regions, selectedRegion, startChange, tidyRect } from './store'
import { view } from './view'

/** A door has points of its own; a block is only its area */
type Part = 'area' | 'entry' | 'off' | 'corner'

interface Drag {
  part: Part
  name: string
  from: Cell
  original: Region & Partial<DoorData>
  /** for a corner: the one opposite, which stays put */
  anchor?: Cell
  done: () => void
}

let drag: Drag = null

export const isDraggingRegion = () => drag !== null || state.dragBox !== null

const near = (a: Cell, b: Point) => {
  const reach = Math.max(2, 7 / view.zoom)
  return Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach
}

const corners = ({ x, y, width, height }: Region) => [
  { corner: { x, y }, anchor: { x: x + width, y: y + height } },
  { corner: { x: x + width, y }, anchor: { x, y: y + height } },
  { corner: { x, y: y + height }, anchor: { x: x + width, y } },
  { corner: { x: x + width, y: y + height }, anchor: { x, y } }
]

/** What is under the pointer, preferring the selected door and then small ones */
const find = (cell: Cell): { region: Region, part: Part, anchor?: Cell } => {
  const selected = selectedRegion(kind())
  const all = [...regions(kind())].sort((a, b) =>
    Number(b === selected) - Number(a === selected) || a.width * a.height - b.width * b.height)

  if (kind() === 'doors') {
    for (const region of all as DoorData[]) {
      if (near(cell, region.entry)) return { region, part: 'entry' }
      if (near(cell, region.offPoint)) return { region, part: 'off' }
    }
  }
  if (selected) {
    const grabbed = corners(selected).find(c => near(cell, c.corner))
    if (grabbed) return { region: selected, part: 'corner', anchor: grabbed.anchor }
  }
  const region = all.find(r => cell.x >= r.x && cell.y >= r.y && cell.x < r.x + r.width && cell.y < r.y + r.height)
  return region && { region, part: 'area' }
}

export const startRegionDrag = (cell: Cell) => {
  if (state.drawing !== null) {
    state.dragBox = { from: cell, to: cell }
    return
  }

  const found = find(cell)
  if (!found) {
    selectRegion(null)
    return
  }

  const { region, part, anchor } = found
  selectRegion(region.name)
  drag = { part, anchor, name: region.name, from: cell, original: structuredClone(region), done: startChange(kind()) }
}

export const moveRegionDrag = (cell: Cell) => {
  if (state.dragBox) {
    state.dragBox.to = cell
    return
  }
  if (!drag) return

  const { part, original, from, anchor, name } = drag
  const region = regions(kind()).find(r => r.name === name) as Region & DoorData
  const moved = (point: Point) => ({ x: point.x + cell.x - from.x, y: point.y + cell.y - from.y })

  if (part === 'entry') region.entry = moved(original.entry)
  else if (part === 'off') region.offPoint = moved(original.offPoint)
  else if (part === 'corner') Object.assign(region, between(anchor, cell))
  else Object.assign(region, moved(original))

  if (kind() === 'doors') tidyDoor(region)
  else tidyRect(region)
  layersChanged()
}

export const endRegionDrag = () => {
  if (state.dragBox) {
    const rect = between(state.dragBox.from, state.dragBox.to)
    state.dragBox = null
    // a click without a drag draws nothing
    if (rect.width <= 2 || rect.height <= 2) layersChanged()
    else if (kind() === 'doors') placeDoor(rect)
    else placeBlock(rect)
    return
  }
  if (!drag) return

  drag.done()
  drag = null
  layersChanged()
}

/**
 * Changing the layers, by pointer or by button
 */
import { layersChanged, setBaseline, setTool } from './controls'
import { Cell, floodFill, paintLine } from './paint'
import { drawOverlay } from './render'
import { layerName, state, WIDTH } from './state'

let stroke: { last: Cell, value: number, before: Uint8Array, changed: boolean } = null

export const isPainting = () => stroke !== null

/** The value a paint stroke writes; `opposite` is for right-drag */
const paintValue = (opposite: boolean) =>
  state.painting === opposite ? 0 : state.mode === 'path' ? 1 : state.baseline

export const startStroke = (cell: Cell, event: PointerEvent) => {
  const layer = state.documents[layerName()]

  if (state.tool === 'baseline') {
    setBaseline(cell.y)
    setTool('brush')
    return
  }
  // alt-click takes the baseline of the region under the cursor
  if (event.altKey && state.mode === 'priority') {
    const found = layer.cells[cell.y * WIDTH + cell.x]
    if (found) setBaseline(found)
    return
  }

  const value = paintValue(event.button === 2)

  if (state.tool === 'fill') {
    const before = layer.cells.slice()
    if (floodFill(layer, cell, value)) {
      layer.history.push(before)
      layersChanged()
    }
    return
  }

  stroke = { last: cell, value, before: layer.cells.slice(), changed: false }
  stroke.changed = paintLine(layer, cell, cell, state.brush, value)
  drawOverlay()
}

export const moveStroke = (cell: Cell) => {
  if (!stroke) return

  if (paintLine(state.documents[layerName()], stroke.last, cell, state.brush, stroke.value)) stroke.changed = true
  stroke.last = cell
  drawOverlay()
}

export const endStroke = () => {
  if (!stroke) return

  // one stroke is one undo step
  if (stroke.changed) state.documents[layerName()].history.push(stroke.before)
  stroke = null
  layersChanged()
}

/** Change the whole layer in one undo step */
export const edit = (change: (cells: Uint8Array) => void) => {
  const { cells, history } = state.documents[layerName()]
  const before = cells.slice()
  change(cells)
  history.push(before)
  layersChanged()
}

export const undo = () => {
  const { cells, history } = state.documents[layerName()]
  if (history.undo(cells)) layersChanged()
}

export const redo = () => {
  const { cells, history } = state.documents[layerName()]
  if (history.redo(cells)) layersChanged()
}

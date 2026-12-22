/**
 * The side panel's settings, and the parts of the page that reflect them
 */
import { baselines } from '../prioritymap'
import { element } from './dom'
import { brushCells, BrushShape } from './paint'
import { drawCursor, drawOverlay, regionColor } from './render'
import { anyDirty, filePath, isBlocked, isDirty, Mode, state, Tool } from './state'

export const sizeSlider = element<HTMLInputElement>('size')
export const sizeNumber = element<HTMLInputElement>('sizeNumber')
export const shapeSelect = element<HTMLSelectElement>('shape')
export const baselineInput = element<HTMLInputElement>('baseline')

/** A button for each baseline on the map, to paint with it again */
const listRegions = () => {
  element('regions').replaceChildren(...baselines(state.documents.priority).map(value => {
    const button = document.createElement('button')
    button.textContent = String(value)
    button.style.borderLeftColor = `rgb(${regionColor(value)})`
    button.setAttribute('aria-pressed', String(value === state.baseline))
    button.addEventListener('click', () => setBaseline(value))
    return button
  }))
}

/** Refresh everything that depends on the contents of either layer */
export const layersChanged = () => {
  const { room, mode } = state
  drawOverlay()
  drawCursor()

  element('warnings').textContent = room.doors
    .filter(d => isBlocked(d.entry))
    .map(d => `Door to ${d.name}: its entry point (${d.entry.x}, ${d.entry.y}) is blocked.`)
    .join(' ')

  listRegions()

  const other: Mode = mode === 'path' ? 'priority' : 'path'
  document.title = `${anyDirty() ? '• ' : ''}Kyra room editor`
  element('file').textContent = `${filePath()}${isDirty(mode) ? ' (unsaved)' : ''}` +
    (isDirty(other) ? `, ${other} layer also unsaved` : '')
}

export const setTool = (next: Tool) => {
  state.tool = next
  element('brushTool').setAttribute('aria-pressed', String(next === 'brush'))
  element('fillTool').setAttribute('aria-pressed', String(next === 'fill'))
  element('baselineTool').setAttribute('aria-pressed', String(next === 'baseline'))
  drawCursor()
}

export const setSize = (next: number) => {
  state.size = Math.min(Math.max(Math.round(next) || 1, 1), 40)
  sizeSlider.value = sizeNumber.value = String(state.size)
  state.brush = brushCells(state.size, shapeSelect.value as BrushShape)
  drawCursor()
}

export const setPainting = (next: boolean) => {
  state.painting = next
  element('block').setAttribute('aria-pressed', String(next))
  element('walk').setAttribute('aria-pressed', String(!next))
}

export const setBaseline = (next: number) => {
  state.baseline = Math.min(Math.max(Math.round(next) || 1, 1), 199)
  baselineInput.value = String(state.baseline)
  setPainting(true)
  if (!state.room) return

  drawOverlay()
  drawCursor()
  listRegions()
}

export const setMode = (next: Mode) => {
  state.mode = next
  const isPath = next === 'path'
  element('pathMode').setAttribute('aria-pressed', String(isPath))
  element('priorityMode').setAttribute('aria-pressed', String(!isPath))
  document.querySelectorAll<HTMLElement>('.priority').forEach(e => { e.hidden = isPath })

  const label = (id: string, text: string, title: string) => {
    element(id).textContent = text
    element(id).title = title
  }
  label('block', isPath ? 'Block' : 'Paint', `Paint ${isPath ? 'blocked' : 'with the baseline'} (B)`)
  label('walk', isPath ? 'Walkable' : 'Erase',
    `${isPath ? 'Paint walkable' : 'Erase'} (E). Right-drag paints the opposite of the selected one`)
  label('clear', isPath ? 'All walkable' : 'Clear map',
    isPath ? 'Make the whole room walkable' : 'Remove every region')
  element('fill').hidden = !isPath

  if (isPath && state.tool === 'baseline') setTool('brush')
  setPainting(true)
  if (state.room) layersChanged()
}

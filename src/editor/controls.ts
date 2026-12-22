/**
 * The side panel's settings, and the parts of the page that reflect them
 */
import { baselines } from '../prioritymap'
import { listBlocks } from './blockPanel'
import { blockWarnings } from './blocks'
import { listDoors } from './doorPanel'
import { doorWarnings, MARGIN } from './doors'
import { dirtyEvents } from './events'
import { element } from './dom'
import { brushCells, BrushShape } from './paint'
import { drawCursor, drawOverlay, regionColor } from './render'
import { filePath, isDirty, kind, Kind, layerName, LayerName, layersDirty, Mode, state, Tool } from './state'
import { dirtyKeys } from './store'
import { fitZoom, setMargin } from './view'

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

/** Which file is being edited, and what has yet to be saved */
const describeFiles = () => {
  const layer = layerName()
  const editing = kind()
  const layers: LayerName[] = ['path', 'priority']
  const kinds: Kind[] = ['doors', 'blocks']

  let text: string
  if (editing) {
    const keys = dirtyKeys(editing)
    text = `${editing === 'doors' ? 'Doors' : 'Blocks'} in rooms.json${keys.length ? ` (unsaved: ${keys.join(', ')})` : ''}`
  } else {
    text = `${filePath()}${isDirty(layer) ? ' (unsaved)' : ''}`
  }

  if (editing === 'blocks' && dirtyEvents().length) text += `, events.json (unsaved: ${dirtyEvents().join(', ')})`

  for (const name of layers) {
    if ((editing || name !== layer) && isDirty(name)) text += `, ${name} layer also unsaved`
  }
  for (const name of kinds) {
    if (name !== editing && dirtyKeys(name).length) text += `, ${name} also unsaved`
  }
  if (editing !== 'blocks' && dirtyEvents().length) text += ', events also unsaved'
  return text
}

/** Whether leaving or reloading would lose door, block or event edits */
export const regionsDirty = () =>
  dirtyKeys('doors').length > 0 || dirtyKeys('blocks').length > 0 || dirtyEvents().length > 0

/** Refresh everything that depends on what has been edited */
export const layersChanged = () => {
  drawOverlay()
  drawCursor()

  element('warnings').textContent = (state.mode === 'blocks' ? blockWarnings() : doorWarnings()).join(' ')

  listRegions()
  listDoors()
  listBlocks()

  document.title = `${layersDirty() || regionsDirty() ? '• ' : ''}Kyra room editor`
  element('file').textContent = describeFiles()
}

export const selectRegion = (name: string) => {
  state.selected = name
  state.drawing = null
  layersChanged()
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
  // the events panel takes room from the view
  const resized = (state.mode === 'blocks') !== (next === 'blocks')
  state.mode = next
  state.picking = null
  const isPath = next === 'path'
  element('pathMode').setAttribute('aria-pressed', String(isPath))
  const isDoors = next === 'doors'
  element('doorsMode').setAttribute('aria-pressed', String(isDoors))
  element('blocksMode').setAttribute('aria-pressed', String(next === 'blocks'))
  element('priorityMode').setAttribute('aria-pressed', String(next === 'priority'))
  const show = (selector: string, visible: boolean) =>
    document.querySelectorAll<HTMLElement>(selector).forEach(e => { e.hidden = !visible })
  show('.priority', next === 'priority')
  show('.painting', !kind())
  show('.doors', isDoors)
  show('.blocks', next === 'blocks')
  element('saveAs').hidden = Boolean(kind())
  state.selected = null
  state.drawing = null
  // doors have points outside the room
  setMargin(isDoors ? MARGIN : 0)
  if (resized) fitZoom()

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

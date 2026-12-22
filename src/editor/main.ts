/**
 * Path grid and priority map editor, served by the dev server at /editor.html
 */
import {
  baselineInput, layersChanged, setBaseline, setMode, setPainting, setSize, setTool, shapeSelect, sizeNumber, sizeSlider
} from './controls'
import { deleteSelectedDoor } from './doorPanel'
import { endDoorDrag, isDraggingDoor, moveDoorDrag, startDoorDrag } from './doorTool'
import { dirtyDoorKeys, redoDoors, undoDoors } from './doors'
import { element, report } from './dom'
import { save, saveAs } from './files'
import { edit, endStroke, isPainting, moveStroke, redo as redoPaint, startStroke, undo as undoPaint } from './painting'
import { drawCursor, drawOverlay } from './render'
import './newRoom'
import { listRooms, openRoom, roomSelect, switchRoom } from './roomList'
import { HEIGHT, isBlocked, layersDirty, state, WIDTH } from './state'
import { cellAt, cursor, fitZoom, main, view, zoomStep } from './view'

const opacitySlider = element<HTMLInputElement>('opacity')
const guidesBox = element<HTMLInputElement>('guides')

let pan: { x: number, y: number } = null
let spaceHeld = false

// doors have a history of their own
const undo = () => {
  if (state.mode !== 'doors') undoPaint()
  else if (undoDoors()) layersChanged()
}
const redo = () => {
  if (state.mode !== 'doors') redoPaint()
  else if (redoDoors()) layersChanged()
}

cursor.addEventListener('pointerdown', event => {
  cursor.setPointerCapture(event.pointerId)
  // commits a number still being typed, before it is painted with
  ;(document.activeElement as HTMLElement)?.blur()

  if (event.button === 1 || (event.button === 0 && spaceHeld)) {
    event.preventDefault()
    pan = { x: event.clientX, y: event.clientY }
    return
  }
  if (event.button !== 0 && event.button !== 2) return

  if (state.mode !== 'doors') startStroke(cellAt(event), event)
  else if (event.button === 0) startDoorDrag(cellAt(event))
})

cursor.addEventListener('pointermove', event => {
  if (pan) {
    main.scrollLeft -= event.clientX - pan.x
    main.scrollTop -= event.clientY - pan.y
    pan = { x: event.clientX, y: event.clientY }
    return
  }

  const hover = state.hover = cellAt(event)
  if (state.mode === 'doors') moveDoorDrag(hover)
  else moveStroke(hover)
  drawCursor()

  const inside = state.mode === 'doors' || hover.x >= 0 && hover.y >= 0 && hover.x < WIDTH && hover.y < HEIGHT
  const under = inside ? state.documents.priority.cells[hover.y * WIDTH + hover.x] : 0
  const described = state.mode !== 'priority'
    ? isBlocked(hover) ? 'blocked' : 'walkable'
    : under ? `baseline ${under}` : 'no region'
  element('position').textContent = inside ? `x ${hover.x}, y ${hover.y}: ${described}` : ''
})

const release = () => {
  pan = null
  endStroke()
  endDoorDrag()
}

cursor.addEventListener('pointerup', release)
cursor.addEventListener('pointercancel', release)
cursor.addEventListener('pointerleave', () => { state.hover = null; drawCursor() })
cursor.addEventListener('contextmenu', event => event.preventDefault())

main.addEventListener('wheel', event => {
  if (!event.ctrlKey && !event.metaKey) return

  event.preventDefault()
  zoomStep(-Math.sign(event.deltaY), { x: event.clientX, y: event.clientY })
}, { passive: false })

document.addEventListener('keydown', event => {
  const key = event.key.toLowerCase()
  // the shortcuts are not for typing in a dialog
  if (document.querySelector('dialog[open]')) return
  // switching layers or undoing part way through a stroke would mix them up
  if (isPainting() || isDraggingDoor()) return

  if (event.metaKey || event.ctrlKey) {
    if (key === 'z') event.shiftKey ? redo() : undo()
    else if (key === 'y') redo()
    else if (key === 's') report(save())
    else return
  } else {
    if (event.target instanceof HTMLInputElement && event.target.type === 'number') return
    // the painting keys do nothing to doors
    if (state.mode === 'doors' && ['b', 'e', 'p', 'f', '[', ']'].includes(key)) return

    if (key === 'b') setPainting(true)
    else if (key === 'e') setPainting(false)
    else if (key === '1') setMode('path')
    else if (key === '2') setMode('priority')
    else if (key === '3') setMode('doors')
    else if ((key === 'delete' || key === 'backspace') && state.mode === 'doors') deleteSelectedDoor()
    else if (key === 'l' && state.mode === 'priority') setTool('baseline')
    else if (key === '[') setSize(state.size - 1)
    else if (key === ']') setSize(state.size + 1)
    else if (key === 'p') setTool('brush')
    else if (key === 'f') setTool('fill')
    else if (key === '-') zoomStep(-1)
    else if (key === '=' || key === '+') zoomStep(1)
    else if (key === '0') fitZoom()
    else if (key === ' ') spaceHeld = true
    else return
  }

  event.preventDefault()
})

document.addEventListener('keyup', event => { if (event.key === ' ') spaceHeld = false })

window.addEventListener('beforeunload', event => {
  if (state.room && (layersDirty() || dirtyDoorKeys().length)) event.preventDefault()
})

sizeSlider.addEventListener('input', () => setSize(Number(sizeSlider.value)))
sizeNumber.addEventListener('change', () => setSize(Number(sizeNumber.value)))
shapeSelect.addEventListener('change', () => setSize(state.size))
opacitySlider.addEventListener('input', drawOverlay)
guidesBox.addEventListener('change', drawCursor)
element('block').addEventListener('click', () => setPainting(true))
element('walk').addEventListener('click', () => setPainting(false))
element('pathMode').addEventListener('click', () => setMode('path'))
element('priorityMode').addEventListener('click', () => setMode('priority'))
element('doorsMode').addEventListener('click', () => setMode('doors'))
element('baselineTool').addEventListener('click', () => setTool('baseline'))
baselineInput.addEventListener('change', () => setBaseline(Number(baselineInput.value)))
element('undo').addEventListener('click', undo)
element('redo').addEventListener('click', redo)
element('zoomIn').addEventListener('click', () => zoomStep(1))
element('zoomOut').addEventListener('click', () => zoomStep(-1))
element('fit').addEventListener('click', fitZoom)
element('brushTool').addEventListener('click', () => setTool('brush'))
element('fillTool').addEventListener('click', () => setTool('fill'))
element('clear').addEventListener('click', () => edit(cells => cells.fill(0)))
element('fill').addEventListener('click', () => edit(cells => cells.fill(1)))
element('save').addEventListener('click', () => report(save()))
element('saveAs').addEventListener('click', () => report(saveAs()))

roomSelect.addEventListener('change', () => {
  const index = roomSelect.selectedIndex
  roomSelect.blur()
  switchRoom(index)
})


// Start up

const start = async () => {
  await listRooms()

  view.onZoom = drawCursor
  setMode(state.mode)
  setSize(state.size)
  setTool(state.tool)
  fitZoom()
  await openRoom(Number(location.hash.slice(1)) || 0)
}

report(start())

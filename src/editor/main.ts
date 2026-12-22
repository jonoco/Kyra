/**
 * Path grid and priority map editor, served by the dev server at /editor.html
 */
import {
  baselineInput, layersChanged, regionsDirty, setBaseline, setMode, setPainting, setSize, setTool, shapeSelect, sizeNumber, sizeSlider
} from './controls'
import { deleteSelectedBlock } from './blockPanel'
import { deleteSelectedDoor } from './doorPanel'
import './questPanel'
import { element, message, report } from './dom'
import { save, saveAs } from './files'
import { edit, endStroke, isPainting, moveStroke, redo as redoPaint, startStroke, undo as undoPaint } from './painting'
import { endRegionDrag, isDraggingRegion, moveRegionDrag, startRegionDrag } from './regionTool'
import { drawCursor, drawOverlay } from './render'
import './newRoom'
import { listRooms, openRoom, roomSelect, switchRoom } from './roomList'
import { HEIGHT, historyKind, isBlocked, isLayerMode, kind, layersDirty, Mode, state, WIDTH } from './state'
import { redoList, undoList } from './store'
import { cellAt, cursor, fitZoom, main, view, zoomStep } from './view'
import { deleteFrame } from './framePanel'
import { endNudge as endFrameNudge, nudgeFrame } from './frames'
import { isDraggingFrame } from './sheetView'
import { endDrag, endNudge, isDraggingPlaced, moveDrag, nudge, removeSelected, startDrag } from './sprites'
import './resizer'

const opacitySlider = element<HTMLInputElement>('opacity')
const guidesBox = element<HTMLInputElement>('guides')

let pan: { x: number, y: number } = null
let spaceHeld = false

// doors and blocks have histories of their own, and quests share the blocks'
const undo = () => {
  endNudge()
  endFrameNudge()
  if (!historyKind()) undoPaint()
  else if (undoList(historyKind())) layersChanged()
}
const redo = () => {
  endNudge()
  endFrameNudge()
  if (!historyKind()) redoPaint()
  else if (redoList(historyKind())) layersChanged()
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

  if (state.picking && event.button === 0) {
    const pick = state.picking
    state.picking = null
    message('')
    const { x, y } = cellAt(event)
    pick({ x: Math.min(Math.max(x, 0), WIDTH - 1), y: Math.min(Math.max(y, 0), HEIGHT - 1) })
  }
  else if (isLayerMode()) startStroke(cellAt(event), event)
  else if (kind() && event.button === 0) startRegionDrag(cellAt(event))
  else if (state.mode === 'sprites' && event.button === 0) {
    startDrag(cellAt(event))
    layersChanged()
  }
})

cursor.addEventListener('pointermove', event => {
  if (pan) {
    main.scrollLeft -= event.clientX - pan.x
    main.scrollTop -= event.clientY - pan.y
    pan = { x: event.clientX, y: event.clientY }
    return
  }

  const hover = state.hover = cellAt(event)
  if (kind()) moveRegionDrag(hover)
  else if (state.mode === 'sprites' && moveDrag(hover)) layersChanged()
  else if (isLayerMode()) moveStroke(hover)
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
  if (isDraggingPlaced()) {
    endDrag()
    layersChanged()
  }
  endStroke()
  endRegionDrag()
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
  if (isPainting() || isDraggingRegion() || isDraggingPlaced() || isDraggingFrame()) return
  // text fields keep their own undo and letters, but can still be saved
  const typing = event.target instanceof HTMLTextAreaElement ||
    (event.target instanceof HTMLInputElement && ['number', 'text'].includes(event.target.type))
  if (typing && !((event.metaKey || event.ctrlKey) && key === 's')) return

  if (event.metaKey || event.ctrlKey) {
    if (key === 'z') event.shiftKey ? redo() : undo()
    else if (key === 'y') redo()
    else if (key === 's') {
      // commits whatever is still being typed
      ;(document.activeElement as HTMLElement)?.blur()
      report(save())
    }
    else return
  } else {
    // the painting keys do nothing to doors
    if (!isLayerMode() && ['b', 'e', 'p', 'f', '[', ']'].includes(key)) return

    if (key === 'b') setPainting(true)
    else if (key === 'e') setPainting(false)
    else if (key === '1') setMode('path')
    else if (key === '2') setMode('priority')
    else if (key === '3') setMode('doors')
    else if (key === '4') setMode('blocks')
    else if (key === '5') setMode('quests')
    else if (key === '6') setMode('events')
    else if (key === '7') setMode('sprites')
    else if (key === '8') setMode('animations')
    else if (key === '9') setMode('frames')
    else if (key.startsWith('arrow') && state.mode === 'frames' && !(event.target instanceof HTMLSelectElement)) {
      const step = event.shiftKey ? 10 : 1
      const by = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[key]
      if (!by || !nudgeFrame(by[0], by[1], event.altKey)) return
      layersChanged()
    }
    else if ((key === 'delete' || key === 'backspace') && state.mode === 'frames') deleteFrame()
    else if (key.startsWith('arrow') && state.mode === 'sprites' && !(event.target instanceof HTMLSelectElement)) {
      const step = event.shiftKey ? 10 : 1
      const by = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[key]
      if (!by || !nudge(by[0], by[1])) return
      layersChanged()
    }
    else if ((key === 'delete' || key === 'backspace') && state.mode === 'sprites') { endNudge(); removeSelected(); layersChanged() }
    else if ((key === 'delete' || key === 'backspace') && state.mode === 'doors') deleteSelectedDoor()
    else if ((key === 'delete' || key === 'backspace') && state.mode === 'blocks') deleteSelectedBlock()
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
  if (state.room && (layersDirty() || regionsDirty())) event.preventDefault()
})

sizeSlider.addEventListener('input', () => setSize(Number(sizeSlider.value)))
sizeNumber.addEventListener('change', () => setSize(Number(sizeNumber.value)))
shapeSelect.addEventListener('change', () => setSize(state.size))
opacitySlider.addEventListener('input', drawOverlay)
guidesBox.addEventListener('change', drawCursor)
element('block').addEventListener('click', () => setPainting(true))
element('walk').addEventListener('click', () => setPainting(false))
element<HTMLSelectElement>('mode').addEventListener('change', event => {
  setMode((event.target as HTMLSelectElement).value as Mode)
  // so that the number keys still switch modes
  ;(event.target as HTMLSelectElement).blur()
})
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

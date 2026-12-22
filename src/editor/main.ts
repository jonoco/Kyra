/**
 * Path grid and priority map editor, served by the dev server at /editor.html
 */
import { createGrid, decodeGrid, encodeGrid } from '../pathgrid'
import { baselines, createPriorityMap, decodePriorityMap, encodePriorityMap } from '../prioritymap'
import { brushCells, BrushShape, Cell, floodFill, History, Layer, paintLine } from './paint'

const WIDTH = 320
const HEIGHT = 200

type Mode = 'path' | 'priority'

/** One editable file of the room */
interface Document extends Layer {
  history: History
  /** the file's contents, to tell whether there are unsaved changes */
  saved: string
}

interface Room {
  label: string
  art: string
  grid: string
  /** where the priority map is, or would be if there is none yet */
  priority: string
  /** whether rooms.json refers to the priority map */
  hasPriority: boolean
  /** the rooms.json entry the priority map belongs to */
  priorityOwner: { name: string, alternate: boolean }
  doors: DoorData[]
  blocks: BlockData[]
}

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const roomSelect = element<HTMLSelectElement>('room')
const sizeSlider = element<HTMLInputElement>('size')
const sizeNumber = element<HTMLInputElement>('sizeNumber')
const shapeSelect = element<HTMLSelectElement>('shape')
const opacitySlider = element<HTMLInputElement>('opacity')
const guidesBox = element<HTMLInputElement>('guides')
const baselineInput = element<HTMLInputElement>('baseline')
const main = document.querySelector('main')
const stage = element('stage')
const art = element<HTMLCanvasElement>('art').getContext('2d')
const overlay = element<HTMLCanvasElement>('overlay')
const cursor = element<HTMLCanvasElement>('cursor')

let rooms: Room[] = []
let room: Room
let documents: Record<Mode, Document> = {
  path: { ...createGrid(WIDTH, HEIGHT), history: new History(), saved: '' },
  priority: { ...createPriorityMap(WIDTH, HEIGHT), history: new History(), saved: '' }
}
let mode: Mode = 'path'
let zoom = 4
/** painting blocked cells or a region, rather than walkable cells or nothing */
let painting = true
let baseline = 199
let tool: 'brush' | 'fill' | 'baseline' = 'brush'
let size = 4
let brush = brushCells(size, 'round')
let hover: Cell = null
let stroke: { last: Cell, value: number, before: Uint8Array, changed: boolean } = null
let pan: { x: number, y: number } = null
let spaceHeld = false


const encode = (which: Mode) => JSON.stringify(
  which === 'path' ? encodeGrid(documents.path) : encodePriorityMap(documents.priority))

const isDirty = (which: Mode) => encode(which) !== documents[which].saved
const anyDirty = () => isDirty('path') || isDirty('priority')

const filePath = (which = mode) => which === 'path' ? room.grid : room.priority

/** The value a paint stroke writes; `opposite` is for right-drag */
const paintValue = (opposite = false) =>
  painting === opposite ? 0 : mode === 'path' ? 1 : baseline

/** A colour that stays the same for a baseline, and differs between nearby ones */
const regionColor = (value: number): [number, number, number] => {
  const hue = (value * 137.5) % 360
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12
    return Math.round(255 * (.55 - .45 * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return [channel(0), channel(8), channel(4)]
}

const message = (text: string) => { element('message').textContent = text }


// Drawing

const drawOverlay = () => {
  const context = overlay.getContext('2d')
  const image = context.createImageData(WIDTH, HEIGHT)

  documents[mode].cells.forEach((cell, i) => {
    if (!cell) return

    // regions with other baselines are fainter than the one being painted
    const color = mode === 'path'
      ? [255, 40, 40, 255]
      : [...regionColor(cell), cell === baseline ? 255 : 150]
    image.data.set(color, i * 4)
  })

  context.putImageData(image, 0, 0)
  overlay.style.opacity = String(Number(opacitySlider.value) / 100)
}

/** Doors, click areas, the baseline and the brush outline, drawn at screen resolution */
const drawCursor = () => {
  const context = cursor.getContext('2d')
  context.clearRect(0, 0, cursor.width, cursor.height)

  if (room && guidesBox.checked) {
    context.font = '11px system-ui'
    context.lineWidth = 1

    const box = (x: number, y: number, width: number, height: number, label: string, color: string) => {
      context.strokeStyle = context.fillStyle = color
      context.strokeRect(x * zoom + .5, y * zoom + .5, width * zoom, height * zoom)
      context.fillText(label, x * zoom + 3, y * zoom + 12)
    }

    for (const b of room.blocks) box(b.x, b.y, b.width, b.height, b.name, '#8f8')
    for (const d of room.doors) {
      box(d.x, d.y, d.width, d.height, `door to ${d.name}`, '#8af')

      context.fillStyle = isBlocked(d.entry) ? '#f55' : '#8af'
      context.beginPath()
      context.arc((d.entry.x + .5) * zoom, (d.entry.y + .5) * zoom, Math.max(3, zoom / 2), 0, Math.PI * 2)
      context.fill()
    }
  }

  if (mode === 'priority') {
    // feet above this line are hidden by the region
    const line = (row: number, color: string) => {
      context.fillStyle = color
      context.fillRect(0, row * zoom - 1, WIDTH * zoom, 2)
    }
    line(baseline, `rgb(${regionColor(baseline)})`)
    if (tool === 'baseline' && hover) line(hover.y, 'rgba(255, 255, 255, .7)')
  }

  if (hover) {
    context.fillStyle = 'rgba(255, 255, 255, .35)'
    for (const offset of tool === 'brush' ? brush : [{ x: 0, y: 0 }]) {
      context.fillRect((hover.x + offset.x) * zoom, (hover.y + offset.y) * zoom, zoom, zoom)
    }
  }
}

const isBlocked = ({ x, y }: Point) =>
  x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && documents.path.cells[y * WIDTH + x] === 1

/** A button for each baseline on the map, to paint with it again */
const listRegions = () => {
  element('regions').replaceChildren(...baselines(documents.priority).map(value => {
    const button = document.createElement('button')
    button.textContent = String(value)
    button.style.borderLeftColor = `rgb(${regionColor(value)})`
    button.setAttribute('aria-pressed', String(value === baseline))
    button.addEventListener('click', () => setBaseline(value))
    return button
  }))
}

/** Refresh everything that depends on the contents of either layer */
const layersChanged = () => {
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

const setZoom = (next: number, anchor?: { x: number, y: number }) => {
  next = Math.min(Math.max(next, 1), 24)

  // keep the art under the anchor still while zooming
  const before = stage.getBoundingClientRect()
  const at = anchor && { x: (anchor.x - before.left) / zoom, y: (anchor.y - before.top) / zoom }

  zoom = next
  stage.style.width = `${WIDTH * zoom}px`
  stage.style.height = `${HEIGHT * zoom}px`
  cursor.width = WIDTH * zoom
  cursor.height = HEIGHT * zoom
  element('zoom').textContent = `${Number(zoom.toFixed(2))}×`

  if (at) {
    const after = stage.getBoundingClientRect()
    main.scrollLeft += after.left + at.x * zoom - anchor.x
    main.scrollTop += after.top + at.y * zoom - anchor.y
  }

  drawCursor()
}

/** Zoom in or out to the next whole number, where art pixels are all one size */
const zoomStep = (direction: number, anchor?: { x: number, y: number }) =>
  setZoom(direction > 0 ? Math.floor(zoom) + 1 : Math.ceil(zoom) - 1, anchor)

/** The largest zoom that shows the whole room */
const fitZoom = () => {
  const style = getComputedStyle(main)
  const width = main.offsetWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const height = main.offsetHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
  setZoom(Math.min(width / WIDTH, height / HEIGHT))
  main.scrollTo(0, 0)
}


// Brush and tool settings

const setTool = (next: typeof tool) => {
  tool = next
  element('brushTool').setAttribute('aria-pressed', String(tool === 'brush'))
  element('fillTool').setAttribute('aria-pressed', String(tool === 'fill'))
  element('baselineTool').setAttribute('aria-pressed', String(tool === 'baseline'))
  drawCursor()
}

const setSize = (next: number) => {
  size = Math.min(Math.max(Math.round(next) || 1, 1), 40)
  sizeSlider.value = sizeNumber.value = String(size)
  brush = brushCells(size, shapeSelect.value as BrushShape)
  drawCursor()
}

const setPainting = (next: boolean) => {
  painting = next
  element('block').setAttribute('aria-pressed', String(painting))
  element('walk').setAttribute('aria-pressed', String(!painting))
}

const setBaseline = (next: number) => {
  baseline = Math.min(Math.max(Math.round(next) || 1, 1), 199)
  baselineInput.value = String(baseline)
  setPainting(true)
  if (!room) return

  drawOverlay()
  drawCursor()
  listRegions()
}

const setMode = (next: Mode) => {
  mode = next
  const isPath = mode === 'path'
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
  element('fill').hidden = isPath === false

  if (isPath && tool === 'baseline') setTool('brush')
  setPainting(true)
  if (room) layersChanged()
}


// Editing

const edit = (change: (cells: Uint8Array) => void) => {
  const { cells, history } = documents[mode]
  const before = cells.slice()
  change(cells)
  history.push(before)
  layersChanged()
}

const undo = () => { if (documents[mode].history.undo(documents[mode].cells)) layersChanged() }
const redo = () => { if (documents[mode].history.redo(documents[mode].cells)) layersChanged() }


// Loading and saving

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error(`could not load ${src}`))
  image.src = src
})

/** The dev server answers for a missing file with a page of HTML, not a 404 */
const isMissing = (response: Response) =>
  response.status === 404 || (response.headers.get('content-type') || '').includes('text/html')

/** Read a layer file, or start an empty one if there is none */
const loadLayer = async (path: string, decode: (data: any) => Layer, empty: Layer) => {
  const response = await fetch(path, { cache: 'no-store' })
  if (isMissing(response)) return { layer: empty, isNew: true }

  const layer = decode(await response.json())
  if (layer.width !== WIDTH || layer.height !== HEIGHT)
    throw new Error(`${path} is ${layer.width}x${layer.height}, expected ${WIDTH}x${HEIGHT}`)

  return { layer, isNew: false }
}

const loadRoom = async (next: Room) => {
  const [image, frame, grid, priority] = await Promise.all([
    loadImage(next.art),
    loadImage('assets/img/gui.png'),
    loadLayer(next.grid, decodeGrid, createGrid(WIDTH, HEIGHT)),
    loadLayer(next.priority, decodePriorityMap, createPriorityMap(WIDTH, HEIGHT))
  ])

  room = next
  documents = {
    path: { ...grid.layer, history: new History(), saved: '' },
    priority: { ...priority.layer, history: new History(), saved: '' }
  }
  // a new grid has yet to be written, while an empty priority map need not be
  if (!grid.isNew) documents.path.saved = encode('path')
  documents.priority.saved = encode('priority')

  art.clearRect(0, 0, WIDTH, HEIGHT)
  art.drawImage(image, 0, 0)
  // shade what the game's frame will cover
  art.globalAlpha = .6
  art.drawImage(frame, 0, 0)
  art.globalAlpha = 1
  message(grid.isNew ? 'No grid file yet: this is a new, fully walkable grid.' : '')
  layersChanged()
}

/** The rooms.json line that makes the game use a file */
const useHint = (which: Mode, path: string) =>
  `To use it, set this room's "${which === 'path' ? 'grid' : 'priority'}" to "${path}" in rooms.json.`

const save = async (path = filePath()) => {
  // the mode may change while the request is in flight
  const which = mode
  const target = room
  const layer = documents[which]
  const body = encode(which)
  const query = new URLSearchParams({ file: path.replace('assets/json/', '') })
  // a room's first priority map is added to rooms.json, so the game uses it
  const register = which === 'priority' && !target.hasPriority
  if (register) {
    query.set('room', target.priorityOwner.name)
    if (target.priorityOwner.alternate) query.set('alternate', '1')
  }
  const response = await fetch(`__save-grid?${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body
  })
  if (!response.ok) throw new Error(`could not save: ${await response.text()}`)

  if (which === 'path') {
    target.grid = path
  } else {
    // an alternate that shares the map shares these details too
    const owner = JSON.stringify(target.priorityOwner)
    for (const other of rooms.filter(r => JSON.stringify(r.priorityOwner) === owner)) {
      other.priority = path
      if (register) other.hasPriority = true
    }
  }
  layer.saved = body
  layersChanged()
  message(register ? `Saved ${path} and added it to rooms.json.` : `Saved ${path}`)
}

const saveAs = async () => {
  const which = mode
  const previous = filePath()
  const registers = which === 'priority' && !room.hasPriority
  const name = prompt('File name, in public/assets/json/', previous.replace('assets/json/', ''))
  if (!name) return

  // the name decides how the file is read back, so keep the two kinds apart
  if (name.endsWith('-priority.json') !== (which === 'priority'))
    throw new Error(which === 'priority'
      ? 'priority map names end in -priority.json'
      : 'names ending in -priority.json are for priority maps')

  const path = `assets/json/${name}`
  if (path !== previous && !isMissing(await fetch(path, { method: 'HEAD', cache: 'no-store' })) &&
    !confirm(`${name} already exists. Replace it?`)) return

  await save(path)
  if (path !== previous && !registers) message(`Saved ${path}. ${useHint(which, path)}`)
}

const report = (task: Promise<unknown>) => task.catch(error => message(error.message))


// Input

const cellAt = (event: PointerEvent): Cell => {
  const bounds = cursor.getBoundingClientRect()
  return {
    x: Math.floor((event.clientX - bounds.left) / zoom),
    y: Math.floor((event.clientY - bounds.top) / zoom)
  }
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

  const cell = cellAt(event)
  const layer = documents[mode]

  if (tool === 'baseline') {
    setBaseline(cell.y)
    setTool('brush')
    return
  }
  // alt-click takes the baseline of the region under the cursor
  if (event.altKey && mode === 'priority') {
    const found = layer.cells[cell.y * WIDTH + cell.x]
    if (found) setBaseline(found)
    return
  }

  const paint = paintValue(event.button === 2)

  if (tool === 'fill') {
    const before = layer.cells.slice()
    if (floodFill(layer, cell, paint)) {
      layer.history.push(before)
      layersChanged()
    }
    return
  }

  stroke = { last: cell, value: paint, before: layer.cells.slice(), changed: false }
  stroke.changed = paintLine(layer, cell, cell, brush, paint)
  drawOverlay()
})

cursor.addEventListener('pointermove', event => {
  if (pan) {
    main.scrollLeft -= event.clientX - pan.x
    main.scrollTop -= event.clientY - pan.y
    pan = { x: event.clientX, y: event.clientY }
    return
  }

  hover = cellAt(event)
  if (stroke) {
    if (paintLine(documents[mode], stroke.last, hover, brush, stroke.value)) stroke.changed = true
    stroke.last = hover
    drawOverlay()
  }
  drawCursor()

  const inside = hover.x >= 0 && hover.y >= 0 && hover.x < WIDTH && hover.y < HEIGHT
  const under = inside ? documents.priority.cells[hover.y * WIDTH + hover.x] : 0
  const described = mode === 'path'
    ? isBlocked(hover) ? 'blocked' : 'walkable'
    : under ? `baseline ${under}` : 'no region'
  element('position').textContent = inside ? `x ${hover.x}, y ${hover.y}: ${described}` : ''
})

const endStroke = () => {
  pan = null
  if (!stroke) return

  // one stroke is one undo step
  if (stroke.changed) documents[mode].history.push(stroke.before)
  stroke = null
  layersChanged()
}

cursor.addEventListener('pointerup', endStroke)
cursor.addEventListener('pointercancel', endStroke)
cursor.addEventListener('pointerleave', () => { hover = null; drawCursor() })
cursor.addEventListener('contextmenu', event => event.preventDefault())

main.addEventListener('wheel', event => {
  if (!event.ctrlKey && !event.metaKey) return

  event.preventDefault()
  zoomStep(-Math.sign(event.deltaY), { x: event.clientX, y: event.clientY })
}, { passive: false })

document.addEventListener('keydown', event => {
  const key = event.key.toLowerCase()
  // switching layers or undoing part way through a stroke would mix them up
  if (stroke) return

  if (event.metaKey || event.ctrlKey) {
    if (key === 'z') event.shiftKey ? redo() : undo()
    else if (key === 'y') redo()
    else if (key === 's') report(save())
    else return
  } else {
    if (event.target instanceof HTMLInputElement && event.target.type === 'number') return

    if (key === 'b') setPainting(true)
    else if (key === 'e') setPainting(false)
    else if (key === '1') setMode('path')
    else if (key === '2') setMode('priority')
    else if (key === 'l' && mode === 'priority') setTool('baseline')
    else if (key === '[') setSize(size - 1)
    else if (key === ']') setSize(size + 1)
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
  if (room && anyDirty()) event.preventDefault()
})

sizeSlider.addEventListener('input', () => setSize(Number(sizeSlider.value)))
sizeNumber.addEventListener('change', () => setSize(Number(sizeNumber.value)))
shapeSelect.addEventListener('change', () => setSize(size))
opacitySlider.addEventListener('input', drawOverlay)
guidesBox.addEventListener('change', drawCursor)
element('block').addEventListener('click', () => setPainting(true))
element('walk').addEventListener('click', () => setPainting(false))
element('pathMode').addEventListener('click', () => setMode('path'))
element('priorityMode').addEventListener('click', () => setMode('priority'))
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
  const next = rooms[roomSelect.selectedIndex]

  if (anyDirty() && !confirm('Discard unsaved changes to this room?')) {
    roomSelect.selectedIndex = rooms.indexOf(room)
    return
  }

  location.hash = String(roomSelect.selectedIndex)
  roomSelect.blur()
  report(loadRoom(next))
})


// Start up

const start = async () => {
  const data = await (await fetch('assets/json/rooms.json', { cache: 'no-store' })).json()

  for (const r of data.rooms as RoomData[]) {
    const priority = r.priority || `assets/json/${r.name}-priority.json`
    rooms.push({
      label: `${r.name}: ${r.text}`, art: r.path, grid: r.grid, priority,
      hasPriority: Boolean(r.priority), priorityOwner: { name: r.name, alternate: false }, doors: r.doors, blocks: r.blocks
    })

    if (r.alt) {
      const alt = r.alt
      rooms.push({
        label: `${r.name} (alternate): ${alt.text || r.text}`,
        art: alt.path || r.path,
        grid: alt.grid || r.grid,
        // shared with the main room unless the alternate names its own, or none
        priority: alt.priority === undefined
          ? priority
          : alt.priority || `assets/json/${r.name}-alt-priority.json`,
        hasPriority: Boolean(alt.priority === undefined ? r.priority : alt.priority),
        priorityOwner: { name: r.name, alternate: alt.priority !== undefined },
        doors: alt.doors || r.doors,
        blocks: alt.blocks || r.blocks
      })
    }
  }

  roomSelect.append(...rooms.map(r => new Option(r.label)))
  roomSelect.selectedIndex = Number(location.hash.slice(1)) || 0

  setMode(mode)
  setSize(size)
  setTool(tool)
  fitZoom()
  await loadRoom(rooms[roomSelect.selectedIndex])
}

report(start())

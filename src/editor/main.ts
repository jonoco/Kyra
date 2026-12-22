/**
 * Path grid editor, served by the dev server at /editor.html
 */
import { createGrid, decodeGrid, encodeGrid, PathGrid } from '../pathgrid'
import { brushCells, BrushShape, Cell, floodFill, History, paintLine } from './paint'

const WIDTH = 320
const HEIGHT = 200

interface Room {
  label: string
  art: string
  grid: string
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
const main = document.querySelector('main')
const stage = element('stage')
const art = element<HTMLCanvasElement>('art').getContext('2d')
const overlay = element<HTMLCanvasElement>('overlay')
const cursor = element<HTMLCanvasElement>('cursor')

let rooms: Room[] = []
let room: Room
let grid: PathGrid = createGrid(WIDTH, HEIGHT)
let history = new History()
/** the grid as it is on disk, to tell whether there are unsaved changes */
let saved = ''
let zoom = 4
let value: 0 | 1 = 1
let tool: 'brush' | 'fill' = 'brush'
let size = 4
let brush = brushCells(size, 'round')
let hover: Cell = null
let stroke: { last: Cell, value: 0 | 1, before: Uint8Array, changed: boolean } = null
let pan: { x: number, y: number } = null
let spaceHeld = false


const isDirty = () => JSON.stringify(encodeGrid(grid)) !== saved

const message = (text: string) => { element('message').textContent = text }


// Drawing

const drawOverlay = () => {
  const context = overlay.getContext('2d')
  const image = context.createImageData(WIDTH, HEIGHT)

  grid.cells.forEach((blocked, i) => {
    if (blocked) image.data.set([255, 40, 40, 255], i * 4)
  })

  context.putImageData(image, 0, 0)
  overlay.style.opacity = String(Number(opacitySlider.value) / 100)
}

/** Doors, click areas and the brush outline, drawn at screen resolution */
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

  if (hover) {
    context.fillStyle = 'rgba(255, 255, 255, .35)'
    for (const offset of tool === 'fill' ? [{ x: 0, y: 0 }] : brush) {
      context.fillRect((hover.x + offset.x) * zoom, (hover.y + offset.y) * zoom, zoom, zoom)
    }
  }
}

const isBlocked = ({ x, y }: Point) =>
  x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && grid.cells[y * WIDTH + x] === 1

/** Refresh everything that depends on the grid's contents */
const gridChanged = () => {
  drawOverlay()
  drawCursor()

  element('warnings').textContent = room.doors
    .filter(d => isBlocked(d.entry))
    .map(d => `Door to ${d.name}: its entry point (${d.entry.x}, ${d.entry.y}) is blocked.`)
    .join(' ')

  const dirty = isDirty()
  document.title = `${dirty ? '• ' : ''}Kyra path editor`
  element('file').textContent = `${room.grid}${dirty ? ' (unsaved)' : ''}`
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
  drawCursor()
}

const setSize = (next: number) => {
  size = Math.min(Math.max(Math.round(next) || 1, 1), 40)
  sizeSlider.value = sizeNumber.value = String(size)
  brush = brushCells(size, shapeSelect.value as BrushShape)
  drawCursor()
}

const setValue = (next: 0 | 1) => {
  value = next
  element('block').setAttribute('aria-pressed', String(value === 1))
  element('walk').setAttribute('aria-pressed', String(value === 0))
}


// Editing

const edit = (change: () => void) => {
  const before = grid.cells.slice()
  change()
  history.push(before)
  gridChanged()
}

const undo = () => { if (history.undo(grid.cells)) gridChanged() }
const redo = () => { if (history.redo(grid.cells)) gridChanged() }


// Loading and saving

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error(`could not load ${src}`))
  image.src = src
})

const loadRoom = async (next: Room) => {
  const [image, frame, response] = await Promise.all([
    loadImage(next.art),
    loadImage('assets/img/gui.png'),
    fetch(next.grid, { cache: 'no-store' })
  ])

  let loaded = createGrid(WIDTH, HEIGHT)
  const isNew = response.status === 404
  if (!isNew) {
    loaded = decodeGrid(await response.json())
    if (loaded.width !== WIDTH || loaded.height !== HEIGHT)
      throw new Error(`${next.grid} is ${loaded.width}x${loaded.height}, expected ${WIDTH}x${HEIGHT}`)
  }

  room = next
  grid = loaded
  history = new History()
  saved = isNew ? '' : JSON.stringify(encodeGrid(grid))
  art.clearRect(0, 0, WIDTH, HEIGHT)
  art.drawImage(image, 0, 0)
  // shade what the game's frame will cover
  art.globalAlpha = .6
  art.drawImage(frame, 0, 0)
  art.globalAlpha = 1
  message(isNew ? 'No grid file yet: this is a new, fully walkable grid.' : '')
  gridChanged()
}

const save = async (path = room.grid) => {
  const body = JSON.stringify(encodeGrid(grid))
  const response = await fetch(`__save-grid?file=${encodeURIComponent(path.replace('assets/json/', ''))}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body
  })
  if (!response.ok) throw new Error(`could not save: ${await response.text()}`)

  room.grid = path
  saved = body
  gridChanged()
  message(`Saved ${path}`)
}

const saveAs = async () => {
  const name = prompt('File name, in public/assets/json/', room.grid.replace('assets/json/', ''))
  if (!name) return

  const path = `assets/json/${name}`
  if (path !== room.grid && (await fetch(path, { method: 'HEAD', cache: 'no-store' })).ok &&
    !confirm(`${name} already exists. Replace it?`)) return

  const previous = room.grid
  await save(path)
  if (path !== previous) message(`Saved ${path}. To use it, set this room's "grid" in rooms.json.`)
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

  if (event.button === 1 || (event.button === 0 && spaceHeld)) {
    event.preventDefault()
    pan = { x: event.clientX, y: event.clientY }
    return
  }
  if (event.button !== 0 && event.button !== 2) return

  const cell = cellAt(event)
  const paint = event.button === 2 ? (value ? 0 : 1) : value

  if (tool === 'fill') {
    const before = grid.cells.slice()
    if (floodFill(grid, cell, paint)) {
      history.push(before)
      gridChanged()
    }
    return
  }

  stroke = { last: cell, value: paint, before: grid.cells.slice(), changed: false }
  stroke.changed = paintLine(grid, cell, cell, brush, paint)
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
    if (paintLine(grid, stroke.last, hover, brush, stroke.value)) stroke.changed = true
    stroke.last = hover
    drawOverlay()
  }
  drawCursor()

  const inside = hover.x >= 0 && hover.y >= 0 && hover.x < WIDTH && hover.y < HEIGHT
  element('position').textContent = inside
    ? `x ${hover.x}, y ${hover.y}: ${isBlocked(hover) ? 'blocked' : 'walkable'}`
    : ''
})

const endStroke = () => {
  pan = null
  if (!stroke) return

  // one stroke is one undo step
  if (stroke.changed) history.push(stroke.before)
  stroke = null
  gridChanged()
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

  if (event.metaKey || event.ctrlKey) {
    if (key === 'z') event.shiftKey ? redo() : undo()
    else if (key === 'y') redo()
    else if (key === 's') report(save())
    else return
  } else {
    if (event.target instanceof HTMLInputElement && event.target.type === 'number') return

    if (key === 'b') setValue(1)
    else if (key === 'e') setValue(0)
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
  if (room && isDirty()) event.preventDefault()
})

sizeSlider.addEventListener('input', () => setSize(Number(sizeSlider.value)))
sizeNumber.addEventListener('change', () => setSize(Number(sizeNumber.value)))
shapeSelect.addEventListener('change', () => setSize(size))
opacitySlider.addEventListener('input', drawOverlay)
guidesBox.addEventListener('change', drawCursor)
element('block').addEventListener('click', () => setValue(1))
element('walk').addEventListener('click', () => setValue(0))
element('undo').addEventListener('click', undo)
element('redo').addEventListener('click', redo)
element('zoomIn').addEventListener('click', () => zoomStep(1))
element('zoomOut').addEventListener('click', () => zoomStep(-1))
element('fit').addEventListener('click', fitZoom)
element('brushTool').addEventListener('click', () => setTool('brush'))
element('fillTool').addEventListener('click', () => setTool('fill'))
element('clear').addEventListener('click', () => edit(() => grid.cells.fill(0)))
element('fill').addEventListener('click', () => edit(() => grid.cells.fill(1)))
element('save').addEventListener('click', () => report(save()))
element('saveAs').addEventListener('click', () => report(saveAs()))

roomSelect.addEventListener('change', () => {
  const next = rooms[roomSelect.selectedIndex]

  if (isDirty() && !confirm('Discard unsaved changes to this grid?')) {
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
    rooms.push({ label: `${r.name}: ${r.text}`, art: r.path, grid: r.grid, doors: r.doors, blocks: r.blocks })

    if (r.alt) {
      const alt = r.alt
      rooms.push({
        label: `${r.name} (alternate): ${alt.text || r.text}`,
        art: alt.path || r.path,
        grid: alt.grid || r.grid,
        doors: alt.doors || r.doors,
        blocks: alt.blocks || r.blocks
      })
    }
  }

  roomSelect.append(...rooms.map(r => new Option(r.label)))
  roomSelect.selectedIndex = Number(location.hash.slice(1)) || 0

  setValue(1)
  setSize(size)
  setTool(tool)
  fitZoom()
  await loadRoom(rooms[roomSelect.selectedIndex])
}

report(start())

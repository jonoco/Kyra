/**
 * The sheet of the selected sprite, with its frames outlined. Clicking a frame
 * adds it to the animation being edited.
 */
import { addFrame, selectedAnimation, selectedDef } from './animations'
import { addFrameAt, beginEdit, clampRect, placeFrame, selectedFrame } from './frames'
import type { Rect } from '../atlas'
import { layersChanged } from './controls'
import { element, message } from './dom'
import { artOf } from './spriteArt'
import type { Frame } from './spriteArt'
import { state } from './state'

const canvas = element<HTMLCanvasElement>('sheetCanvas')
let hover: string = null

/** What the pointer is doing on the sheet in frames mode */
type Drag =
  | { kind: 'move', done: () => void, from: { x: number, y: number }, start: Rect }
  | { kind: 'resize', done: () => void, anchor: { x: number, y: number } }
  | { kind: 'draw', from: { x: number, y: number }, to: { x: number, y: number } }
let drag: Drag = null
export const isDraggingFrame = () => drag !== null

/** Pointer position in sheet pixels, not yet rounded */
const rawPoint = (event: PointerEvent) => {
  const bounds = canvas.getBoundingClientRect()
  return { x: (event.clientX - bounds.left) / state.sheetZoom, y: (event.clientY - bounds.top) / state.sheetZoom }
}

const corners = ({ x, y, w, h }: Rect) => [
  { at: { x, y }, anchor: { x: x + w, y: y + h } },
  { at: { x: x + w, y }, anchor: { x, y: y + h } },
  { at: { x, y: y + h }, anchor: { x: x + w, y } },
  { at: { x: x + w, y: y + h }, anchor: { x, y } }
]

const rectBetween = (a: { x: number, y: number }, b: { x: number, y: number }): Rect =>
  ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })

/** Where the pointer is on the sheet, in its pixels */
const pointOf = (event: PointerEvent) => {
  const bounds = canvas.getBoundingClientRect()
  return { x: Math.floor((event.clientX - bounds.left) / state.sheetZoom), y: Math.floor((event.clientY - bounds.top) / state.sheetZoom) }
}

/** The frame under a point: the smallest, as a frame may lie inside another */
const frameAtPoint = (point: { x: number, y: number }) => {
  const art = selectedDef() && artOf(selectedDef())
  if (!art) return null

  const inside = Object.entries(art.frames).filter(([, f]) =>
    point.x >= f.x && point.y >= f.y && point.x < f.x + f.w && point.y < f.y + f.h)
  inside.sort(([, a], [, b]) => a.w * a.h - b.w * b.h)
  return inside[0]?.[0] ?? null
}

export const drawSheet = () => {
  if (state.mode !== 'animations' && state.mode !== 'frames') return

  const def = selectedDef()
  const art = def && artOf(def)
  const zoom = state.sheetZoom
  const context = canvas.getContext('2d')

  if (!art) {
    canvas.width = canvas.height = 1
    return
  }

  canvas.width = art.image.width * zoom
  canvas.height = art.image.height * zoom
  canvas.style.width = `${canvas.width}px`
  canvas.style.height = `${canvas.height}px`
  context.imageSmoothingEnabled = false
  context.drawImage(art.image, 0, 0, canvas.width, canvas.height)

  const used = new Map<string, number[]>()
  selectedAnimation()?.frames.forEach((name, i) => used.set(name, [...used.get(name) ?? [], i + 1]))

  context.font = '10px system-ui'
  const box = (f: Frame, color: string, width: number) => {
    context.strokeStyle = color
    context.lineWidth = width
    context.strokeRect(f.x * zoom + .5, f.y * zoom + .5, f.w * zoom - 1, f.h * zoom - 1)
  }

  for (const [name, f] of Object.entries(art.frames)) {
    const inAnimation = used.has(name)
    if (inAnimation) {
      context.fillStyle = 'rgba(255, 210, 63, .18)'
      context.fillRect(f.x * zoom, f.y * zoom, f.w * zoom, f.h * zoom)
    }
    box(f, name === hover ? '#fff' : inAnimation ? '#ffd23f' : 'rgba(120, 220, 255, .55)', name === hover ? 2 : 1)

    if (inAnimation && state.mode === 'animations') {
      context.fillStyle = '#ffd23f'
      context.fillText(used.get(name).join(','), f.x * zoom + 3, f.y * zoom + 11)
    }
  }

  if (state.mode !== 'frames') return

  // the selected frame, with its name and corners to drag
  const selected = selectedFrame()
  if (selected) {
    const r = selected.frame
    context.fillStyle = 'rgba(255, 210, 63, .22)'
    context.fillRect(r.x * zoom, r.y * zoom, r.w * zoom, r.h * zoom)
    context.strokeStyle = '#ffd23f'
    context.lineWidth = 2
    context.strokeRect(r.x * zoom + 1, r.y * zoom + 1, r.w * zoom - 2, r.h * zoom - 2)
    context.fillStyle = '#ffd23f'
    for (const { at } of corners(r)) context.fillRect(at.x * zoom - 3, at.y * zoom - 3, 6, 6)
    context.fillText(selected.filename, r.x * zoom + 3, Math.max(r.y * zoom - 4, 10))
  }

  // a frame being drawn
  if (drag?.kind === 'draw') {
    const r = drawn(drag)
    context.strokeStyle = '#fff'
    context.lineWidth = 1
    context.setLineDash([4, 3])
    context.strokeRect(r.x * zoom + .5, r.y * zoom + .5, r.w * zoom, r.h * zoom)
    context.setLineDash([])
  }
}

/** The rectangle dragged out, taking in the pixel it began on and the one it is on */
const drawn = ({ from, to }: { from: { x: number, y: number }, to: { x: number, y: number } }) =>
  clampRect({ x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(from.x - to.x) + 1, h: Math.abs(from.y - to.y) + 1 })

canvas.addEventListener('pointermove', event => {
  const point = pointOf(event)
  element('position').textContent = `x ${point.x}, y ${point.y}`
  if (drag) return

  const name = frameAtPoint(point)
  if (name !== hover) { hover = name; drawSheet() }
  if (name) element('position').textContent += `: frame ${name}`
})

canvas.addEventListener('pointerleave', () => { hover = null; drawSheet() })

const startFrameDrag = (event: PointerEvent) => {
  canvas.setPointerCapture(event.pointerId)
  const raw = rawPoint(event)
  const point = pointOf(event)

  // a corner of the selected frame
  const selected = selectedFrame()
  if (selected) {
    const reach = 7 / state.sheetZoom
    const grabbed = corners(selected.frame).find(c => Math.abs(c.at.x - raw.x) <= reach && Math.abs(c.at.y - raw.y) <= reach)
    if (grabbed) {
      drag = { kind: 'resize', done: beginEdit(), anchor: grabbed.anchor }
      return
    }
  }

  const name = frameAtPoint(point)
  if (name) {
    state.frame = name
    drag = { kind: 'move', done: beginEdit(), from: point, start: { ...selectedFrame().frame } }
  } else {
    state.frame = null
    drag = { kind: 'draw', from: point, to: point }
  }
  layersChanged()
}

canvas.addEventListener('pointermove', event => {
  if (!drag) return

  const point = pointOf(event)
  if (drag.kind === 'draw') drag.to = point
  else if (drag.kind === 'move') {
    placeFrame({ ...drag.start, x: drag.start.x + point.x - drag.from.x, y: drag.start.y + point.y - drag.from.y })
  } else {
    const raw = rawPoint(event)
    placeFrame(rectBetween(drag.anchor, { x: Math.round(raw.x), y: Math.round(raw.y) }))
  }
  layersChanged()
})

const endFrameDrag = () => {
  if (!drag) return

  const finished = drag
  drag = null
  if (finished.kind === 'draw') {
    const r = drawn(finished)
    // a click without a drag draws nothing
    if (r.w >= 2 && r.h >= 2) addFrameAt(r)
  } else {
    finished.done()
  }
  layersChanged()
}

canvas.addEventListener('pointerup', endFrameDrag)
canvas.addEventListener('pointercancel', endFrameDrag)

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0) return
  if (state.mode === 'frames') return startFrameDrag(event)

  const name = frameAtPoint(pointOf(event))
  if (!name) return

  if (!selectedAnimation()) return message('Select or add an animation, then click frames to add them to it.')
  addFrame(name)
  layersChanged()
  message(`Added ${name}.`)
})

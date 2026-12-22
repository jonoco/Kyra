/**
 * The sheet of the selected sprite, with its frames outlined. Clicking a frame
 * adds it to the animation being edited.
 */
import { addFrame, selectedAnimation, selectedDef } from './animations'
import { layersChanged } from './controls'
import { element, message } from './dom'
import { artOf } from './spriteArt'
import type { Frame } from './spriteArt'
import { state } from './state'

const canvas = element<HTMLCanvasElement>('sheetCanvas')
let hover: string = null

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
  if (state.mode !== 'animations') return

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

    if (inAnimation) {
      context.fillStyle = '#ffd23f'
      context.fillText(used.get(name).join(','), f.x * zoom + 3, f.y * zoom + 11)
    }
  }
}

canvas.addEventListener('pointermove', event => {
  const name = frameAtPoint(pointOf(event))
  if (name !== hover) { hover = name; drawSheet() }
  element('position').textContent = name ? `frame ${name}` : ''
})

canvas.addEventListener('pointerleave', () => { hover = null; drawSheet() })

canvas.addEventListener('pointerdown', event => {
  const name = frameAtPoint(pointOf(event))
  if (!name) return

  if (!selectedAnimation()) return message('Select or add an animation, then click frames to add them to it.')
  addFrame(name)
  layersChanged()
  message(`Added ${name}.`)
})

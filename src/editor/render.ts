import { element } from './dom'
import { HEIGHT, isBlocked, state, WIDTH } from './state'
import { cursor, overlay, view } from './view'

const opacitySlider = element<HTMLInputElement>('opacity')
const guidesBox = element<HTMLInputElement>('guides')

/** A colour that stays the same for a baseline, and differs between nearby ones */
export const regionColor = (value: number): [number, number, number] => {
  const hue = (value * 137.5) % 360
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12
    return Math.round(255 * (.55 - .45 * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return [channel(0), channel(8), channel(4)]
}

/** The layer being edited, over the room art */
export const drawOverlay = () => {
  const context = overlay.getContext('2d')
  const image = context.createImageData(WIDTH, HEIGHT)

  state.documents[state.mode].cells.forEach((cell, i) => {
    if (!cell) return

    // regions with other baselines are fainter than the one being painted
    const color = state.mode === 'path'
      ? [255, 40, 40, 255]
      : [...regionColor(cell), cell === state.baseline ? 255 : 150]
    image.data.set(color, i * 4)
  })

  context.putImageData(image, 0, 0)
  overlay.style.opacity = String(Number(opacitySlider.value) / 100)
}

/** Doors, click areas, the baseline and the brush outline, drawn at screen resolution */
export const drawCursor = () => {
  const { room, mode, tool, hover, baseline } = state
  const { zoom } = view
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
    for (const offset of tool === 'brush' ? state.brush : [{ x: 0, y: 0 }]) {
      context.fillRect((hover.x + offset.x) * zoom, (hover.y + offset.y) * zoom, zoom, zoom)
    }
  }
}

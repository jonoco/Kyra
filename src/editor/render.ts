import { roomBlocks } from './blocks'
import { roomDoors } from './doors'
import { element } from './dom'
import { HEIGHT, isBlocked, layerName, state, WIDTH } from './state'
import { between, Rect } from './store'
import { drawPlaced } from './spriteRender'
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

  const layer = layerName()

  state.documents[layer].cells.forEach((cell, i) => {
    if (!cell) return

    // regions with other baselines are fainter than the one being painted
    const color = layer === 'path'
      ? [255, 40, 40, 255]
      : [...regionColor(cell), cell === state.baseline ? 255 : 150]
    image.data.set(color, i * 4)
  })

  context.putImageData(image, 0, 0)
  overlay.style.opacity = String(Number(opacitySlider.value) / 100)
}

/** Squares on the corners of the selected rectangle */
const drawHandles = (context: CanvasRenderingContext2D, { x, y, width, height }: Rect, color: string) => {
  context.fillStyle = color
  for (const corner of [{ x, y }, { x: x + width, y }, { x, y: y + height }, { x: x + width, y: y + height }])
    context.fillRect(corner.x * view.zoom - 4, corner.y * view.zoom - 4, 8, 8)
}

/** The rectangle being dragged out */
const drawDragBox = (context: CanvasRenderingContext2D) => {
  if (!state.dragBox) return

  const { x, y, width, height } = between(state.dragBox.from, state.dragBox.to)
  context.strokeStyle = '#ffd23f'
  context.strokeRect(x * view.zoom + .5, y * view.zoom + .5, width * view.zoom, height * view.zoom)
}

const drawBlocks = (context: CanvasRenderingContext2D) => {
  const { zoom } = view
  context.font = '11px system-ui'

  // the selected block is drawn last, on top
  const blocks = [...roomBlocks()].sort((a, b) => Number(a.name === state.selected) - Number(b.name === state.selected))

  for (const block of blocks) {
    const selected = block.name === state.selected
    const color = selected ? '#ffd23f' : '#8f8'
    const { x, y, width, height, name } = block

    context.strokeStyle = color
    context.lineWidth = selected ? 2 : 1
    context.fillStyle = selected ? 'rgba(255, 210, 63, .18)' : 'rgba(136, 255, 136, .1)'
    context.fillRect(x * zoom, y * zoom, width * zoom, height * zoom)
    context.strokeRect(x * zoom + .5, y * zoom + .5, width * zoom, height * zoom)
    context.fillStyle = color
    context.fillText(name, x * zoom + 4, y * zoom + 13)
    if (selected) drawHandles(context, block, color)
  }

  drawDragBox(context)
}

/** The room's doors with everything that can be dragged */
const drawDoors = (context: CanvasRenderingContext2D) => {
  const { zoom } = view
  const centre = ({ x, y }: Point) => ({ x: (x + .5) * zoom, y: (y + .5) * zoom })
  context.font = '11px system-ui'
  // the edge of the screen, within the margin
  context.strokeStyle = '#666'
  context.strokeRect(.5, .5, WIDTH * zoom, HEIGHT * zoom)

  // the selected door is drawn last, on top
  const doors = [...roomDoors()].sort((a, b) =>
    Number(a.name === state.selected) - Number(b.name === state.selected))

  for (const door of doors) {
    const selected = door.name === state.selected
    const color = selected ? '#ffd23f' : '#8af'
    const { x, y, width, height } = door

    context.strokeStyle = color
    context.lineWidth = selected ? 2 : 1
    context.fillStyle = selected ? 'rgba(255, 210, 63, .18)' : 'rgba(136, 170, 255, .1)'
    context.fillRect(x * zoom, y * zoom, width * zoom, height * zoom)
    context.strokeRect(x * zoom + .5, y * zoom + .5, width * zoom, height * zoom)

    const entry = centre(door.entry)
    const off = centre(door.offPoint)
    context.setLineDash([4, 4])
    context.beginPath()
    context.moveTo(entry.x, entry.y)
    context.lineTo(off.x, off.y)
    context.stroke()
    context.setLineDash([])

    context.fillStyle = isBlocked(door.entry) ? '#f55' : color
    context.beginPath()
    context.arc(entry.x, entry.y, 5, 0, Math.PI * 2)
    context.fill()
    context.strokeRect(off.x - 5, off.y - 5, 10, 10)

    context.fillStyle = color
    context.fillText(`to ${door.name}`, x * zoom + 4, y * zoom + 13)
    if (selected) {
      context.fillText('entry', entry.x + 8, entry.y + 4)
      // on whichever side of the marker there is room for it
      const onLeft = off.x > (WIDTH + view.margin) * zoom - 70
      context.textAlign = onLeft ? 'right' : 'left'
      context.fillText('off screen', off.x + (onLeft ? -8 : 8), off.y + (onLeft ? -8 : 4))
      context.textAlign = 'left'
      drawHandles(context, door, color)
    }
  }

  drawDragBox(context)
}

/** Doors, click areas, the baseline and the brush outline, drawn at screen resolution */
export const drawCursor = () => {
  const { room, mode, tool, hover, baseline } = state
  const { zoom } = view
  const context = cursor.getContext('2d')
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, cursor.width, cursor.height)
  context.setTransform(1, 0, 0, 1, view.margin * zoom, view.margin * zoom)

  if (room && mode === 'doors') {
    drawDoors(context)
    return
  }
  if (room && mode === 'blocks') {
    drawBlocks(context)
    return
  }
  if (room && mode === 'sprites') {
    drawPlaced(context)
    return
  }

  if (room && guidesBox.checked) {
    context.font = '11px system-ui'
    context.lineWidth = 1

    const box = (x: number, y: number, width: number, height: number, label: string, color: string) => {
      context.strokeStyle = context.fillStyle = color
      context.strokeRect(x * zoom + .5, y * zoom + .5, width * zoom, height * zoom)
      context.fillText(label, x * zoom + 3, y * zoom + 12)
    }

    for (const b of roomBlocks()) box(b.x, b.y, b.width, b.height, b.name, '#8f8')
    for (const d of roomDoors()) {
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

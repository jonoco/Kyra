/**
 * Drawing the sprites and items of the room, over its art
 */
import { artOf, defOf, frameAt, hiddenInGame, ITEM_FRAME, ITEM_SIZE, itemFrame, itemSheet } from './spriteArt'
import type { Frame } from './spriteArt'
import { boundsOf, drawOrder, roomItems, selection, spriteKey } from './sprites'
import items from '../items'
import { state } from './state'
import { view } from './view'

const outline = (context: CanvasRenderingContext2D, b: { x: number, y: number, width: number, height: number }, color: string, dash: number[] = []) => {
  const { zoom } = view
  context.strokeStyle = color
  context.lineWidth = 1
  context.setLineDash(dash)
  context.strokeRect(b.x * zoom + .5, b.y * zoom + .5, b.width * zoom, b.height * zoom)
  context.setLineDash([])
}

const label = (context: CanvasRenderingContext2D, text: string, b: { x: number, y: number }, color: string) => {
  const { zoom } = view
  context.fillStyle = 'rgba(0, 0, 0, .65)'
  const width = context.measureText(text).width + 6
  const y = Math.max(b.y * zoom - 14, 0)
  context.fillRect(b.x * zoom, y, width, 14)
  context.fillStyle = color
  context.fillText(text, b.x * zoom + 3, y + 11)
}

/** A frame of a sheet at a place in the room, mirrored about its middle if reversed */
const drawFrame = (
  context: CanvasRenderingContext2D, image: HTMLImageElement, f: Frame, at: { x: number, y: number }, mirror: boolean
) => {
  const { zoom } = view
  if (mirror) {
    context.save()
    context.translate((at.x + f.sw) * zoom, 0)
    context.scale(-1, 1)
    context.drawImage(image, f.x, f.y, f.w, f.h, f.ox * zoom, (at.y + f.oy) * zoom, f.w * zoom, f.h * zoom)
    context.restore()
  } else {
    context.drawImage(image, f.x, f.y, f.w, f.h, (at.x + f.ox) * zoom, (at.y + f.oy) * zoom, f.w * zoom, f.h * zoom)
  }
}

/** The room's sprites and items, as the game starts them, with the selected one marked */
export const drawPlaced = (context: CanvasRenderingContext2D) => {
  const { zoom } = view
  const time = performance.now()
  context.imageSmoothingEnabled = false
  context.font = '11px system-ui'
  const chosen = selection()

  for (const sprite of drawOrder()) {
    const def = defOf(sprite.name)
    const b = boundsOf({ kind: 'sprite', placed: sprite })
    const art = def && artOf(def)
    const hidden = def && hiddenInGame(def)

    context.globalAlpha = hidden ? .4 : 1
    if (def && art) drawFrame(context, art.image, frameAt(def, art, time), b, Boolean(def.reverse))
    else {
      context.fillStyle = def ? 'rgba(255, 255, 255, .15)' : 'rgba(255, 80, 80, .4)'
      context.fillRect(b.x * zoom, b.y * zoom, b.width * zoom, b.height * zoom)
    }
    context.globalAlpha = 1

    const selected = chosen?.kind === 'sprite' && state.selected === spriteKey(sprite.name)
    outline(context, b, selected ? '#ffd23f' : hidden ? 'rgba(255, 255, 255, .4)' : 'rgba(255, 255, 255, .2)', selected ? [] : [3, 3])
    if (selected) label(context, `${sprite.name}${hidden ? ' (hidden until shown)' : ''}`, b, '#ffd23f')
  }

  const sheet = itemSheet()
  roomItems().forEach((item, i) => {
    const b = { x: item.x, y: item.y, width: ITEM_SIZE, height: ITEM_SIZE }
    const frame = items[item.name]
    if (sheet && frame !== undefined) {
      const from = itemFrame(frame)
      context.drawImage(sheet, from.x, from.y, ITEM_FRAME, ITEM_FRAME, b.x * zoom, b.y * zoom, ITEM_SIZE * zoom, ITEM_SIZE * zoom)
    } else {
      context.fillStyle = 'rgba(255, 80, 80, .4)'
      context.fillRect(b.x * zoom, b.y * zoom, b.width * zoom, b.height * zoom)
    }

    const selected = chosen?.kind === 'item' && chosen.index === i
    outline(context, b, selected ? '#ffd23f' : 'rgba(120, 220, 255, .5)', selected ? [] : [2, 2])
    if (selected) label(context, item.name, b, '#ffd23f')
  })
}

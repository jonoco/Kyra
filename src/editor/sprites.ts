/**
 * Sprites and items placed in rooms. A sprite is found in a room by its name,
 * so a room has each only once; items are listed by position, and a room may
 * have several of a kind. Both are in art pixels, from the top left corner
 * (except a reversed sprite, which is placed by its middle).
 */
import items from '../items'
import { artOf, defOf, ITEM_SIZE, sizeOf } from './spriteArt'
import { HEIGHT, state, WIDTH } from './state'
import { regions, startChange } from './store'

export type Layer = 'background' | 'midground' | 'foreground'
export const LAYERS: Layer[] = ['background', 'midground', 'foreground']

export interface PlacedSprite { name: string, x: number, y: number, layer?: Layer, reverse?: boolean }
export interface PlacedItem { name: string, x: number, y: number }

export const roomSprites = () => regions('sprites') as unknown as PlacedSprite[]
export const roomItems = () => regions('items') as unknown as PlacedItem[]

/** What is selected: `state.selected` holds "sprite:name" or "item:index" */
export type Selection = { kind: 'sprite', index: number } | { kind: 'item', index: number }

export const spriteKey = (name: string) => `sprite:${name}`
export const itemKey = (index: number) => `item:${index}`

export const selection = (): Selection => {
  const [kind, rest] = (state.selected ?? '').split(/:(.*)/s)
  if (kind === 'sprite') {
    const index = roomSprites().findIndex(s => s.name === rest)
    return index >= 0 ? { kind, index } : null
  }
  if (kind === 'item') {
    const index = Number(rest)
    return index >= 0 && index < roomItems().length ? { kind, index } : null
  }
  return null
}

export const selectedPlaced = () => {
  const found = selection()
  return found && (found.kind === 'sprite' ? roomSprites()[found.index] : roomItems()[found.index])
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
/** Far enough outside the room to hide a sprite, but not to lose it */
const LIMIT = 400
const tidy = (placed: { x: number, y: number }) => {
  placed.x = clamp(Math.round(placed.x), -LIMIT, WIDTH + LIMIT)
  placed.y = clamp(Math.round(placed.y), -LIMIT, HEIGHT + LIMIT)
}

/** The rectangle a placed sprite or item covers, in art pixels */
export const boundsOf = (selected: Selection | { kind: 'sprite' | 'item', placed: PlacedSprite | PlacedItem }) => {
  const placed = 'placed' in selected
    ? selected.placed
    : (selected.kind === 'sprite' ? roomSprites() : roomItems())[selected.index]

  if (selected.kind === 'item') return { x: placed.x, y: placed.y, width: ITEM_SIZE, height: ITEM_SIZE }

  const def = defOf(placed.name)
  const { w, h } = def ? sizeOf(def, artOf(def)) : { w: 16, h: 16 }
  const reversed = Boolean(def?.reverse)
  return { x: reversed ? placed.x - w / 2 : placed.x, y: placed.y, width: w, height: h }
}


// Changing what is placed

/** Make a change to the placed sprites and items as one undo step */
const change = (make: () => void) => {
  const done = startChange('sprites')
  make()
  done()
}

/** The sprites a room could still have */
export const unplacedSprites = () => {
  const placed = new Set(roomSprites().map(s => s.name))
  return state.sprites.map(s => s.name).filter(n => !placed.has(n) && n !== 'player').sort()
}

export const itemNames = () => Object.keys(items)

/** Why this cannot be added to the room, if it cannot */
export const spriteProblem = (name: string) => {
  if (!defOf(name)) return `there is no sprite "${name}"`
  if (roomSprites().some(s => s.name === name)) return `this room already has "${name}": the game finds a sprite in a room by its name`
}

export const itemProblem = (name: string) => Object.hasOwn(items, name) ? undefined : `there is no item "${name}"`

const middle = (w: number, h: number) => ({ x: Math.round((WIDTH - w) / 2), y: Math.round((HEIGHT - h) / 2) })

export const addSprite = (name: string) => change(() => {
  const def = defOf(name)
  const { w, h } = sizeOf(def, artOf(def))
  const at = middle(w, h)
  roomSprites().push({ name, x: at.x + (def.reverse ? Math.round(w / 2) : 0), y: at.y })
  state.selected = spriteKey(name)
})

export const addItem = (name: string) => change(() => {
  roomItems().push({ name, ...middle(ITEM_SIZE, ITEM_SIZE) })
  state.selected = itemKey(roomItems().length - 1)
})

export const removeSelected = () => change(() => {
  const found = selection()
  if (!found) return

  const list = found.kind === 'sprite' ? roomSprites() : roomItems()
  list.splice(found.index, 1)
  state.selected = null
})

/** Swap the selected sprite or item for another kind, keeping where it is */
export const renameSelected = (name: string) => change(() => {
  const placed = selectedPlaced()
  if (!placed) return

  placed.name = name
  if (selection().kind === 'sprite') state.selected = spriteKey(name)
})

export const setPosition = (x: number, y: number) => change(() => {
  const placed = selectedPlaced()
  if (!placed) return

  placed.x = x
  placed.y = y
  tidy(placed)
})

export const setLayer = (layer: Layer | '') => change(() => {
  const placed = selectedPlaced() as PlacedSprite
  if (layer) placed.layer = layer
  else delete placed.layer
})

export const setReverse = (reverse: boolean) => change(() => {
  const placed = selectedPlaced() as PlacedSprite
  if (reverse) placed.reverse = true
  else delete placed.reverse
})


// Nudging with the arrow keys: a run of presses is one undo step

let nudging: { done: () => void, timer: number } = null

/** End a run of nudges, so that what follows is a step of its own */
export const endNudge = () => {
  if (!nudging) return
  clearTimeout(nudging.timer)
  nudging.done()
  nudging = null
}

export const nudge = (dx: number, dy: number) => {
  const placed = selectedPlaced()
  if (!placed) return false

  if (!nudging) nudging = { done: startChange('sprites'), timer: 0 }
  clearTimeout(nudging.timer)
  nudging.timer = window.setTimeout(endNudge, 800)

  placed.x += dx
  placed.y += dy
  tidy(placed)
  return true
}


// Dragging with the pointer

let drag: { done: () => void, dx: number, dy: number } = null

export const isDraggingPlaced = () => drag !== null

/** What is under a point: the one drawn last, which is on top */
export const hit = (point: { x: number, y: number }): string => {
  const inside = (kind: 'sprite' | 'item', placed: PlacedSprite | PlacedItem) => {
    const b = boundsOf({ kind, placed })
    return point.x >= b.x && point.y >= b.y && point.x < b.x + b.width && point.y < b.y + b.height
  }

  const itemIndex = roomItems().map((item, i) => inside('item', item) ? i : -1).filter(i => i >= 0).pop()
  if (itemIndex !== undefined) return itemKey(itemIndex)

  const sprite = drawOrder().filter(s => inside('sprite', s)).pop()
  return sprite ? spriteKey(sprite.name) : null
}

/** Sprites in the order the game draws them: by layer, then as listed. Items are drawn over them all */
export const drawOrder = () => {
  const rank = (s: PlacedSprite) => Math.max(0, LAYERS.indexOf(s.layer ?? 'background'))
  return roomSprites().map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map(e => e.s)
}

export const startDrag = (point: { x: number, y: number }) => {
  endNudge()
  state.selected = hit(point)
  const placed = selectedPlaced()
  if (placed) drag = { done: startChange('sprites'), dx: point.x - placed.x, dy: point.y - placed.y }
}

export const moveDrag = (point: { x: number, y: number }) => {
  if (!drag) return false

  const placed = selectedPlaced()
  placed.x = point.x - drag.dx
  placed.y = point.y - drag.dy
  tidy(placed)
  return true
}

export const endDrag = () => {
  if (!drag) return
  drag.done()
  drag = null
}


// Warnings

export const placedWarnings = () => {
  const found: string[] = []

  const counts = new Map<string, number>()
  for (const { name } of roomSprites()) counts.set(name, (counts.get(name) ?? 0) + 1)
  for (const [name, n] of counts) {
    if (n > 1) found.push(`Sprite ${name} is placed ${n} times: the game finds a sprite in a room by its name, so actions reach only one.`)
  }

  for (const sprite of roomSprites()) {
    if (!defOf(sprite.name)) { found.push(`Sprite ${sprite.name}: sprites.json has no such sprite.`); continue }
    const b = boundsOf({ kind: 'sprite', placed: sprite })
    if (b.x + b.width <= 0 || b.y + b.height <= 0 || b.x >= WIDTH || b.y >= HEIGHT)
      found.push(`Sprite ${sprite.name} is outside the room.`)
  }

  roomItems().forEach((item, i) => {
    if (!Object.hasOwn(items, item.name)) found.push(`Item ${i + 1} (${item.name}): there is no such item.`)
    else if (item.x + ITEM_SIZE <= 0 || item.y + ITEM_SIZE <= 0 || item.x >= WIDTH || item.y >= HEIGHT)
      found.push(`Item ${item.name} is outside the room.`)
  })

  // an alternate with no list of its own uses the room's
  if (state.room.alternate && state.room.keys.sprites === state.room.name)
    found.push('This alternate shares the room\'s sprites, so changes here change the room too.')
  if (state.room.alternate && state.room.keys.items === state.room.name)
    found.push('This alternate shares the room\'s items, so changes here change the room too.')
  return found
}

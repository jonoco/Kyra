/**
 * The named rectangles of every room, doors and blocks: what has changed, and
 * undo. All rooms are held together, so edits survive changing rooms.
 */
import type { Room } from './rooms'
import { HEIGHT, Kind, state, WIDTH } from './state'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export type Region = Rect & { name: string }

export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** The rectangle with two points as opposite corners */
export const between = (a: Point, b: Point): Rect =>
  ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) })

/** Keep a rectangle within the room */
export const tidyRect = (rect: Rect) => {
  rect.x = clamp(rect.x, 0, WIDTH - 1)
  rect.y = clamp(rect.y, 0, HEIGHT - 1)
  rect.width = clamp(rect.width, 1, WIDTH - rect.x)
  rect.height = clamp(rect.height, 1, HEIGHT - rect.y)
}

export const regions = (kind: Kind, room: Room = state.room): Region[] =>
  state.lists[kind][room.keys[kind]]

export const selectedRegion = (kind: Kind) => regions(kind).find(r => r.name === state.selected)

/** The rooms.json entries whose list differs from the file */
export const dirtyKeys = (kind: Kind) =>
  Object.keys(state.lists[kind]).filter(key => JSON.stringify(state.lists[kind][key]) !== state.saved[kind][key])

/** Events, quests and sprites' animations are edited along with blocks, so they share a history */
const snapshot = (kind: Kind) => JSON.stringify({
  lists: state.lists[kind],
  // sprites and items are edited together, in one mode
  items: kind === 'sprites' ? state.lists.items : undefined,
  // and the sprites' animations, which are edited along with the actions that play them
  defs: kind === 'blocks' ? state.sprites : undefined,
  atlases: kind === 'blocks' ? state.atlases : undefined,
  events: kind === 'blocks' ? state.events : undefined,
  quests: kind === 'blocks' ? state.quests : undefined
})

/** Call before changing a list; call what it returns once the change is made */
export const startChange = (kind: Kind) => {
  const before = snapshot(kind)

  return () => {
    if (snapshot(kind) === before) return

    state.history[kind].past.push(before)
    state.history[kind].future = []
  }
}

const step = (kind: Kind, from: string[], to: string[]) => {
  const next = from.pop()
  if (!next) return false

  to.push(snapshot(kind))
  const { lists, items, defs, atlases, events, quests } = JSON.parse(next)
  state.lists[kind] = lists
  if (items) state.lists.items = items
  if (defs) state.sprites = defs
  // atlases read since are kept: they are as the file has them
  if (atlases) state.atlases = { ...state.atlases, ...atlases }
  if (events) state.events = events
  if (quests) state.quests = quests
  return true
}

export const undoList = (kind: Kind) => step(kind, state.history[kind].past, state.history[kind].future)
export const redoList = (kind: Kind) => step(kind, state.history[kind].future, state.history[kind].past)

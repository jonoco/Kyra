/**
 * The doors of every room: editing them, undo, and what is wrong with them.
 * They are held together because doors come in pairs, one in each room.
 */
import type { Room } from './rooms'
import { HEIGHT, isBlocked, state, WIDTH } from './state'

/** How far outside the room a door's off-screen point may be */
export const MARGIN = 40

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

export const roomDoors = (room: Room = state.room): DoorData[] => state.doors[room.doorsKey]

/** The rectangle with two points as opposite corners */
export const between = (a: Point, b: Point): Rect =>
  ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) })

export const selectedDoor = () => roomDoors().find(d => d.name === state.selectedDoor)

export const dirtyDoorKeys = () =>
  Object.keys(state.doors).filter(key => JSON.stringify(state.doors[key]) !== state.savedDoors[key])

/** Keep a door's parts where they can be seen and used */
export const tidyDoor = (door: DoorData) => {
  door.x = clamp(door.x, 0, WIDTH - 1)
  door.y = clamp(door.y, 0, HEIGHT - 1)
  door.width = clamp(door.width, 1, WIDTH - door.x)
  door.height = clamp(door.height, 1, HEIGHT - door.y)
  door.entry = { x: clamp(door.entry.x, 0, WIDTH - 1), y: clamp(door.entry.y, 0, HEIGHT - 1) }
  door.offPoint = {
    x: clamp(door.offPoint.x, -MARGIN, WIDTH + MARGIN - 1),
    y: clamp(door.offPoint.y, -MARGIN, HEIGHT + MARGIN - 1)
  }
}


// History

const snapshot = () => JSON.stringify(state.doors)

const restore = (saved: string) => { state.doors = JSON.parse(saved) }

/** Call before changing doors; call what it returns once the change is made */
export const startDoorChange = () => {
  const before = snapshot()

  return () => {
    if (snapshot() === before) return

    state.doorHistory.past.push(before)
    state.doorHistory.future = []
  }
}

const step = (from: string[], to: string[]) => {
  const next = from.pop()
  if (!next) return false

  to.push(snapshot())
  restore(next)
  return true
}

export const undoDoors = () => step(state.doorHistory.past, state.doorHistory.future)
export const redoDoors = () => step(state.doorHistory.future, state.doorHistory.past)


// Adding and removing

/** A new door, with its points placed to suit the side of the room it is on */
const newDoor = (name: string, rect: Rect): DoorData => {
  const { x, y, width, height } = rect
  const centre = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) }
  const wide = width > height
  // where someone walking through a side door would stand
  const low = Math.round(y + height * .75)

  let entry: Point, offPoint: Point
  if (!wide && x <= 8) {
    entry = { x: x + 16, y: low }
    offPoint = { x: -17, y: low }
  } else if (!wide && x + width >= WIDTH - 8) {
    entry = { x: x + width - 16, y: low }
    offPoint = { x: WIDTH + 20, y: low }
  } else if (wide && y <= 12) {
    // the player's head reaches up into the click area
    entry = { x: centre.x, y: y + height + 38 }
    offPoint = { x: centre.x, y: -7 }
  } else if (wide && y + height >= 130) {
    entry = { x: centre.x, y: Math.min(y + 13, 133) }
    offPoint = { x: centre.x, y: 180 }
  } else {
    // a doorway within the room
    entry = { x: centre.x, y: y + height }
    offPoint = { x: centre.x, y: y + height - 20 }
  }

  const door = { name, ...rect, entry, offPoint, animation: null }
  tidyDoor(door)
  return door
}

/** The opposite side of the room, which is usually where the way back is */
const opposite = (rect: Rect): Rect => {
  const { x, y, width, height } = rect
  const acrossTheTop = width > height && (y <= 12 || y + height >= 130)

  if (!acrossTheTop) return { x: WIDTH - x - width, y, width, height }

  // the frame hides the bottom of the screen, so a lower door stops short of it
  return { x, y: y <= 12 ? 140 - height : 0, width, height }
}

export const addDoor = (target: string, rect: Rect, withReturn: boolean) => {
  const done = startDoorChange()
  const here = state.room.name

  roomDoors().push(newDoor(target, rect))

  const back = state.doors[target]
  if (withReturn && !back.some(d => d.name === here)) back.push(newDoor(here, opposite(rect)))

  state.selectedDoor = target
  done()
}

export const removeDoor = (target: string, andReturn: boolean) => {
  const done = startDoorChange()
  const here = state.room.name
  const without = (key: string, name: string) => { state.doors[key] = state.doors[key].filter(d => d.name !== name) }

  without(state.room.doorsKey, target)
  if (andReturn) without(target, here)

  state.selectedDoor = null
  done()
}


// Problems

/**
 * Whether the player, standing at the entry point, touches the click area.
 * Their sprite is up to 24x48 and placed by a point near its feet.
 */
const canUse = ({ x, y, width, height, entry }: DoorData) =>
  entry.x + 12 > x && entry.x - 12 < x + width && entry.y + 5 > y && entry.y - 43 < y + height

export const doorWarnings = () => {
  const here = state.room.name

  return roomDoors().flatMap(door => {
    const found: string[] = []
    if (isBlocked(door.entry))
      found.push(`Door to ${door.name}: its entry point (${door.entry.x}, ${door.entry.y}) is blocked.`)
    if (!canUse(door))
      found.push(`Door to ${door.name}: a player at its entry point does not reach the click area, so cannot leave.`)
    if (!state.doors[door.name]?.some(d => d.name === here))
      found.push(`Door to ${door.name}: ${door.name} has no door back, so the game would crash on entering it.`)
    return found
  })
}

/**
 * Doors, which come in pairs, one in each of the rooms they join
 */
import { HEIGHT, isBlocked, state, WIDTH } from './state'
import { clamp, Rect, regions, startChange, tidyRect } from './store'

/** How far outside the room a door's off-screen point may be */
export const MARGIN = 40

export const roomDoors = () => regions('doors') as DoorData[]

export const selectedDoor = () => roomDoors().find(d => d.name === state.selected)

/** Keep a door's parts where they can be seen and used */
export const tidyDoor = (door: DoorData) => {
  tidyRect(door)
  door.entry = { x: clamp(door.entry.x, 0, WIDTH - 1), y: clamp(door.entry.y, 0, HEIGHT - 1) }
  door.offPoint = {
    x: clamp(door.offPoint.x, -MARGIN, WIDTH + MARGIN - 1),
    y: clamp(door.offPoint.y, -MARGIN, HEIGHT + MARGIN - 1)
  }
}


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
  const done = startChange('doors')
  const here = state.room.name

  roomDoors().push(newDoor(target, rect))

  const back = state.lists.doors[target]
  if (withReturn && !back.some(d => d.name === here)) back.push(newDoor(here, opposite(rect)))

  state.selected = target
  done()
}

export const removeDoor = (target: string, andReturn: boolean) => {
  const done = startChange('doors')
  const here = state.room.name
  const without = (key: string, name: string) => {
    state.lists.doors[key] = state.lists.doors[key].filter(d => d.name !== name)
  }

  without(state.room.keys.doors, target)
  if (andReturn) without(target, here)

  state.selected = null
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
    if (!state.lists.doors[door.name]?.some(d => d.name === here))
      found.push(`Door to ${door.name}: ${door.name} has no door back, so the game would crash on entering it.`)
    return found
  })
}

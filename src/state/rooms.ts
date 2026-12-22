/**
 * What has happened to each room. The room's definition in rooms.json is never
 * changed; its state is a log of changes that is replayed over the definition
 * to give the room as it is now.
 *
 * Positions are in art pixels (the room is 320 by 200), not screen pixels, so a
 * save means the same thing in a window of any size.
 */
import type { GameState } from './GameState'

/** One thing that happened to a room, in the order it happened */
export type RoomOp =
  /** the room became its alternate version */
  | { op: 'alt' }
  /** a modRoomMeta action: a property of the room, or of one of its doors */
  | { op: 'meta', attr: string, value: unknown, door?: string }
  | { op: 'killBlock', block: string }
  | { op: 'putSprite', sprite: string, x: number, y: number, layer?: string }
  | { op: 'killSprite', sprite: string }
  | { op: 'moveSprite', sprite: string, x: number, y: number }
  | { op: 'modSprite', sprite: string, attr: string, value: unknown }

export interface RoomState {
  /** the items on the floor, once they differ from the room's definition */
  items?: ItemData[]
  ops: RoomOp[]
}

/** Properties of a sprite that are positions, so are saved in art pixels */
export const SCALED_ATTRS = ['x', 'y']

/** A room's state, made if it has none yet; only for making changes */
export const stateOf = (state: GameState, room: string): RoomState => {
  state.rooms[room] ??= { ops: [] }
  return state.rooms[room]
}

/** How many changes a room may have logged before it is worth compacting the log */
export const OP_WARNING = 200

/** The number of changes logged for a room */
export const opCount = (state: GameState, room: string) => state.rooms[room]?.ops.length ?? 0

/** The last sprite of a name, which is the one the game finds */
const lastNamed = (sprites: RoomSpriteData[], name: string) => {
  for (let i = sprites.length - 1; i >= 0; i--) if (sprites[i].name === name) return i
  return -1
}

/** Replay a room's changes over its definition, giving the room as it is now */
export const resolveRoom = (definition: RoomData, state: GameState): RoomData => {
  const room: RoomData = structuredClone(definition)
  const here = state.rooms[definition.name]

  for (const op of here?.ops ?? []) {
    switch (op.op) {
      case 'alt': {
        const alt = definition.alt
        room.alt.active = true
        // what the alternate gives replaces what the room had
        room.text = alt.text || room.text
        room.music = alt.music || room.music
        room.items = structuredClone(alt.items) || room.items
        room.sprites = structuredClone(alt.sprites) || room.sprites
        room.blocks = structuredClone(alt.blocks) || room.blocks
        room.entities = structuredClone(alt.entities) || room.entities
        room.grid = alt.grid || room.grid
        // null means the alternate art has nothing to hide behind
        if (alt.priority !== undefined) room.priority = alt.priority
        room.path = alt.path || room.path
        room.doors = structuredClone(alt.doors) || room.doors
        break
      }
      case 'meta':
        if (op.door) room[op.attr][op.door] = op.value
        else room[op.attr] = op.value
        break
      case 'killBlock':
        room.blocks = room.blocks.filter(b => b.name !== op.block)
        break
      case 'putSprite':
        room.sprites.push({ name: op.sprite, x: op.x, y: op.y, ...op.layer ? { layer: op.layer as Layer } : {} })
        break
      case 'killSprite': {
        const i = lastNamed(room.sprites, op.sprite)
        if (i >= 0) room.sprites.splice(i, 1)
        break
      }
      case 'moveSprite': {
        const sprite = room.sprites[lastNamed(room.sprites, op.sprite)]
        if (sprite) Object.assign(sprite, { x: op.x, y: op.y })
        break
      }
      case 'modSprite': {
        const sprite = room.sprites[lastNamed(room.sprites, op.sprite)]
        if (sprite) sprite.attrs = { ...sprite.attrs, [op.attr]: op.value }
        break
      }
    }
  }

  if (here?.items) room.items = structuredClone(here.items)
  return room
}


// Changes

/** The room becomes its alternate version */
export const alterRoom = (state: GameState, definition: RoomData) => {
  if (!definition.alt) throw Error(`Attempting to alter room, ${definition.name} has no alternate`)

  const here = stateOf(state, definition.name)
  here.ops.push({ op: 'alt' })
  // the alternate's items replace those on the floor
  if (definition.alt.items) delete here.items
}

export const changeRoom = (state: GameState, room: string, attr: string, value: unknown, door?: string) => {
  stateOf(state, room).ops.push({ op: 'meta', attr, value, ...door ? { door } : {} })
}

export const removeBlock = (state: GameState, room: string, block: string) => {
  stateOf(state, room).ops.push({ op: 'killBlock', block })
}

export const putSprite = (state: GameState, room: string, sprite: string, x: number, y: number, layer?: string) => {
  stateOf(state, room).ops.push({ op: 'putSprite', sprite, x, y, ...layer ? { layer } : {} })
}

export const removeSprite = (state: GameState, room: string, sprite: string) => {
  stateOf(state, room).ops.push({ op: 'killSprite', sprite })
}

export const moveSprite = (state: GameState, room: string, sprite: string, x: number, y: number) => {
  stateOf(state, room).ops.push({ op: 'moveSprite', sprite, x, y })
}

export const setSpriteAttr = (state: GameState, room: string, sprite: string, attr: string, value: unknown) => {
  stateOf(state, room).ops.push({ op: 'modSprite', sprite, attr, value })
}

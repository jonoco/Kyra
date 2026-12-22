/**
 * The saved form of a game: the game state with a version, and the checks that
 * stop a damaged or out of date save being loaded as if it were sound.
 *
 * When the state changes in a way that old saves could not be read, raise
 * SAVE_VERSION and add a migration from the version before it.
 */
import { INVENTORY_SIZE } from './items'
import type { GameState } from './GameState'

export const SAVE_VERSION = 1

export interface SaveData {
  version: number
  /** when it was saved, as an ISO date */
  savedAt: string
  state: GameState
}

/** A save that cannot be used, with a reason a player can be told */
export class SaveError extends Error {}

/** Each turns a save of the version it is keyed by into one of the next version */
export type Migrations = Record<number, (save: any) => any>

/** There are none yet: the first version is the only one */
export const MIGRATIONS: Migrations = {}

/** Bring a save up to the current version */
export const migrate = (save: any, migrations: Migrations = MIGRATIONS, target = SAVE_VERSION) => {
  if (!Number.isInteger(save?.version) || save.version < 1) throw new SaveError('this is not a save from the game')
  if (save.version > target) throw new SaveError('this save is from a newer version of the game')

  while (save.version < target) {
    const step = migrations[save.version]
    if (!step) throw new SaveError(`this save is too old to load (version ${save.version})`)
    save = step(save)
    save.version = save.version + 1
  }
  return save
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isName = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isItem = (value: unknown) =>
  isObject(value) && isName(value.name) && isNumber(value.x) && isNumber(value.y)

const OPS: Record<string, (op: Record<string, unknown>) => boolean> = {
  alt: () => true,
  meta: op => isName(op.attr) && 'value' in op && (op.door === undefined || isName(op.door)),
  killBlock: op => isName(op.block),
  putSprite: op => isName(op.sprite) && isNumber(op.x) && isNumber(op.y) && (op.layer === undefined || isName(op.layer)),
  killSprite: op => isName(op.sprite),
  moveSprite: op => isName(op.sprite) && isNumber(op.x) && isNumber(op.y),
  modSprite: op => isName(op.sprite) && isName(op.attr) && 'value' in op
}

/** Check that the state has the shape the game relies on, so loading it cannot fail half way */
export function checkState (state: unknown): asserts state is GameState {
  const bad = (what: string): never => { throw new SaveError(`the save is damaged: ${what}`) }
  if (!isObject(state)) return bad('there is no game state')

  const { events, completedSteps, rooms, player, inventory, held, spriteMeta, animationStart } = state
  if (!isObject(events) || !Object.values(events).every(n => Number.isInteger(n) && (n as number) >= 0)) bad('the event counts')
  if (!Array.isArray(completedSteps) || !completedSteps.every(isName)) bad('the completed quest steps')

  if (!isObject(rooms)) bad('the rooms')
  for (const [name, room] of Object.entries(rooms as Record<string, unknown>)) {
    if (!isObject(room) || !Array.isArray(room.ops)) bad(`room ${name}`)
    const { ops, items } = room as { ops: unknown[], items?: unknown }
    if (!ops.every(op => isObject(op) && typeof op.op === 'string' && Object.hasOwn(OPS, op.op) && OPS[op.op](op))) bad(`what happened in room ${name}`)
    if (items !== undefined && (!Array.isArray(items) || !items.every(isItem))) bad(`the items in room ${name}`)
  }

  if (!isObject(player) || !isName(player.room) || !isNumber(player.x) || !isNumber(player.y) || !isName(player.direction)) bad('the player')
  if (!Array.isArray(inventory) || inventory.length !== INVENTORY_SIZE || !inventory.every(i => i === null || isName(i))) bad('the inventory')
  if (held !== null && !isName(held)) bad('the item held')
  if (!isObject(spriteMeta) || !Object.values(spriteMeta).every(isObject)) bad('the sprite changes')
  if (!isObject(animationStart) || !Object.values(animationStart).every(v => typeof v === 'boolean')) bad('the animation changes')
}

/** Names the game defines, which a save can only refer to if it still does */
export interface Definitions {
  rooms: string[]
  /** whether the game has an item of the name */
  hasItem: (name: string) => boolean
}

/** Check that everything the state names is in the game, as it may have changed since the save */
export const checkAgainst = (state: GameState, defined: Definitions) => {
  const missing = (kind: string, name: string): never => { throw new SaveError(`the save refers to ${kind} "${name}", which the game no longer has`) }
  const room = (name: string) => defined.rooms.includes(name) || missing('room', name)
  const item = (name: string) => defined.hasItem(name) || missing('item', name)

  room(state.player.room)
  Object.keys(state.rooms).forEach(room)
  state.inventory.forEach(name => name && item(name))
  if (state.held) item(state.held)
  Object.values(state.rooms).forEach(r => r.items?.forEach(i => item(i.name)))
}

/** A save of the state as it is now; a copy, so what happens next does not change it */
export const createSave = (state: GameState, now = new Date()): SaveData => ({
  version: SAVE_VERSION,
  savedAt: now.toISOString(),
  state: JSON.parse(JSON.stringify(state))
})

/** Read a save from the text it was written as */
export const parseSave = (text: string, migrations: Migrations = MIGRATIONS, target = SAVE_VERSION): SaveData => {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new SaveError('the save is damaged: it is not readable')
  }

  const save = migrate(data, migrations, target)
  checkState(save.state)
  return save
}

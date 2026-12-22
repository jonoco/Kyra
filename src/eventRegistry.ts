/**
 * The names of every event the game can raise, built from its data. An event
 * or quest step listens for one of these; a name that is not here is raised by
 * nothing, which is almost always a typing mistake or a left-over.
 *
 * Where the game raises each is in Game.ts: queueTriggered() for a room, block,
 * sprite or item, and the `done` each action calls when it finishes.
 */

export type SourceKind = 'room' | 'block' | 'sprite' | 'drop' | 'pickup' | 'step' | 'action'

/** One way a name is raised */
export interface Source {
  kind: SourceKind
  text: string
}

export interface RegistryEntry {
  name: string
  sources: Source[]
}

export interface RegistryInput {
  rooms: { name: string, label: string, blocks: string[] }[]
  items: string[]
  sprites: { name: string, clickable: boolean, animations: string[] }[]
  /** every quest step's name */
  steps: string[]
  /** every action in events and quests, for the names that actions are given to raise */
  actions: { type: string, value?: any }[]
}

/** A name as events.json can hold it: a name, and optionally an item after a hyphen */
export const isEventName = (name: string) => /^\w[\w ]*(-\w+)?$/.test(name)

/** Shown first when nothing has been typed: what the player does comes before what actions do */
export const KIND_ORDER: SourceKind[] = ['room', 'block', 'sprite', 'pickup', 'step', 'action', 'drop']

export class EventRegistry {
  entries: RegistryEntry[]
  private byName: Map<string, RegistryEntry>

  constructor (entries: RegistryEntry[]) {
    this.entries = entries
    this.byName = new Map(entries.map(e => [e.name, e]))
  }

  /** Whether something raises this name */
  has (name: string) {
    return this.byName.has(name)
  }

  get (name: string) {
    return this.byName.get(name)
  }
}

export const buildRegistry = (input: RegistryInput): EventRegistry => {
  const found = new Map<string, Source[]>()
  const add = (name: string, kind: SourceKind, text: string) => {
    if (!name || !isEventName(name)) return
    const sources = found.get(name) ?? []
    if (!sources.some(s => s.kind === kind && s.text === text)) sources.push({ kind, text })
    found.set(name, sources)
  }

  for (const room of input.rooms) {
    add(room.name, 'room', `Entering ${room.label}`)
    add(`alt-${room.name}`, 'action', `After an altRoom action changes ${room.name}`)
  }

  // a block of the same name may be in several rooms
  const blockRooms = new Map<string, string[]>()
  for (const room of input.rooms) {
    for (const block of room.blocks) blockRooms.set(block, [...blockRooms.get(block) ?? [], room.name])
  }
  for (const [block, rooms] of blockRooms) {
    add(block, 'block', `Clicking the block in ${rooms.join(', ')}`)
    for (const item of input.items) add(`${block}-${item}`, 'drop', `Dropping ${item} on the block in ${rooms.join(', ')}`)
  }

  for (const sprite of input.sprites) {
    if (sprite.clickable) {
      add(sprite.name, 'sprite', `Clicking the sprite`)
      for (const item of input.items) add(`${sprite.name}-${item}`, 'drop', `Dropping ${item} on the sprite`)
    }
    add(`put-${sprite.name}`, 'action', `After a putSprite action adds ${sprite.name}`)
    add(`kill-${sprite.name}`, 'action', `After a killSprite action removes ${sprite.name}`)
    for (const animation of sprite.animations) add(animation, 'action', 'After an animation of this name finishes')
  }

  for (const item of input.items) {
    add(`pickup-${item}`, 'pickup', `Picking up ${item} from the floor`)
    add(item, 'action', `After an addItem action adds ${item}`)
    add(`remove-${item}`, 'action', `After a removeItem action removes ${item}`)
  }

  for (const step of input.steps) add(`step-${step}`, 'step', `When the quest step ${step} completes`)

  // after movement, after a door's animation, after the player turns
  add('moved', 'action', 'After a move or moveSprite action finishes')
  add('on', 'action', "After a door's animation finishes")
  for (const direction of ['left', 'right', 'up', 'down']) add(direction, 'action', 'After a turn action')
  add('player', 'action', 'After the player finishes speaking')

  for (const { type, value } of input.actions) {
    if (type === 'signal' && typeof value === 'string') add(value, 'action', 'After a signal action')
    if ((type === 'say' || type === 'sayAnim') && typeof value?.sprite === 'string')
      add(value.sprite, 'action', `After ${value.sprite} finishes speaking`)
    if (type === 'modMeta') add(`mod-${value?.sprite}-${value?.attr}`, 'action', 'After a modMeta action')
    if (type === 'modRoomMeta') add(`${value?.room}-${value?.attr}`, 'action', 'After a modRoomMeta action')
  }

  return new EventRegistry([...found].map(([name, sources]) => ({ name, sources })))
}

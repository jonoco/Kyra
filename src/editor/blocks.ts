/**
 * Blocks: the invisible areas of a room that raise events. A block's name is
 * the whole connection: clicking it raises "name", and dropping an item on it
 * raises "name-item".
 */
import { eventWarnings, PICKUP } from './events'
import { state } from './state'
import { Rect, regions, startChange, tidyRect } from './store'

export const roomBlocks = () => regions('blocks') as BlockData[]

export const selectedBlock = () => roomBlocks().find(b => b.name === state.selected)

/** Why a name cannot be given to a block in this room, if it cannot */
export const nameProblem = (name: string, current?: string) => {
  // a hyphen separates the block from the item in an event's trigger
  if (!/^\w[\w ]{0,39}$/.test(name)) return 'use letters, numbers, spaces and underscores'
  // an event for picking up an item is named pickup-item, as a block's would be
  if (name === PICKUP) return `"${PICKUP}" is for events when an item is picked up`
  if (name !== current && roomBlocks().some(b => b.name === name)) return `this room already has a "${name}" block`
}

export const addBlock = (rect: Rect) => {
  const done = startChange('blocks')
  let number = 1
  while (nameProblem(`block${number}`)) number++

  const block = { name: `block${number}`, ...rect }
  tidyRect(block)
  roomBlocks().push(block)
  state.selected = block.name
  done()
}

export const removeBlock = (name: string) => {
  const done = startChange('blocks')
  const key = state.room.keys.blocks
  state.lists.blocks[key] = state.lists.blocks[key].filter(b => b.name !== name)
  state.selected = null
  done()
}

export const renameBlock = (block: BlockData, name: string) => {
  block.name = name
  state.selected = name
}


// What is connected to a name

export interface Connection {
  /** the item to drop on the block, or nothing for a click */
  item: string
  /** where it is defined */
  source: string
  actions: string[]
}

/** A short account of an action from events.json or quests.json */
const describe = ({ type, value }: { type: string, value?: any }) => {
  if (type === 'say') return `“${value.text}”`

  const subject = typeof value === 'object'
    ? value.item || value.block || value.sprite || value.animName
    : value
  return subject === undefined ? type : `${type} ${subject}`
}

export const connections = (name: string): Connection[] => {
  const listeners = [
    ...state.events.map(e => ({ ...e, source: 'events.json' })),
    ...state.quests.flatMap(q => q.steps.map(s => ({ ...s, source: `quest ${q.name}, step ${s.step}` })))
  ]

  return listeners
    .filter(l => l.trigger === name || l.trigger?.startsWith(`${name}-`))
    .map(l => ({
      item: l.trigger.slice(name.length + 1),
      source: l.source,
      actions: l.actions.map(describe)
    }))
}

export const blockWarnings = () => [...eventWarnings(PICKUP, roomBlocks().map(b => b.name)), ...roomBlocks().flatMap(({ name }) => {
  const found: string[] = []
  if (!connections(name).length)
    found.push(`Block ${name}: nothing listens for it, so clicking it does nothing.`)
  // entering a room raises its name
  if (state.rooms.some(r => r.name === name))
    found.push(`Block ${name}: it shares a room's name, so it also sets off that room's entry events.`)
  return [...found, ...eventWarnings(name, roomBlocks().map(b => b.name))]
})]

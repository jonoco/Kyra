/**
 * Editing events.json: the actions set off by clicking a block, or by dropping
 * an item on it. Events are global, found by the block's name alone.
 */
import { actionProblem, RawAction } from '../actionSchema'
import items from '../items'
import { state } from './state'
import { startChange } from './store'

type RawEvent = { trigger: string, actions: RawAction[] }

export const eventFor = (trigger: string) => state.events.find(e => e.trigger === trigger)

/** Triggers of this form are raised when an item is picked up from the room: "pickup-item" */
export const PICKUP = 'pickup'

/** The events set off by picking up items */
export const pickupEvents = () => blockEvents(PICKUP)

/** The events a block's name sets off */
export const blockEvents = (name: string) =>
  state.events.filter(e => e.trigger === name || e.trigger.startsWith(`${name}-`))

const asSaved = () => Object.fromEntries(state.events.map(e => [e.trigger, JSON.stringify(e.actions)]))

export const markEventsSaved = () => { state.savedEvents = asSaved() }

/** Triggers whose event differs from the file, including removed ones */
export const dirtyEvents = () => {
  const now = asSaved()
  return [...new Set([...Object.keys(now), ...Object.keys(state.savedEvents)])]
    .filter(trigger => now[trigger] !== state.savedEvents[trigger])
}

/** Make a change to the events as one undo step */
const change = (make: () => void) => {
  const done = startChange('blocks')
  make()
  done()
}

export const addEvent = (trigger: string) => change(() => {
  state.events.push({ trigger, actions: [{ type: 'say', value: { text: '' } }] })
})

export const removeEvent = (trigger: string) => change(() => {
  state.events = state.events.filter(e => e.trigger !== trigger)
})

export const addAction = (trigger: string, action: RawAction) => change(() => {
  eventFor(trigger).actions.push(action)
})

export const setAction = (trigger: string, index: number, value: unknown) => change(() => {
  eventFor(trigger).actions[index].value = value
})

export const moveAction = (trigger: string, index: number, by: number) => change(() => {
  const { actions } = eventFor(trigger)
  actions.splice(index + by, 0, ...actions.splice(index, 1))
})

export const removeAction = (trigger: string, index: number) => {
  // an event with nothing to do is no event
  if (eventFor(trigger).actions.length === 1) return removeEvent(trigger)

  change(() => { eventFor(trigger).actions.splice(index, 1) })
}

/** Rename a block's own events, without overwriting any; returns how many moved */
export const renameEvents = (from: string, to: string) => {
  let moved = 0
  for (const event of blockEvents(from)) {
    const trigger = to + event.trigger.slice(from.length)
    if (eventFor(trigger)) continue

    event.trigger = trigger
    moved++
  }
  return moved
}

/** Point every action that removes the block, in events and quests, at its new name */
export const renameBlockActions = (from: string, to: string) => {
  let renamed = 0
  const lists = [...state.events, ...state.quests.flatMap(q => q.steps)]
  for (const { type, value } of lists.flatMap(l => l.actions)) {
    if (type === 'killBlock' && value.block === from) {
      value.block = to
      renamed++
    }
  }
  return renamed
}

/** Why the game could not play an action's animation to the end */
export const animationProblem = ({ type, value }: RawAction) => {
  if (!['playAnim', 'sayAnim', 'togAnim'].includes(type)) return

  const animation = state.sprites.find(s => s.name === value.sprite)?.animations?.[value.animName]
  if (!animation) return `there is no animation "${value.animName}" of sprite "${value.sprite}"`
  // what follows waits for the animation to complete, which a looping one never does
  if (type === 'playAnim' && animation.loop)
    return `"${value.animName}" of "${value.sprite}" loops, so nothing after it would run (use togAnim)`
}

/**
 * Problems that would stop an event being saved, or break it in play
 *
 * @param blocks the blocks of the room, to check removals against; none to skip that
 */
const warningsOf = ({ trigger, actions }: RawEvent, blocks: string[] | null) =>
  actions.flatMap((action, i) => {
    const where = `${trigger}, action ${i + 1}`
    const problem = actionProblem(action) || animationProblem(action)
    if (problem) return [`${where}: ${problem}.`]
    // the game crashes removing a block that is not in the room
    if (blocks && action.type === 'killBlock' && !blocks.includes(action.value.block))
      return [`${where}: this room has no "${action.value.block}" block to remove.`]
    return []
  })

export const eventWarnings = (name: string, blocks: string[]) =>
  blockEvents(name).flatMap(event => warningsOf(event, blocks))

/** Problems with every event, wherever it is raised */
export const allEventWarnings = () => state.events.flatMap(event => warningsOf(event, null))


// What an event is connected to

/** Why this cannot be the trigger of a new event, if it cannot */
export const triggerProblem = (trigger: string) => {
  // the server accepts the same
  if (!/^\w[\w ]*(-\w+)?$/.test(trigger)) return 'use letters, numbers and spaces, and at most one hyphen, before an item'
  if (eventFor(trigger)) return `there is already an event for "${trigger}"`
}

export interface QuestLink {
  quest: string
  step: string
  /** the step's place in the quest */
  index: number
}

/** The quest steps that listen for a trigger as well */
export const linkedQuests = (trigger: string): QuestLink[] =>
  state.quests.flatMap(q => q.steps.flatMap((s, index) =>
    s.trigger === trigger ? [{ quest: q.name, step: s.step, index }] : []))

export interface BlockLink {
  block: string
  /** the first room it is in, as an index into the list of rooms */
  room: number
}

/** The blocks that raise a trigger: "name" when clicked, "name-item" when an item is dropped on it */
export const linkedBlocks = (trigger: string): BlockLink[] => {
  const [name, item] = trigger.split('-')
  if (item !== undefined && !Object.hasOwn(items, item)) return []

  const found: BlockLink[] = []
  const seen = new Set<string>()
  state.rooms.forEach((room, index) => {
    // an alternate often shares the room's blocks
    if (seen.has(room.keys.blocks)) return
    seen.add(room.keys.blocks)
    if (state.lists.blocks[room.keys.blocks].some(b => b.name === name)) found.push({ block: name, room: index })
  })
  return found
}

/** What sets off a trigger, when it is not a block or quest step that says so */
export const describeTrigger = (trigger: string) => {
  const room = state.rooms.find(r => r.name === trigger)
  if (room) return `Raised on entering ${room.label}.`
  if (trigger.startsWith(`${PICKUP}-`)) return `Raised on picking up ${trigger.slice(PICKUP.length + 1)} from the floor.`
  if (trigger.startsWith('step-')) return `Raised when the quest step ${trigger.slice(5)} completes.`
}

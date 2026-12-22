/**
 * Editing events.json: the actions set off by clicking a block, or by dropping
 * an item on it. Events are global, found by the block's name alone.
 */
import { actionProblem, RawAction } from '../actionSchema'
import { conditionsProblem, describe, typeOf } from '../conditions'
import type { EventCondition, RawCondition, RoomCondition, ItemCondition, StepCondition } from '../conditions'
import items from '../items'
import { registry } from './registry'
import { state } from './state'
import { startChange } from './store'

type RawEvent = { trigger: string, conditions?: RawCondition[], actions: RawAction[] }

/** The events of a trigger, one for each case: they differ by their conditions */
export const eventsFor = (trigger: string) => state.events.filter(e => e.trigger === trigger)

/** The `n`th event of a trigger */
export const eventFor = (trigger: string, n = 0) => eventsFor(trigger)[n]

/** Triggers of this form are raised when an item is picked up from the room: "pickup-item" */
export const PICKUP = 'pickup'

/** The events set off by picking up items */
export const pickupEvents = () => blockEvents(PICKUP)

/** The events a block's name sets off */
export const blockEvents = (name: string) =>
  state.events.filter(e => e.trigger === name || e.trigger.startsWith(`${name}-`))

const asSaved = () => {
  const saved: Record<string, string> = {}
  for (const { trigger, conditions, actions } of state.events) {
    saved[trigger] = JSON.stringify([...JSON.parse(saved[trigger] ?? '[]'), { conditions: conditions?.length ? conditions : undefined, actions }])
  }
  return saved
}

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

/** Remove the `n`th event of a trigger */
export const removeEvent = (trigger: string, n = 0) => change(() => {
  state.events.splice(state.events.indexOf(eventFor(trigger, n)), 1)
})

export const addAction = (trigger: string, action: RawAction, n = 0) => change(() => {
  eventFor(trigger, n).actions.push(action)
})

export const setAction = (trigger: string, index: number, value: unknown, n = 0) => change(() => {
  eventFor(trigger, n).actions[index].value = value
})

export const moveAction = (trigger: string, index: number, by: number, n = 0) => change(() => {
  const { actions } = eventFor(trigger, n)
  actions.splice(index + by, 0, ...actions.splice(index, 1))
})

export const removeAction = (trigger: string, index: number, n = 0) => {
  // an event with nothing to do is no event
  if (eventFor(trigger, n).actions.length === 1) return removeEvent(trigger, n)

  change(() => { eventFor(trigger, n).actions.splice(index, 1) })
}

export const addCondition = (trigger: string, n: number, condition: RawCondition) => change(() => {
  const event = eventFor(trigger, n)
  event.conditions = [...event.conditions ?? [], condition]
})

export const setCondition = (trigger: string, n: number, index: number, condition: RawCondition) => change(() => {
  eventFor(trigger, n).conditions[index] = condition
})

export const removeCondition = (trigger: string, n: number, index: number) => change(() => {
  const event = eventFor(trigger, n)
  event.conditions.splice(index, 1)
  if (!event.conditions.length) delete event.conditions
})

/** Rename a block's own events, without overwriting any; returns how many moved */
export const renameEvents = (from: string, to: string) => {
  let moved = 0
  for (const trigger of new Set(blockEvents(from).map(e => e.trigger))) {
    const renamed = to + trigger.slice(from.length)
    if (eventFor(renamed)) continue

    for (const event of eventsFor(trigger)) {
      event.trigger = renamed
      moved++
    }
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

/** What is odd about conditions that would still be saved: they name something the game has not got */
export const conditionWarnings = (conditions: RawCondition[] | undefined, owner?: string) => {
  const problem = conditionsProblem(conditions, owner)
  if (problem) return [problem]

  const reg = registry()
  return (conditions ?? []).flatMap((condition): string[] => {
    switch (typeOf(condition)) {
      case 'event': {
        const { event } = condition as EventCondition
        return reg.has(event) ? [] : [`nothing raises "${event}", so its count stays 0`]
      }
      case 'room':
        return (condition as RoomCondition).rooms.filter(r => !state.rooms.some(room => room.name === r)).map(r => `there is no room "${r}"`)
      case 'item':
        return Object.hasOwn(items, (condition as ItemCondition).item) ? [] : [`there is no item "${(condition as ItemCondition).item}"`]
      default: {
        const { quest = owner, step } = condition as StepCondition
        const found = state.quests.find(q => q.name === quest)
        if (!found) return [`there is no quest "${quest}"`]
        return found.steps.some(s => s.step === step) ? [] : [`quest ${quest} has no step "${step}"`]
      }
    }
  })
}

/**
 * Problems that would stop an event being saved, or break it in play
 *
 * @param blocks the blocks of the room, to check removals against; none to skip that
 */
const warningsOf = (event: RawEvent, blocks: string[] | null) => {
  const { trigger, actions, conditions } = event
  const cases = eventsFor(trigger)
  const name = cases.length > 1 ? `${trigger} (event ${cases.indexOf(event) + 1})` : trigger

  return [
    ...conditionWarnings(conditions).map(w => `${name}: condition: ${w}.`),
    ...actions.flatMap((action, i) => {
      const where = `${name}, action ${i + 1}`
      const problem = actionProblem(action) || animationProblem(action)
      if (problem) return [`${where}: ${problem}.`]
      // the game crashes removing a block that is not in the room
      if (blocks && action.type === 'killBlock' && !blocks.includes(action.value.block))
        return [`${where}: this room has no "${action.value.block}" block to remove.`]
      return []
    })
  ]
}

export const eventWarnings = (name: string, blocks: string[]) =>
  blockEvents(name).flatMap(event => warningsOf(event, blocks))

/** Problems with every event, wherever it is raised */
export const allEventWarnings = () => {
  const reg = registry()
  return state.events.flatMap(event => [
    ...reg.has(event.trigger) ? [] : [`${event.trigger}: nothing raises it, so it never runs.`],
    ...warningsOf(event, null)
  ])
}


// What an event is connected to

/** Why this cannot be the trigger of a new event, if it cannot */
export const triggerProblem = (trigger: string) => {
  // the server accepts the same
  if (!/^\w[\w ]*(-\w+)?$/.test(trigger)) return 'use letters, numbers and spaces, and at most one hyphen, before an item'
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

/** A short account of when an event applies, for lists */
export const whenOf = (event: RawEvent) =>
  event.conditions?.length ? event.conditions.map(c => describe(c)).join(' and ') : 'always'

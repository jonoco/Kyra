/**
 * Editing events.json: the actions set off by clicking a block, or by dropping
 * an item on it. Events are global, found by the block's name alone.
 */
import { actionProblem, RawAction } from '../actionSchema'
import { state } from './state'
import { startChange } from './store'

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

/** Problems that would stop an event being saved, or break it in play */
export const eventWarnings = (name: string, blocks: string[]) => blockEvents(name).flatMap(({ trigger, actions }) =>
  actions.flatMap((action, i) => {
    const where = `${trigger}, action ${i + 1}`
    const problem = actionProblem(action) || animationProblem(action)
    if (problem) return [`${where}: ${problem}.`]
    // the game crashes removing a block that is not in the room
    if (action.type === 'killBlock' && !blocks.includes(action.value.block))
      return [`${where}: this room has no "${action.value.block}" block to remove.`]
    return []
  }))

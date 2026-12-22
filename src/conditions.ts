/**
 * Conditions: what must be true of the game for an event or quest step to act.
 * An event or step has a list of them, and all must hold; an empty list always
 * holds. To allow either of two things, write two events.
 *
 * Conditions are looked at when the event is raised, after it has been counted,
 * so "event pickup-garnet == 1" holds for the first pickup only.
 */
import { eventCount, isStepComplete } from './state/GameState'
import type { GameState } from './state/GameState'

export const COMPARISONS = ['==', '!=', '<', '<=', '>', '>='] as const
export type Comparison = typeof COMPARISONS[number]

/** Whether a quest step is complete. The quest is the step's own unless one is named; the type may be left out */
export interface StepCondition { type?: 'step', quest?: string, step: string, complete: boolean }
/** How many times an event has been raised, this time included */
export interface EventCondition { type: 'event', event: string, op: Comparison, count: number }
/** Whether the player is in any of the rooms (or in none of them) */
export interface RoomCondition { type: 'room', rooms: string[], is: boolean }
/** Whether the player has the item, in the inventory or held (or does not) */
export interface ItemCondition { type: 'item', item: string, has: boolean }

export type RawCondition = StepCondition | EventCondition | RoomCondition | ItemCondition

export type ConditionType = NonNullable<RawCondition['type']>
export const CONDITION_TYPES: ConditionType[] = ['step', 'event', 'room', 'item']

export const typeOf = (condition: RawCondition): ConditionType => condition.type ?? 'step'

const compare = (value: number, op: Comparison, count: number) => {
  switch (op) {
    case '==': return value === count
    case '!=': return value !== count
    case '<': return value < count
    case '<=': return value <= count
    case '>': return value > count
    case '>=': return value >= count
  }
}

/**
 * Whether a condition holds. `owner` is the quest a step condition means when
 * it names none, which is the quest the condition is written in.
 */
export const isMet = (condition: RawCondition, state: GameState, owner?: string): boolean => {
  switch (condition.type ?? 'step') {
    case 'step': {
      const { quest = owner, step, complete } = condition as StepCondition
      return isStepComplete(state, quest, step) === complete
    }
    case 'event': {
      const { event, op, count } = condition as EventCondition
      return compare(eventCount(state, event), op, count)
    }
    case 'room': {
      const { rooms, is } = condition as RoomCondition
      return rooms.includes(state.player.room) === is
    }
    case 'item': {
      const { item, has } = condition as ItemCondition
      return (state.inventory.includes(item) || state.held === item) === has
    }
  }
}

/** Whether every condition holds */
export const conditionsMet = (conditions: RawCondition[] | undefined, state: GameState, owner?: string) =>
  (conditions ?? []).every(condition => isMet(condition, state, owner))

/** A condition in words, for the editor and for logs */
export const describe = (condition: RawCondition, owner?: string): string => {
  switch (condition.type ?? 'step') {
    case 'step': {
      const { quest = owner, step, complete } = condition as StepCondition
      return `${quest}/${step} is ${complete ? 'complete' : 'not complete'}`
    }
    case 'event': {
      const { event, op, count } = condition as EventCondition
      return `${event} raised ${op} ${count}`
    }
    case 'room': {
      const { rooms, is } = condition as RoomCondition
      return `player is ${is ? 'in' : 'not in'} ${rooms.join(' or ')}`
    }
    case 'item': {
      const { item, has } = condition as ItemCondition
      return `player ${has ? 'has' : 'does not have'} ${item}`
    }
  }
}

const isName = (value: unknown) => typeof value === 'string' && value.length > 0

/**
 * What is wrong with a condition, if anything. `owner` is whether the condition
 * is written in a quest, which lets a step condition leave the quest out.
 * `steps` are the steps that exist, for the quest's own; when given, a step
 * condition on the owner quest is checked against them.
 */
export const conditionProblem = (condition: RawCondition, owner?: string, steps?: string[]): string | undefined => {
  if (typeof condition !== 'object' || condition === null) return 'a condition must be an object'

  switch (condition.type ?? 'step') {
    case 'step': {
      const { quest, step, complete } = condition as StepCondition
      if (!isName(step)) return 'a step condition needs a step'
      if (typeof complete !== 'boolean') return 'a step condition needs complete to be true or false'
      if (quest === undefined && !owner) return 'a step condition outside a quest needs a quest'
      if (quest !== undefined && !isName(quest)) return 'a step condition has an unusable quest'
      if ((quest === undefined || quest === owner) && steps && !steps.includes(step))
        return `a condition names step "${step}", which this quest lacks`
      return
    }
    case 'event': {
      const { event, op, count } = condition as EventCondition
      if (!isName(event)) return 'an event condition needs an event'
      if (!COMPARISONS.includes(op)) return `an event condition needs a comparison, one of ${COMPARISONS.join(' ')}`
      if (!Number.isInteger(count) || count < 0) return 'an event condition needs a count of 0 or more'
      return
    }
    case 'room': {
      const { rooms, is } = condition as RoomCondition
      if (!Array.isArray(rooms) || !rooms.length || !rooms.every(isName)) return 'a room condition needs a list of rooms'
      if (typeof is !== 'boolean') return 'a room condition needs is to be true or false'
      return
    }
    case 'item': {
      const { item, has } = condition as ItemCondition
      if (!isName(item)) return 'an item condition needs an item'
      if (typeof has !== 'boolean') return 'an item condition needs has to be true or false'
      return
    }
    default:
      return `there is no condition type "${(condition as { type: string }).type}"`
  }
}

/** The first problem in a list of conditions, or in the list itself */
export const conditionsProblem = (conditions: unknown, owner?: string, steps?: string[]) => {
  if (conditions === undefined) return
  if (!Array.isArray(conditions)) return 'conditions must be a list'
  for (const condition of conditions) {
    const problem = conditionProblem(condition, owner, steps)
    if (problem) return problem
  }
}

/**
 * Everything about the game that has to survive saving and loading, as plain
 * data: no Phaser objects and no references, so it can be written out as JSON.
 * What the world looks like is built from this state and the game's definitions
 * (rooms.json, quests.json and the like), which are never changed.
 *
 * Changes are made through the functions below, so there is one place to see
 * what can happen to the state.
 */

import type { RoomState } from './rooms'

export interface GameState {
  /** how many times each event has been raised, by trigger, whether or not anything listens for it */
  events: Record<string, number>
  /** the quest steps that are complete, as "quest/step" */
  completedSteps: string[]
  /** what has happened to each room, by name; a room that has had nothing happen has none */
  rooms: Record<string, RoomState>
  /** modMeta changes to sprite definitions: sprite, then property */
  spriteMeta: Record<string, Record<string, unknown>>
  /** togAnim changes to whether an animation starts by itself, by "sprite/animation" */
  animationStart: Record<string, boolean>
}

export const createGameState = (): GameState => ({
  events: {},
  completedSteps: [],
  rooms: {},
  spriteMeta: {},
  animationStart: {}
})


// Events

/** Note that an event was raised, and return how many times it has been */
export const recordEvent = (state: GameState, trigger: string): number => {
  // an own property, so that a trigger named "constructor" is counted like any other
  const count = (Object.hasOwn(state.events, trigger) ? state.events[trigger] : 0) + 1
  state.events[trigger] = count
  return count
}

/** How many times an event has been raised */
export const eventCount = (state: GameState, trigger: string): number =>
  Object.hasOwn(state.events, trigger) ? state.events[trigger] : 0


// Quests

/** Step names repeat between quests, so a step is always identified with its quest */
export const stepId = (quest: string, step: string) => `${quest}/${step}`

export const isStepComplete = (state: GameState, quest: string, step: string) =>
  state.completedSteps.includes(stepId(quest, step))

/** Mark a step complete; false if it already was */
export const completeStep = (state: GameState, quest: string, step: string): boolean => {
  if (isStepComplete(state, quest, step)) return false

  state.completedSteps.push(stepId(quest, step))
  return true
}

/**
 * Where saves are kept: a few slots in the browser's local storage, which
 * outlast the page. The storage is passed in so that it can be tried without a
 * browser.
 */
import { createSave, parseSave, SaveError } from './save'
import type { SaveData } from './save'
import type { GameState } from './GameState'

/** The slot the game saves to by itself, on entering a room, and the ones the player saves to */
export const SLOTS = ['auto', 'slot1', 'slot2', 'slot3'] as const
export type Slot = typeof SLOTS[number]

export const slotLabel = (slot: Slot) => slot === 'auto' ? 'the autosave' : `slot ${slot.slice(4)}`

const key = (slot: Slot) => {
  if (!SLOTS.includes(slot)) throw new SaveError(`there is no save slot "${slot}"`)
  return `kyra.save.${slot}`
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

export const writeSave = (store: Store, slot: Slot, state: GameState, now = new Date()): SaveData => {
  const save = createSave(state, now)
  try {
    store.setItem(key(slot), JSON.stringify(save))
  } catch (error) {
    // storage may be full, or turned off
    throw new SaveError(`the browser would not keep it (${error instanceof Error ? error.message : error})`)
  }
  return save
}

/** The save in a slot, or null if nothing has been saved there */
export const readSave = (store: Store, slot: Slot): SaveData | null => {
  const text = store.getItem(key(slot))
  return text === null ? null : parseSave(text)
}

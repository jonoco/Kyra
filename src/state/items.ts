/**
 * Items: those on the floor of a room, in the inventory, and the one held on
 * the cursor. An item is only its name; where it appears is worked out from
 * this, so there is nothing in the state to fall out of step with what is shown.
 */
import { stateOf } from './rooms'
import type { GameState } from './GameState'

export const INVENTORY_SIZE = 10

/**
 * The items on the floor of a room, which are the room's from the first time it
 * is looked at. They are the state's own objects, and stand for the items
 * until they are picked up.
 *
 * @param fallback the items the room has as defined, until the floor has been changed
 */
export const floorItems = (state: GameState, room: string, fallback: ItemData[]): ItemData[] => {
  const here = stateOf(state, room)
  here.items ??= structuredClone(fallback)
  return here.items
}

/** Put an item on the floor, and return the entry that stands for it */
export const putFloorItem = (state: GameState, room: string, name: string, x: number, y: number): ItemData => {
  const item = { name, x, y }
  const here = stateOf(state, room)
  ;(here.items ??= []).push(item)
  return item
}

/** Remove the last item of a name from the floor, if there is one */
export const removeFloorItem = (state: GameState, room: string, name: string): boolean => {
  const items = stateOf(state, room).items ?? []
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].name === name) {
      items.splice(i, 1)
      return true
    }
  }
  return false
}

/**
 * Take an item from the floor onto the cursor. If one was held, it is let go of.
 *
 * @param item the entry for the item, as given by floorItems
 * @returns the item that was held, if any, for the caller to put down
 */
export const takeFloorItem = (state: GameState, room: string, item: ItemData): string | null => {
  const items = stateOf(state, room).items ?? []
  const at = items.indexOf(item)
  if (at < 0) throw new Error(`there is no ${item.name} on the floor of ${room} to take`)

  items.splice(at, 1)
  const previous = state.held
  state.held = item.name
  return previous
}

/** Put the held item on the floor */
export const dropHeldItem = (state: GameState, room: string, x: number, y: number): ItemData => {
  if (!state.held) throw new Error('nothing is held')

  const item = putFloorItem(state, room, state.held, x, y)
  state.held = null
  return item
}

/**
 * Swap the held item with what is in a slot of the inventory. A slot that is
 * empty takes the held item, and an empty hand takes what is in the slot.
 */
export const swapWithSlot = (state: GameState, slot: number) => {
  if (!Number.isInteger(slot) || slot < 0 || slot >= INVENTORY_SIZE) throw new Error(`there is no inventory slot ${slot}`)

  const held = state.held
  state.held = state.inventory[slot]
  state.inventory[slot] = held
}

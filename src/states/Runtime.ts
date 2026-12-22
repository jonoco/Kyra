/**
 * What is going on in the game right now, which is not part of a save: the
 * actions waiting to run, a speech being said, a door being gone through.
 * None of it means anything once the game is loaded afresh, so loading starts
 * this over (Game.resetRuntime). What a save does hold is in GameState.
 */
import ActionQueue from '../ActionQueue'
import { Action } from '../Action'
import Door from '../Door'

export default class Runtime {
  /** the actions waiting to run, and the one running */
  queue: ActionQueue<Action>
  /** true from leaving one room until the next one is open */
  changingRoom = false
  /** the door being gone through */
  door: Door = null
  /** the room being left, while changing rooms */
  previousRoom: RoomData = null
  /** called when what is being said is finished */
  speechDone: () => void = null
  speechEvent: Phaser.TimerEvent = null
  talkingSprite: Phaser.Sprite = null
  /** set on entering a room in play, until the game is saved once what the entry set off is done */
  autosave = false

  constructor (execute: (action: Action, finish: () => void) => void) {
    this.queue = new ActionQueue<Action>(execute)
  }
}

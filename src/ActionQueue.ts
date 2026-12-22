/**
 * Runs actions one at a time, in the order they were added.
 *
 * The queue stays busy until the running action calls `finish`, which it must do
 * exactly once; further calls (e.g. from a leftover animation listener) are ignored.
 */
export default class ActionQueue<T> {
  private pending: T[] = []
  private running: object = null
  private execute: (action: T, finish: () => void) => void

  constructor (execute: (action: T, finish: () => void) => void) {
    this.execute = execute
  }

  /** number of actions waiting to run */
  get length () {
    return this.pending.length
  }

  /** true while an action is running */
  get busy () {
    return this.running !== null
  }

  add (actions: T[]) {
    this.pending.push(...actions)
  }

  /** Start the next action, unless one is already running */
  next () {
    if (this.busy || !this.pending.length) return

    const token = {}
    this.running = token

    this.execute(this.pending.shift(), () => {
      if (this.running !== token) return

      this.running = null
      this.next()
    })
  }

  /** Drop everything, including the running action */
  clear () {
    this.pending = []
    this.running = null
  }
}

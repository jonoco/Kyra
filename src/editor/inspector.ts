/**
 * The right hand panel, which shows the events of a block or the step of a quest
 */
import { element } from './dom'

const panel = element('inspector')

/** what the panel was last built from: it is only rebuilt when this changes, so that typing keeps its focus */
let shown = ''

/** Build the panel's contents, unless they are already on show */
export const showInspector = (signature: string, build: () => Node[]) => {
  if (signature === shown) return

  shown = signature
  panel.replaceChildren(...build())
}

/** Note what a field now shows, without rebuilding the panel under the user */
export const keepInspector = (signature: string) => { shown = signature }

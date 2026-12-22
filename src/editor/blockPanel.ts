/**
 * The side panel's controls for blocks
 */
import { addBlock, nameProblem, removeBlock, renameBlock, roomBlocks, selectedBlock } from './blocks'
import { layersChanged, selectRegion } from './controls'
import { element, message } from './dom'
import { showEvents } from './eventPanel'
import { renameBlockActions, renameEvents } from './events'
import { renameTriggers } from './quests'
import { state } from './state'
import { Rect, startChange, tidyRect } from './store'

const nameInput = element<HTMLInputElement>('blockName')

const FIELDS: Record<string, keyof Rect> =
  { blockX: 'x', blockY: 'y', blockWidth: 'width', blockHeight: 'height' }

/** Show the current room's blocks and the selected one's details */
export const listBlocks = () => {
  element('blockList').replaceChildren(...roomBlocks().map(block => {
    const button = document.createElement('button')
    button.textContent = block.name
    button.setAttribute('aria-pressed', String(block.name === state.selected))
    button.addEventListener('click', () => selectRegion(block.name))
    return button
  }))
  element('blockAdd').setAttribute('aria-pressed', String(state.drawing !== null))
  showEvents()

  const block = selectedBlock()
  element('blockDetails').hidden = !block
  if (!block) return

  nameInput.value = block.name
  for (const [id, field] of Object.entries(FIELDS)) element<HTMLInputElement>(id).value = String(block[field])
}

export const deleteSelectedBlock = () => {
  const block = selectedBlock()
  if (!block) return

  removeBlock(block.name)
  layersChanged()
}

/** Finish drawing a new block */
export const placeBlock = (rect: Rect) => {
  addBlock(rect)
  state.drawing = null
  layersChanged()
  // the name is what connects it, so ask for that straight away
  nameInput.select()
  message('Name the block: events listen for it by name.')
}

element('blockAdd').addEventListener('click', () => {
  state.drawing = state.drawing === null ? '' : null
  state.selected = null
  message(state.drawing === null ? '' : 'Drag on the room to draw the block.')
  layersChanged()
})

element('blockDelete').addEventListener('click', deleteSelectedBlock)

nameInput.addEventListener('change', () => {
  const block = selectedBlock()
  const name = nameInput.value.trim()
  if (!block || name === block.name) return

  const problem = nameProblem(name, block.name)
  if (problem) {
    nameInput.value = block.name
    return message(`Not renamed: ${problem}.`)
  }

  const old = block.name
  // things refer to a block by name, so another block of the old name keeps them
  const others = Object.values(state.lists.blocks).flat().some(b => b !== block && b.name === old)

  const done = startChange('blocks')
  renameBlock(block, name)
  const moved = others ? [0, 0, 0] : [renameEvents(old, name), renameTriggers(old, name), renameBlockActions(old, name)]
  done()

  const [events, steps, actions] = moved
  const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
  message(others ? `Renamed. Another block is still called "${old}", so what refers to it was left alone.`
    : events + steps + actions ? `Renamed, and updated ${plural(events, 'event')}, ${plural(steps, 'quest step')} and ${plural(actions, 'block removal')}.` : '')
  layersChanged()
})

nameInput.addEventListener('keydown', event => { if (event.key === 'Enter') nameInput.blur() })

for (const [id, field] of Object.entries(FIELDS)) {
  element<HTMLInputElement>(id).addEventListener('change', event => {
    const block = selectedBlock()
    const value = Math.round(Number((event.target as HTMLInputElement).value))
    if (!block || !Number.isFinite(value)) return

    const done = startChange('blocks')
    block[field] = value
    tidyRect(block)
    done()
    layersChanged()
  })
}

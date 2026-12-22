/**
 * The side panel's controls for blocks
 */
import { addBlock, connections, nameProblem, removeBlock, renameBlock, roomBlocks, selectedBlock } from './blocks'
import { layersChanged, selectRegion } from './controls'
import { element, message } from './dom'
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

  const block = selectedBlock()
  element('blockDetails').hidden = !block
  if (!block) return

  nameInput.value = block.name
  for (const [id, field] of Object.entries(FIELDS)) element<HTMLInputElement>(id).value = String(block[field])

  const found = connections(block.name)
  element('blockEvents').replaceChildren(...found.map(({ item, source, actions }) => {
    const entry = document.createElement('div')
    const title = document.createElement('strong')
    title.textContent = item ? `Dropping ${item} on it` : 'Clicking it'
    const origin = document.createElement('small')
    origin.textContent = source
    const list = document.createElement('ol')
    list.append(...actions.map(text => Object.assign(document.createElement('li'), { textContent: text })))
    entry.append(title, origin, list)
    return entry
  }))
  if (!found.length) element('blockEvents').textContent = `No event or quest step listens for "${block.name}".`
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
  const lost = connections(old).length
  renameBlock(block, name)
  message(lost ? `Renamed. What listened for "${old}" still does, and no longer reaches this block.` : '')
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

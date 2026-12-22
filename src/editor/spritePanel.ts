/**
 * The side panel's controls for the sprites and items of a room
 */
import { layersChanged } from './controls'
import { drawCursor } from './render'
import { element, message } from './dom'
import { defOf, hiddenInGame, isAnimated, setOnArt } from './spriteArt'
import {
  addItem, addSprite, endNudge, itemKey, itemNames, itemProblem, LAYERS, PlacedSprite, removeSelected,
  roomItems, roomSprites, selectedPlaced, selection, setLayer, setPosition, spriteKey, spriteProblem, unplacedSprites
} from './sprites'
import { state } from './state'

const nameField = element<HTMLInputElement>('spriteName')
const itemField = element<HTMLInputElement>('itemName')
const layerSelect = element<HTMLSelectElement>('placedLayer')
const previewSelect = element<HTMLSelectElement>('placedPreview')

const choose = (key: string) => () => { endNudge(); state.selected = key; layersChanged() }

const listButton = (text: string, key: string, title = '') => {
  const button = document.createElement('button')
  button.textContent = text
  button.title = title
  button.setAttribute('aria-pressed', String(key === state.selected))
  button.addEventListener('click', choose(key))
  return button
}

// art arrives after the first draw
setOnArt(() => {
  if (state.mode === 'sprites' && state.room) drawCursor()
  // the frames of a sheet are known once it has loaded
  else if (state.mode === 'animations' || state.mode === 'frames') layersChanged()
})

// the animation loop: sprites that move are drawn again as time passes
let frame = 0
const animate = () => {
  frame = 0
  if (state.mode !== 'sprites' || !state.room) return

  if (roomSprites().some(s => { const d = defOf(s.name); return d && isAnimated(d) })) {
    drawCursor()
    frame = requestAnimationFrame(animate)
  }
}

/** Show the room's sprites and items, and the details of the selected one */
export const listPlaced = () => {
  if (state.mode !== 'sprites') return

  element('spriteList').replaceChildren(...roomSprites().map(s => {
    const def = defOf(s.name)
    const hidden = def && hiddenInGame(def)
    return listButton(`${def ? '' : '⚠ '}${s.name}${hidden ? ' (hidden)' : ''}`, spriteKey(s.name), hidden ? 'Hidden until an action shows it' : '')
  }))
  element('itemList').replaceChildren(...roomItems().map((item, i) => listButton(item.name, itemKey(i))))

  // what can be added, for typing to search
  element('spriteNames').replaceChildren(...unplacedSprites().map(n => new Option(n)))
  element('itemNames').replaceChildren(...itemNames().map(n => new Option(n)))

  const found = selection()
  const placed = selectedPlaced()
  element('placedDetails').hidden = !placed
  if (placed) {
    const isSprite = found.kind === 'sprite'
    element('placedTitle').textContent = `${isSprite ? 'Sprite' : 'Item'} ${placed.name}`
    element<HTMLInputElement>('placedX').value = String(placed.x)
    element<HTMLInputElement>('placedY').value = String(placed.y)
    element('placedLayerField').hidden = !isSprite
    element('placedPreviewField').hidden = !isSprite

    if (isSprite) {
      layerSelect.value = (placed as PlacedSprite).layer ?? ''
      const def = defOf(placed.name)
      const names = Object.keys(def?.animations ?? {})
      element('placedPreviewField').hidden = !names.length
      previewSelect.replaceChildren(
        new Option('as the game starts it', '__default', false, state.preview[placed.name] === undefined),
        new Option('first frame, still', '', false, state.preview[placed.name] === ''),
        ...names.map(n => new Option(n, n, false, state.preview[placed.name] === n)))
      element('placedNote').textContent = def?.reverse ? 'Reversed: the position is the middle of the sprite.' : ''
    } else {
      element('placedNote').textContent = ''
    }
  }

  cancelAnimationFrame(frame)
  animate()
}

const addFrom = (field: HTMLInputElement, problem: (name: string) => string | undefined, add: (name: string) => void) => {
  const name = field.value.trim()
  if (!name) return

  const wrong = problem(name)
  if (wrong) return message(`Not added: ${wrong}.`)

  add(name)
  field.value = ''
  message('')
  layersChanged()
}

element('spriteAdd').addEventListener('click', () => addFrom(nameField, spriteProblem, addSprite))
element('itemAdd').addEventListener('click', () => addFrom(itemField, itemProblem, addItem))
for (const [field, add] of [[nameField, 'spriteAdd'], [itemField, 'itemAdd']] as const) {
  field.addEventListener('keydown', event => { if (event.key === 'Enter') element(add).click() })
}

element('placedDelete').addEventListener('click', () => { endNudge(); removeSelected(); layersChanged() })

for (const id of ['placedX', 'placedY']) {
  element<HTMLInputElement>(id).addEventListener('change', () => {
    endNudge()
    setPosition(Number(element<HTMLInputElement>('placedX').value), Number(element<HTMLInputElement>('placedY').value))
    layersChanged()
  })
}

layerSelect.addEventListener('change', () => {
  endNudge()
  setLayer(layerSelect.value as typeof LAYERS[number] | '')
  layersChanged()
})

previewSelect.addEventListener('change', () => {
  const placed = selectedPlaced()
  if (!placed) return

  if (previewSelect.value === '__default') delete state.preview[placed.name]
  else state.preview[placed.name] = previewSelect.value
  layersChanged()
})

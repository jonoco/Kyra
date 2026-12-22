/**
 * The controls for a sprite's animations: the side panel picks the sprite and
 * animation, and the right hand panel edits it, with a preview
 */
import { RawAnimation } from '../spriteSchema'
import {
  addAnimation, addFrame, animatable, frameNames, moveFrame, nameProblem, removeAnimation, removeFrame, renameAnimation,
  repeatFrame, selectedAnimation, selectedDef, setFrame, setLoop, setSpeed, setStart, setStartFrame, sharers, usesOf
} from './animations'
import { layersChanged } from './controls'
import { element, message } from './dom'
import { keepInspector, showInspector } from './inspector'
import { artOf, Frame, hiddenInGame } from './spriteArt'
import { state } from './state'
import { drawSheet } from './sheetView'
import { button, create, options } from './widgets'

const spriteSelect = element<HTMLSelectElement>('animSprite')
const nameField = element<HTMLInputElement>('animName')

const signature = () => JSON.stringify(['animations', state.selected, state.animation, selectedDef(),
  Boolean(selectedDef() && artOf(selectedDef()))])

const restructure = (change: () => void) => { change(); layersChanged() }
const keep = (change: () => void) => { change(); keepInspector(signature()); layersChanged() }

/** A picture of one frame, scaled to fit */
const thumbnail = (frame: Frame, image: HTMLImageElement, size: number) => {
  const canvas = create('canvas', { className: 'thumb' })
  const scale = Math.max(1, Math.floor(Math.min(size / frame.sw, size / frame.sh)))
  canvas.width = frame.sw * scale
  canvas.height = frame.sh * scale
  const context = canvas.getContext('2d')
  context.imageSmoothingEnabled = false
  context.drawImage(image, frame.x, frame.y, frame.w, frame.h, frame.ox * scale, frame.oy * scale, frame.w * scale, frame.h * scale)
  return canvas
}

// The preview plays the animation being edited
let preview: HTMLCanvasElement = null
let previewFrame = 0
const drawPreview = () => {
  previewFrame = 0
  const def = selectedDef()
  const animation = selectedAnimation()
  if (state.mode !== 'animations' || !preview?.isConnected || !def) return

  const art = artOf(def)
  const context = preview.getContext('2d')
  context.clearRect(0, 0, preview.width, preview.height)
  if (art && animation?.frames.length) {
    const time = performance.now()
    let index = Math.floor(time / 1000 * animation.speed)
    // one that does not loop plays through, then holds its last frame for a moment
    index = animation.loop ? index % animation.frames.length : Math.min(index % (animation.frames.length + 6), animation.frames.length - 1)
    const frame = art.frames[animation.frames[index]]
    if (frame) {
      const scale = Math.max(1, Math.floor(Math.min(preview.width / frame.sw, preview.height / frame.sh)))
      context.imageSmoothingEnabled = false
      context.drawImage(art.image, frame.x, frame.y, frame.w, frame.h,
        Math.round((preview.width - frame.sw * scale) / 2) + frame.ox * scale, Math.round((preview.height - frame.sh * scale) / 2) + frame.oy * scale,
        frame.w * scale, frame.h * scale)
    }
  }
  previewFrame = requestAnimationFrame(drawPreview)
}

const field = (label: string, control: Node) => create('label', { className: 'field' }, label, control)

const frameRow = (animation: RawAnimation, names: string[], index: number, name: string) => {
  const def = selectedDef()
  const art = artOf(def)
  const frame = art?.frames[name]

  return create('div', { className: 'row frame' },
    create('small', {}, String(index + 1)),
    frame ? thumbnail(frame, art.image, 40) : create('span', { className: 'thumb missing' }, '?'),
    create('select', {
      title: 'The frame',
      onchange: event => keep(() => setFrame(index, (event.target as HTMLSelectElement).value))
    }, ...options(names, name)),
    button('↑', 'Earlier', () => restructure(() => moveFrame(index, -1)), index === 0),
    button('↓', 'Later', () => restructure(() => moveFrame(index, 1)), index === animation.frames.length - 1),
    button('⧉', 'Show this frame twice, holding it longer', () => restructure(() => repeatFrame(index))),
    button('×', 'Remove this frame', () => restructure(() => removeFrame(index))))
}

const build = () => {
  const def = selectedDef()
  if (!def) return [create('p', {}, 'Choose a sprite with a sheet of frames.')]

  const names = frameNames(def)
  const animation = selectedAnimation()
  const others = sharers(def)

  const nodes: Node[] = [
    create('h1', {}, def.name),
    ...others.length ? [create('p', { className: 'warning' }, `Its sheet is shared with ${others.join(', ')}.`)] : [],
    ...hiddenInGame(def) ? [create('p', {}, 'The game hides this sprite until an action shows it.')] : []
  ]

  const startFrame = create('select', {
    title: 'The frame shown while no animation is playing',
    onchange: event => keep(() => setStartFrame((event.target as HTMLSelectElement).value))
  }, new Option('first frame of the sheet', ''), ...options(names, def.startFrame ?? ''))
  startFrame.value = def.startFrame ?? ''
  nodes.push(create('section', {}, field('Resting frame', startFrame)))

  if (!animation) return [...nodes, create('p', {}, 'Select an animation, or add one in the side panel.')]

  preview = create('canvas', { className: 'preview', width: 160, height: 120 })
  const nameInput = create('input', { type: 'text', value: animation.name, maxLength: 40, spellcheck: false })
  nameInput.addEventListener('change', () => {
    const next = nameInput.value.trim()
    const problem = next === animation.name ? undefined : nameProblem(next, animation.name)
    if (problem) {
      nameInput.value = animation.name
      return message(`Not renamed: ${problem}.`)
    }
    if (next !== animation.name) restructure(() => renameAnimation(next))
  })

  const speed = create('input', { type: 'number', min: '1', max: '60', value: String(animation.speed) })
  speed.addEventListener('change', () => keep(() => setSpeed(Math.min(60, Math.max(1, Math.round(Number(speed.value)) || 1)))))

  const check = (label: string, title: string, checked: boolean, set: (value: boolean) => void) => {
    const box = create('input', { type: 'checkbox', checked })
    box.addEventListener('change', () => restructure(() => set(box.checked)))
    return create('label', { className: 'check', title }, box, label)
  }

  const added = create('select', { title: 'A frame to add to the end' }, new Option('add a frame…', ''), ...options(names))
  added.addEventListener('change', () => { if (added.value) restructure(() => addFrame(added.value)) })

  return [
    ...nodes,
    create('section', {},
      create('h2', {}, `Animation ${animation.name}`),
      preview,
      field('Name', nameInput),
      field('Speed (frames per second)', speed),
      check('Loop', 'Keep playing, rather than stopping on the last frame', Boolean(animation.loop), setLoop),
      check('Starts by itself', 'Plays when the room is entered. If any animation does not, the game hides the sprite until an action shows it', Boolean(animation.start), setStart)),
    create('section', {},
      create('h2', {}, `Frames (${animation.frames.length})`),
      ...animation.frames.map((name, i) => frameRow(animation, names, i, name)),
      added,
      create('small', {}, 'Or click a frame on the sheet to add it.'))
  ]
}

/** Show the sprite choices, the sprite's animations, and the one being edited */
export const listAnimations = () => {
  if (state.mode !== 'animations') return

  const choices = animatable()
  spriteSelect.replaceChildren(...options(choices, state.selected))
  spriteSelect.value = state.selected ?? ''

  const def = selectedDef()
  const names = Object.keys(def?.animations ?? {})
  if (def && !names.includes(state.animation)) state.animation = names[0] ?? null

  element('animList').replaceChildren(...names.map(name => {
    const item = button(name, '', () => { state.animation = name; layersChanged() })
    item.setAttribute('aria-pressed', String(name === state.animation))
    return item
  }))
  element('animDelete').toggleAttribute('disabled', !state.animation)
  element('animShared').textContent = def && sharers(def).length ? `Sheet shared with ${sharers(def).join(', ')}` : ''

  showInspector(signature(), build)
  drawSheet()
  cancelAnimationFrame(previewFrame)
  drawPreview()
}

const addFromField = () => {
  const name = nameField.value.trim()
  if (!name || !selectedDef()) return

  const problem = nameProblem(name)
  if (problem) return message(`Not added: ${problem}.`)

  restructure(() => addAnimation(name))
  nameField.value = ''
  message('')
}

element('animAdd').addEventListener('click', addFromField)
nameField.addEventListener('keydown', event => { if (event.key === 'Enter') addFromField() })

element('animDelete').addEventListener('click', () => {
  const def = selectedDef()
  if (!def || !state.animation) return

  const uses = usesOf(def.name, state.animation)
  const warning = uses.length ? `\n\nIt is played by ${uses.join('; ')}, which would then have no animation.` : ''
  if (confirm(`Delete the animation "${state.animation}"?${warning}`)) restructure(() => removeAnimation(state.animation))
})

spriteSelect.addEventListener('change', () => {
  state.selected = spriteSelect.value
  state.animation = null
  layersChanged()
})

element<HTMLSelectElement>('sheetZoom').addEventListener('change', event => {
  state.sheetZoom = Number((event.target as HTMLSelectElement).value)
  layersChanged()
})

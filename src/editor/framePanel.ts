/**
 * The side panel's controls for the frames of a sprite's sheet
 */
import { animatable, selectedDef, sharers } from './animations'
import { layersChanged } from './controls'
import { element, message } from './dom'
import {
  affectedByRename, atlasDoc, endNudge, nameProblem, removeSelectedFrame, renameFrame, selectedFrame, setRect, usesOfFrame, atlasPath
} from './frames'
import { drawSheet } from './sheetView'
import { artOf } from './spriteArt'
import { createSprite, loadSheets, spriteNameProblem } from './newSprite'
import type { Sheet } from './newSprite'
import { state } from './state'
import { options } from './widgets'

const spriteSelect = element<HTMLSelectElement>('frameSprite')
const nameInput = element<HTMLInputElement>('frameName')
const FIELDS = { frameX: 'x', frameY: 'y', frameW: 'w', frameH: 'h' } as const

/** Show the sheet's frames, and the selected one's details */
export const listFrames = () => {
  if (state.mode !== 'frames') return

  spriteSelect.replaceChildren(...options(animatable(), state.selected))
  spriteSelect.value = state.selected ?? ''

  const def = selectedDef()
  const doc = atlasDoc()
  if (doc && state.frame && !selectedFrame()) state.frame = null

  element('frameShared').textContent = def && sharers(def).length ? `Sheet shared with ${sharers(def).join(', ')}` : ''
  element('frameList').replaceChildren(...(doc?.frames ?? []).map(f => {
    const button = document.createElement('button')
    button.textContent = f.filename
    button.title = `${f.frame.w} by ${f.frame.h} at ${f.frame.x}, ${f.frame.y}`
    button.setAttribute('aria-pressed', String(f.filename === state.frame))
    button.addEventListener('click', () => { endNudge(); state.frame = f.filename; layersChanged() })
    return button
  }))
  element('frameCount').textContent = doc ? `${doc.frames.length} frames` : def && !artOf(def) ? 'Loading…' : ''

  const frame = selectedFrame()
  element('frameDetails').hidden = !frame
  if (frame) {
    nameInput.value = frame.filename
    for (const [id, key] of Object.entries(FIELDS)) element<HTMLInputElement>(id).value = String(frame.frame[key])
    const uses = usesOfFrame(atlasPath(), frame.filename)
    element('frameUses').textContent = uses.length ? `Used by ${uses.join('; ')}.` : 'Not used by any animation.'
    element('frameTrim').textContent = frame.trimmed ? 'This frame was trimmed in the file; editing it makes it the whole rectangle.' : ''
  }

  drawSheet()
}

spriteSelect.addEventListener('change', () => {
  endNudge()
  state.selected = spriteSelect.value
  state.frame = null
  layersChanged()
})

nameInput.addEventListener('change', () => {
  const frame = selectedFrame()
  const name = nameInput.value.trim()
  if (!frame || name === frame.filename) return

  const problem = nameProblem(name, frame.filename)
  if (problem) {
    nameInput.value = frame.filename
    return message(`Not renamed: ${problem}.`)
  }

  const affected = affectedByRename()
  if (affected.length && !confirm(`Renaming "${frame.filename}" also changes the animations of ${affected.join(', ')}, which use this sheet. Rename it?`)) {
    nameInput.value = frame.filename
    return
  }
  endNudge()
  renameFrame(name)
  layersChanged()
})

for (const [id, key] of Object.entries(FIELDS)) {
  element<HTMLInputElement>(id).addEventListener('change', () => {
    const frame = selectedFrame()
    if (!frame) return

    endNudge()
    setRect({ ...frame.frame, [key]: Number(element<HTMLInputElement>(id).value) })
    layersChanged()
  })
}

/** Delete the selected frame, or say what stops it */
export const deleteFrame = () => {
  if (!selectedFrame()) return

  endNudge()
  const uses = removeSelectedFrame()
  if (uses.length) message(`Not deleted: it is used by ${uses.join('; ')}. Remove it from those first.`)
  layersChanged()
}

element('frameDelete').addEventListener('click', deleteFrame)


// New sprites

const newSheet = element<HTMLSelectElement>('newSheet')
const newName = element<HTMLInputElement>('newName')
const newWhole = element<HTMLInputElement>('newWhole')
let sheetsShown: Sheet[] = []

const sheetInfo = () => {
  const sheet = sheetsShown.find(s => s.png === newSheet.value)
  element('newSheetInfo').textContent = !sheet ? '' : [
    `${sheet.w} by ${sheet.h}.`,
    sheet.users.length ? `Used by ${sheet.users.join(', ')}.` : 'No sprite uses it yet.',
    sheet.atlas && !newWhole.checked ? 'The new sprite shares its frames.' : ''
  ].filter(Boolean).join(' ')
}

/** Offer the sheets once the server has listed them */
const showSheets = async () => {
  try {
    sheetsShown = (await loadSheets()).sheets
  } catch (error) {
    return message(String(error.message ?? error))
  }
  const group = (label: string, dir: string) => {
    const g = document.createElement('optgroup')
    g.label = label
    g.append(...sheetsShown.filter(s => s.png.startsWith(`assets/${dir}/`)).map(s =>
      new Option(`${s.png.replace(/^.*\//, '')} (${s.w}×${s.h})${s.users.length ? '' : ' – unused'}`, s.png)))
    return g
  }
  const chosen = newSheet.value
  newSheet.replaceChildren(group('Sprite sheets', 'sprites'), group('Screens', 'screens'))
  if (chosen) newSheet.value = chosen
  sheetInfo()
}

element('newSprite').addEventListener('toggle', () => { if ((element('newSprite') as HTMLDetailsElement).open) showSheets() })
newSheet.addEventListener('change', sheetInfo)
newWhole.addEventListener('change', sheetInfo)

element('newCreate').addEventListener('click', async () => {
  const name = newName.value.trim()
  const problem = spriteNameProblem(name)
  if (problem) return message(`Not created: ${problem}.`)

  try {
    const { def, newAtlas } = await createSprite(name, newSheet.value, newWhole.checked)
    newName.value = ''
    layersChanged()
    message(def.json
      ? `Created ${name}${newAtlas ? ` with a new atlas ${def.json}` : ` on ${def.json}`}. ${newAtlas ? 'Drag on the sheet to draw its first frame.' : ''}`
      : `Created ${name} as the whole image. Save, then place it in Sprites & items mode.`)
  } catch (error) {
    message(String(error.message ?? error))
  }
})

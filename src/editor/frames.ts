/**
 * Editing the frames of an atlas: where each is on its sheet. A sheet is often
 * shared by several sprites, each with animations that name its frames, so
 * renaming a frame renames it for all of them, and a frame that an animation
 * plays cannot be deleted.
 */
import { atlasProblems, makeFrame, setFrameRect } from '../atlas'
import type { AtlasFrame, Rect } from '../atlas'
import { selectedDef, spriteChanges } from './animations'
import type { SpriteChange } from './animations'
import { artOf } from './spriteArt'
import { state } from './state'
import type { SpriteDef } from './state'
import { startChange } from './store'

export const atlasPath = () => selectedDef()?.json ?? null
export const atlasDoc = () => state.atlases[atlasPath()]

export const selectedFrame = (): AtlasFrame => atlasDoc()?.frames.find(f => f.filename === state.frame)

/** The sprites that use an atlas: the ones a change to its frames reaches */
export const usersOf = (path: string): SpriteDef[] => state.sprites.filter(s => s.json === path)

/** The size of the sheet being edited, once it has loaded */
export const sheetSize = () => {
  const art = selectedDef() && artOf(selectedDef())
  return art && { w: art.image.width, h: art.image.height }
}


// What is saved

export const dirtyAtlases = () =>
  Object.keys(state.atlases).filter(path => JSON.stringify(state.atlases[path]) !== state.savedAtlases[path] &&
    // a new atlas whose sprite was undone is not worth a file
    !(state.savedAtlases[path] === '' && !usersOf(path).length))

export interface AtlasChange { path: string, frames: AtlasFrame[], /** not in a file yet */ create?: boolean }

export const atlasChanges = (): AtlasChange[] =>
  dirtyAtlases().map(path => ({ path, frames: state.atlases[path].frames, ...state.savedAtlases[path] === '' ? { create: true } : {} }))

export const atlasesSaved = (changes: AtlasChange[]) => {
  for (const { path } of changes) state.savedAtlases[path] = JSON.stringify(state.atlases[path])
}

/** Everything to write: atlases, and the sprites whose frames were renamed in their animations */
export const sheetChanges = (): { atlases: AtlasChange[], sprites: SpriteChange[] } =>
  ({ atlases: atlasChanges(), sprites: spriteChanges() })


// Changing frames

const change = (make: () => void) => {
  const done = startChange('blocks')
  make()
  done()
}

/** Keep a rectangle on the sheet, at least a pixel across */
export const clampRect = ({ x, y, w, h }: Rect): Rect => {
  const size = sheetSize()
  const max = size ?? { w: 4096, h: 4096 }
  w = Math.min(Math.max(Math.round(w), 1), max.w)
  h = Math.min(Math.max(Math.round(h), 1), max.h)
  return { x: Math.min(Math.max(Math.round(x), 0), max.w - w), y: Math.min(Math.max(Math.round(y), 0), max.h - h), w, h }
}

export const nameProblem = (name: string, current?: string) => {
  if (!/^[\w][\w .-]{0,39}$/.test(name)) return 'use letters, numbers, spaces, hyphens and underscores'
  if (name !== current && atlasDoc()?.frames.some(f => f.filename === name)) return `this sheet already has a frame "${name}"`
}

const freeName = () => {
  let n = atlasDoc().frames.length + 1
  while (nameProblem(`frame-${n}`)) n++
  return `frame-${n}`
}

/** A frame made by dragging out a rectangle; returns its name */
export const addFrameAt = (rect: Rect, name = freeName()) => {
  change(() => { atlasDoc().frames.push(makeFrame(name, clampRect(rect))) })
  state.frame = name
  return name
}

/** Begin an edit that goes on across many changes, such as a drag: call what it returns when it is over */
export const beginEdit = () => startChange('blocks')

/** Put the selected frame somewhere, without making an undo step of its own */
export const placeFrame = (rect: Rect) => {
  const frame = selectedFrame()
  if (frame) setFrameRect(frame, clampRect(rect))
}

export const setRect = (rect: Rect) => change(() => placeFrame(rect))


// Moving a frame with the arrow keys: a run of presses is one undo step

let nudging: { done: () => void, timer: number } = null

export const endNudge = () => {
  if (!nudging) return
  clearTimeout(nudging.timer)
  nudging.done()
  nudging = null
}

/** Move the frame, or with `resize` make it larger or smaller */
export const nudgeFrame = (dx: number, dy: number, resize: boolean) => {
  const frame = selectedFrame()
  if (!frame) return false

  if (!nudging) nudging = { done: startChange('blocks'), timer: 0 }
  clearTimeout(nudging.timer)
  nudging.timer = window.setTimeout(endNudge, 800)

  const { x, y, w, h } = frame.frame
  placeFrame(resize ? { x, y, w: w + dx, h: h + dy } : { x: x + dx, y: y + dy, w, h })
  return true
}


// Names

/** Where animations and sprites use a frame: for each user of the atlas */
export const usesOfFrame = (path: string, frame: string): string[] => {
  const found: string[] = []
  for (const sprite of usersOf(path)) {
    for (const [key, animation] of Object.entries(sprite.animations ?? {})) {
      if (animation.frames.includes(frame)) found.push(`${sprite.name}, animation ${key}`)
    }
    if (sprite.startFrame === frame) found.push(`${sprite.name}, resting frame`)
  }
  return found
}

/** Rename a frame, in the atlas and in everything that names it */
export const renameFrame = (to: string) => change(() => {
  const from = state.frame
  const path = atlasPath()
  atlasDoc().frames.find(f => f.filename === from).filename = to

  for (const sprite of usersOf(path)) {
    for (const animation of Object.values(sprite.animations ?? {})) {
      animation.frames = animation.frames.map(f => f === from ? to : f)
    }
    if (sprite.startFrame === from) sprite.startFrame = to
  }
  state.frame = to
})

/** The sprites whose entries renaming the selected frame would change, other than the one being edited */
export const affectedByRename = () => {
  const path = atlasPath()
  return path && state.frame
    ? [...new Set(usesOfFrame(path, state.frame).map(use => use.split(',')[0]))].filter(n => n !== state.selected)
    : []
}

/** Delete the selected frame; refused with the uses that stop it if anything plays it */
export const removeSelectedFrame = (): string[] => {
  const path = atlasPath()
  const uses = usesOfFrame(path, state.frame)
  if (uses.length) return uses

  change(() => {
    const doc = atlasDoc()
    doc.frames = doc.frames.filter(f => f.filename !== state.frame)
  })
  state.frame = null
  return []
}


// Warnings

export const frameWarnings = () => {
  const doc = atlasDoc()
  if (!doc) return []

  const found = atlasProblems(doc.frames, sheetSize() ?? undefined).map(p => `${p}.`)
  if (!doc.frames.length) found.push('This sheet has no frames yet: drag on it to draw the first. A sprite needs one to be saved.')
  const others = usersOf(atlasPath()).map(s => s.name)
  if (others.length > 1) found.push(`This sheet is shared by ${others.join(', ')}: changes to its frames reach all of them.`)
  return found
}

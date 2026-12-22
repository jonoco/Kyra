/**
 * Editing the animations of sprites: which frames of the sprite's sheet play,
 * in what order, how fast, and whether they start by themselves. The sprites are
 * sprites.json's; the frames are in each sprite's atlas.
 */
import { spriteProblems } from '../spriteSchema'
import type { RawAnimation, RawSprite } from '../spriteSchema'
import { artOf } from './spriteArt'
import { state } from './state'
import type { SpriteDef } from './state'
import { startChange } from './store'

export const selectedDef = (): SpriteDef => state.sprites.find(s => s.name === state.selected)

export const selectedAnimation = (): RawAnimation => selectedDef()?.animations?.[state.animation]

/** Sprites that can have animations: those with an atlas of frames */
export const animatable = () => state.sprites.filter(s => s.json).map(s => s.name)

/** Other sprites that use the same atlas, whose frames a change to it would also change */
export const sharers = (def: SpriteDef) =>
  def?.json ? state.sprites.filter(s => s !== def && s.json === def.json).map(s => s.name) : []

/** The frames of the sprite's atlas, once its sheet has loaded */
export const frameNames = (def: SpriteDef) => artOf(def)?.order ?? []


// What is saved

const asSaved = () => Object.fromEntries(state.sprites.map(s => [s.name, JSON.stringify(s)]))

export const markSpritesSaved = () => { state.savedSprites = asSaved() }

/** Sprites that differ from sprites.json */
export const dirtySprites = () => {
  const now = asSaved()
  return [...new Set([...Object.keys(now), ...Object.keys(state.savedSprites)])]
    .filter(name => now[name] !== state.savedSprites[name])
}

export interface SpriteChange {
  name: string
  /** null to remove the sprite */
  sprite: SpriteDef | null
}

export const spriteChanges = (): SpriteChange[] =>
  dirtySprites().map(name => ({ name, sprite: state.sprites.find(s => s.name === name) ?? null }))

/** Note that changes are in the file now; edits made while saving stay unsaved */
export const spritesSaved = (changes: SpriteChange[]) => {
  for (const { name, sprite } of changes) {
    if (sprite) state.savedSprites[name] = JSON.stringify(sprite)
    else delete state.savedSprites[name]
  }
}


// Changing animations

const change = (make: (def: SpriteDef) => void) => {
  const done = startChange('blocks')
  const def = selectedDef()
  make(def)
  tidy(def)
  done()
}

/** The game builds animations only for a sprite that is animated, and reads them if it is */
const tidy = (def: SpriteDef) => {
  const has = Object.keys(def.animations ?? {}).length > 0
  ;(def as RawSprite).animated = has
  if (!has) def.animations = null
}

export const nameProblem = (name: string, current?: string) => {
  if (!/^[\w][\w -]{0,39}$/.test(name)) return 'use letters, numbers, spaces, hyphens and underscores'
  if (name !== current && selectedDef()?.animations?.[name]) return `this sprite already has an animation "${name}"`
}

export const addAnimation = (name: string) => change(def => {
  const frame = frameNames(def)[0]
  def.animations = { ...def.animations, [name]: { name, frames: frame ? [frame] : [], speed: 8, loop: true, start: false } }
  state.animation = name
})

/** The actions in events and quests that play an animation of a sprite */
export const usesOf = (sprite: string, animation: string): string[] => {
  const kinds = ['playAnim', 'sayAnim', 'togAnim']
  const found: string[] = []
  state.events.forEach(e => e.actions.forEach((a, i) => {
    if (kinds.includes(a.type) && a.value?.sprite === sprite && a.value?.animName === animation)
      found.push(`event ${e.trigger}, action ${i + 1}`)
  }))
  state.quests.forEach(q => q.steps.forEach(s => s.actions.forEach((a, i) => {
    if (kinds.includes(a.type) && a.value?.sprite === sprite && a.value?.animName === animation)
      found.push(`quest ${q.name}, step ${s.step}, action ${i + 1}`)
  })))
  return found
}

export const removeAnimation = (name: string) => change(def => {
  delete def.animations[name]
  state.animation = Object.keys(def.animations ?? {})[0] ?? null
})

/** Rename an animation, and the actions that play it */
export const renameAnimation = (to: string) => change(def => {
  const from = state.animation
  const entries = Object.entries(def.animations).map(([key, animation]) =>
    key === from ? [to, { ...animation, name: to }] : [key, animation])
  def.animations = Object.fromEntries(entries)

  const kinds = ['playAnim', 'sayAnim', 'togAnim']
  const actions = [...state.events, ...state.quests.flatMap(q => q.steps)].flatMap(l => l.actions)
  for (const a of actions) {
    if (kinds.includes(a.type) && a.value?.sprite === def.name && a.value?.animName === from) a.value.animName = to
  }
  state.animation = to
})

const edit = (make: (animation: RawAnimation, def: SpriteDef) => void) =>
  change(def => make(def.animations[state.animation], def))

export const setSpeed = (speed: number) => edit(a => { a.speed = speed })
export const setLoop = (loop: boolean) => edit(a => { a.loop = loop })
export const setStart = (start: boolean) => edit(a => { a.start = start })
export const addFrame = (frame: string) => edit(a => { a.frames.push(frame) })
export const removeFrame = (index: number) => edit(a => { a.frames.splice(index, 1) })
export const setFrame = (index: number, frame: string) => edit(a => { a.frames[index] = frame })
export const moveFrame = (index: number, by: number) => edit(a => {
  a.frames.splice(index + by, 0, ...a.frames.splice(index, 1))
})
/** Repeat a frame after itself, to hold it a little longer */
export const repeatFrame = (index: number) => edit(a => { a.frames.splice(index, 0, a.frames[index]) })

export const setStartFrame = (frame: string) => change(def => {
  if (frame) def.startFrame = frame
  else delete def.startFrame
})


// Warnings

/** Problems with the sprite's entry, as the server would refuse it, and animations that are odd */
export const animationWarnings = () => {
  const def = selectedDef()
  if (!def) return []

  const frames = artOf(def)?.order
  const found = spriteProblems(def as RawSprite, frames).map(p => `${p}.`)

  for (const [key, animation] of Object.entries(def.animations ?? {})) {
    if (animation.loop && animation.frames.length === 1) found.push(`${def.name}, ${key}: one frame looping shows nothing move.`)
    if (!animation.start && Object.values(def.animations).some(a => a.start))
      found.push(`${def.name}: the game hides a sprite until an action shows it if any animation does not start by itself, so "${key}" hides it.`)
    // actions in events and quests that play an animation by a name this sprite lacks are warned of in those modes
  }
  const others = sharers(def)
  if (others.length) found.push(`Frames are shared with ${others.join(', ')}; their animations use the same atlas.`)
  return found
}

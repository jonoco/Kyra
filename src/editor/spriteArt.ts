/**
 * Showing sprites and items in the editor as the game does: their art, and
 * the frame they start on or the animation they play.
 */
import { state } from './state'
import type { SpriteDef } from './state'

/** Where a frame is on the sheet, and how it sits in the sprite's full size */
export interface Frame {
  x: number
  y: number
  w: number
  h: number
  /** where the trimmed frame is drawn within the full size */
  ox: number
  oy: number
  /** the sprite's full size */
  sw: number
  sh: number
}

export interface Art {
  image: HTMLImageElement
  /** frames by name; a sprite with no atlas has the one, "" */
  frames: Record<string, Frame>
  /** the frames in the atlas's order, the first being the one the game shows by default */
  order: string[]
}

const cache = new Map<string, Art | 'loading' | 'failed'>()
/** called when art arrives, to draw again */
export let onArt: () => void = () => {}
export const setOnArt = (callback: () => void) => { onArt = callback }

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error(`could not load ${src}`))
  image.src = src
})

const readAtlas = (data: any): { frames: Record<string, Frame>, order: string[] } => {
  const frames: Record<string, Frame> = {}
  const order: string[] = []
  // an atlas is a list of frames, or an object of them
  const list: any[] = Array.isArray(data.frames)
    ? data.frames
    : Object.entries(data.frames).map(([filename, frame]: [string, any]) => ({ filename, ...frame }))

  for (const f of list) {
    const source = f.spriteSourceSize ?? { x: 0, y: 0, w: f.frame.w, h: f.frame.h }
    const size = f.sourceSize ?? { w: f.frame.w, h: f.frame.h }
    frames[f.filename] = { x: f.frame.x, y: f.frame.y, w: f.frame.w, h: f.frame.h, ox: source.x, oy: source.y, sw: size.w, sh: size.h }
    order.push(f.filename)
  }
  return { frames, order }
}

const load = async (def: SpriteDef): Promise<Art> => {
  const image = await loadImage(def.png)
  if (!def.json) {
    return { image, frames: { '': { x: 0, y: 0, w: image.width, h: image.height, ox: 0, oy: 0, sw: image.width, sh: image.height } }, order: [''] }
  }
  const response = await fetch(def.json, { cache: 'no-store' })
  return { image, ...readAtlas(await response.json()) }
}

/** A sprite's art, or nothing yet if it is still loading (it draws again when it arrives) */
export const artOf = (def: SpriteDef): Art | undefined => {
  const found = cache.get(def.name)
  if (found === 'loading' || found === 'failed') return undefined
  if (found) return found

  cache.set(def.name, 'loading')
  load(def).then(art => { cache.set(def.name, art); onArt() }, () => { cache.set(def.name, 'failed'); onArt() })
}

export const artFailed = (name: string) => cache.get(name) === 'failed'


// Items come from one sheet of 32 pixel frames, shown at half size

export const ITEM_FRAME = 32
export const ITEM_SIZE = 16
const ITEM_COLUMNS = 20

let sheet: HTMLImageElement | 'loading' | 'failed'
export const itemSheet = () => {
  if (sheet === 'loading' || sheet === 'failed') return undefined
  if (sheet) return sheet

  sheet = 'loading'
  loadImage('assets/img/item_sheet.png').then(image => { sheet = image; onArt() }, () => { sheet = 'failed'; onArt() })
}

/** Where an item's frame is on the sheet */
export const itemFrame = (frame: number) =>
  ({ x: (frame % ITEM_COLUMNS) * ITEM_FRAME, y: Math.floor(frame / ITEM_COLUMNS) * ITEM_FRAME })


// What the game shows

export const defOf = (name: string) => state.sprites.find(s => s.name === name)

/** The animation previewed for a sprite: the one chosen, else the one the game starts with */
export const animationOf = (def: SpriteDef) => {
  const chosen = state.preview[def.name]
  const animations = def.animations ?? {}
  if (chosen && animations[chosen]) return animations[chosen]
  if (chosen === '') return undefined
  return Object.values(animations).find(a => a.start)
}

/**
 * Whether the game hides the sprite until something shows it: it is invisible,
 * or has an animation that does not start by itself
 */
export const hiddenInGame = (def: SpriteDef) =>
  Boolean(def.invisible || Object.values(def.animations ?? {}).some(a => !a.start))

/** The frame to draw at a time, in milliseconds */
export const frameAt = (def: SpriteDef, art: Art, time: number): Frame => {
  const animation = animationOf(def)
  if (animation?.frames.length) {
    const index = Math.floor(time / 1000 * animation.speed) % animation.frames.length
    return art.frames[animation.frames[index]] ?? art.frames[art.order[0]]
  }
  return art.frames[def.startFrame ?? art.order[0]] ?? art.frames[art.order[0]]
}

/** Whether anything about the sprite changes with time */
export const isAnimated = (def: SpriteDef) => Boolean(animationOf(def)?.frames.length > 1)

/** The size the sprite takes in the room, at the frame it starts with */
export const sizeOf = (def: SpriteDef, art?: Art) => {
  const frame = art && frameAt(def, art, 0)
  return frame ? { w: frame.sw, h: frame.sh } : { w: 16, h: 16 }
}


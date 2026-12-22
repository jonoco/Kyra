/**
 * Showing sprites and items in the editor as the game does: their art, and
 * the frame they start on or the animation they play.
 */
import { parseAtlas } from '../atlas'
import type { AtlasDoc } from '../atlas'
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

const images = new Map<string, HTMLImageElement | 'loading' | 'failed'>()
const atlasesLoading = new Set<string>()
const atlasesFailed = new Set<string>()
/** called when art arrives, to draw again */
export let onArt: () => void = () => {}
export const setOnArt = (callback: () => void) => { onArt = callback }

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error(`could not load ${src}`))
  image.src = src
})

/** The frames of an atlas as they are now, which editing the atlas changes */
export const framesOf = (doc: AtlasDoc): { frames: Record<string, Frame>, order: string[] } => {
  const frames: Record<string, Frame> = {}
  const order: string[] = []
  for (const f of doc.frames) {
    const source = f.spriteSourceSize ?? { x: 0, y: 0, w: f.frame.w, h: f.frame.h }
    const size = f.sourceSize ?? { w: f.frame.w, h: f.frame.h }
    frames[f.filename] = { x: f.frame.x, y: f.frame.y, w: f.frame.w, h: f.frame.h, ox: source.x, oy: source.y, sw: size.w, sh: size.h }
    order.push(f.filename)
  }
  return { frames, order }
}

/** The editable copy of an atlas file, once read. Sprites that share the file share the copy */
const atlasOf = (path: string): AtlasDoc | undefined => {
  if (state.atlases[path]) return state.atlases[path]
  if (atlasesLoading.has(path) || atlasesFailed.has(path)) return undefined

  atlasesLoading.add(path)
  fetch(path, { cache: 'no-store' }).then(response => response.json()).then(data => {
    const doc = parseAtlas(data)
    state.atlases[path] ??= doc
    state.savedAtlases[path] ??= JSON.stringify(state.atlases[path])
    atlasesLoading.delete(path)
    onArt()
  }, () => { atlasesLoading.delete(path); atlasesFailed.add(path); onArt() })
}

const imageOf = (src: string) => {
  const found = images.get(src)
  if (found === 'loading' || found === 'failed') return undefined
  if (found) return found

  images.set(src, 'loading')
  loadImage(src).then(image => { images.set(src, image); onArt() }, () => { images.set(src, 'failed'); onArt() })
}

/** A sprite's art, or nothing yet if it is still loading (it draws again when it arrives) */
export const artOf = (def: SpriteDef): Art | undefined => {
  const image = imageOf(def.png)
  const doc = def.json ? atlasOf(def.json) : undefined
  if (!image || (def.json && !doc)) return undefined

  if (!doc) {
    return { image, frames: { '': { x: 0, y: 0, w: image.width, h: image.height, ox: 0, oy: 0, sw: image.width, sh: image.height } }, order: [''] }
  }
  return { image, ...framesOf(doc) }
}

export const artFailed = (def: SpriteDef) => images.get(def.png) === 'failed' || Boolean(def.json && atlasesFailed.has(def.json))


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


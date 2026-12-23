/**
 * What a sprite in sprites.json needs. The game reads every sprite as it
 * starts and builds its animations from these, so a mistake here can stop it;
 * the editor checks before saving.
 */
export interface RawAnimation {
  name: string
  frames: string[]
  speed: number
  loop?: boolean
  start?: boolean
}

export interface RawSprite {
  name: string
  png: string
  json?: string | null
  animated?: boolean
  animations?: Record<string, RawAnimation> | null
  startFrame?: string
  [other: string]: unknown
}

const isName = (value: unknown) => typeof value === 'string' && value.length > 0

/**
 * Problems in a sprite that would break it in play, worded for the editor
 *
 * @param frames the frames of the sprite's atlas, if known, to check the animations against
 */
export const spriteProblems = (sprite: RawSprite, frames?: string[]): string[] => {
  const found: string[] = []
  const where = `sprite ${sprite?.name}`

  if (!isName(sprite?.name)) return ['a sprite needs a name']
  if (!isName(sprite.png)) found.push(`${where} needs a png`)
  if (sprite.json !== undefined && sprite.json !== null && !isName(sprite.json)) found.push(`${where}: json must be a path or null`)

  // the game cannot show a sprite from an atlas with nothing in it
  if (sprite.json && frames && !frames.length) found.push(`${where}: its atlas ${sprite.json} has no frames yet`)

  const animations = sprite.animations ?? {}
  const entries = Object.entries(animations)

  if (typeof animations !== 'object' || Array.isArray(animations)) return [...found, `${where}: animations must be an object`]
  if (entries.length && !sprite.json) found.push(`${where} has animations but no atlas (json) to take frames from`)
  // the game builds animations only if animated, and reads them if it is
  if (Boolean(sprite.animated) !== entries.length > 0)
    found.push(`${where}: animated must be ${entries.length > 0} when it has ${entries.length ? '' : 'no '}animations`)

  for (const [key, animation] of entries) {
    const at = `${where}, animation ${key}`
    if (animation?.name !== key) found.push(`${at}: its name is "${animation?.name}", but the game adds it under that name, not "${key}"`)
    if (!Array.isArray(animation?.frames) || !animation.frames.length) found.push(`${at} needs frames`)
    else if (!animation.frames.every(isName)) found.push(`${at}: frames are names`)
    else if (frames) {
      const missing = animation.frames.find(f => !frames.includes(f))
      if (missing) found.push(`${at}: the atlas has no frame "${missing}"`)
    }
    if (!(animation?.speed > 0)) found.push(`${at} needs a speed above 0`)
    if (animation?.loop !== undefined && typeof animation.loop !== 'boolean') found.push(`${at}: loop is true or false`)
    if (animation?.start !== undefined && typeof animation.start !== 'boolean') found.push(`${at}: start is true or false`)
  }

  if (sprite.startFrame !== undefined) {
    if (!isName(sprite.startFrame)) found.push(`${where}: startFrame is a frame name`)
    else if (frames && !frames.includes(sprite.startFrame)) found.push(`${where}: the atlas has no frame "${sprite.startFrame}" for startFrame`)
  }

  return found
}

/**
 * Changes to what a sprite is, as opposed to one placed in a room: modMeta
 * changes a property of the definition in sprites.json, and togAnim whether
 * one of its animations starts by itself. The definition is never changed; the
 * changes are kept in the state and laid over it.
 */
import type { GameState } from './GameState'

export const resolveSprite = (definition: SpriteData, state: GameState): SpriteData => {
  const sprite: SpriteData = structuredClone(definition)
  Object.assign(sprite, state.spriteMeta[definition.name])

  for (const [name, animation] of Object.entries<{ start?: boolean }>(sprite.animations ?? {})) {
    const start = state.animationStart[`${definition.name}/${name}`]
    if (start !== undefined) animation.start = start
  }
  return sprite
}

export const setSpriteMeta = (state: GameState, sprite: string, attr: string, value: unknown) => {
  state.spriteMeta[sprite] = { ...state.spriteMeta[sprite], [attr]: value }
}

export const setAnimationStart = (state: GameState, sprite: string, animation: string, start: boolean) => {
  state.animationStart[`${sprite}/${animation}`] = start
}

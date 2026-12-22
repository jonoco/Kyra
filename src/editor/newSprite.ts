/**
 * Making a new sprite from a sheet: a PNG of the sprites folder, or one of the
 * screens, which several sprites may be cut from. The sprite is a new entry in
 * sprites.json, on an atlas that is already there or a new, empty one to draw
 * the frames of; it is written when the sprite sheets are saved.
 */
import { state } from './state'
import type { SpriteDef } from './state'
import { startChange } from './store'

export interface Sheet {
  png: string
  w: number
  h: number
  /** the atlas its sprites use, or one of its name */
  atlas: string | null
  users: string[]
}

let known: { sheets: Sheet[], atlases: string[] } | undefined

/** What the server has to cut sprites from; read again after anything is saved */
export const loadSheets = async () => {
  if (known) return known
  const response = await fetch('__editor/sheets', { cache: 'no-store' })
  if (!response.ok) throw new Error(`could not list the sheets: ${await response.text()}`)
  return known = await response.json()
}

export const forgetSheets = () => { known = undefined }

export const spriteNameProblem = (name: string) => {
  if (!/^\w[\w-]{0,39}$/.test(name)) return 'use letters, numbers, hyphens and underscores'
  if (state.sprites.some(s => s.name === name)) return `there is already a sprite "${name}"`
}

/** Where the atlas for a sheet goes if it has none: named after the sheet, and not taking another's name */
const freeAtlas = (png: string, atlases: string[]) => {
  const base = png.replace(/^.*\//, '').replace(/\.png$/i, '').toLowerCase().replace(/[^\w-]/g, '_')
  const taken = new Set([...atlases.map(a => a.toLowerCase()), ...Object.keys(state.atlases).map(a => a.toLowerCase())])
  let path = `assets/sprites/${base}.json`
  for (let n = 2; taken.has(path); n++) path = `assets/sprites/${base}-${n}.json`
  return path
}

/**
 * Add a sprite on a sheet, sharing the atlas the sheet already has, else with
 * a new one. `whole` makes it the whole image, as a sprite with no frames.
 */
export const createSprite = async (name: string, png: string, whole: boolean) => {
  const { sheets, atlases } = await loadSheets()
  const sheet = sheets.find(s => s.png === png)
  if (!sheet) throw new Error(`there is no sheet ${png}`)
  const problem = spriteNameProblem(name)
  if (problem) throw new Error(`Not created: ${problem}.`)

  // an atlas made in this session counts, before it is saved
  let json: string | null = null
  if (!whole) json = state.sprites.find(s => s.png === png && s.json)?.json ?? sheet.atlas ?? null

  const done = startChange('blocks')
  let newAtlas = false
  if (!whole && !json) {
    newAtlas = true
    json = freeAtlas(png, atlases)
    state.atlases[json] = { frames: [], hash: false, extra: {} }
    // not in a file yet: saving makes it
    state.savedAtlases[json] = ''
  }

  const def: SpriteDef = { name, png, json, action: null, animated: false, animations: null }
  state.sprites.push(def)
  done()

  state.selected = whole ? state.selected : name
  state.frame = null
  state.animation = null
  return { def, newAtlas }
}

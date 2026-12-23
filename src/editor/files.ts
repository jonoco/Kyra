/**
 * Reading a room's files, and writing them back through the dev server
 */
import { forgetSheets } from './newSprite'
import { createGrid, decodeGrid } from '../pathgrid'
import { createPriorityMap, decodePriorityMap } from '../prioritymap'
import { layersChanged } from './controls'
import { message } from './dom'
import { dirtyEvents, eventsFor, markEventsSaved } from './events'
import { spriteChanges, spritesSaved } from './animations'
import { atlasesSaved, sheetChanges } from './frames'
import { questChanges, questsSaved } from './quests'
import type { Layer } from './paint'
import type { Room } from './rooms'
import { createDocument, encode, filePath, HEIGHT, isLayerMode, kind, Kind, layerName, LayerName, state, WIDTH } from './state'
import { dirtyKeys } from './store'
import { art } from './view'

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error(`could not load ${src}`))
  image.src = src
})

/** The dev server answers for a missing file with a page of HTML, not a 404 */
const isMissing = (response: Response) =>
  response.status === 404 || (response.headers.get('content-type') || '').includes('text/html')

/** Read a layer file, or start an empty one if there is none */
const loadLayer = async (path: string, decode: (data: any) => Layer, empty: Layer) => {
  const response = await fetch(path, { cache: 'no-store' })
  if (isMissing(response)) return { layer: empty, isNew: true }

  const layer = decode(await response.json())
  if (layer.width !== WIDTH || layer.height !== HEIGHT)
    throw new Error(`${path} is ${layer.width}x${layer.height}, expected ${WIDTH}x${HEIGHT}`)

  return { layer, isNew: false }
}

export const loadRoom = async (next: Room) => {
  const [image, frame, grid, priority] = await Promise.all([
    loadImage(next.art),
    loadImage('assets/img/gui.png'),
    loadLayer(next.grid, decodeGrid, createGrid(WIDTH, HEIGHT)),
    loadLayer(next.priority, decodePriorityMap, createPriorityMap(WIDTH, HEIGHT))
  ])

  state.room = next
  state.documents = { path: createDocument(grid.layer), priority: createDocument(priority.layer) }
  // a new grid has yet to be written, while an empty priority map need not be
  if (!grid.isNew) state.documents.path.saved = encode('path')
  state.documents.priority.saved = encode('priority')

  art.clearRect(0, 0, WIDTH, HEIGHT)
  art.drawImage(image, 0, 0)
  // shade what the game's frame will cover
  art.globalAlpha = .6
  art.drawImage(frame, 0, 0)
  art.globalAlpha = 1
  message(grid.isNew ? 'No grid file yet: this is a new, fully walkable grid.' : '')
  layersChanged()
}

/** The rooms.json line that makes the game use a file */
const useHint = (which: LayerName, path: string) =>
  `To use it, set this room's "${which === 'path' ? 'grid' : 'priority'}" to "${path}" in rooms.json.`

const post = async (url: string, body: object) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  if (!response.ok) throw new Error(`could not save: ${await response.text()}`)
}

/** Write the changed events, and say which they were */
const saveEvents = async () => {
  const triggers = dirtyEvents()
  if (!triggers.length) return []

  await post('__editor/events', {
    changes: triggers.map(trigger => {
      const events = eventsFor(trigger)
      return { trigger, events: events.length ? events.map(({ conditions, actions }) => ({ conditions, actions })) : null }
    })
  })
  markEventsSaved()
  return [`events ${triggers.join(', ')} to events.json`]
}

/** Write every room whose list has changed, together, as doors come in pairs */
const saveRooms = async (which: Kind) => {
  const keys = dirtyKeys(which)
  if (!keys.length) return []

  const sent = keys.map(key => JSON.stringify(state.lists[which][key]))
  await post(`__editor/${which}`, {
    changes: keys.map((key, i) => {
      const [room, alt] = key.split('/')
      return { room, alternate: Boolean(alt), [which]: JSON.parse(sent[i]) }
    })
  })
  keys.forEach((key, i) => { state.saved[which][key] = sent[i] })
  return [`${which} of ${keys.join(', ')} to rooms.json`]
}

/** Write every quest that has changed, been added or been removed */
const saveQuests = async () => {
  const changes = questChanges()
  if (changes.length) {
    await post('__editor/quests', { changes })
    questsSaved(changes)
  }

  layersChanged()
  message(changes.length ? `Saved ${changes.map(c => c.quest).join(', ')} to quests.json.` : 'Nothing to save.')
}

const saveEventsOnly = async () => {
  const written = await saveEvents()

  layersChanged()
  message(written.length ? `Saved ${written.join(' and ')}.` : 'Nothing to save.')
}

/** Write the sprites whose animations changed, and the sheets whose frames did, together */
const saveSpriteDefs = async () => {
  const { atlases, sprites } = sheetChanges()
  if (atlases.length || sprites.length) {
    // renaming a frame changes the animations that name it, wherever they are
    // new sprites are not a change to ones that name frames
    const changed = sprites.filter(c => c.name in state.savedSprites)
    if (state.mode === 'frames' && changed.length &&
      !confirm(`Saving also changes the sprites ${changed.map(c => c.name).join(', ')} in sprites.json, which name frames of these sheets. Save?`)) return

    if (atlases.length) await post('__editor/frames', { atlases, sprites })
    else await post('__editor/spritedefs', { changes: sprites })
    atlasesSaved(atlases)
    spritesSaved(sprites)
    forgetSheets()
  }

  layersChanged()
  const written = [...atlases.map(a => a.path), ...sprites.length ? ['sprites.json'] : []]
  message(written.length ? `Saved ${written.join(' and ')}.` : 'Nothing to save.')
}

/** Sprites and items are saved together */
const savePlaced = async () => {
  const written = [...await saveRooms('sprites'), ...await saveRooms('items')]

  layersChanged()
  message(written.length ? `Saved ${written.join(' and ')}.` : 'Nothing to save.')
}

const saveLists = async (which: Kind) => {
  // events first: they are the likelier to be refused, and then nothing is written
  const written = which === 'blocks' ? await saveEvents() : []
  written.push(...await saveRooms(which))

  layersChanged()
  message(written.length ? `Saved ${written.join(' and ')}.` : 'Nothing to save.')
}

export const save = async (path?: string) => {
  if (kind()) return saveLists(kind())
  if (state.mode === 'sprites') return savePlaced()
  if (state.mode === 'animations' || state.mode === 'frames') return saveSpriteDefs()
  if (state.mode === 'quests') return saveQuests()
  if (state.mode === 'events') return saveEventsOnly()

  // the mode may change while the request is in flight
  const which = layerName()
  path = path || filePath(which)
  const target = state.room
  const layer = state.documents[which]
  const body = encode(which)
  const query = new URLSearchParams({ file: path.replace('assets/json/', '') })
  // a room's first priority map is added to rooms.json, so the game uses it
  const register = which === 'priority' && !target.hasPriority
  if (register) {
    query.set('room', target.priorityOwner.name)
    if (target.priorityOwner.alternate) query.set('alternate', '1')
  }
  const response = await fetch(`__save-grid?${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body
  })
  if (!response.ok) throw new Error(`could not save: ${await response.text()}`)

  if (which === 'path') {
    target.grid = path
  } else {
    // an alternate that shares the map shares these details too
    const owner = JSON.stringify(target.priorityOwner)
    for (const other of state.rooms.filter(r => JSON.stringify(r.priorityOwner) === owner)) {
      other.priority = path
      if (register) other.hasPriority = true
    }
  }
  layer.saved = body
  layersChanged()
  message(register ? `Saved ${path} and added it to rooms.json.` : `Saved ${path}`)
}

export const saveAs = async () => {
  if (!isLayerMode()) return

  const which = layerName()
  const previous = filePath()
  const registers = which === 'priority' && !state.room.hasPriority
  const name = prompt('File name, in public/assets/json/', previous.replace('assets/json/', ''))
  if (!name) return

  // the name decides how the file is read back, so keep the two kinds apart
  if (name.endsWith('-priority.json') !== (which === 'priority'))
    throw new Error(which === 'priority'
      ? 'priority map names end in -priority.json'
      : 'names ending in -priority.json are for priority maps')

  const path = `assets/json/${name}`
  if (path !== previous && !isMissing(await fetch(path, { method: 'HEAD', cache: 'no-store' })) &&
    !confirm(`${name} already exists. Replace it?`)) return

  await save(path)
  if (path !== previous && !registers) message(`Saved ${path}. ${useHint(which, path)}`)
}

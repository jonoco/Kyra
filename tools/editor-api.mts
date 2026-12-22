import { access, readdir, readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { actionProblem, RawAction } from '../src/actionSchema'
import { stepProblems, RawStep } from '../src/questSchema'
import { conditionsProblem } from '../src/conditions'
import itemNames from '../src/items'
import { atlasProblems, parseAtlas, pngSize, serializeAtlas } from '../src/atlas'
import type { AtlasFrame } from '../src/atlas'
import { spriteProblems } from '../src/spriteSchema'
import type { RawSprite } from '../src/spriteSchema'
import type { RawCondition, StepCondition } from '../src/conditions'
import { createGrid, decodeGrid, encodeGrid } from '../src/pathgrid'
import { decodePriorityMap } from '../src/prioritymap'
import { addQuest, addRoom, Block, Door, Placed, setBlocks, setDoors, setEvents, setItems, setSpriteDef, setSprites, removeQuest, renameQuest, setPriority, setSteps } from './rooms-json.mts'

/** An error to send back, rather than a fault in the server */
class Refusal extends Error {
  status: number

  constructor (message: string, status = 400) {
    super(message)
    this.status = status
  }
}

/**
 * Lets the room editor read and change the game's files. Part of the dev server
 * only.
 *
 * GET  /__editor/backgrounds  images that can be used as room art
 * POST /__editor/room         {text, music, path}: add a room
 * POST /__editor/doors        {changes: [{room, alternate, doors}]}
 * POST /__editor/blocks       {changes: [{room, alternate, blocks}]}
 * POST /__editor/sprites      {changes: [{room, alternate, sprites}]}: the sprites placed in a room
 * POST /__editor/spritedefs   {changes: [{name, sprite}]}: replace a sprite's entry in sprites.json (or add it); sprite null removes it
 * POST /__editor/frames       {atlases: [{path, frames}], sprites: [{name, sprite}]}: replace the frames of atlas files and the
 *   sprites that use them, together, so that the frames the sprites name are the ones in the files
 * POST /__editor/items        {changes: [{room, alternate, items}]}: the items on a room's floor
 * GET /__editor/sheets: the PNGs sprites can be cut from, with their atlases and users
 * POST /__editor/events       {changes: [{trigger, events: [{conditions?, actions}]}]}, events null to remove
 * POST /__editor/quests       {changes: [{quest, steps, from?}]}: replace a quest's steps, or add the
 *   quest if it is new. No steps removes it. `from` is the name it is renamed from.
 * POST /__save-grid?file=room01.json  with an encoded layer as the body. Files
 *   named *-priority.json are priority maps, the rest path grids. Add
 *   &room=room01 (and &alternate=1) to point that room at a priority map.
 */
export default function editorApi (): Plugin {
  return {
    name: 'kyra-editor-api',
    apply: 'serve',
    configureServer (server) {
      const assets = join(server.config.publicDir, 'assets')
      const json = join(assets, 'json')
      const roomsFile = join(json, 'rooms.json')

      const readJson = async (req: IncomingMessage) => {
        // a JSON content type stops other web sites posting here without a CORS preflight
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
          throw new Refusal('expected a JSON POST', 405)

        let body = ''
        for await (const chunk of req) {
          body += chunk
          if (body.length > 1e6) throw new Refusal('request is too large', 413)
        }

        return JSON.parse(body)
      }

      /** Full-screen images, which is what the game draws a room from */
      const backgrounds = async () => {
        const found: string[] = []

        for (const file of (await readdir(join(assets, 'screens'))).sort()) {
          if (!file.endsWith('.png')) continue

          // a PNG's width and height follow its signature and first chunk header
          const header = await readFile(join(assets, 'screens', file))
          if (header.readUInt32BE(16) === 320 && header.readUInt32BE(20) === 200)
            found.push(`assets/screens/${file}`)
        }

        return found
      }

      const exists = (file: string) => access(file).then(() => true, () => false)

      const createRoom = async (req: IncomingMessage) => {
        const { text, music, path } = await readJson(req)

        if (typeof text !== 'string' || !text.trim() || text.length > 100)
          throw new Refusal('a room needs a name of up to 100 characters')
        const tracks = JSON.parse(await readFile(join(json, 'music.json'), 'utf8'))
        if (music !== null && !Object.hasOwn(tracks, music)) throw new Refusal(`no music named "${music}"`)
        if (!(await backgrounds()).includes(path)) throw new Refusal(`no background "${path}"`)

        const rooms = await readFile(roomsFile, 'utf8')
        // the number after the highest in use, passing over any stray grid files
        let number = Math.max(0, ...JSON.parse(rooms).rooms.map((r: { name: string }) =>
          Number(r.name.replace('room', '')) || 0))
        let name: string
        do {
          name = `room${String(++number).padStart(2, '0')}`
        } while (await exists(join(json, `${name}.json`)))

        const grid = `assets/json/${name}.json`
        const updated = addRoom(rooms, {
          name, alt: null, text: text.trim(), music,
          items: [], sprites: [], blocks: [], entities: [],
          grid, path, doors: []
        })

        // the grid first, so rooms.json never names a missing file
        await writeFile(join(json, `${name}.json`), JSON.stringify(encodeGrid(createGrid(320, 200))) + '\n')
        await writeFile(roomsFile, updated)

        return { name }
      }

      /** Reject anything the game could not read as a door */
      const checkDoors = (doors: Door[], room: string, names: string[]) => {
        const point = (p: { x: number, y: number }) => Number.isInteger(p?.x) && Number.isInteger(p?.y)

        for (const door of doors) {
          if (!names.includes(door.name) || door.name === room)
            throw new Refusal(`${room} cannot have a door to "${door.name}"`)
          if (![door.x, door.y].every(Number.isInteger) || ![door.width, door.height].every(n => Number.isInteger(n) && n > 0))
            throw new Refusal(`the door from ${room} to ${door.name} needs a whole-number click area`)
          if (!point(door.entry) || !point(door.offPoint))
            throw new Refusal(`the door from ${room} to ${door.name} needs entry and off-screen points`)
        }

        // the game finds a door by the room it leads to
        if (new Set(doors.map(d => d.name)).size !== doors.length)
          throw new Refusal(`${room} has two doors to the same room`)
      }

      const saveDoors = async (req: IncomingMessage) => {
        const { changes } = await readJson(req)

        let text = await readFile(roomsFile, 'utf8')
        const names: string[] = JSON.parse(text).rooms.map((r: { name: string }) => r.name)

        for (const { room, alternate, doors } of changes) {
          checkDoors(doors, room, names)
          text = setDoors(text, room, alternate, doors)
        }

        // every room or none: doors come in pairs
        await writeFile(roomsFile, text)
      }

      /** Reject anything the game could not read as a block */
      const checkBlocks = (blocks: Block[], room: string) => {
        for (const block of blocks) {
          // a hyphen would be read as a block and an item dropped on it
          // pickup-item is how an event for picking up an item is named
          if (typeof block.name !== 'string' || !/^\w[\w ]{0,39}$/.test(block.name) || block.name === 'pickup')
            throw new Refusal(`${room} has a block with an unusable name, "${block.name}"`)
          if (![block.x, block.y].every(Number.isInteger) || ![block.width, block.height].every(n => Number.isInteger(n) && n > 0))
            throw new Refusal(`block ${block.name} of ${room} needs a whole-number area`)
        }

        if (new Set(blocks.map(b => b.name)).size !== blocks.length)
          throw new Refusal(`${room} has two blocks of the same name`)
      }

      const saveBlocks = async (req: IncomingMessage) => {
        const { changes } = await readJson(req)
        let text = await readFile(roomsFile, 'utf8')

        for (const { room, alternate, blocks } of changes) {
          checkBlocks(blocks, room)
          text = setBlocks(text, room, alternate, blocks)
        }

        await writeFile(roomsFile, text)
      }

      /** Reject anything the game could not place: unknown names, positions that are not whole numbers */
      const checkPlaced = (list: Placed[], room: string, kind: 'sprite' | 'item', known: (name: string) => boolean) => {
        if (!Array.isArray(list)) throw new Refusal(`${room}: expected a list of ${kind}s`)

        for (const entry of list) {
          if (typeof entry?.name !== 'string' || !known(entry.name))
            throw new Refusal(`${room} has a ${kind} the game does not have, "${entry?.name}"`)
          if (![entry.x, entry.y].every(Number.isInteger))
            throw new Refusal(`${kind} ${entry.name} of ${room} needs a whole-number position`)
        }
      }

      const saveSprites = async (req: IncomingMessage) => {
        const { changes } = await readJson(req)
        let text = await readFile(roomsFile, 'utf8')
        const defined = JSON.parse(await readFile(join(json, 'sprites.json'), 'utf8')).sprites.map((s: { name: string }) => s.name)

        for (const { room, alternate, sprites } of changes) {
          checkPlaced(sprites, room, 'sprite', name => defined.includes(name))
          // the game finds a sprite in a room by its name
          if (new Set(sprites.map((s: Placed) => s.name)).size !== sprites.length)
            throw new Refusal(`${room} has the same sprite twice`)
          for (const sprite of sprites) {
            if (sprite.layer !== undefined && !['background', 'midground', 'foreground'].includes(sprite.layer as string))
              throw new Refusal(`sprite ${sprite.name} of ${room} has an unknown layer "${sprite.layer}"`)
          }
          text = setSprites(text, room, alternate, sprites)
        }

        await writeFile(roomsFile, text)
      }

      const saveItems = async (req: IncomingMessage) => {
        const { changes } = await readJson(req)
        let text = await readFile(roomsFile, 'utf8')

        for (const { room, alternate, items } of changes) {
          checkPlaced(items, room, 'item', name => Object.hasOwn(itemNames, name))
          text = setItems(text, room, alternate, items)
        }

        await writeFile(roomsFile, text)
      }

      /** Every PNG a sprite can be cut from: sprite sheets and the screens, with the atlases that go with them */
      const listSheets = async () => {
        const defs: RawSprite[] = JSON.parse(await readFile(join(json, 'sprites.json'), 'utf8')).sprites
        const found: { png: string, w: number, h: number, atlas: string | null, users: string[] }[] = []
        const atlases: string[] = []

        for (const dir of ['sprites', 'screens']) {
          for (const file of (await readdir(join(assets, dir))).sort()) {
            if (dir === 'sprites' && file.endsWith('.json')) atlases.push(`assets/sprites/${file}`)
            if (!file.endsWith('.png')) continue

            const png = `assets/${dir}/${file}`
            const size = pngSize(new Uint8Array(await readFile(join(assets, dir, file))))
            if (!size) continue
            const users = defs.filter(d => d.png === png)
            // the atlas its sprites use, else a file of the same name
            const named = `assets/sprites/${file.replace(/\.png$/, '.json')}`
            const atlas = users.find(u => u.json)?.json ?? (await exists(join(server.config.publicDir, named)) ? named : null)
            found.push({ png, ...size, atlas: atlas ?? null, users: users.map(u => u.name) })
          }
        }

        return { sheets: found, atlases }
      }

      /** A new sprite is a new name, on a sheet the game has */
      const newSpriteProblem = async (sprite: RawSprite, taken: string[]) => {
        if (!/^[\w][\w-]{0,39}$/.test(sprite?.name ?? '')) return `"${sprite?.name}" is not a usable sprite name`
        if (taken.includes(sprite.name)) return `there is already a sprite "${sprite.name}"`
        if (!/^assets\/(sprites|screens)\/[\w -]+\.png$/.test(sprite.png ?? '') || !(await exists(join(server.config.publicDir, sprite.png))))
          return `sprite ${sprite.name}: there is no sheet ${sprite.png}`
      }

      const saveSpriteDefs = async (req: IncomingMessage) => {
        const { changes } = await readJson(req)
        const file = join(json, 'sprites.json')
        let text = await readFile(file, 'utf8')

        for (const { name, sprite } of changes) {
          if (typeof name !== 'string' || !name) throw new Refusal('a sprite needs a name')
          if (sprite !== null) {
            const taken = (JSON.parse(text).sprites as RawSprite[]).map(s => s.name)
            const unusable = taken.includes(name) ? undefined : await newSpriteProblem(sprite, [])
            if (unusable) throw new Refusal(unusable)
            if (sprite?.name !== name && JSON.parse(text).sprites.some((s: RawSprite) => s.name === sprite?.name))
              throw new Refusal(`there is already a sprite "${sprite?.name}"`)

            // the atlas, to check that the frames named are in it
            let frames: string[] | undefined
            if (sprite?.json) {
              try {
                const atlas = JSON.parse(await readFile(join(server.config.publicDir, sprite.json), 'utf8'))
                frames = (Array.isArray(atlas.frames) ? atlas.frames.map((f: { filename: string }) => f.filename) : Object.keys(atlas.frames))
              } catch {
                throw new Refusal(`sprite ${sprite.name}: could not read its atlas ${sprite.json}`)
              }
            }
            const [problem] = spriteProblems(sprite as RawSprite, frames)
            if (problem) throw new Refusal(problem)
          }
          text = setSpriteDef(text, name, sprite)
        }

        await writeFile(file, text)
      }

      const saveFrames = async (req: IncomingMessage) => {
        const { atlases, sprites } = await readJson(req)
        const publicDir = server.config.publicDir
        const sheets: { json?: string | null, png: string }[] = JSON.parse(await readFile(join(json, 'sprites.json'), 'utf8')).sprites
        const writes: [string, string][] = []
        const framesOf = new Map<string, string[]>()

        const existing: string[] = (JSON.parse(await readFile(join(json, 'sprites.json'), 'utf8')).sprites as RawSprite[]).map(s => s.name)
        for (const { name, sprite } of sprites ?? []) {
          if (sprite && !existing.includes(name)) {
            const unusable = await newSpriteProblem(sprite, [])
            if (unusable) throw new Refusal(unusable)
          }
        }

        for (const { path, frames, create } of atlases ?? []) {
          // only atlases of the game's sprites, and ones that exist
          if (typeof path !== 'string' || !/^assets\/sprites\/[\w -]+\.json$/.test(path)) throw new Refusal(`unusable atlas path "${path}"`)
          if (!Array.isArray(frames)) throw new Refusal(`${path}: expected a list of frames`)

          const file = join(publicDir, path)
          // a new atlas is made only when asked, and never over a file
          if (create && await exists(file)) throw new Refusal(`there is already an atlas ${path}`)
          const text = create ? '{ "frames": [] }' : await readFile(file, 'utf8').catch(() => { throw new Refusal(`there is no atlas ${path}`) })
          const doc = parseAtlas(JSON.parse(text))

          // the size of the sheet, from a sprite that uses the atlas; frames already outside it are left to the one who made them
          const user = [...sheets, ...(sprites ?? []).map((c: { sprite: RawSprite }) => c.sprite).filter(Boolean)].find(s => s.json === path)
          const size = user && pngSize(new Uint8Array(await readFile(join(publicDir, user.png)).catch(() => Buffer.alloc(0))))
          const before = new Map(doc.frames.map(f => [f.filename, JSON.stringify(f)]))
          const changed = (frames as AtlasFrame[]).filter(f => before.get(f?.filename) !== JSON.stringify(f))
          const problems = [
            ...atlasProblems(frames as AtlasFrame[]),
            ...size ? atlasProblems(changed, size) : []
          ]
          if (problems.length) throw new Refusal(`${path}: ${problems[0]}`)

          framesOf.set(path, (frames as AtlasFrame[]).map(f => f.filename))
          writes.push([file, serializeAtlas({ ...doc, frames })])
        }

        // the sprites are checked against the frames as they will be
        let text = await readFile(join(json, 'sprites.json'), 'utf8')
        for (const { name, sprite } of sprites ?? []) {
          if (sprite !== null) {
            const known = sprite.json
              ? framesOf.get(sprite.json) ?? parseAtlas(JSON.parse(await readFile(join(publicDir, sprite.json), 'utf8'))).frames.map(f => f.filename)
              : undefined
            const [problem] = spriteProblems(sprite as RawSprite, known)
            if (problem) throw new Refusal(problem)
          }
          text = setSpriteDef(text, name, sprite)
        }

        // no sprite may be left naming a frame the atlas no longer has, even one not in this request
        for (const s of JSON.parse(text).sprites as RawSprite[]) {
          const known = s.json && framesOf.get(s.json)
          const [problem] = known ? spriteProblems(s, known) : []
          if (problem) throw new Refusal(problem)
        }

        // checked all: now write
        for (const [file, contents] of writes) await writeFile(file, contents)
        if (sprites?.length) await writeFile(join(json, 'sprites.json'), text)
      }

      const saveEvents = async (req: IncomingMessage) => {
        const { changes } = await readJson(req)
        const file = join(json, 'events.json')
        let text = await readFile(file, 'utf8')

        for (const { trigger, events } of changes) {
          if (typeof trigger !== 'string' || !/^\w[\w ]*(-\w+)?$/.test(trigger))
            throw new Refusal(`unusable trigger "${trigger}"`)
          if (events !== null && !Array.isArray(events)) throw new Refusal(`${trigger}: expected a list of events`)

          events?.forEach(({ conditions, actions }: { conditions?: RawCondition[], actions: RawAction[] }, n: number) => {
            const which = events.length > 1 ? `${trigger}, event ${n + 1}` : trigger
            const unusable = conditionsProblem(conditions)
            if (unusable) throw new Refusal(`${which}: ${unusable}`)
            if (conditions?.some(c => (c.type ?? 'step') === 'step' && (c as StepCondition).quest === undefined))
              throw new Refusal(`${which}: a step condition needs a quest`)

            actions?.forEach((action: RawAction, i: number) => {
              const problem = actionProblem(action)
              if (problem) throw new Refusal(`${which}, action ${i + 1}: ${problem}`)
            })
          })
          text = setEvents(text, trigger, events ?? [])
        }

        await writeFile(file, text)
      }

      const saveQuests = async (req: IncomingMessage) => {
        const { changes } = await readJson(req)
        const file = join(json, 'quests.json')
        let text = await readFile(file, 'utf8')
        const has = (name: string) => JSON.parse(text).quests.some((q: { name: string }) => q.name === name)

        // removals first, so a name can be taken over
        const ordered = [...changes].sort((a, b) => Number(b.steps === null) - Number(a.steps === null))

        for (const { quest, steps, from } of ordered) {
          if (typeof quest !== 'string' || !/^\w[\w ]{0,39}$/.test(quest)) throw new Refusal(`unusable quest name "${quest}"`)
          if (steps !== null) {
            if (!Array.isArray(steps)) throw new Refusal('expected a quest name and its steps')
            const [problem] = stepProblems(steps as RawStep[])
            if (problem) throw new Refusal(`${quest}: ${problem}`)
          }

          try {
            if (steps === null) text = removeQuest(text, quest)
            else if (from !== undefined && from !== quest) {
              text = renameQuest(text, from, quest)
              text = setSteps(text, quest, steps)
            }
            else text = has(quest) ? setSteps(text, quest, steps) : addQuest(text, quest, steps)
          } catch (error) {
            throw new Refusal(String(error instanceof Error ? error.message : error))
          }
        }

        await writeFile(file, text)
      }

      const saveLayer = async (req: IncomingMessage) => {
        const data = await readJson(req)
        const query = new URL(req.url, 'http://localhost').searchParams
        const file = query.get('file') || ''
        const room = query.get('room')

        // room layer files only: no paths, and never rooms.json itself
        if (!/^room[\w-]*\.json$/.test(file) || file === 'rooms.json')
          throw new Refusal(`files are named room*.json, not "${file}"`)
        if (data.width !== 320 || data.height !== 200) throw new Refusal('layer must be 320x200')

        if (file.endsWith('-priority.json')) {
          const isByte = (value: unknown) => Number.isInteger(value) && (value as number) >= 0
          if (!data.runs.every(isByte) || data.runs.some((v: number, i: number) => i % 2 === 0 && v > 199))
            throw new Refusal('priority runs must be pairs of a baseline (0-199) and a length')
          decodePriorityMap(data)
        } else {
          decodeGrid(data)
        }

        // work out the new rooms.json first, so a bad request writes nothing
        let rooms: string
        if (room) {
          if (!file.endsWith('-priority.json')) throw new Refusal('only priority maps are added to rooms.json')
          rooms = setPriority(await readFile(roomsFile, 'utf8'),
            room, query.get('alternate') === '1', `assets/json/${file}`)
        }

        await writeFile(join(json, file),
          JSON.stringify({ width: data.width, height: data.height, runs: data.runs }) + '\n')
        if (rooms) await writeFile(roomsFile, rooms)
      }

      const route = (path: string, handler: (req: IncomingMessage) => Promise<unknown>) => {
        server.middlewares.use(path, async (req: IncomingMessage, res: ServerResponse) => {
          try {
            const result = await handler(req)
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(result ?? {}))
          } catch (error) {
            res.statusCode = error instanceof Refusal ? error.status : 400
            res.end(error instanceof Refusal ? error.message : String(error))
          }
        })
      }

      // Vite only learns of a new public file when its watcher gets to it, and until
      // then answers with the page. Room data is read back as soon as it is written.
      server.middlewares.use('/assets/json', async (req, res, next) => {
        const file = req.url.split('?')[0].slice(1)
        if (!/^[\w-]+\.json$/.test(file)) return next()

        try {
          const body = await readFile(join(json, file))
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(body)
        } catch {
          res.statusCode = 404
          res.end(`no file ${file}`)
        }
      })

      route('/__editor/backgrounds', backgrounds)
      route('/__editor/room', createRoom)
      route('/__editor/doors', saveDoors)
      route('/__editor/blocks', saveBlocks)
      route('/__editor/sprites', saveSprites)
      route('/__editor/items', saveItems)
      route('/__editor/sheets', listSheets)
      route('/__editor/frames', saveFrames)
      route('/__editor/spritedefs', saveSpriteDefs)
      route('/__editor/events', saveEvents)
      route('/__editor/quests', saveQuests)
      route('/__save-grid', saveLayer)
    }
  }
}

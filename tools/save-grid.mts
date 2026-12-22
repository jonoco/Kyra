import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { decodeGrid } from '../src/pathgrid'
import { decodePriorityMap } from '../src/prioritymap'
import setPriority from './set-priority.mts'

/**
 * Lets the room editor write path grid and priority map files. Part of the dev server only.
 *
 * POST /__save-grid?file=room01.json with the encoded layer as the body. Files
 * named *-priority.json are priority maps, the rest path grids.
 *
 * Add &room=room01 (and &alternate=1) to point that room in rooms.json at a
 * priority map.
 */
export default function saveGrid (): Plugin {
  return {
    name: 'kyra-save-grid',
    apply: 'serve',
    configureServer (server) {
      server.middlewares.use('/__save-grid', async (req, res) => {
        const reply = (status: number, text: string) => {
          res.statusCode = status
          res.end(text)
        }

        // a JSON content type stops other web sites posting here without a CORS preflight
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
          return reply(405, 'expected a JSON POST')

        // room layer files only: no paths, and never rooms.json itself
        const query = new URL(req.url, 'http://localhost').searchParams
        const file = query.get('file') || ''
        const room = query.get('room')
        if (!/^room[\w-]*\.json$/.test(file) || file === 'rooms.json')
          return reply(400, `files are named room*.json, not "${file}"`)

        try {
          let body = ''
          for await (const chunk of req) {
            body += chunk
            if (body.length > 1e6) return reply(413, 'file is too large')
          }

          const data = JSON.parse(body)
          if (data.width !== 320 || data.height !== 200) return reply(400, 'layer must be 320x200')
          if (file.endsWith('-priority.json')) {
            const isByte = (value: unknown) => Number.isInteger(value) && (value as number) >= 0
            if (!data.runs.every(isByte) || data.runs.some((v: number, i: number) => i % 2 === 0 && v > 199))
              return reply(400, 'priority runs must be pairs of a baseline (0-199) and a length')
            decodePriorityMap(data)
          } else {
            decodeGrid(data)
          }

          // work out the new rooms.json first, so a bad request writes nothing
          const json = join(server.config.publicDir, 'assets/json')
          let rooms: string
          if (room) {
            if (!file.endsWith('-priority.json')) return reply(400, 'only priority maps are added to rooms.json')
            rooms = setPriority(await readFile(join(json, 'rooms.json'), 'utf8'),
              room, query.get('alternate') === '1', `assets/json/${file}`)
          }

          await writeFile(join(json, file),
            JSON.stringify({ width: data.width, height: data.height, runs: data.runs }) + '\n')
          if (rooms) await writeFile(join(json, 'rooms.json'), rooms)
          reply(200, 'saved')
        } catch (error) {
          reply(400, String(error))
        }
      })
    }
  }
}

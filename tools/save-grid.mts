import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { decodeGrid } from '../src/pathgrid'

/**
 * Lets the path editor write grid files. Part of the dev server only.
 *
 * POST /__save-grid?file=room01.json with the encoded grid as the body.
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

        // grid files only: no paths, and never rooms.json itself
        const file = new URL(req.url, 'http://localhost').searchParams.get('file') || ''
        if (!/^room[\w-]*\.json$/.test(file) || file === 'rooms.json')
          return reply(400, `grid files are named room*.json, not "${file}"`)

        try {
          let body = ''
          for await (const chunk of req) {
            body += chunk
            if (body.length > 1e6) return reply(413, 'grid is too large')
          }

          const data = JSON.parse(body)
          if (data.width !== 320 || data.height !== 200) return reply(400, 'grid must be 320x200')
          decodeGrid(data)

          await writeFile(join(server.config.publicDir, 'assets/json', file),
            JSON.stringify({ width: data.width, height: data.height, runs: data.runs }) + '\n')
          reply(200, 'saved')
        } catch (error) {
          reply(400, String(error))
        }
      })
    }
  }
}

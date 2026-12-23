/**
 * Atlas files: the JSON that says where each frame of a sprite is on its sheet,
 * as Phaser reads it. Most are lists of frames, some are objects of them by name.
 * The editor and the dev server both read and write them with this.
 */
export interface Rect { x: number, y: number, w: number, h: number }

export interface AtlasFrame {
  filename: string
  frame: Rect
  rotated?: boolean
  trimmed?: boolean
  /** where the frame sits within the full size of the sprite, when it was trimmed */
  spriteSourceSize?: Rect
  sourceSize?: { w: number, h: number }
  [other: string]: unknown
}

export interface AtlasDoc {
  frames: AtlasFrame[]
  /** the frames were an object by name in the file, and are written back so */
  hash: boolean
  /** everything else in the file, such as its meta */
  extra: Record<string, unknown>
}

export const parseAtlas = (data: any): AtlasDoc => {
  const { frames, ...extra } = data
  const hash = !Array.isArray(frames)
  const list: AtlasFrame[] = hash
    ? Object.entries(frames as Record<string, Omit<AtlasFrame, 'filename'>>).map(([filename, f]) => ({ filename, ...f }))
    : frames
  return { frames: structuredClone(list), hash, extra: structuredClone(extra) }
}

/** The plain data of a doc, to compare with another or write */
export const atlasData = (doc: AtlasDoc) => ({
  frames: doc.hash
    ? Object.fromEntries(doc.frames.map(({ filename, ...f }) => [filename, f]))
    : doc.frames,
  ...doc.extra
})

const compact = (value: unknown) => JSON.stringify(value).replace(/,/g, ', ').replace(/":/g, '": ')

/** The text of an atlas file, laid out one frame to a block */
export const serializeAtlas = (doc: AtlasDoc, newline = '\n'): string => {
  const known = ['filename', 'frame', 'rotated', 'trimmed', 'spriteSourceSize', 'sourceSize']
  const block = (f: AtlasFrame) => {
    const { filename, ...rest } = f
    const ordered = Object.entries({ ...(doc.hash ? {} : { filename }), ...Object.fromEntries(known.slice(1).filter(k => k in rest).map(k => [k, rest[k]])), ...Object.fromEntries(Object.entries(rest).filter(([k]) => !known.includes(k))) })
    const lines = ordered.map(([key, value]) =>
      `\t\t${JSON.stringify(key)}: ${typeof value === 'object' && value !== null ? compact(value) : JSON.stringify(value)}`)
    return doc.hash
      ? `\t${JSON.stringify(filename)}: {${newline}${lines.join(`,${newline}`)}${newline}\t}`
      : `\t{${newline}${lines.join(`,${newline}`)}${newline}\t}`
  }

  const [open, close] = doc.hash ? ['{', '}'] : ['[', ']']
  const parts = [`${JSON.stringify('frames')}: ${open}${newline}${doc.frames.map(block).join(`,${newline}`)}${newline}${close}`]
  for (const [key, value] of Object.entries(doc.extra)) parts.push(`${JSON.stringify(key)}: ${JSON.stringify(value, null, '\t')}`)
  return `{${newline}${parts.join(`,${newline}`)}${newline}}${newline}`
}

/** A new frame, untrimmed */
export const makeFrame = (filename: string, { x, y, w, h }: Rect): AtlasFrame => ({
  filename,
  frame: { x, y, w, h },
  rotated: false,
  trimmed: false,
  spriteSourceSize: { x: 0, y: 0, w, h },
  sourceSize: { w, h }
})

/** Put a frame at a new place or size. Its trimming is dropped: the frame is what is on the sheet there */
export const setFrameRect = (f: AtlasFrame, { x, y, w, h }: Rect) => {
  f.frame = { x, y, w, h }
  f.trimmed = false
  f.spriteSourceSize = { x: 0, y: 0, w, h }
  f.sourceSize = { w, h }
}

const whole = (n: unknown) => Number.isInteger(n)

/**
 * Problems with the frames of an atlas that would break it in play
 *
 * @param size the size of the sheet, if known, to check the frames lie within it
 */
export const atlasProblems = (frames: AtlasFrame[], size?: { w: number, h: number }): string[] => {
  const found: string[] = []
  const seen = new Set<string>()

  for (const f of frames) {
    const name = f?.filename
    if (typeof name !== 'string' || !name) { found.push('a frame needs a name'); continue }
    if (seen.has(name)) found.push(`two frames are called "${name}"`)
    seen.add(name)

    const r = f.frame
    if (!r || ![r.x, r.y, r.w, r.h].every(whole) || r.w < 1 || r.h < 1 || r.x < 0 || r.y < 0)
      found.push(`frame ${name} needs a whole-number area on the sheet`)
    else if (size && (r.x + r.w > size.w || r.y + r.h > size.h))
      found.push(`frame ${name} is outside the sheet (${size.w} by ${size.h})`)
    if (f.rotated) found.push(`frame ${name} is rotated, which the editor does not handle`)
  }
  return found
}

/** The width and height of a PNG, from its header */
export const pngSize = (bytes: Uint8Array): { w: number, h: number } | null => {
  const signature = [0x89, 0x50, 0x4e, 0x47]
  if (bytes.length < 24 || signature.some((b, i) => bytes[i] !== b)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return { w: view.getUint32(16), h: view.getUint32(20) }
}

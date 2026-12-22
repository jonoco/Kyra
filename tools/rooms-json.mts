/**
 * Edits to rooms.json that change no other text, so the hand-formatted file
 * keeps its layout.
 */

interface Property {
  keyStart: number
  valueStart: number
  valueEnd: number
}

const skipSpace = (text: string, at: number) => {
  while (/\s/.test(text[at])) at++
  return at
}

/** The index just past the string starting at `at` */
const endOfString = (text: string, at: number) => {
  for (at++; text[at] !== '"'; at++) {
    if (text[at] === '\\') at++
  }
  return at + 1
}

/** The index just past the value starting at `at`, in text known to be valid JSON */
const endOfValue = (text: string, at: number) => {
  if (text[at] === '"') return endOfString(text, at)

  if (text[at] !== '{' && text[at] !== '[') {
    while (!/[\s,\]}]/.test(text[at])) at++
    return at
  }

  let depth = 0
  do {
    if (text[at] === '"') {
      at = endOfString(text, at)
      continue
    }
    if (text[at] === '{' || text[at] === '[') depth++
    if (text[at] === '}' || text[at] === ']') depth--
    at++
  } while (depth)

  return at
}

/** Where each property of the object starting at `at` is */
const properties = (text: string, at: number) => {
  const found = new Map<string, Property>()

  at = skipSpace(text, at + 1)
  while (text[at] === '"') {
    const keyStart = at
    const keyEnd = endOfString(text, at)
    const valueStart = skipSpace(text, skipSpace(text, keyEnd) + 1)
    const valueEnd = endOfValue(text, valueStart)
    found.set(JSON.parse(text.slice(keyStart, keyEnd)), { keyStart, valueStart, valueEnd })

    at = skipSpace(text, valueEnd)
    if (text[at] === ',') at = skipSpace(text, at + 1)
  }

  return found
}

/** Where each element of the array starting at `at` starts */
const elements = (text: string, at: number) => {
  const starts: number[] = []

  at = skipSpace(text, at + 1)
  while (text[at] !== ']') {
    starts.push(at)
    at = skipSpace(text, endOfValue(text, at))
    if (text[at] === ',') at = skipSpace(text, at + 1)
  }

  return starts
}

/**
 * Point a room at its priority map
 *
 * @param text contents of rooms.json
 * @param name the room to change
 * @param alternate change the room's alternate version rather than the room
 * @param path value for the "priority" property
 * @returns the new contents
 */
export function setPriority (text: string, name: string, alternate: boolean, path: string): string {
  const data = JSON.parse(text)
  const index = data.rooms.findIndex((room: { name: string }) => room.name === name)
  if (index < 0) throw new Error(`rooms.json has no room "${name}"`)
  if (alternate && !data.rooms[index].alt) throw new Error(`room "${name}" has no alternate`)

  const rooms = properties(text, skipSpace(text, 0)).get('rooms')
  let start = elements(text, rooms.valueStart)[index]
  if (alternate) start = properties(text, start).get('alt').valueStart

  const found = properties(text, start)
  const value = JSON.stringify(path)
  const current = found.get('priority')
  if (current) return text.slice(0, current.valueStart) + value + text.slice(current.valueEnd)

  // on a line of its own, after the other file the room is made from
  const after = found.get('grid') || found.get('path')
  const beside = after || found.values().next().value
  if (!beside) throw new Error(`room "${name}" has no properties to add to`)

  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const indent = text.slice(text.lastIndexOf('\n', beside.keyStart) + 1, beside.keyStart)
  const property = `"priority": ${value}`

  return after
    ? text.slice(0, after.valueEnd) + `,${newline}${indent}${property}` + text.slice(after.valueEnd)
    : text.slice(0, beside.keyStart) + `${property},${newline}${indent}` + text.slice(beside.keyStart)
}

/**
 * Add a room to the end of the list
 *
 * @param text contents of rooms.json
 * @param room the new entry
 * @returns the new contents
 */
export function addRoom (text: string, room: object): string {
  JSON.parse(text)
  const rooms = properties(text, skipSpace(text, 0)).get('rooms')
  const starts = elements(text, rooms.valueStart)
  if (!starts.length) throw new Error('rooms.json has no rooms to follow')

  // indented like the entry before it
  const last = starts[starts.length - 1]
  const end = endOfValue(text, last)
  const indent = text.slice(text.lastIndexOf('\n', last) + 1, last)
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const entry = JSON.stringify(room, null, '\t').split('\n').join(newline + indent)

  return text.slice(0, end) + `,${newline}${indent}${entry}` + text.slice(end)
}

interface Point {
  x: number
  y: number
}

export interface Door {
  name: string
  x: number
  y: number
  width: number
  height: number
  entry: Point
  offPoint: Point
  animation?: { enter: string, exit: string } | null
}

/** A list of doors laid out the way they are written by hand */
const formatDoors = (doors: Door[], indent: string, newline: string) => {
  if (!doors.length) return '[]'

  const point = ({ x, y }: Point) => `{"x": ${x}, "y": ${y}}`
  const animation = (value: Door['animation']) => !value
    ? ['"animation": null']
    : ['"animation": {',
        ...Object.entries(value).map(([key, name], i, all) =>
          `\t${JSON.stringify(key)}: ${JSON.stringify(name)}${i < all.length - 1 ? ',' : ''}`),
        '}']

  const entries = doors.map(door => [
    '\t{',
    ...[
      `"name": ${JSON.stringify(door.name)},`,
      `"x": ${door.x}, "y": ${door.y},`,
      `"height": ${door.height}, "width": ${door.width},`,
      `"entry": ${point(door.entry)},`,
      `"offPoint": ${point(door.offPoint)},`,
      ...animation(door.animation)
    ].map(line => `\t\t${line}`),
    '\t}'
  ].join(newline + indent))

  return `[${newline}${indent}${entries.join(`,${newline}${indent}`)}${newline}${indent}]`
}

/**
 * Replace one of a room's lists
 *
 * @param text contents of rooms.json
 * @param name the room to change
 * @param alternate change the room's alternate version rather than the room
 * @param key which list
 * @param format lays the new list out, given the indentation of its property
 * @returns the new contents
 */
function setList (
  text: string, name: string, alternate: boolean, key: string,
  format: (indent: string, newline: string) => string
): string {
  const data = JSON.parse(text)
  const index = data.rooms.findIndex((room: { name: string }) => room.name === name)
  if (index < 0) throw new Error(`rooms.json has no room "${name}"`)

  const rooms = properties(text, skipSpace(text, 0)).get('rooms')
  let start = elements(text, rooms.valueStart)[index]
  if (alternate) start = properties(text, start).get('alt')?.valueStart

  const current = start === undefined ? undefined : properties(text, start).get(key)
  if (!current) throw new Error(`room "${name}" has no list of ${key} to replace`)

  const indent = text.slice(text.lastIndexOf('\n', current.keyStart) + 1, current.keyStart)
  const newline = text.includes('\r\n') ? '\r\n' : '\n'

  return text.slice(0, current.valueStart) + format(indent, newline) + text.slice(current.valueEnd)
}

export const setDoors = (text: string, name: string, alternate: boolean, doors: Door[]) =>
  setList(text, name, alternate, 'doors', (indent, newline) => formatDoors(doors, indent, newline))

export interface Block {
  name: string
  x: number
  y: number
  width: number
  height: number
}

/** One block to a line */
export const setBlocks = (text: string, name: string, alternate: boolean, blocks: Block[]) =>
  setList(text, name, alternate, 'blocks', (indent, newline) => {
    if (!blocks.length) return '[]'

    const lines = blocks.map(b => `${indent}\t{ "name": ${JSON.stringify(b.name)}, ` +
      `"x": ${b.x}, "y": ${b.y}, "height": ${b.height}, "width": ${b.width} }`)
    return `[${newline}${lines.join(`,${newline}`)}${newline}${indent}]`
  })

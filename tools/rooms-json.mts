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

/** JSON on one line, spaced the way events.json is written */
const inline = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`
  if (typeof value !== 'object' || value === null) return JSON.stringify(value)

  const properties = Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`)
  return properties.length ? `{ ${properties.join(', ')} }` : '{}'
}

/** Something placed in a room: a sprite or an item. Whatever else it has, such as a layer, is kept */
export interface Placed {
  name: string
  x: number
  y: number
  [other: string]: unknown
}

/** A room's sprites or items, one to a line */
const setPlaced = (text: string, name: string, alternate: boolean, key: 'sprites' | 'items', list: Placed[]) =>
  setList(text, name, alternate, key, (indent, newline) => {
    if (!list.length) return '[]'

    // the name and position first, then whatever else there is
    const lines = list.map(({ name: n, x, y, ...rest }) => `${indent}\t${inline({ name: n, x, y, ...rest })}`)
    return `[${newline}${lines.join(`,${newline}`)}${newline}${indent}]`
  })

export const setSprites = (text: string, name: string, alternate: boolean, sprites: Placed[]) =>
  setPlaced(text, name, alternate, 'sprites', sprites)

export const setItems = (text: string, name: string, alternate: boolean, items: Placed[]) =>
  setPlaced(text, name, alternate, 'items', items)

/** One action to a line */
const formatAction = ({ type, value }: { type: string, value?: unknown }) => {
  const start = `{ "type": ${JSON.stringify(type)}`
  if (value === undefined) return `${start} }`

  const written = inline(value)
  return `${start}, "value": ${written}${written.endsWith('}') ? '}' : ' }'}`
}

/** An event as written in events.json, less its trigger */
export interface EventCase {
  conditions?: unknown[]
  actions: { type: string, value?: unknown }[]
}

/**
 * Replace, add or remove the events for a trigger. A trigger may have several,
 * each for its own conditions. The events of other triggers are left as they
 * are, and the trigger's own take the place of its first one, or go last.
 *
 * @param text contents of events.json
 * @param events the trigger's events, in order, or none to remove them; those with no actions are dropped
 * @returns the new contents
 */
export function setEvents (text: string, trigger: string, events: EventCase[]): string {
  const data = JSON.parse(text)
  const list = properties(text, skipSpace(text, 0)).get('events')
  const starts = elements(text, list.valueStart)
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const indent = starts.length ? text.slice(text.lastIndexOf('\n', starts[0]) + 1, starts[0]) : '    '

  const written = (events ?? []).filter(e => e.actions?.length).map(({ conditions, actions }) => [
    '{',
    `  "trigger": ${JSON.stringify(trigger)},`,
    ...conditions?.length ? [`  "conditions": ${inline(conditions)},`] : [],
    '  "actions": [',
    actions.map(action => `    ${formatAction(action)}`).join(`,${newline}${indent}`),
    '  ]',
    '}'
  ].join(newline + indent))

  const first = data.events.findIndex((event: { trigger: string }) => event.trigger === trigger)
  const pieces: string[] = []
  data.events.forEach((event: { trigger: string }, i: number) => {
    if (event.trigger !== trigger) pieces.push(text.slice(starts[i], endOfValue(text, starts[i])))
    else if (i === first) pieces.push(...written)
  })
  if (first < 0) pieces.push(...written)

  if (!pieces.length) return text.slice(0, list.valueStart) + '[]' + text.slice(list.valueEnd)
  const body = `[${newline}${indent}${pieces.join(`,${newline}${indent}`)}${newline}${text.slice(text.lastIndexOf('\n', list.valueEnd - 1) + 1, list.valueEnd - 1)}]`
  return text.slice(0, list.valueStart) + body + text.slice(list.valueEnd)
}

interface Step {
  step: string
  trigger: string
  conditions: unknown[]
  actions: { type: string, value?: unknown }[]
}

/** A step laid out the way quests.json is written by hand; `indent` is the step's own */
const formatStep = (step: Step, indent: string, newline: string) => [
  '{',
  `  "step": ${JSON.stringify(step.step)},`,
  `  "trigger": ${JSON.stringify(step.trigger)},`,
  `  "conditions": ${inline(step.conditions)},`,
  step.actions.length
    ? ['  "actions": [', step.actions.map(action => `    ${formatAction(action)}`).join(`,${newline}${indent}`), '  ]'].join(newline + indent)
    : '  "actions": []',
  '}'
].join(newline + indent)

/** Where a quest, and the list of its steps, are in the text */
const findQuest = (text: string, name: string) => {
  const data = JSON.parse(text)
  const index = data.quests.findIndex((quest: { name: string }) => quest.name === name)
  if (index < 0) throw new Error(`quests.json has no quest "${name}"`)

  const quests = properties(text, skipSpace(text, 0)).get('quests')
  const start = elements(text, quests.valueStart)[index]
  return { data: data.quests[index], start, found: properties(text, start) }
}

/**
 * Replace the steps of a quest. Steps that are unchanged keep the text they
 * had, so only what was edited shows in a diff.
 *
 * @param text contents of quests.json
 * @param name the quest to change
 * @param steps all of the quest's steps, in order
 * @returns the new contents
 */
export function setSteps (text: string, name: string, steps: Step[]): string {
  const { data, found } = findQuest(text, name)
  const list = found.get('steps')
  if (!list) throw new Error(`quest "${name}" has no steps to replace`)

  // nothing to do if the steps are as they were, whatever the spacing between them
  if (JSON.stringify(data.steps) === JSON.stringify(steps)) return text

  const starts = elements(text, list.valueStart)
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const closing = text.slice(text.lastIndexOf('\n', list.keyStart) + 1, list.keyStart)
  const indent = starts.length ? text.slice(text.lastIndexOf('\n', starts[0]) + 1, starts[0]) : `${closing}  `

  // what each existing step looked like when read, to find the ones left alone
  const unchanged = new Map<string, string[]>()
  starts.forEach((start, i) => {
    const key = JSON.stringify(data.steps[i])
    unchanged.set(key, [...unchanged.get(key) ?? [], text.slice(start, endOfValue(text, start))])
  })

  const written = steps.map(step =>
    unchanged.get(JSON.stringify(step))?.shift() ?? formatStep(step, indent, newline))

  const array = written.length
    ? `[${newline}${indent}${written.join(`,${newline}${indent}`)}${newline}${closing}]`
    : '[]'
  return text.slice(0, list.valueStart) + array + text.slice(list.valueEnd)
}

/** Give a quest a new name, changing nothing else */
export function renameQuest (text: string, from: string, to: string): string {
  const name = findQuest(text, from).found.get('name')
  return text.slice(0, name.valueStart) + JSON.stringify(to) + text.slice(name.valueEnd)
}

/** Add a quest to the end of the list */
export function addQuest (text: string, name: string, steps: Step[]): string {
  const data = JSON.parse(text)
  if (data.quests.some((quest: { name: string }) => quest.name === name)) throw new Error(`quests.json already has a quest "${name}"`)

  const list = properties(text, skipSpace(text, 0)).get('quests')
  const starts = elements(text, list.valueStart)
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const last = starts[starts.length - 1]
  const closing = text.slice(text.lastIndexOf('\n', list.keyStart) + 1, list.keyStart)
  // indented like the quest before it
  const indent = last === undefined ? `${closing}  ` : text.slice(text.lastIndexOf('\n', last) + 1, last)
  const stepIndent = `${indent}    `

  const quest = [
    '{',
    `  "name": ${JSON.stringify(name)},`,
    steps.length
      ? ['  "steps": [', steps.map(step => `    ${formatStep(step, stepIndent, newline)}`).join(`,${newline}${indent}`), '  ]'].join(newline + indent)
      : '  "steps": []',
    '}'
  ].join(newline + indent)

  if (last === undefined) return text.slice(0, list.valueStart) + `[${newline}${indent}${quest}${newline}${closing}]` + text.slice(list.valueEnd)
  const end = endOfValue(text, last)
  return text.slice(0, end) + `,${newline}${indent}${quest}` + text.slice(end)
}

/** Remove a quest */
export function removeQuest (text: string, name: string): string {
  const { start } = findQuest(text, name)
  const list = properties(text, skipSpace(text, 0)).get('quests')
  const starts = elements(text, list.valueStart)
  const index = starts.indexOf(start)
  const end = endOfValue(text, start)

  if (starts.length === 1) return text.slice(0, list.valueStart) + '[]' + text.slice(list.valueEnd)
  // take the comma on whichever side there is another quest
  return index
    ? text.slice(0, endOfValue(text, starts[index - 1])) + text.slice(end)
    : text.slice(0, starts[0]) + text.slice(starts[1])
}

/**
 * A sprite as sprites.json lays it out by hand: tabs, objects over several
 * lines, and a list of names on a line (wrapped if long)
 */
const formatSprite = (value: unknown, indent: string, newline: string): string => {
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    if (value.every(v => typeof v !== 'object' || v === null)) {
      const names = value.map(v => JSON.stringify(v))
      const line = `[ ${names.join(', ')} ]`
      if (line.length <= 90) return line
      // several to a line
      const rows: string[] = []
      for (let i = 0; i < names.length; i += 6) rows.push(names.slice(i, i + 6).join(', '))
      return `[${newline}${rows.map(r => `${indent}\t${r}`).join(`,${newline}`)}${newline}${indent}]`
    }
    return `[${newline}${value.map(v => `${indent}\t${formatSprite(v, indent + '\t', newline)}`).join(`,${newline}`)}${newline}${indent}]`
  }
  if (typeof value !== 'object' || value === null) return JSON.stringify(value)

  const entries = Object.entries(value).filter(([, v]) => v !== undefined)
  if (!entries.length) return '{}'
  // a small object of plain values stays on a line, as `"action": { "click": true }` is written
  const plain = entries.every(([, v]) => typeof v !== 'object' || v === null)
  const short = `{ ${entries.map(([key, v]) => `${JSON.stringify(key)}: ${JSON.stringify(v)}`).join(', ')} }`
  if (plain && short.length <= 70) return short
  const lines = entries.map(([key, v]) => `${indent}\t${JSON.stringify(key)}: ${formatSprite(v, indent + '\t', newline)}`)
  return `{${newline}${lines.join(`,${newline}`)}${newline}${indent}}`
}

/**
 * Replace, add or remove a sprite in sprites.json, by name. A new sprite goes
 * last; the others are left as they are.
 *
 * @param text contents of sprites.json
 * @param sprite the sprite as it is to be, or null to remove it
 * @returns the new contents
 */
export function setSpriteDef (text: string, name: string, sprite: { name: string, [key: string]: unknown } | null): string {
  const data = JSON.parse(text)
  const index = data.sprites.findIndex((s: { name: string }) => s.name === name)
  const list = properties(text, skipSpace(text, 0)).get('sprites')
  const starts = elements(text, list.valueStart)
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const indent = starts.length ? text.slice(text.lastIndexOf('\n', starts[0]) + 1, starts[0]) : '\t\t'

  if (sprite === null) {
    if (index < 0) return text
    const end = endOfValue(text, starts[index])
    if (starts.length === 1) return text.slice(0, list.valueStart) + '[]' + text.slice(list.valueEnd)
    // the comma on whichever side there is another sprite
    return index
      ? text.slice(0, endOfValue(text, starts[index - 1])) + text.slice(end)
      : text.slice(0, starts[0]) + text.slice(starts[1])
  }

  const written = formatSprite(sprite, indent, newline)
  if (index >= 0) return text.slice(0, starts[index]) + written + text.slice(endOfValue(text, starts[index]))
  if (!starts.length) return text.slice(0, list.valueStart) + `[${newline}${indent}${written}${newline}${indent.slice(1)}]` + text.slice(list.valueEnd)

  const end = endOfValue(text, starts[starts.length - 1])
  return text.slice(0, end) + `,${newline}${indent}${written}` + text.slice(end)
}

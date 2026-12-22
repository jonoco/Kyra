/**
 * What each type of action in events.json needs. The game parses every event as
 * it starts, so one malformed action stops it; the editor checks before saving.
 */
export interface RawAction {
  type: string
  value?: any
}

type Field = 'string' | 'number' | 'array' | 'any'

/** A value's required fields, or the type of a value that is not an object */
const SHAPES: Record<string, Record<string, Field> | 'string' | 'number' | 'any'> = {
  addItem: { item: 'string', x: 'number', y: 'number' },
  altRoom: 'string',
  killBlock: { block: 'string' },
  killSprite: { sprite: 'string' },
  modAttr: { sprite: 'string', attr: 'string', value: 'any' },
  modMeta: { sprite: 'string', attr: 'string', value: 'any' },
  modRoomMeta: { room: 'string', attr: 'string', value: 'any' },
  move: { x: 'number', y: 'number' },
  moveSprite: { sprite: 'string', path: 'array' },
  playAnim: { sprite: 'string', animName: 'string' },
  putSprite: { sprite: 'string', x: 'number', y: 'number' },
  quit: 'any',
  removeItem: { item: 'string' },
  say: { text: 'string' },
  sayAnim: { sprite: 'string', animName: 'string', text: 'string' },
  signal: 'string',
  togAnim: { sprite: 'string', animName: 'string' },
  turn: { direction: 'string' },
  wait: 'number'
}

export const ACTION_TYPES = Object.keys(SHAPES)

const is = (field: Field, value: unknown) => {
  if (field === 'any') return value !== undefined
  if (field === 'array') return Array.isArray(value) && value.length > 0
  if (field === 'number') return Number.isFinite(value)
  return typeof value === 'string' && value.length > 0
}

/** What is wrong with an action, if anything */
export const actionProblem = ({ type, value }: RawAction) => {
  if (!Object.hasOwn(SHAPES, type)) return `there is no action "${type}"`

  const shape = SHAPES[type]
  if (shape === 'any') return
  if (typeof shape === 'string')
    return is(shape, value) ? undefined : `${type} needs a ${shape} as its value`

  if (typeof value !== 'object' || value === null) return `${type} needs ${Object.keys(shape).join(', ')}`
  const missing = Object.entries(shape).find(([key, field]) => !is(field, value[key]))
  if (missing) return `${type} needs ${missing[0]}`
}

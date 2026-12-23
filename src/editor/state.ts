/**
 * What the editor is working on and how, shared by its modules
 */
import { createGrid, encodeGrid } from '../pathgrid'
import type { AtlasDoc } from '../atlas'
import type { RawCondition } from '../conditions'
import type { RawStep } from '../questSchema'
import { createPriorityMap, encodePriorityMap } from '../prioritymap'
import { brushCells, Cell, History, Layer } from './paint'
import type { Room } from './rooms'

/** A sprite as sprites.json defines it, as far as the editor needs */
export interface SpriteDef {
  name: string
  png: string
  json?: string | null
  action?: unknown
  animated?: boolean
  invisible?: boolean
  reverse?: boolean
  startFrame?: string
  animations?: Record<string, { name: string, frames: string[], speed: number, loop?: boolean, start?: boolean }> | null
}

export const WIDTH = 320
export const HEIGHT = 200

export type LayerName = 'path' | 'priority'

/** The named rectangles a room has */
export type Kind = 'doors' | 'blocks' | 'sprites' | 'items'

/** What is being edited: one of the painted layers, or a kind of rectangle */
export type Mode = LayerName | 'doors' | 'blocks' | 'sprites' | 'animations' | 'frames' | 'quests' | 'events'

export type Tool = 'brush' | 'fill' | 'baseline'

/** One editable file of the room */
export interface Document extends Layer {
  history: History
  /** the file's contents, to tell whether there are unsaved changes */
  saved: string
}

export const createDocument = (layer: Layer): Document => ({ ...layer, history: new History(), saved: '' })

export const state = {
  rooms: [] as Room[],
  room: null as Room,
  documents: {
    path: createDocument(createGrid(WIDTH, HEIGHT)),
    priority: createDocument(createPriorityMap(WIDTH, HEIGHT))
  } as Record<LayerName, Document>,
  /** every room's doors and blocks, by the rooms.json entry they belong to */
  lists: { doors: {}, blocks: {}, sprites: {}, items: {} } as Record<Kind, Record<string, any[]>>,
  /** each list as it is in rooms.json */
  saved: { doors: {}, blocks: {}, sprites: {}, items: {} } as Record<Kind, Record<string, string>>,
  history: { doors: { past: [], future: [] }, blocks: { past: [], future: [] }, sprites: { past: [], future: [] }, items: { past: [], future: [] } } as
    Record<Kind, { past: string[], future: string[] }>,
  /** name of the selected door or block; a door's is the room it leads to */
  selected: null as string,
  /** set while waiting for a rectangle to be drawn: a new door's destination, or '' for a block */
  drawing: null as string,
  /** that rectangle, while being dragged out */
  dragBox: null as { from: Cell, to: Cell },
  /** what listens for block names */
  events: [] as { trigger: string, conditions?: RawCondition[], actions: { type: string, value?: any }[] }[],
  /** in events mode, which of the selected trigger's events is being edited: a trigger may have several, for different conditions */
  variant: 0,
  /** each trigger's events as they are in events.json */
  savedEvents: {} as Record<string, string>,
  /** every atlas read, as an editable copy, and as each is in its file */
  atlases: {} as Record<string, AtlasDoc>,
  savedAtlases: {} as Record<string, string>,
  /** in frames mode, the frame being edited (`selected` is its sprite) */
  frame: null as string,
  /** in animations mode, the animation being edited (`selected` is its sprite) and how far the sheet is zoomed */
  animation: null as string,
  sheetZoom: 3,
  /** each sprite as it is in sprites.json */
  savedSprites: {} as Record<string, string>,
  /** in sprites mode, the animation shown for a sprite (by name) instead of the one the game starts with */
  preview: {} as Record<string, string>,
  /** the game's sprite definitions, for checking the animations events use, and for placing them */
  sprites: [] as SpriteDef[],
  /** set while the next click on the room is to give a position */
  picking: null as (cell: Cell) => void,
  /** every quest's steps, which listen for triggers like events do */
  quests: [] as { name: string, steps: RawStep[] }[],
  /** each quest's steps as they are in quests.json */
  savedQuests: {} as Record<string, string>,
  /** in quests mode the quest being edited is `selected`; in events mode it is the event's trigger; this is the index of its step being edited */
  step: null as number,
  mode: 'path' as Mode,
  tool: 'brush' as Tool,
  /** painting blocked cells or a region, rather than walkable cells or nothing */
  painting: true,
  baseline: 199,
  size: 4,
  brush: brushCells(4, 'round'),
  /** cell under the pointer */
  hover: null as Cell
}

/** The kind of rectangle being edited, if the mode is for one */
export const kind = (): Kind => state.mode === 'doors' || state.mode === 'blocks' ? state.mode : null

/** Painting a layer, rather than editing doors, blocks or quests */
export const isLayerMode = () => state.mode === 'path' || state.mode === 'priority'

/** Which history undo goes through: quests and events are edited along with blocks */
export const historyKind = (): Kind =>
  kind() ?? (state.mode === 'quests' || state.mode === 'events' || state.mode === 'animations' || state.mode === 'frames' ? 'blocks' : state.mode === 'sprites' ? 'sprites' : null)

/** The layer on show; doors are placed over the path grid */
export const layerName = (): LayerName => state.mode === 'priority' ? 'priority' : 'path'

export const encode = (which: LayerName) => JSON.stringify(which === 'path'
  ? encodeGrid(state.documents.path)
  : encodePriorityMap(state.documents.priority))

export const isDirty = (which: LayerName) => encode(which) !== state.documents[which].saved
/** Unsaved painting, which is lost on changing rooms; door edits are kept */
export const layersDirty = () => isDirty('path') || isDirty('priority')

export const filePath = (which = layerName()) => which === 'path' ? state.room.grid : state.room.priority

export const isBlocked = ({ x, y }: Point) =>
  x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && state.documents.path.cells[y * WIDTH + x] === 1

/**
 * What the editor is working on and how, shared by its modules
 */
import { createGrid, encodeGrid } from '../pathgrid'
import { createPriorityMap, encodePriorityMap } from '../prioritymap'
import { brushCells, Cell, History, Layer } from './paint'
import type { Room } from './rooms'

export const WIDTH = 320
export const HEIGHT = 200

export type Mode = 'path' | 'priority'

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
  } as Record<Mode, Document>,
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

export const encode = (which: Mode) => JSON.stringify(which === 'path'
  ? encodeGrid(state.documents.path)
  : encodePriorityMap(state.documents.priority))

export const isDirty = (which: Mode) => encode(which) !== state.documents[which].saved
export const anyDirty = () => isDirty('path') || isDirty('priority')

export const filePath = (which = state.mode) => which === 'path' ? state.room.grid : state.room.priority

export const isBlocked = ({ x, y }: Point) =>
  x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && state.documents.path.cells[y * WIDTH + x] === 1

/**
 * What the editor is working on and how, shared by its modules
 */
import { createGrid, encodeGrid } from '../pathgrid'
import { createPriorityMap, encodePriorityMap } from '../prioritymap'
import { brushCells, Cell, History, Layer } from './paint'
import type { Room } from './rooms'

export const WIDTH = 320
export const HEIGHT = 200

export type LayerName = 'path' | 'priority'

/** What is being edited: one of the painted layers, or the doors */
export type Mode = LayerName | 'doors'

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
  /** every room's doors, by the rooms.json entry they belong to */
  doors: {} as Record<string, DoorData[]>,
  /** each list as it is in rooms.json */
  savedDoors: {} as Record<string, string>,
  doorHistory: { past: [] as string[], future: [] as string[] },
  /** the room the selected door leads to */
  selectedDoor: null as string,
  /** the destination of a door about to be drawn */
  drawingDoor: null as string,
  /** its click area, while being dragged out */
  doorBox: null as { from: Cell, to: Cell },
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

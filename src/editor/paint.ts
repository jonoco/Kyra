import type { PathGrid } from '../pathgrid'

export type BrushShape = 'round' | 'square'

export interface Cell {
  x: number
  y: number
}

/** Cells covered by a brush, as offsets from the cell under the cursor */
export const brushCells = (size: number, shape: BrushShape): Cell[] => {
  const first = 0 - Math.floor((size - 1) / 2)
  const centre = first + (size - 1) / 2
  const cells: Cell[] = []

  for (let y = first; y < first + size; y++) {
    for (let x = first; x < first + size; x++) {
      if (shape === 'square' || Math.hypot(x - centre, y - centre) <= size / 2) cells.push({ x, y })
    }
  }

  return cells
}

/**
 * Paint a straight stroke, so that a fast drag leaves no gaps
 *
 * @returns true if any cell changed
 */
export const paintLine = (grid: PathGrid, from: Cell, to: Cell, brush: Cell[], value: 0 | 1) => {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
  let changed = false

  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0
    const centreX = Math.round(from.x + (to.x - from.x) * t)
    const centreY = Math.round(from.y + (to.y - from.y) * t)

    for (const offset of brush) {
      const x = centreX + offset.x
      const y = centreY + offset.y
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue

      const index = y * grid.width + x
      if (grid.cells[index] !== value) {
        grid.cells[index] = value
        changed = true
      }
    }
  }

  return changed
}

/** Undo and redo over whole-grid snapshots, which are small enough to keep */
export class History {
  private past: Uint8Array[] = []
  private future: Uint8Array[] = []
  private limit: number

  constructor (limit = 100) {
    this.limit = limit
  }

  /** Remember how the grid looked before an edit */
  push (before: Uint8Array) {
    this.past.push(before)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }

  undo (cells: Uint8Array) {
    return this.step(cells, this.past, this.future)
  }

  redo (cells: Uint8Array) {
    return this.step(cells, this.future, this.past)
  }

  private step (cells: Uint8Array, from: Uint8Array[], to: Uint8Array[]) {
    const snapshot = from.pop()
    if (!snapshot) return false

    to.push(cells.slice())
    cells.set(snapshot)
    return true
  }
}

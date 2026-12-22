/** A path grid or a priority map: one value per art pixel, row by row */
export interface Layer {
  width: number
  height: number
  cells: Uint8Array
}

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
export const paintLine = (grid: Layer, from: Cell, to: Cell, brush: Cell[], value: number) => {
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

/**
 * Fill the area of like cells around a starting cell. Spreads up, down, left and
 * right only, so it does not leak through diagonal outlines.
 *
 * @returns true if any cell changed
 */
export const floodFill = (grid: Layer, start: Cell, value: number) => {
  const { width, height, cells } = grid
  if (start.x < 0 || start.y < 0 || start.x >= width || start.y >= height) return false

  const first = start.y * width + start.x
  if (cells[first] === value) return false

  const target = cells[first]
  const queue = [first]
  cells[first] = value

  const visit = (index: number) => {
    if (cells[index] !== target) return
    cells[index] = value
    queue.push(index)
  }

  while (queue.length) {
    const index = queue.pop()
    const x = index % width
    if (x > 0) visit(index - 1)
    if (x < width - 1) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index < width * (height - 1)) visit(index + width)
  }

  return true
}

/** Undo and redo over whole-layer snapshots, which are small enough to keep */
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

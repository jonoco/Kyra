/**
 * Walkable areas of a room, one cell per art pixel.
 *
 * On disk a grid is run-length encoded: `runs` holds the lengths of alternating
 * walkable and blocked stretches, row by row, starting with walkable (so the
 * first run is 0 if the top left cell is blocked).
 */
export interface PathGridData {
  width: number
  height: number
  runs: number[]
}

export interface PathGrid {
  width: number
  height: number
  /** 1 for a blocked cell, 0 for a walkable one, indexed by y * width + x */
  cells: Uint8Array
}

export const createGrid = (width: number, height: number): PathGrid =>
  ({ width, height, cells: new Uint8Array(width * height) })

export const decodeGrid = ({ width, height, runs }: PathGridData): PathGrid => {
  const grid = createGrid(width, height)
  let start = 0

  runs.forEach((length, i) => {
    if (i % 2) grid.cells.fill(1, start, start + length)
    start += length
  })

  if (start !== grid.cells.length)
    throw new Error(`path grid runs cover ${start} cells, expected ${grid.cells.length}`)

  return grid
}

export const encodeGrid = ({ width, height, cells }: PathGrid): PathGridData => {
  const runs: number[] = []
  let value = 0
  let length = 0

  for (const cell of cells) {
    if (cell === value) {
      length++
    } else {
      runs.push(length)
      value = cell
      length = 1
    }
  }
  runs.push(length)

  return { width, height, runs }
}

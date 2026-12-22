/**
 * Parts of a room's art that can hide the player, one cell per art pixel.
 *
 * A cell is 0, or the baseline of the object painted there: the row where that
 * object meets the ground. Whatever stands above the baseline is behind it.
 *
 * On disk a map is run-length encoded: `runs` holds pairs of a cell value and
 * the number of cells in a row that have it, row by row.
 */
export interface PriorityMapData {
  width: number
  height: number
  runs: number[]
}

export interface PriorityMap {
  width: number
  height: number
  /** baseline of each cell, or 0 for none, indexed by y * width + x */
  cells: Uint8Array
}

export const createPriorityMap = (width: number, height: number): PriorityMap =>
  ({ width, height, cells: new Uint8Array(width * height) })

export const decodePriorityMap = ({ width, height, runs }: PriorityMapData): PriorityMap => {
  const map = createPriorityMap(width, height)
  let start = 0

  for (let i = 0; i < runs.length; i += 2) {
    const [value, length] = [runs[i], runs[i + 1]]
    map.cells.fill(value, start, start + length)
    start += length
  }

  if (start !== map.cells.length)
    throw new Error(`priority map runs cover ${start} cells, expected ${map.cells.length}`)

  return map
}

export const encodePriorityMap = ({ width, height, cells }: PriorityMap): PriorityMapData => {
  const runs: number[] = []
  let value = cells[0]
  let length = 0

  for (const cell of cells) {
    if (cell === value) {
      length++
    } else {
      runs.push(value, length)
      value = cell
      length = 1
    }
  }
  runs.push(value, length)

  return { width, height, runs }
}

/** The distinct baselines painted on a map, nearest the top first */
export const baselines = ({ cells }: PriorityMap): number[] =>
  [...new Set(cells)].filter(value => value).sort((a, b) => a - b)

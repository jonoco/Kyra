import PF from 'pathfinding'
import { dlog, log } from './utils'
import { enterRoom, onDebug } from './signals';
import { DebugLevel } from './Debug';
import { decodeGrid, PathGrid } from './pathgrid';


export default class Pathing {
  game: Phaser.State;
  /** size of one grid cell on screen; a cell is one pixel of the room art */
  tileSize: number;
  debugLevel: DebugLevel;
  debugTiles: Phaser.BitmapData;
  debugImage: Phaser.Image;
  cells: PathGrid;
  grid: any;
  finder: any;

  constructor(game: Phaser.State) {
    this.game = game
    this.tileSize = window.app.scaleFactor
    this.debugLevel = DebugLevel.off
    this.finder = new PF.AStarFinder({
      allowDiagonal: true,
      dontCrossCorners: true
    })

    onDebug.add(this.toggleDebugLevel, this);
    enterRoom.add(this.displayDebugTiles, this);
  }


  /**
   * Change pathing grid
   *
   * @param {String} gridName name for new grid
   */
  importGrid(gridName: string) {
    this.cells = decodeGrid(this.game.cache.getJSON(gridName))

    const { width, height, cells } = this.cells
    const matrix = []
    for (let y = 0; y < height; y++) {
      matrix.push(Array.from(cells.subarray(y * width, (y + 1) * width)))
    }
    this.grid = new PF.Grid(width, height, matrix)
  }


  toggleDebugLevel(debugLevel: DebugLevel) {
    this.debugLevel = debugLevel;
    this.displayDebugTiles()
  }


  /**
   * Show blocked cells over the room while debugging
   */
  displayDebugTiles() {
    const show = this.debugLevel == DebugLevel.screen
    if (!this.debugImage) {
      if (!show) return

      this.debugTiles = this.game.make.bitmapData(this.cells.width, this.cells.height)
      this.debugImage = this.game.add.image(0, 0, this.debugTiles)
      this.debugImage.scale.setTo(this.tileSize)
    }

    this.debugImage.visible = show
    if (!show) return

    const { width, cells } = this.cells
    this.debugTiles.clear()
    this.debugTiles.context.fillStyle = 'rgba(255, 0, 0, 0.5)'
    cells.forEach((blocked, i) => {
      if (blocked) this.debugTiles.context.fillRect(i % width, Math.floor(i / width), 1, 1)
    })
    this.debugTiles.dirty = true
  }


  /** Grid cell containing a screen coordinate */
  getCell(position: number) {
    // the nudge keeps cell * tileSize from rounding down into the previous cell
    return Math.floor(position / this.tileSize + 1e-6)
  }


  /**
   * Tries to find a route in the pathfinding grid from a starting point
   *
   * @param {Position} startPos starting position on screen
   * @param {Position} endPos ending position on screen
   * @returns cells to walk through, or nothing if there is no route
   */
  findWay(startPos: Point, endPos: Point): [number, number][] {
    const { width, height, cells } = this.cells
    const clamp = (value: number, size: number) => Math.min(Math.max(value, 0), size - 1)

    const startX = clamp(this.getCell(startPos.x), width)
    const startY = clamp(this.getCell(startPos.y), height)
    const endX = this.getCell(endPos.x)
    const endY = this.getCell(endPos.y)

    dlog(`moving from cell { ${startX}, ${startY} } to { ${endX}, ${endY} }`);

    if (endX >= width || endX < 0 || endY >= height || endY < 0) {
      log(`cannot move to cell { ${endX}, ${endY} }`)
      return
    }

    if (startX == endX && startY == endY) return

    // a blocked cell is never reachable, so don't search the whole room for it
    if (cells[endY * width + endX]) return

    const path = this.finder.findPath(startX, startY, endX, endY, this.grid.clone());

    if (path.length == 0) {
      dlog(`no walkable path found`)
      return;
    }

    return PF.Util.smoothenPath(this.grid, path);
  }
}

import { baselines, PriorityMap } from './prioritymap'


/**
 * A piece of a room's art, drawn again over whatever stands behind it
 */
export default class Cutout extends Phaser.Image {
  /** row of the room art where the object meets the ground */
  baseline: number;
  private art: Phaser.BitmapData;

  constructor(game: Phaser.Game, x: number, y: number, art: Phaser.BitmapData, baseline: number) {
    super(game, x * window.app.scaleFactor, y * window.app.scaleFactor, art);

    this.name = `cutout-${baseline}`;
    this.art = art;
    this.baseline = baseline;
    this.scale.setTo(window.app.scaleFactor);
  }


  /** Cut one image out of the room art for each baseline on the map */
  static fromMap(game: Phaser.Game, room: HTMLImageElement, map: PriorityMap): Cutout[] {
    const { width, height, cells } = map

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    context.drawImage(room, 0, 0)
    const pixels = context.getImageData(0, 0, width, height).data

    return baselines(map).map(baseline => {
      let left = width, top = height, right = 0, bottom = 0

      cells.forEach((cell, i) => {
        if (cell !== baseline) return

        left = Math.min(left, i % width)
        right = Math.max(right, i % width)
        top = Math.min(top, Math.floor(i / width))
        bottom = Math.max(bottom, Math.floor(i / width))
      })

      const art = game.make.bitmapData(right - left + 1, bottom - top + 1)
      const image = art.context.createImageData(art.width, art.height)

      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const from = y * width + x
          if (cells[from] !== baseline) continue

          const to = (y - top) * art.width + x - left
          image.data.set(pixels.subarray(from * 4, from * 4 + 4), to * 4)
        }
      }

      art.context.putImageData(image, 0, 0)
      art.dirty = true

      return new Cutout(game, left, top, art, baseline)
    })
  }


  destroy(destroyChildren?: boolean) {
    super.destroy(destroyChildren)
    this.art.destroy()
  }
}

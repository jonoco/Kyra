/**
 * The canvases showing the room, and how they are zoomed and scrolled
 */
import { element } from './dom'
import type { Cell } from './paint'
import { HEIGHT, WIDTH } from './state'

export const main = document.querySelector('main')
const stage = element('stage')
export const art = element<HTMLCanvasElement>('art').getContext('2d')
export const overlay = element<HTMLCanvasElement>('overlay')
/** the top canvas, which takes the pointer and is drawn at screen resolution */
export const cursor = element<HTMLCanvasElement>('cursor')

export const view = {
  zoom: 4,
  /** called after the zoom changes, which clears the top canvas */
  onZoom: () => {}
}

export const cellAt = (event: PointerEvent): Cell => {
  const bounds = cursor.getBoundingClientRect()
  return {
    x: Math.floor((event.clientX - bounds.left) / view.zoom),
    y: Math.floor((event.clientY - bounds.top) / view.zoom)
  }
}

const setZoom = (next: number, anchor?: { x: number, y: number }) => {
  next = Math.min(Math.max(next, 1), 24)

  // keep the art under the anchor still while zooming
  const before = stage.getBoundingClientRect()
  const at = anchor && { x: (anchor.x - before.left) / view.zoom, y: (anchor.y - before.top) / view.zoom }

  view.zoom = next
  stage.style.width = `${WIDTH * next}px`
  stage.style.height = `${HEIGHT * next}px`
  cursor.width = WIDTH * next
  cursor.height = HEIGHT * next
  element('zoom').textContent = `${Number(next.toFixed(2))}×`

  if (at) {
    const after = stage.getBoundingClientRect()
    main.scrollLeft += after.left + at.x * next - anchor.x
    main.scrollTop += after.top + at.y * next - anchor.y
  }

  view.onZoom()
}

/** Zoom in or out to the next whole number, where art pixels are all one size */
export const zoomStep = (direction: number, anchor?: { x: number, y: number }) =>
  setZoom(direction > 0 ? Math.floor(view.zoom) + 1 : Math.ceil(view.zoom) - 1, anchor)

/** The largest zoom that shows the whole room */
export const fitZoom = () => {
  const style = getComputedStyle(main)
  const width = main.offsetWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const height = main.offsetHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
  setZoom(Math.min(width / WIDTH, height / HEIGHT))
  main.scrollTo(0, 0)
}

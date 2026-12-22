/**
 * Drag bars to resize the side panel and the right hand panel. The widths are
 * kept in the browser, and the room is fitted to the space left on letting go.
 */
import { element } from './dom'
import { fitZoom } from './view'

const MIN = 180
/** the room view keeps at least this much */
const KEEP = 300

interface Bar {
  id: string
  variable: string
  /** the panel is on the left, so dragging right widens it */
  left: boolean
  panel: () => HTMLElement
}

const bars: Bar[] = [
  { id: 'sideResizer', variable: '--side-width', left: true, panel: () => document.querySelector('aside') },
  { id: 'inspectorResizer', variable: '--inspector-width', left: false, panel: () => element('inspector') }
]

const key = (bar: Bar) => `kyra.editor${bar.variable}`

const setWidth = (bar: Bar, width: number) => {
  const other = bars.find(b => b !== bar)
  const used = other.panel().offsetWidth
  const max = Math.max(MIN, window.innerWidth - used - KEEP)
  document.documentElement.style.setProperty(bar.variable, `${Math.round(Math.min(max, Math.max(MIN, width)))}px`)
}

for (const bar of bars) {
  const handle = element(bar.id)
  const panel = bar.panel

  const saved = Number(localStorage.getItem(key(bar)))
  if (saved) setWidth(bar, saved)

  handle.addEventListener('pointerdown', event => {
    event.preventDefault()
    handle.setPointerCapture(event.pointerId)
    handle.classList.add('dragging')

    const start = { x: event.clientX, width: panel().offsetWidth }
    const move = (e: PointerEvent) => setWidth(bar, start.width + (e.clientX - start.x) * (bar.left ? 1 : -1))
    const end = () => {
      handle.classList.remove('dragging')
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      localStorage.setItem(key(bar), String(panel().offsetWidth))
      fitZoom()
    }

    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  })

  // back to the default
  handle.addEventListener('dblclick', () => {
    document.documentElement.style.removeProperty(bar.variable)
    localStorage.removeItem(key(bar))
    fitZoom()
  })
}

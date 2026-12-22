/**
 * The "New room" dialog
 */
import { element, message, report } from './dom'
import { listRooms, openRoom } from './roomList'
import { layersDirty, state } from './state'
import { dirtyDoorKeys } from './doors'

const dialog = element<HTMLDialogElement>('newRoom')
const form = dialog.querySelector('form')
const nameInput = element<HTMLInputElement>('newRoomName')
const musicSelect = element<HTMLSelectElement>('newRoomMusic')
const createButton = element<HTMLButtonElement>('newRoomCreate')

/** A thumbnail to choose a background by, noting the rooms that have it already */
const choice = (path: string) => {
  const label = document.createElement('label')
  const input = Object.assign(document.createElement('input'), {
    type: 'radio', name: 'background', value: path, required: true
  })
  const image = Object.assign(document.createElement('img'), { src: path, alt: '', loading: 'lazy' })
  const users = [...new Set(state.rooms.filter(r => r.art === path).map(r => r.name))]
  const caption = document.createElement('span')
  caption.textContent = path.replace('assets/screens/', '')
  const note = document.createElement('small')
  note.textContent = users.length ? `used by ${users.join(', ')}` : 'unused'

  label.append(input, image, caption, note)
  return { label, used: users.length > 0 }
}

const open = async () => {
  const [response, music] = await Promise.all([
    fetch('__editor/backgrounds', { cache: 'no-store' }),
    fetch('assets/json/music.json', { cache: 'no-store' })
  ])
  if (!response.ok) throw new Error(`could not list backgrounds: ${await response.text()}`)

  form.reset()
  musicSelect.replaceChildren(
    new Option('None', ''),
    ...Object.keys(await music.json()).map(name => new Option(name)))

  // unused art first, as it is the likeliest to be wanted
  const choices = (await response.json() as string[]).map(choice)
  element('backgrounds').replaceChildren(
    ...choices.sort((a, b) => Number(a.used) - Number(b.used)).map(c => c.label))

  element('newRoomError').textContent = ''
  dialog.showModal()
  nameInput.focus()
}

const create = async () => {
  if ((layersDirty() || dirtyDoorKeys().length) && !confirm('Discard unsaved changes?')) return

  const background = new FormData(form).get('background')
  const response = await fetch('__editor/room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: nameInput.value, music: musicSelect.value || null, path: background })
  })
  if (!response.ok) throw new Error(await response.text())

  const { name } = await response.json()
  dialog.close()
  await listRooms()
  await openRoom(state.rooms.findIndex(r => r.name === name))
  message(`Created ${name}. The game has no way into it until you add a door.`)
}

element('newRoomButton').addEventListener('click', () => report(open()))
element('newRoomCancel').addEventListener('click', () => dialog.close())

form.addEventListener('submit', event => {
  event.preventDefault()

  // one room per click, however slow the server is
  createButton.disabled = true
  create()
    .catch(error => { element('newRoomError').textContent = error.message })
    .finally(() => { createButton.disabled = false })
})

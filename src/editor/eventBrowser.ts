/**
 * Events mode: every event in events.json, wherever it is raised. The side
 * panel lists them and the right hand panel edits the actions of the selected
 * one. Quest steps and blocks that share its trigger are linked to, to be
 * edited in their own modes.
 */
import { RawAction } from '../actionSchema'
import type { RawCondition } from '../conditions'
import { actionCards } from './actionCards'
import { conditionCards } from './conditionCards'
import { layersChanged, setMode } from './controls'
import { element, message, report } from './dom'
import {
  addAction, addCondition, addEvent, BlockLink, eventFor, eventsFor, linkedBlocks, linkedQuests, moveAction, QuestLink,
  removeAction, removeCondition, removeEvent, setAction, setCondition, triggerProblem, whenOf
} from './events'
import { keepInspector, showInspector } from './inspector'
import { NOTHING_RAISES, registry } from './registry'
import { triggerPicker } from './triggerPicker'
import { allBlocks, selectQuest } from './quests'
import { openRoom } from './roomList'
import { layersDirty, state } from './state'
import { button, create } from './widgets'

const signature = () => {
  const trigger = state.selected
  return JSON.stringify(['events', trigger, state.variant, trigger && eventsFor(trigger), trigger && linkedQuests(trigger),
    trigger && linkedBlocks(trigger), state.rooms.length])
}

const restructure = (change: () => void) => {
  change()
  layersChanged()
}

/** Keep what a field now shows, without rebuilding the panel under the user */
const keep = (change: () => void) => {
  change()
  keepInspector(signature())
  layersChanged()
}

const hooks = { restructure, keep, blocks: allBlocks }


// Links to what else uses the event

const goToQuest = ({ quest, index }: QuestLink) => {
  setMode('quests')
  selectQuest(quest)
  state.step = index
  layersChanged()
}

const goToBlock = ({ block, room }: BlockLink) => {
  const target = state.rooms[room]
  if (target !== state.room && layersDirty() && !confirm('Discard unsaved changes to this room?')) return

  setMode('blocks')
  if (target === state.room) {
    state.selected = block
    layersChanged()
  } else {
    report(openRoom(room, block))
  }
}

const links = (heading: string, note: string, buttons: Node[]) => buttons.length ? [
  create('section', { className: 'links' },
    create('h2', {}, heading),
    ...buttons,
    create('small', {}, note))
] : []

const buildEvent = (trigger: string, n: number) => {
  const list = {
    actions: () => eventFor(trigger, n).actions,
    add: (action: RawAction) => addAction(trigger, action, n),
    set: (index: number, value: unknown) => setAction(trigger, index, value, n),
    move: (index: number, by: number) => moveAction(trigger, index, by, n),
    remove: (index: number) => removeAction(trigger, index, n)
  }
  const conditions = {
    conditions: () => eventFor(trigger, n).conditions ?? [],
    add: (condition: RawCondition) => addCondition(trigger, n, condition),
    set: (index: number, condition: RawCondition) => setCondition(trigger, n, index, condition),
    remove: (index: number) => removeCondition(trigger, n, index)
  }
  const reg = registry()
  const cases = eventsFor(trigger).length

  return [
    create('h1', {}, cases > 1 ? `${trigger} (event ${n + 1} of ${cases})` : trigger),
    ...reg.has(trigger) ? [create('p', {}, reg.get(trigger).sources.map(s => s.text).join('; ') + '.')]
      : [create('p', { className: 'warning' }, NOTHING_RAISES)],
    ...cases > 1 ? [create('p', {}, 'Every event of this trigger whose conditions hold runs, in the order of the list.')] : [],
    create('section', {}, create('h2', {}, 'Only when'), ...conditionCards(conditions, hooks)),
    create('section', {}, create('h2', {}, 'Then'), ...actionCards(list, hooks)),
    create('section', {}, button('Add another event', 'Do something different in other cases, set by conditions',
      () => restructure(() => { addEvent(trigger); state.variant = eventsFor(trigger).length - 1 }))),
    ...links('Blocks', 'Edit the block in Blocks mode; its events are edited here.',
      linkedBlocks(trigger).map(link => {
        const room = state.rooms[link.room]
        return button(`${room.name}: ${link.block}`, `Show the block in ${room.label}`, () => goToBlock(link))
      })),
    ...links('Quests', 'These steps also run on this trigger. Edit them in Quests mode.',
      linkedQuests(trigger).map(link =>
        button(`${link.quest}-${link.step}`, 'Show the quest step', () => goToQuest(link))))
  ]
}

const build = () => {
  const trigger = state.selected
  if (!trigger || !eventFor(trigger, state.variant)) return [create('p', {}, 'Select an event to edit what it does, or add one in the side panel.')]
  return buildEvent(trigger, state.variant)
}


/** The events in the side panel, and the selected one in the right hand panel */
export const listEvents = () => {
  if (state.mode !== 'events') return

  // after undo, redo or removal the selection may be gone
  if (!eventFor(state.selected, state.variant)) {
    state.selected = state.events[0]?.trigger ?? null
    state.variant = 0
  }

  const reg = registry()
  element('eventList').replaceChildren(...state.events.map(event => {
    const { trigger } = event
    const n = eventsFor(trigger).indexOf(event)
    const label = eventsFor(trigger).length > 1 ? `${trigger} (${n + 1})` : trigger
    const item = button(reg.has(trigger) ? label : `⚠ ${label}`,
      [reg.has(trigger) ? '' : NOTHING_RAISES, `When: ${whenOf(event)}`].filter(Boolean).join('. '),
      () => { state.selected = trigger; state.variant = n; layersChanged() })
    item.setAttribute('aria-pressed', String(trigger === state.selected && n === state.variant))
    return item
  }))
  element('eventDelete').toggleAttribute('disabled', !state.selected)

  showInspector(signature(), build)
}

/** Add an event for the name chosen, or show the one already there */
const addFor = (trigger: string) => {
  const problem = triggerProblem(trigger)
  if (problem) {
    layersChanged()
    return message(`Not added: ${problem}.`)
  }

  // an event that is there already is shown; "Add another event" makes one for other cases
  if (eventFor(trigger)) {
    state.selected = trigger
    state.variant = 0
    layersChanged()
    return message(`There is already an event for "${trigger}": shown. Use "Add another event" to add one for other conditions.`)
  }

  restructure(() => {
    addEvent(trigger)
    state.selected = trigger
    state.variant = 0
  })
}

element('eventNew').append(triggerPicker({
  value: '', clear: true, placeholder: 'Add event for… (search names)',
  title: 'Search the names the game raises: rooms, blocks, sprites, items and more',
  onChoose: addFor
}))

element('eventDelete').addEventListener('click', () => {
  const event = eventFor(state.selected, state.variant)
  if (event && confirm(`Delete the event "${event.trigger}" and its ${event.actions.length} actions?`))
    restructure(() => removeEvent(event.trigger, state.variant))
})

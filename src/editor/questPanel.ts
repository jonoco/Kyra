/**
 * The controls for quests: the side panel lists quests and their steps, and the
 * right hand panel edits the selected step
 */
import { describe, typeOf } from '../conditions'
import type { RawCondition, StepCondition } from '../conditions'
import { actionCards } from './actionCards'
import { layersChanged } from './controls'
import { element, message } from './dom'
import {
  addAction, addCondition, addQuest, addStep, nameProblem as questNameProblem, removeQuest, renameQuest, allBlocks, moveAction, moveStep, removeAction, removeCondition, removeStep,
  renameStep, selectedQuest, tidySelection, selectedStep, selectQuest, setAction, setCondition, setTrigger
} from './quests'
import { keepInspector, showInspector } from './inspector'
import { NOTHING_RAISES, registry } from './registry'
import { triggerPicker } from './triggerPicker'
import { state } from './state'
import { button, create, options } from './widgets'

const signature = () => {
  const quest = selectedQuest()
  return JSON.stringify(['quests', quest?.name, state.step, quest?.steps, state.rooms.length])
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

const conditionRow = (index: number, raw: RawCondition) => {
  // the other kinds of condition are not editable here yet
  if (typeOf(raw) !== 'step') {
    return create('div', { className: 'row condition' },
      create('small', {}, describe(raw, selectedQuest().name)),
      button('×', 'Remove this condition', () => restructure(() => removeCondition(index))))
  }

  const condition = raw as StepCondition
  const names = selectedQuest().steps.map(s => s.step)

  return create('div', { className: 'row condition' },
    create('select', {
      title: 'The step this depends on',
      onchange: event => keep(() => setCondition(index, { step: (event.target as HTMLSelectElement).value }))
    }, ...options(names, condition.step)),
    create('select', {
      title: 'Whether that step must be complete or not yet complete',
      onchange: event => keep(() => setCondition(index, { complete: (event.target as HTMLSelectElement).value === 'true' }))
    }, new Option('complete', 'true', false, condition.complete), new Option('not complete', 'false', false, !condition.complete)),
    button('×', 'Remove this condition', () => restructure(() => removeCondition(index))))
}

/** The trigger field, suggesting names the game raises, and a warning if the name is one it never does */
const triggerField = (trigger: string) => {
  const reg = registry()
  const warning = create('small', { className: 'warning', textContent: NOTHING_RAISES })
  const check = (name: string) => { warning.hidden = !name || registry().has(name) }
  check(trigger)

  return [
    create('div', { className: 'field' }, create('span', {}, 'Trigger'), triggerPicker({
      value: trigger,
      title: 'What starts the step. Type part of a name to search',
      // a field being left must not rebuild the panel under a click
      onChoose: name => { keep(() => setTrigger(name)); check(name) }
    })),
    warning,
    ...reg.has(trigger) ? [create('small', {}, reg.get(trigger).sources.map(s => s.text).join('; ') + '.')] : []
  ]
}

const buildStep = () => {
  const quest = selectedQuest()
  const step = selectedStep()
  const index = state.step

  const list = {
    actions: () => selectedStep().actions,
    add: addAction, set: setAction, move: moveAction, remove: removeAction
  }

  const nameInput = create('input', {
    type: 'text', value: step.step, maxLength: 40, spellcheck: false, title: 'Name of the step',
    onchange: () => {
      const name = nameInput.value.trim()
      if (!name) {
        nameInput.value = step.step
        return message('Not renamed: a step needs a name.')
      }
      if (name !== step.step && quest.steps.some(s => s.step === name)) {
        nameInput.value = step.step
        return message(`Not renamed: this quest already has a step "${name}".`)
      }
      restructure(() => renameStep(name))
    }
  })

  return [
    create('h1', {}, quest.name),
    create('section', {},
      create('header', { className: 'row' },
        create('h2', {}, `Step ${index + 1} of ${quest.steps.length}`),
        button('↑', 'Earlier', () => restructure(() => moveStep(index, -1)), index === 0),
        button('↓', 'Later', () => restructure(() => moveStep(index, 1)), index === quest.steps.length - 1),
        button('×', 'Remove this step', () => restructure(() => removeStep(index)))),
      create('label', { className: 'field' }, 'Name', nameInput),
      ...triggerField(step.trigger)),
    create('section', {},
      create('h2', {}, 'Only when'),
      ...step.conditions.length ? step.conditions.map((c, i) => conditionRow(i, c)) : [create('small', {}, 'Always.')],
      button('Add condition', 'Require another step to be complete, or not yet', () => restructure(addCondition))),
    create('section', {},
      create('h2', {}, 'Then'),
      ...actionCards(list, hooks))
  ]
}

const build = () => {
  const quest = selectedQuest()
  if (!quest) return [create('p', {}, 'Select a quest to see and edit its steps.')]
  if (state.step === null) return [create('h1', {}, quest.name), create('p', {}, 'This quest has no steps. Add one in the side panel.')]
  return buildStep()
}

/** Quests and the steps of the selected one, in the side panel */
export const listQuests = () => {
  if (state.mode === 'quests') tidySelection()
  const entry = (text: string, selected: boolean, onclick: () => void) => {
    const item = button(text, '', onclick)
    item.setAttribute('aria-pressed', String(selected))
    return item
  }

  const select = element<HTMLSelectElement>('questSelect')
  select.replaceChildren(...state.quests.map(q => new Option(q.name, q.name, false, q.name === state.selected)))
  select.value = state.selected ?? ''
  element('questRename').toggleAttribute('disabled', !state.selected)
  element('questDelete').toggleAttribute('disabled', !state.selected)

  const quest = selectedQuest()
  element('questSteps').hidden = !quest
  element('stepList').replaceChildren(...(quest?.steps ?? []).map((s, i) =>
    entry(s.step || `(step ${i + 1})`, i === state.step, () => { state.step = i; layersChanged() })))

  if (state.mode === 'quests') showStep()
}

element('questSelect').addEventListener('change', event => {
  selectQuest((event.target as HTMLSelectElement).value)
  layersChanged()
})

element('questAdd').addEventListener('click', () => {
  const name = prompt('Name of the new quest')?.trim()
  if (!name) return

  const problem = questNameProblem(name)
  if (problem) return message(`Not added: ${problem}.`)
  restructure(() => addQuest(name))
  message('Add its first step in the side panel.')
})

element('questRename').addEventListener('click', () => {
  const quest = selectedQuest()
  const name = prompt('New name of the quest', quest?.name)?.trim()
  if (!quest || !name || name === quest.name) return

  const problem = questNameProblem(name)
  if (problem) return message(`Not renamed: ${problem}.`)
  restructure(() => renameQuest(name))
})

element('questDelete').addEventListener('click', () => {
  const quest = selectedQuest()
  if (quest && confirm(`Delete the quest "${quest.name}" and its ${quest.steps.length} steps?`)) restructure(removeQuest)
})

element('stepAdd').addEventListener('click', () => { addStep(); layersChanged() })

const showStep = () => showInspector(signature(), build)

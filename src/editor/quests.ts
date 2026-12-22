/**
 * Editing quests.json: each quest is a list of steps. A step waits for a
 * trigger, such as entering a room or clicking a block, and when its conditions
 * on the quest's other steps hold, does its actions and counts as complete.
 */
import { RawAction } from '../actionSchema'
import { describe, typeOf } from '../conditions'
import type { RawCondition, StepCondition } from '../conditions'
import { RawStep, stepProblems } from '../questSchema'
import { animationProblem, conditionWarnings } from './events'
import { registry } from './registry'
import { state } from './state'
import { startChange } from './store'

/** A condition on a step of the given quest, where `owner` is the quest the condition is written in, if any */
const onQuest = (condition: RawCondition, owner: string | undefined, quest: string): condition is StepCondition =>
  typeOf(condition) === 'step' && ((condition as StepCondition).quest ?? owner) === quest

/** Everything with conditions, with the quest each is written in: events have none */
const holders = () => [
  ...state.events.map(holder => ({ holder, owner: undefined as string })),
  ...state.quests.flatMap(q => q.steps.map(holder => ({ holder, owner: q.name })))
]

/** Keep only the conditions of events and steps that pass */
const keepConditions = (keep: (condition: RawCondition, owner: string | undefined) => boolean) => {
  for (const { holder, owner } of holders()) {
    if (!holder.conditions) continue
    holder.conditions = holder.conditions.filter(c => keep(c, owner))
    if (!holder.conditions.length && !('step' in holder)) delete holder.conditions
  }
}

export const selectedQuest = () => state.quests.find(q => q.name === state.selected)

export const selectedStep = (): RawStep => selectedQuest()?.steps[state.step]

const asSaved = () => Object.fromEntries(state.quests.map(q => [q.name, JSON.stringify(q.steps)]))

export const markQuestsSaved = () => { state.savedQuests = asSaved() }

/** Quests that differ from the file, including new ones and ones removed */
export const dirtyQuests = () => {
  const now = asSaved()
  return [...new Set([...Object.keys(now), ...Object.keys(state.savedQuests)])]
    .filter(name => now[name] !== state.savedQuests[name])
}

export interface QuestChange {
  quest: string
  /** null to remove the quest */
  steps: RawStep[] | null
  /** the name the quest had in the file, if it has been renamed */
  from?: string
}

/** What to tell quests.json. A removed quest whose steps turn up under a new name is a rename, which keeps the file's layout */
export const questChanges = (): QuestChange[] => {
  const dirty = dirtyQuests()
  const now = asSaved()
  const removed = dirty.filter(name => !(name in now))
  const renamed = new Map<string, string>()

  for (const name of dirty.filter(n => !(n in state.savedQuests))) {
    const from = removed.find(r => state.savedQuests[r] === now[name] && ![...renamed.values()].includes(r))
    if (from) renamed.set(name, from)
  }
  const taken = [...renamed.values()]

  return [
    ...removed.filter(name => !taken.includes(name)).map(quest => ({ quest, steps: null })),
    ...dirty.filter(name => name in now).map(quest => ({
      quest, steps: JSON.parse(now[quest]), ...renamed.has(quest) ? { from: renamed.get(quest) } : {}
    }))
  ]
}

/** Note that changes are in the file now; edits made while saving stay unsaved */
export const questsSaved = (changes: QuestChange[]) => {
  for (const { quest, steps, from } of changes) {
    if (from) delete state.savedQuests[from]
    if (steps) state.savedQuests[quest] = JSON.stringify(steps)
    else delete state.savedQuests[quest]
  }
}

/** Make a change to the quests as one undo step */
const change = (make: () => void) => {
  const done = startChange('blocks')
  make()
  done()
}

/** Make a change to the selected step */
const changeStep = (make: (step: RawStep) => void) => change(() => make(selectedStep()))

/** After undo, redo or removal, keep to a quest and step that exist */
export const tidySelection = () => {
  if (!selectedQuest()) selectQuest(state.quests[0]?.name)
  const { length } = selectedQuest()?.steps ?? []
  if (!length) state.step = null
  else if (state.step === null || state.step >= length) state.step = Math.min(state.step ?? 0, length - 1)
}

export const selectQuest = (name: string) => {
  state.selected = name
  state.step = selectedQuest()?.steps.length ? 0 : null
}

export const nameProblem = (name: string) => {
  if (!/^\w[\w ]{0,39}$/.test(name)) return 'use letters, numbers, spaces and underscores, up to 40'
  if (state.quests.some(q => q.name === name)) return `there is already a quest "${name}"`
}

export const addQuest = (name: string) => change(() => {
  state.quests.push({ name, steps: [] })
  selectQuest(name)
})

export const renameQuest = (name: string) => change(() => {
  const old = selectedQuest().name
  // conditions in other quests and events that name it; a quest's own, which leave it out, follow it
  for (const { holder } of holders()) {
    for (const condition of holder.conditions ?? []) {
      if (typeOf(condition) === 'step' && (condition as StepCondition).quest === old) (condition as StepCondition).quest = name
    }
  }
  selectedQuest().name = name
  state.selected = name
})

export const removeQuest = () => change(() => {
  const removed = selectedQuest().name
  // the game fails on a condition that names a quest it lacks
  keepConditions((c, owner) => owner === removed || !onQuest(c, owner, removed))
  const index = state.quests.indexOf(selectedQuest())
  state.quests.splice(index, 1)
  selectQuest(state.quests[Math.min(index, state.quests.length - 1)]?.name)
})

export const addStep = () => change(() => {
  const { steps } = selectedQuest()
  let number = steps.length + 1
  while (steps.some(s => s.step === `step${number}`)) number++

  steps.push({ step: `step${number}`, trigger: '', conditions: [], actions: [] })
  state.step = steps.length - 1
})

export const removeStep = (index: number) => change(() => {
  const { steps } = selectedQuest()
  const quest = selectedQuest().name
  const [{ step }] = steps.splice(index, 1)
  // the game fails on a condition that names a step it lacks
  keepConditions((c, owner) => !(onQuest(c, owner, quest) && c.step === step))
  state.step = steps.length ? Math.min(index, steps.length - 1) : null
})

export const moveStep = (index: number, by: number) => change(() => {
  const { steps } = selectedQuest()
  steps.splice(index + by, 0, ...steps.splice(index, 1))
  state.step = index + by
})

/** Name a step, and point the conditions of the quest's other steps at it */
export const renameStep = (name: string) => changeStep(step => {
  const old = step.step
  const quest = selectedQuest().name
  for (const { holder, owner } of holders()) {
    for (const condition of holder.conditions ?? []) {
      if (onQuest(condition, owner, quest) && condition.step === old) condition.step = name
    }
  }
  step.step = name
})

export const setTrigger = (trigger: string) => changeStep(step => { step.trigger = trigger })

export const addCondition = (condition: RawCondition) => changeStep(step => { step.conditions.push(condition) })

export const setCondition = (index: number, condition: RawCondition) =>
  changeStep(step => { step.conditions[index] = condition })

export const removeCondition = (index: number) => changeStep(step => { step.conditions.splice(index, 1) })

export const addAction = (action: RawAction) => changeStep(step => { step.actions.push(action) })

export const setAction = (index: number, value: unknown) =>
  changeStep(step => { step.actions[index].value = value })

export const moveAction = (index: number, by: number) => changeStep(step => {
  step.actions.splice(index + by, 0, ...step.actions.splice(index, 1))
})

export const removeAction = (index: number) => changeStep(step => { step.actions.splice(index, 1) })


/** Make quest steps listen for a renamed block; returns how many steps changed */
export const renameTriggers = (from: string, to: string) => {
  let renamed = 0
  for (const step of state.quests.flatMap(q => q.steps)) {
    if (step.trigger === from || step.trigger.startsWith(`${from}-`)) {
      step.trigger = to + step.trigger.slice(from.length)
      renamed++
    }
  }
  return renamed
}

/** Every block name in every room, for actions that name a block */
export const allBlocks = () => [...new Set(Object.values(state.lists.blocks).flat().map(b => b.name))].sort()

export const questWarnings = () => {
  const quest = selectedQuest()
  if (!quest) return []

  const found = stepProblems(quest.steps, quest.name).map(p => `${quest.name}: ${p}.`)

  const reg = registry()

  quest.steps.forEach((step, i) => {
    const where = `${quest.name}, step ${step.step || i + 1}`
    for (const warning of conditionWarnings(step.conditions, quest.name)) found.push(`${where}: condition: ${warning}.`)
    if (!step.trigger) found.push(`${where}: with no trigger it never runs.`)
    else if (!reg.has(step.trigger)) found.push(`${where}: nothing raises "${step.trigger}", so it never runs.`)

    step.actions.forEach((action, n) => {
      const problem = animationProblem(action)
      if (problem) found.push(`${where}, action ${n + 1}: ${problem}.`)
    })
  })
  return found
}

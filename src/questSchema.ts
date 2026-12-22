/**
 * What a quest step in quests.json needs. The game parses every quest as it
 * starts and looks up the steps its conditions name, so a mistake here stops it;
 * the editor checks before saving.
 */
import { actionProblem, RawAction } from './actionSchema'

export interface RawCondition {
  step: string
  complete: boolean
}

export interface RawStep {
  step: string
  trigger: string
  conditions: RawCondition[]
  actions: RawAction[]
}

/** Problems in a quest's steps that would break it in play, worded for the editor */
export const stepProblems = (steps: RawStep[]): string[] => {
  const names = steps.map(s => s.step)

  return steps.flatMap((step, i) => {
    const where = `step ${step.step || i + 1}`
    const found: string[] = []

    if (typeof step.step !== 'string' || !step.step) found.push(`${where} needs a name`)
    else if (names.indexOf(step.step) !== i) found.push(`${where}: another step has the same name`)
    if (typeof step.trigger !== 'string') found.push(`${where} needs a trigger`)

    if (!Array.isArray(step.conditions)) found.push(`${where} needs a list of conditions`)
    else {
      for (const condition of step.conditions) {
        if (typeof condition?.complete !== 'boolean') found.push(`${where}: a condition needs complete to be true or false`)
        // the game would fail finding the step
        else if (!names.includes(condition.step)) found.push(`${where}: a condition names step "${condition.step}", which this quest lacks`)
      }
    }

    if (!Array.isArray(step.actions)) found.push(`${where} needs a list of actions`)
    else {
      step.actions.forEach((action, n) => {
        const problem = actionProblem(action)
        if (problem) found.push(`${where}, action ${n + 1}: ${problem}`)
      })
    }

    return found
  })
}

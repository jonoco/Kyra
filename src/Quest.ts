import { Action, parseActions, StepCompletionAction } from './Action'
import { conditionsMet } from './conditions'
import type { RawCondition } from './conditions'
import { GameState } from './state/GameState'
import { log, LOG_LEVEL } from './utils'

export class QuestStep {
    step: string
    trigger: string
    conditions: RawCondition[]
    actions: Action[]

    constructor(
        step: string, 
        trigger: string, 
        conditions: RawCondition[],
        actions: Action[]
    ) {
        this.step = step
        this.trigger = trigger
        this.conditions = conditions
        this.actions = actions
    }
}


export class Quest {
    name: string
    steps: QuestStep[]

    constructor(name: string, steps: QuestStep[]) {
        this.name = name
        this.steps = steps
    }

    /**
     * The actions a trigger sets off in this quest, given how far the game has got
     */
    updateQuest(trigger: string, state: GameState): Action[] {
        let actions: Action[] = []

        // iter through steps and see if trigger is interesting 
        // & conditions are met
        for (let step of this.steps) {
            if (step.trigger == trigger && this.areConditionsMet(step, state)) {
                actions.push(...step.actions)
                actions.push(StepCompletionAction.of('stepCompletion', { quest: this.name, step: step.step }))
            }
        }

        return actions
    }

    areConditionsMet(step: QuestStep, state: GameState): boolean {
        if (!conditionsMet(step.conditions, state, this.name)) return false

        log(`conditions met for quest ${this.name}, step ${step.step}, queuing ${step.actions.length} actions`, LOG_LEVEL.INFO);
        return true
    }
}


const parseSteps = (rawSteps: any[]) => {
    const steps: QuestStep[] = []

    for (const rawStep of rawSteps) {
        steps.push(
            new QuestStep(
                rawStep.step, 
                rawStep.trigger, 
                rawStep.conditions ?? [],
                parseActions(rawStep.actions)))
    }

    return steps
}


export const parseQuests = (questsJSON: Array<any>) => {
    const quests: Array<Quest> = []

    for (const rawQuest of questsJSON) {
        quests.push(new Quest(
            rawQuest.name, 
            parseSteps(rawQuest.steps)))
    }

    return quests
}


export const getQuestSteps = (quests: Quest[]): QuestStep[] => {
    let steps: QuestStep[] = []

    for (let q of quests) {
        steps.push(...q.steps)
    }

    return steps
}

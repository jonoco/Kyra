import { Action, parseAction } from './Action'
import type { RawCondition } from './conditions'

export class Event {
    trigger: string;
    /** all must hold, when the event is raised, for the actions to run */
    conditions: RawCondition[];
    actions: Array<Action>

    constructor(trigger: string, actions: Array<any>, conditions: RawCondition[] = []) {
        this.trigger = trigger;
        this.actions = actions;
        this.conditions = conditions;
    }
}


export const parseEvents = (eventsJSON: Array<any>): Event[] => {
    const events: Array<Event> = []
  
    for (const rawEvent of eventsJSON) {
      const event = new Event(rawEvent.trigger, [], rawEvent.conditions ?? [])
      for (const { type, value } of rawEvent.actions) {
        event.actions.push(parseAction(type, value))
      }
      events.push(event)
    }
    
    return events
}


export const eventsContainsTrigger = (events: Event[], trigger: string): boolean => {
    for (let event of events) {
        if (event.trigger == trigger)
            return true
    }

    return false
}
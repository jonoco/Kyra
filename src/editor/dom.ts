export const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

/** Tell the user something, in the status bar */
export const message = (text: string) => { element('message').textContent = text }

/** Show the error if a task fails */
export const report = (task: Promise<unknown>) => task.catch(error => message(error.message))

/**
 * Small pieces for building the right hand panel
 */
export const create = <K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]
) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

export const button = (text: string, title: string, onclick: () => void, disabled = false) =>
  create('button', { textContent: text, title, onclick, disabled })

export const options = (names: string[], chosen?: string) => {
  // keep a value that is not on offer, rather than silently changing it
  const all = chosen === undefined || names.includes(chosen) ? names : [chosen, ...names]
  return all.map(name => new Option(name, name, false, name === chosen))
}

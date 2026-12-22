import type { Kind } from './state'

/** A room, or a room's alternate version, as the editor lists it */
export interface Room {
  name: string
  /** whether this is the room's alternate version */
  alternate: boolean
  label: string
  art: string
  grid: string
  /** where the priority map is, or would be if there is none yet */
  priority: string
  /** whether rooms.json refers to the priority map */
  hasPriority: boolean
  /** the rooms.json entry the priority map belongs to */
  priorityOwner: { name: string, alternate: boolean }
  /** which lists of doors and blocks it has; an alternate usually shares the room's */
  keys: Record<Kind, string>
}

export const readRooms = async () => {
  const read = async (name: string) =>
    (await fetch(`assets/json/${name}.json`, { cache: 'no-store' })).json()
  const [data, events, quests, sprites] =
    await Promise.all(['rooms', 'events', 'quests', 'sprites'].map(read))

  const lists: Record<Kind, Record<string, any[]>> = { doors: {}, blocks: {}, sprites: {}, items: {} }

  const rooms = (data.rooms as RoomData[]).flatMap(r => {
    const kinds: Kind[] = ['doors', 'blocks', 'sprites', 'items']
    for (const kind of kinds) {
      lists[kind][r.name] = r[kind] ?? []
      if (r.alt?.[kind]) lists[kind][`${r.name}/alt`] = r.alt[kind]
    }

    const priority = r.priority || `assets/json/${r.name}-priority.json`
    const room: Room = {
      name: r.name,
      alternate: false,
      label: `${r.name}: ${r.text}`,
      art: r.path,
      grid: r.grid,
      priority,
      hasPriority: Boolean(r.priority),
      priorityOwner: { name: r.name, alternate: false },
      keys: { doors: r.name, blocks: r.name, sprites: r.name, items: r.name }
    }

    const alt = r.alt
    if (!alt) return [room]

    return [room, {
      name: r.name,
      alternate: true,
      label: `${r.name} (alternate): ${alt.text || r.text}`,
      art: alt.path || r.path,
      grid: alt.grid || r.grid,
      // shared with the main room unless the alternate names its own, or none
      priority: alt.priority === undefined
        ? priority
        : alt.priority || `assets/json/${r.name}-alt-priority.json`,
      hasPriority: Boolean(alt.priority === undefined ? r.priority : alt.priority),
      priorityOwner: { name: r.name, alternate: alt.priority !== undefined },
      keys: {
        doors: alt.doors ? `${r.name}/alt` : r.name,
        blocks: alt.blocks ? `${r.name}/alt` : r.name,
        sprites: alt.sprites ? `${r.name}/alt` : r.name,
        items: alt.items ? `${r.name}/alt` : r.name
      }
    }]
  })

  return { rooms, lists, events: events.events, quests: quests.quests, sprites: sprites.sprites }
}

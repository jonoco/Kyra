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
  /** which list of doors it has; an alternate usually shares the room's */
  doorsKey: string
  blocks: BlockData[]
}

export const readRooms = async () => {
  const data = await (await fetch('assets/json/rooms.json', { cache: 'no-store' })).json()

  const doors: Record<string, DoorData[]> = {}

  const rooms = (data.rooms as RoomData[]).flatMap(r => {
    doors[r.name] = r.doors
    if (r.alt?.doors) doors[`${r.name}/alt`] = r.alt.doors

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
      doorsKey: r.name,
      blocks: r.blocks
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
      doorsKey: alt.doors ? `${r.name}/alt` : r.name,
      blocks: alt.blocks || r.blocks
    }]
  })

  return { rooms, doors }
}

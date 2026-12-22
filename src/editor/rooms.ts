/** A room, or a room's alternate version, as the editor lists it */
export interface Room {
  name: string
  label: string
  art: string
  grid: string
  /** where the priority map is, or would be if there is none yet */
  priority: string
  /** whether rooms.json refers to the priority map */
  hasPriority: boolean
  /** the rooms.json entry the priority map belongs to */
  priorityOwner: { name: string, alternate: boolean }
  doors: DoorData[]
  blocks: BlockData[]
}

export const readRooms = async (): Promise<Room[]> => {
  const data = await (await fetch('assets/json/rooms.json', { cache: 'no-store' })).json()

  return (data.rooms as RoomData[]).flatMap(r => {
    const priority = r.priority || `assets/json/${r.name}-priority.json`
    const room: Room = {
      name: r.name,
      label: `${r.name}: ${r.text}`,
      art: r.path,
      grid: r.grid,
      priority,
      hasPriority: Boolean(r.priority),
      priorityOwner: { name: r.name, alternate: false },
      doors: r.doors,
      blocks: r.blocks
    }

    const alt = r.alt
    if (!alt) return [room]

    return [room, {
      name: r.name,
      label: `${r.name} (alternate): ${alt.text || r.text}`,
      art: alt.path || r.path,
      grid: alt.grid || r.grid,
      // shared with the main room unless the alternate names its own, or none
      priority: alt.priority === undefined
        ? priority
        : alt.priority || `assets/json/${r.name}-alt-priority.json`,
      hasPriority: Boolean(alt.priority === undefined ? r.priority : alt.priority),
      priorityOwner: { name: r.name, alternate: alt.priority !== undefined },
      doors: alt.doors || r.doors,
      blocks: alt.blocks || r.blocks
    }]
  })
}

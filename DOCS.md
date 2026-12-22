# Docs

### Kyra system documentation

#### 1. Rooms
##### Rooms refer to the different game locations. All room data is stored in **rooms.json.** Every room contains its own background, doors, items, events, scenes, music, etc.
- room changing is handled by checking overlap between the player sprite and the room's door sprites
- door events are only evaluated if openDoor is true, while openDoor is true when the last click was on a door

#### 2. Scenes
##### Scenes are the animated sequences occuring upon certain events, e.g. entering certain rooms for the first time, clicking on certain sprites.
- scenes implemented are the ascent and descent to the treehouse, and meeting Brynn at the temple

#### 3. Events
##### Events refer to the behaviors that occur when clicking on (or dropping items onto) certain objects, e.g., clicking the branch next to brandon home, dropping a rose onto Brynn.
- blocks, the invisible areas that raise these events, are drawn with the room editor's Blocks mode
- events are handled by the event chain system: evalEvent(), eventTriggers, questQueue
- interesting events (animations finishing, room changes, quest status change) call evalEvent to report the event
	-	evalEvent checks if this event is linked to a quest by check eventTriggers

##### Conditions
Events and quest steps may have a `conditions` list; all must hold when the event is raised for the actions to run (empty or missing: always). To act differently by case, write several events for one trigger, each with its own conditions. Events are counted before conditions are looked at, so a count includes the occurrence being handled.
-	`{ "type": "event", "event": "pickup-garnet", "op": "==", "count": 1 }` - times the event was raised; `op` is one of `== != < <= > >=`
-	`{ "type": "room", "rooms": ["room01", "room02"], "is": true }` - the player is in any of the rooms (`is: false`: in none)
-	`{ "type": "item", "item": "garnet", "has": true }` - the item is in the inventory or held
-	`{ "type": "step", "quest": "willow", "step": "active", "complete": false }` - a quest step; `quest` and `type` may be left out in a quest step's own conditions, meaning that quest (the original `{ "step", "complete" }` form)
Code: `src/conditions.ts`; checked for quests in `src/questSchema.ts`.
Something that should only happen the first time is an event with an event count condition on its own trigger (`room03 == 1`), rather than a quest step that tracks having been done. Quest steps are for progress that other steps or events depend on.

#### 4. Magic
##### Magic are special player events which may trigger scenes in certain rooms.
- **magic is not planned to be implemented**

#### 5. Grid
##### The grid holds all pathing information. It is the interface between the player and the walkable locations array.
- the grid is processed via the Pathfinding.js library
- the grid has one cell per art pixel (320x200)
- grids are drawn with the room editor, at /editor.html on the dev server
- each grid file is run-length encoded: `runs` lists the lengths of alternating walkable and blocked stretches, row by row, starting with walkable (see `src/pathgrid.ts`)

#### 6. Inventory
##### The inventory refers to the inventory group and slotsGroup
- the inventory group holds a reference to each item sprite stored in the inventory
- the slotsGroup represents the interactive region of the inventory
- items are not dragged: clicking one picks it up and it sticks to the cursor (`held`), staying there when changing rooms, until it is clicked into an inventory slot or the room
- clicking another item, in the room or the inventory, swaps it with the held one; if the swapped-in item's spot is not walkable or visible, it is placed beside the player
- when the held item is put in the inventory, it is checked against the slotsGroup to find which slot it hit, and swaps with any item there
- taking an item from the floor of a room raises `pickup-<item>` (not an item taken from the inventory); events and quest steps listen for it like any other trigger
- clicking a door travels through it without dropping the item; clicking a block or sprite drops the item, raising `name-item`
- the item is then transferred from the room's midground group, and the inventory's inventory group
- if an item already exists at the slot hit, it is placed on the ground, and the new item takes its slot; both items have their groups swapped

#### 7. Items
##### Items refer to all interactive, collectable sprites.
-	all room items are created during the createItems() routine during every room change
- permanent item meta changes are stored in the roomsJSON object, usually accessed via this.currentRoom.items
-	for items to be properly handled, they must either be: inventory, or room items
	1. inventory; belonging to the inventory group and assigned a slot from the slotsGroup
	2. room; belonging to the midground group (mgSprites), and item meta data stored in <room>.items

#### 8. Doors
##### Doors are the interface between rooms, and contain all transition information.
- doors are placed with the room editor's Doors mode
- a door is named after the room it leads to, and that room needs a door back: the player arrives through it
- each door consists of shape parameters, as well as entry and offPoint, and animation information
- entry refers to the point the player will move to when clicking onto a door, and the point the player will move to on entering a room through that door
- offPoint is a point off screen that the player is tweened to to create a smoother transition effect
- animations are included in certain doors during exiting or entering
	- an animation is used in place of an offPoint
	- door animations are loaded with all other room sprites
	- door animations are accomplished by assigning the door.animation property a enter and/or exit sprite

#### 9. Quests
##### Quests track events that occur during play, such as completing tasks or visiting people, and control progress through the game.
-	quests are controlled by two objects, the quests and eventTriggers objects
-	the quests object tracks quest conditions, and holds events triggered on completion of certain steps of the quest
- the eventTriggers object links various game events (such as animations, room changes, item collection) with steps in various quests
	- this prevents the need to assign rooms, sprites, or items with quest related data, and allows these varying events to be consolidated into a single object for convenience and ease of scaling
- multiple event executions are done using the questQueue, which execuates events in sequence

#### 10. Sprites
##### All images and animations are sprites, except for the GUI and background images.
- almost all sprites are first defined in the sprites.json file, describing asset paths and animation frames
- sprites with spritesheets or atlases are defined with their own json files in the sprites directory, then referenced in sprites.json
- sprite atlases can be used by defining a sprite with its atlas in sprites.json, then designating the "startFrame" frame

#### 11. Layers
##### The UI is divided into Eight layers
- from back to front: room (background) | background sprites | midground (player, items and cut-outs) | foreground sprites | gui | inventory | held items
- all sprites are placed into the background sprite layer by default, with alternate layers defined in their rooms.json entry
- the midground layer is sorted by depth every frame (see `Game.depth`)

#### 12. Priority maps
##### A priority map marks the parts of a room's art that can hide the player, in place of separate cut-out sprites.
- one cell per art pixel, holding 0 or a baseline: the row where the object meets the ground
- on entering a room, one image per baseline is cut out of the room art (`src/Cutout.ts`)
- anything whose feet are above the baseline is drawn behind it
- named by the room's `priority` entry in rooms.json; an alternate room shares it unless it sets its own, or `null` for none
- each file is run-length encoded: `runs` holds pairs of a cell value and how many cells in a row have it (see `src/prioritymap.ts`)
- maps are drawn with the room editor

#### Game state
##### What has happened in a game is kept in `GameState` (`src/state/`), as plain data that can be saved; the game's definitions are never changed.
- the definitions are rooms.json, sprites.json, events.json and quests.json, as loaded; `Game.roomDefs` and `Game.spriteDefs` are read only
- `GameState` holds the count of each event raised, the completed quest steps, what has happened to each room, and changes to sprite definitions
- a room's state is its floor items and a log of changes (the alternate version, killed blocks, sprites put, killed, moved or changed, modRoomMeta changes); `resolveRoom` replays the log over the definition to give the room as it is now, and `Game.currentRoom` is that result, read only
- positions in the state are in art pixels, not screen pixels
- the player's room, position (in art pixels) and facing are in the state, as are the inventory (the item name in each of 10 slots), the item held on the cursor, and the items on each room's floor
- items are only names in the state; `Game.syncItems()` makes the item sprites show it, reusing sprites rather than making them again, and runs after every change to items
- picking up, swapping and dropping are transitions in `src/state/items.ts`; the game works out where a dropped item may go (it must be in sight and reachable, or it is placed beside the player) and the transition records it
- what is going on right now is not part of the state, and is in `Game.runtime` (`src/states/Runtime.ts`): the action queue, the door being gone through, the room being left, a speech being said, and whether the room is changing; `resetRuntime()` forgets all of it
- there is one way to build a room, `buildRoom()`; `enterWorld()` makes the scene from the game state (room, player, items) without raising the room's entry event, and `openRoom()` raises it, which is for entering a room in play
- sprites put, killed, moved or changed by actions stay that way when the room is left and entered again; the frame an animation ended on is not kept
- a step that puts a sprite does nothing if the room already has a sprite of that name
- saves are `SaveData { version, savedAt, state }` (`src/state/save.ts`), kept as JSON in `localStorage` under `kyra.save.<slot>` (`src/state/storage.ts`); slots are `auto`, `slot1`, `slot2` and `slot3`
- a save is checked on reading (shape, then that its rooms and items still exist); a damaged or newer one is refused with a reason and the game continues. To change what a save holds in a way old saves cannot be read, raise `SAVE_VERSION` and add a migration from the previous version to `MIGRATIONS`
- `Game.saveGame(slot)` only saves when `canSave()`: no sequence running or queued, no line being said, no room change
- the game autosaves after entering a room in play, once what the entry set off has finished (so the save holds its effects); a new game and a load do not autosave
- `Game.loadGame(slot)` replaces the state, then rebuilds the scene with `enterWorld()` and does not raise the room entry event
- finishing the game starts the game state afresh (`state.start('Game')`) rather than reloading the page

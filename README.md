# Kyra

### Kyra is a Kyrandia Javascript remake using the Phaser framework

[Kyrandia](http://en.wikipedia.org/wiki/The_Legend_of_Kyrandia) is a point-and-click adventure game made by Westwood Studios in 1992.

This project is an attempt to recreate the game to the extent of the original Kyrandia demo game, which ends just after crossing the rickety bridge. This requires nearly all game mechanics to be functioning, while reducing the burden of cleaning/redrawing 85% of the games original art assets.

This project also uses the original Roland MT-32 soundtrack, rather than the commonly heard Adlib version.

[Hosted here on github page](http://jonoco.github.io/Kyra/)

### Saving

`F1`, `F2` and `F3` save to a slot, and `F6`, `F7` and `F8` load it. The game also saves by itself after each room is entered, and `F9` loads that. Saves are kept in the browser's local storage. A game can't be saved while something is happening, such as a conversation.

### Development

Requires Node 22.12 or newer (the version in `.nvmrc` is recommended).

```sh
npm install
npm run dev        # dev server at http://localhost:3000
npm run debug      # dev server with debug logging
npm run build      # type-check and build into dist/
npm run preview    # serve the built site
npm run typecheck
npm run lint
```

#### Room editor

The bars between the panels and the room can be dragged to resize them (double-click one to reset it); the widths are remembered.

With the dev server running, open http://localhost:3000/editor.html to edit each room's two layers, switching between them with the Edit mode dropdown (or `1` and `2`). Left-drag paints and right-drag does the opposite; the flood fill tool fills a connected area the same way. Saving writes the current layer's file in `public/assets/json/`; reload the game to try it.

**Path** marks where the player can walk. Red cells are blocked.

**Priority** marks the parts of the room art that can hide the player, such as trees and boulders. Each region has a baseline: the row where the object meets the ground. The player is hidden while their feet are above it, and 199 keeps the region always in front.

- Set the baseline with the number field, or press `L` and click where the object meets the ground.
- Paint the object with it. To change the baseline of an existing region, set the new number and flood fill the region.
- Alt-click a region, or use the Regions buttons, to paint with its baseline again.

**New rooms** are added with the "New room…" button: pick a 320x200 background from `public/assets/screens/`, give the room a name and choose its music. It gets the next free `roomNN` id, a fully walkable grid and no doors.

**Doors** (the Edit mode dropdown, or `3`) connect rooms. Choose where a door leads, press "Add door" and drag out its click area; by default a matching door back is added to the other room, mirrored to the opposite side, for you to adjust there. A door has two points to drag: the entry point, where the player stands to leave and arrive, and a point off screen that the player walks to or from. Save writes the doors of every room you have changed.

**Blocks** (the Edit mode dropdown, or `4`) are invisible areas that raise events. Press "Add block", drag out the area and name it. The name is the connection: clicking the block raises `name`, and dropping an item on it raises `name-item`, which events in `events.json` and quest steps in `quests.json` listen for. The right hand panel edits the selected block's events in `events.json`: add, reorder and remove actions for a click or for a dropped item. `say`, `wait`, `addItem`, `removeItem`, `killBlock` and `move` have their own fields, and other actions are edited as JSON. With no block selected, the panel edits the events for picking up an item from the floor of a room, named `pickup-item` (so a block cannot be named `pickup`); quest steps can use the same trigger. Quest steps are listed there, and edited in Quests mode.

**Events** (the Edit mode dropdown, or `6`) lists every event in `events.json`, wherever it is raised, and edits its actions. Events are added by searching a registry of the names the game can raise (rooms, blocks, clickable sprites, items, quest steps and what actions raise when they finish): type part of a name, or letters in order, such as `hsaw` for `herman-saw`. Any name can still be typed, but one nothing raises is marked with a warning, in the event list and wherever a quest step uses it. Quest steps pick their trigger the same way. An event shows the blocks that raise it and the quest steps that also run on its trigger, as links to those blocks and steps. Blocks and quest steps are edited in their own modes, though a block's events are edited here or with the block.

Events and quest steps can have **conditions** ("Only when"), all of which must hold: how many times an event has been raised (this time included, so `pickup-garnet == 1` is the first pickup), the room the player is in, an item the player has, or a quest step being complete or not. For different actions in different cases, press "Add another event" to give a trigger several events with their own conditions; they are listed as `trigger (1)`, `trigger (2)` and so on, and each whose conditions hold runs.

**Sprites & items** (the Edit mode dropdown, or `7`) places the sprites and floor items of the selected room, shown as the game starts them: animated sprites play their starting animation, and sprites the game hides until an action shows them are faded. Type a name in the side panel to add one (it goes in the middle of the room), click or drag one in the room to move it, and use the arrow keys to move it one pixel at a time (Shift for ten; a run of presses is one undo step). Delete removes it. A sprite has a layer; pick another animation under Preview to see it (not saved). A room has each sprite once, as the game and its actions find a sprite in a room by name; items may repeat. Positions are the top left corner in art pixels, except for a reversed sprite (`reverse` in sprites.json), which is placed by its middle. An alternate room that has no list of its own shares the room's, and the panel warns of it. Saving writes the `sprites` and `items` of rooms.json. Which sprites exist, and their animations, are in sprites.json, which the editor does not change.

**Animations** (the Edit mode dropdown, or `8`) edits the animations of a sprite that has an atlas of frames. The main view shows the sprite's sheet with its frames outlined; click a frame to add it to the selected animation. The side panel picks the sprite, and adds, selects and deletes its animations. The right hand panel sets an animation's name, speed (frames per second), looping and whether it starts by itself, and reorders, repeats (to hold a frame), replaces and removes its frames, with a live preview. "Resting frame" is the frame shown while nothing plays (`startFrame`). Renaming an animation also renames it in the actions of events and quest steps that play it, and deleting one warns of those. Many sheets are shared by several sprites (`drop.json`, `healer.json`); the panel says so. Saving writes the changed sprites to sprites.json, which the server checks first (every frame must be in the atlas, an animation's name must match its key, `animated` must agree with having animations). Making frames on a sheet is the Frames mode below; new sprites are made from the Frames panel.

**Frames** (the Edit mode dropdown, or `9`) edits the frames of a sprite's sheet. Drag on empty space to draw a new frame, drag a frame to move it, drag its corner handles to resize it, or use the arrow keys (Shift = 10 pixels, Alt = resize); `Delete` removes the selected frame. The right hand panel sets a frame's name and rectangle numerically. Sheets are often shared (`drop.json`, `healer.json`), so renaming a frame rewrites the animations of every sprite using that atlas, after asking, and a frame that an animation still plays can't be deleted until it is removed from the animation. Saving writes the atlas file (keeping its hash or array layout, in a uniform tab-indented form) together with any sprites it changed; the server checks the rectangles (whole numbers, inside the sheet, no duplicate names) and that no sprite is left naming a missing frame, and writes nothing if anything fails.

**New sprites** are made in Frames mode with "New sprite…": pick a sheet (a PNG in `assets/sprites`, or a screen, since some art is drawn into background screens), name it, and create it. If the sheet already has an atlas the sprite shares it (and its frames); otherwise it starts a new, empty atlas named after the sheet, and you drag out its frames. "Whole image, no frames" makes a plain sprite from the entire PNG. Saving adds the sprite to sprites.json and creates the atlas file, never over an existing one; a sprite whose atlas has no frames is refused. Then animate it in Animations mode and place it in Sprites & items mode. Deleting sprites isn't supported yet.

Saving a room's first priority map also adds its `"priority"` entry to `rooms.json`.

Game assets are in `public/assets/`. In game, `1` toggles music and `~` cycles the debug views.

### Deployment

Pushing to `master` builds the game and publishes it to GitHub Pages (see `.github/workflows/deploy.yml`). The repository's Pages source must be set to "GitHub Actions" under Settings → Pages.

### Version changes

#### v0.2.0
- second project milestone reached
	- completing the bridge quest acts as game end point
-	heal the willow quest added
- repair the bridge quest finished
- more event types added
- more assets added
- updated animation handling
- end game point added
	- after repairing the bridge and entering the cave again, the game will kick the player back out to the menu

#### v0.1.5
- item handling system updated
- quest event system updated
	- quest conditionals added to allow more dynamic control over events
	- more event types added
- more assets added
- music changed to Roland MT-32 score
- item dragging event handling added

#### v0.1.4
-	door animations in and functioning
	- door animations handled by labeling one of the room's sprites as enter or exit animation
- quest event system added
	- uses quest events to trigger quest related events, e.g. animations, sprite creation, text
	- more quest event types added
- more assets added
- some code refactored and rewritten for clarity
- some bug fixes

#### v0.1.3
- sprites and sprite animations are in
- quest system being implemented
	- quest event triggering now capable of intercepting a variety of events to trigger quest conditions
- sprite reactions to input are in
	- clicking on sprites may triggers events, e.g., brandon talking about the object, quest events, animations
- event queuing now possible
	- events comprising of multiple distinct events (talking, animations, tweening) can be queued together to run
- original Kyrandia font added, made by [kanoalgiz](http://fontstruct.com/fontstructors/1099009/kanoalgiz)
- rough door animation handling is in
	- certain doors do not transition room by on/off tweening, and rather use a sprite animation in place, e.g., brandon's house branch animation

#### v0.1.2
- entering/exiting tweening system is in 
	- player is tweened on and off screen during room changes
	- each door will contain it's entrance/exit blocking and animation cues
- doors are better at detecting when player is interacting with them (betterer yet?)
- click inputs are more defined and better controlled; no global input filtering, each interactive body will manage it’s own input
-	room entering, exiting is smoother

#### v0.1.1
- player animations are in
- inventory system working
- all area 1 rooms are in
- some bug fixes

#### v0.1.0
-	first playable, event driven build
- pathfinding is in; 
	- this is possible by the great pathfinding library [PathFinding.js](https://github.com/qiao/PathFinding.js)
	- creating pathing for each room is done using the new [Kyra Mapper](https://github.com/jonoco/Kyra-Mapper) utility; this allows anyone to *somewhat* easily overlay an image with walkable and non-walkable areas
- door detection has improved; 
	- doors are no longer trigged by simply walking into them; the last click must be onto a door for the door to be triggered; on a desktop, the door mouseover will be indicated by a hand icon
- game has been refactored to the Phaser bootstrap setup
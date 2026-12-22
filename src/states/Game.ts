import Pathing from '../pathing'
import Item from '../Item';
import itemAtlas from '../items'
import Cutout from '../Cutout';
import { decodePriorityMap, PriorityMap } from '../prioritymap';
import Inventory from '../Inventory'
import Debugger from '../Debug'
import Door from '../Door';
import { log, dlog, inBounds, moveToCenter, LOG_LEVEL } from '../utils'
import PoolDrop from '../entities/PoolDrop'
import Block from '../Block'
import Room from '../Room';
import {
  Action, ActionType, AddItemAction, AltRoomAction, KillBlockAction,
  KillSpriteAction, ModAttrAction, ModMetaAction, ModRoomMetaAction,
  MoveAction, MoveSpriteAction, PlayAnimAction,
  PutSpriteAction, RemoveItemAction, SayAction, SayAnimAction,
  SignalAction,
  StepCompletionAction,
  TogAnimAction, TurnAction, WaitAction
} from '../Action'
import { Event, parseEvents } from '../Event'
import { parseQuests, Quest } from '../Quest'
import { completeStep, createGameState, GameState, recordEvent } from '../state/GameState'
import {
  alterRoom, changeRoom, moveSprite, OP_WARNING, opCount, putSprite, removeBlock, removeSprite, resolveRoom, SCALED_ATTRS, setSpriteAttr
} from '../state/rooms'
import {
  dropHeldItem, floorItems, putFloorItem, removeFloorItem, swapWithSlot, takeFloorItem
} from '../state/items'
import { resolveSprite, setAnimationStart, setSpriteMeta } from '../state/sprites'
import Runtime from './Runtime'
import { conditionsMet } from '../conditions'
import { checkAgainst, SaveError } from '../state/save'
import { readSave, writeSave, slotLabel } from '../state/storage'
import type { Slot } from '../state/storage'
import { onDebug, enterRoom } from '../signals'
import Sprite from '../Sprite';

/** Called by an action once it has finished, with the event key it raises */
type Done = (trigger?: string) => void

const colorAtlas = {
  "herman" : "#ffcc99",
  "player" : "#eeeeee",
  "brynn" : "#ff9999"
};


export default class Game extends Phaser.State {
  amulet: Phaser.Sprite;
  amuletGroup: Phaser.Group;
  animation: Phaser.Animation;
  between: Phaser.Tween;
  bgSprites: Phaser.Group;
  blockGroup: Phaser.Group;
  currentMusic: string;
  
  /** todo: refactor to use Room object instead of pulling in from JSON */
  currentRoom: RoomData;
  debugGroup: Phaser.Group;
  debugOn: boolean;

  doorDebug: Phaser.Group;
  doorGroup: Phaser.Group;
  doors: DoorData[];
  /** what is going on right now, which is not saved; see Runtime */
  runtime: Runtime;
  events: Event[];
  fgSprites: Phaser.Group;
  gui: Phaser.Image;
  heldItem: Phaser.Group;
  /** the item stuck to the cursor, which stays there between rooms */
  held: Item = null;
  inventory: Inventory;
  mgSprites: Phaser.Group;
  music: Phaser.Sound;
    
  pathing: Pathing;
  priorityMap: PriorityMap | null;
  player: Phaser.Sprite;
  playMusic: boolean;
  /** what has happened so far, which is what a save would hold */
  gameState: GameState;
  /** the quests as the game's files define them; how far each has got is in gameState */
  quests: Quest[];
  room: Room;
  /** the rooms as rooms.json defines them, never changed: what has happened to them is in gameState */
  roomDefs: RoomData[];
  roomText: Phaser.Text;
  speech: Phaser.Text;
  speed: number;
  /** the sprites as sprites.json defines them, never changed */
  spriteDefs: SpriteData[];
  startRoom: string;
  tween: Phaser.Tween;

  debugger: Debugger;


  /** which way the player faces, which is kept in the game state */
  get direction () {
    return this.gameState.player.direction
  }

  set direction (direction: string) {
    this.gameState.player.direction = direction
  }


  init() {
    // this.Quests = new Quests()

    // game debugging
    this.startRoom = 'room01';
    this.playMusic = true;

    // what is going on right now; what the game has got to is made in create()
    this.runtime = new Runtime((action, finish) => {
      this.executeAction(action, trigger => {
        if (trigger !== undefined) this.queueTriggered(trigger)
        finish()
      })
    })

    // sprite variables
    this.bgSprites;
    this.mgSprites;
    this.fgSprites;

    this.player;
    this.tween;
    this.between;
    this.speed = 15; // ms to travel one art pixel; lower is faster
    this.speech;
    this.animation;

    this.inventory;

    // gui variables
    this.gui;
    this.amulet;
    this.amuletGroup;

    // room variables
    this.doors;
    this.doorGroup;
    this.blockGroup;
    this.debugGroup;
    this.music;
    this.roomText;
    this.currentMusic;
  }


  preload() { }


  create() {
    this.events = parseEvents(this.cache.getJSON('events').events)
    this.quests = parseQuests(this.cache.getJSON('quests').quests)

    this.roomDefs = this.cache.getJSON('rooms')['rooms'];
    this.spriteDefs = this.cache.getJSON('sprites')['sprites'];

    // the player starts at the first door of the start room
    const start = this.roomDefs.find(r => r.name == this.startRoom)
    const entry = Object.values(start.doors)[0].entry
    this.gameState = createGameState({ room: start.name, x: entry.x, y: entry.y, direction: 'right' })
    this.stage.backgroundColor = '#2d2d2d';
    this.physics.startSystem(Phaser.Physics.ARCADE);

    // display groups layered for correct z depths
    // at the origin, where everything placed in a room (sprites, blocks, doors, the
    // priority cutouts) is measured from, and where the editor draws it
    this.room = Room.of(this.game, 0, 0, this.resolveRoom(this.startRoom))
    
    this.doorGroup = this.game.add.group();

    this.bgSprites = this.game.add.group(this.world, 'background sprites')
    this.mgSprites = this.game.add.group(this.world, 'midground sprites')
    this.fgSprites = this.game.add.group(this.world, 'foreground sprites')

    this.createGui();

    this.inventory = this.game.world.add(new Inventory(this.game));
    this.heldItem = this.game.add.group(this.world, 'held items')
    this.held = null

    this.pathing = new Pathing(this)

    this.createText();
    this.createInputs();
    this.doorDebug = this.game.add.group();
    this.blockGroup = this.game.add.group();
    this.debugGroup = this.add.group();
    this.createPlayer();
    this.enterWorld();

    let key_1 = this.input.keyboard.addKey(Phaser.KeyCode.ONE)
    key_1.onDown.add(this.toggleMusic, this)

    this.createSaveKeys()

    this.debugger = new Debugger(this.game, this);

    // the start of the game is not worth saving, and would replace the last autosave
    this.openRoom(false);
  }


  update () {
    if (this.held) this.moveHeldToPointer()
    this.savePlayer()

    this.physics.arcade.overlap(this.player, this.doorGroup, this.peekInDoor, null, this);

    // while a sequence runs, input is only on so that its last line can be skipped
    const skippable = this.speech.alive && !this.runtime.queue.length
    this.enableInput(!this.runtime.changingRoom && (!this.runtime.queue.busy || skippable))

    // once what entering the room set off is done
    if (this.runtime.autosave && this.canSave()) {
      this.runtime.autosave = false
      this.saveGame('auto', false)
    }
  }


  render() {
    this.changeSpriteIndex();
    this.changePlayerAnimation();

    this.debugger.display()
  }

  /**
   * Show the game end message and return to the main menu
   */
  quitGame () {
    // the game is over: drop anything still queued so input is enabled for the end screen
    this.runtime.queue.clear()

    const blockBg = this.make.graphics();
    blockBg.beginFill(0x000000, 1);
    blockBg.drawRect(0, 0, this.game.width, this.game.height);
    blockBg.endFill();
    blockBg.alpha = 0;

    this.world.add(blockBg);

    const endMessage = this.add.image( 0, 0, 'end');
    endMessage.scale.setTo(window.app.scaleFactor);
    endMessage.alpha = 0;
    endMessage.inputEnabled = true;

    const fade = this.game.add.tween(blockBg);
    fade.to({ alpha: 1 }, 2000);
    fade.start();

    const message = this.game.add.tween(endMessage);
    message.to({ alpha: 1 }, 2000);
    message.start();

    endMessage.events.onInputDown.add(() => {
      // a new game: the definitions are never changed in play, so starting over needs no reload
      this.state.start('Game')
    }, this);
  }


  /**
   * Evaulate an event key, queuing any related events and starting event execution
   *
   * @param {String} trigger name of an event
   */
  evalEvent (trigger: string) {
    this.queueTriggered(trigger)
    this.startQueue()
  }


  /**
   * Queue the actions that an event key sets off
   */
  queueTriggered (trigger: string) {
    dlog(`${trigger} has triggered`)
    recordEvent(this.gameState, trigger)

    for (let event of this.events.filter(e => e.trigger == trigger && conditionsMet(e.conditions, this.gameState))) {
      this.runtime.queue.add(event.actions)
    }

    for (let quest of this.quests) {
      this.runtime.queue.add(quest.updateQuest(trigger, this.gameState))
    }
  }


  /**
   * Run queued actions, if they aren't running already
   */
  startQueue () {
    // a new sequence interrupts the player's own walking
    if (!this.runtime.queue.busy && this.runtime.queue.length) {
      this.stopMoving()
      this.closeDoor()
    }

    this.runtime.queue.next()
  }


  /**
   * Determine event type then execute it
   *
   * @param {Action} action event object to execute
   * @param done called once the action has finished, with the event key it raises
   */
  executeAction (action: Action, done: Done) {
    /*
    Concept of `event` is being replaced by `actions`
    */

    dlog(`executing event: ${action.getType()}`)

    switch (action.type) {
      case ActionType.addItem:     return this.addItem(action as AddItemAction, done)
      case ActionType.altRoom:     return this.altRoom(action as AltRoomAction, done)
      case ActionType.killBlock:   return this.killBlock(action as KillBlockAction, done)
      case ActionType.killSprite:  return this.killSprite(action as KillSpriteAction, done)
      case ActionType.modAttr:     return this.modAttribute(action as ModAttrAction, done)
      case ActionType.modMeta:     return this.modMeta(action as ModMetaAction, done)
      case ActionType.modRoomMeta: return this.modRoomMeta(action as ModRoomMetaAction, done)
      case ActionType.move:        return this.move(action as MoveAction, done)
      case ActionType.moveSprite:  return this.tweenSprite(action as MoveSpriteAction, done)
      case ActionType.playAnim:    return this.playAnimation(action as PlayAnimAction, done)
      case ActionType.putSprite:   return this.putSprite(action as PutSpriteAction, done)
      case ActionType.quit:        return this.quitGame()
      case ActionType.removeItem:  return this.removeItem(action as RemoveItemAction, done)
      case ActionType.say:         return this.say(action as SayAction, done)
      case ActionType.sayAnim:     return this.sayAnim(action as SayAnimAction, done)
      case ActionType.signal:      return done((action as SignalAction).signal)
      case ActionType.stepCompletion: return this.completeStep(action as StepCompletionAction, done)
      case ActionType.togAnim:     return this.toggleAnimation(action as TogAnimAction, done)
      case ActionType.turn:        return this.turnPlayer(action as TurnAction, done)
      case ActionType.wait:        return this.wait(action as WaitAction, done)
      default:                     return done()
    }
  }

  // Events

  completeStep (action: StepCompletionAction, done: Done) {
    log(`completing step ${action.step} of quest ${action.quest}`, LOG_LEVEL.DEBUG)

    if (!completeStep(this.gameState, action.quest, action.step))
      log(`quest step already complete`, LOG_LEVEL.WARN)

    done(`step-${action.step}`)
  }

  /**
   * Spawn a new sprite
   */
  putSprite (action: PutSpriteAction, done: Done) {
    dlog(`put sprite ${action.sprite} to [${action.x}, ${action.y}]`)

    // a step that puts a sprite back every time the room is entered must not stack copies, now that they stay
    if (this.roomHasSprite(action.sprite)) {
      dlog(`${action.sprite} is already in the room`)
      return done(`put-${action.sprite}`)
    }

    let spriteData = this.spriteDef(action.sprite)
    this.createSprite(spriteData, action.x, action.y, action.layer)
    this.changeCurrentRoom(room => putSprite(this.gameState, room, action.sprite, action.x, action.y, action.layer))

    done(`put-${action.sprite}`);
  }

  /**
   * Remove block, e.g. after executing one-time block
   */
  killBlock (action: KillBlockAction, done: Done) {
    let blockName = action.block

    let block: Block = this.blockGroup.getByName(blockName);
    block.destroy();
    
    this.changeCurrentRoom(room => removeBlock(this.gameState, room, blockName))

    done()
  }


  /**
   * Change sprite frame
   *
   * @param {Sprite} sprite sprite to modify
   * @param {String} frame name of frame to switch to
   */
  setFrame (sprite: Sprite, frame: string) {
      log(`setting frame: ${frame}`, LOG_LEVEL.INFO);

      sprite.frameName = frame;
      sprite.alpha = 1;
  }


  // Creation chain


  /**
   * Create sprites for the current room
   */
  createSprites () {
    const roomSprites = this.currentRoom.sprites;

    for (let roomSprite of roomSprites) {
      let { x, y, layer } = roomSprite;
      let spriteData = this.spriteDef(roomSprite.name)
      if (!spriteData) {
        let error = `Sprite for room [${this.currentRoom.name}] not found in cache: `+
        `check if sprite [${roomSprite.name}] exists`
        
        throw new Error(error)
      }
      const sprite = this.createSprite(spriteData, x, y, layer)

      // what actions have done to the sprite since the room was made
      for (const [attr, value] of Object.entries(roomSprite.attrs ?? {})) {
        sprite[attr] = SCALED_ATTRS.includes(attr) ? (value as number) * window.app.scaleFactor : value
      }
    }
  }


  // /** Create sprite */
  createSprite(spriteData: SpriteData, x: number, y: number, layer: Layer) {
    const { name, invisible, reverse, animated, action, startFrame 
    } = spriteData;

    let newSprite = Sprite.of(this.game, x, y, name, invisible, reverse);

    switch (layer) {
    case 'background':
        this.bgSprites.add(newSprite);
        break
    case 'midground':
        this.mgSprites.add(newSprite);
        break
    case 'foreground':
        this.fgSprites.add(newSprite);
        break
    default:
        this.bgSprites.add(newSprite);
    }

    dlog(`creating sprite ${newSprite.name}
    in layer ${layer} at { ${newSprite.position.x}, ${newSprite.position.y} }
    with scale: ${newSprite.scale}
    h: ${newSprite.height} w: ${newSprite.width},
    visible: ${invisible ? 'invisible' : 'visible'},
    reversed: ${reverse ? 'reversed' : 'normal'}`)

    if (animated) this.createSpriteAnimation(newSprite, spriteData);
    if (action) this.createSpriteAction(newSprite, spriteData);
    if (startFrame) this.setFrame(newSprite, spriteData.startFrame);

    return newSprite;
  }


  /**
   * Create room blocks
   */
  createBlocks () {
    for (let blockData of this.currentRoom.blocks) {
      dlog(`creating block ${blockData.name}`)

      let block = Block.of(
        this.game, blockData.x, blockData.y, blockData.name, blockData.height, blockData.width);

      block.events.onInputDown.add((b: Block) => {
        if (this.skipSpeech()) return
        if (this.held) return this.dropHeld()

        dlog(`clicked block ${b.name}`)
        this.stopMoving();
        this.evalEvent(b.name);
      }, this);
      
      this.blockGroup.add(block)
    }
  }


  /**
   * Cut out the parts of the room art that can hide the player
   */
  createCutouts () {
    const { path, priority } = this.currentRoom;

    this.priorityMap = priority
      ? decodePriorityMap(this.cache.getJSON(priority))
      : null;

    if (!this.priorityMap) return

    const art = this.cache.getImage(path) as HTMLImageElement;
    for (const cutout of Cutout.fromMap(this.game, art, this.priorityMap)) {
      this.mgSprites.add(cutout)
    }
  }


  /**
   * Create room entities
   */
  createEntities () {
      if (!this.currentRoom.entities) {
          dlog("room has no entities")
          return
      }

      const entities = {
          'poolDrop': PoolDrop
      }

      const roomEntities = this.currentRoom.entities;
      for (let entityInfo of roomEntities) {
          dlog(`creating entity ${entityInfo['name']}
          in layer ${entityInfo['layer']}
          at { ${entityInfo['startPos'].x}, ${entityInfo['startPos'].y} }`)

          let {name, layer} = entityInfo
          let entityClass = entities[name]
          let entity = new entityClass({game: this.game, ...entityInfo})

          // create animation for entity
          let spriteProperty = this.spriteDef(entity.animName);
          this.createSpriteAnimation(entity.anim, spriteProperty)

          // assumes the only animation is the 'on' anim for now
          let animation = entity.anim.animations.getAnimation('on')
          animation.onComplete.add(entity.onAnimComplete, entity)

          switch (layer) {
              case 'foreground':
                  this.fgSprites.add(entity)
                  this.fgSprites.add(entity.anim)
                  break
              case 'midground':
                  this.mgSprites.add(entity)
                  this.mgSprites.add(entity.anim)
                  break
              case 'background':
              default:
                  this.bgSprites.add(entity)
                  this.bgSprites.add(entity.anim)
              }
      }
  }


  /**
   * Compile a sprite's animations from sprites.json data
   *
   * @param {Sprite} sprite sprite to create animations for
   * @param {Object} property holds animation properties
   */
  createSpriteAnimation (sprite: Sprite, property: SpriteData) {
    log(`create animation ${property.name} for sprite ${sprite.name}`, LOG_LEVEL.DEBUG)
  
    let animations = property.animations;

      for (const [anim, _] of Object.entries(animations)) {
          sprite.animations.add(
              animations[anim].name,
              animations[anim].frames,
              animations[anim].speed,
              animations[anim].loop,
              false);

          // unless sprite is set to start automatically, hide it
          if (animations[anim].start) {
              let animation = sprite.animations.play(animations[anim].name);

              // hide non-looping animations after playing
              animation.onComplete.add(
                (data) => this.showSprite(sprite, false), this)
          } else {
              this.showSprite(sprite, false)
          }
      }
  }


  /**
   * Add actions to sprite
   *
   * @param {Sprite} sprite sprite to add actions to
   * @param {Object} property hold action properties
   */
  createSpriteAction (sprite: Sprite, property: SpriteData) {
    log(`create sprite action ${property.name} for ${sprite.name}`, LOG_LEVEL.DEBUG)
      let action = property.action;

      sprite.inputEnabled = true;
      if (action.click) {
        sprite.events.onInputDown.add(function () {
          if (this.skipSpeech()) return
          if (this.held) return this.dropHeld()

          this.queueTriggered(sprite.key);

          if (action.click.text) {
            this.runtime.queue.add([new SayAction('say', { text: action.click.text, sprite: 'player', color: 'player' })]);
          }// if has text on click

          this.startQueue();
        }, this);
      }// if has click action

      // if (action.drag) {
      // TODO have sprite respond to item dragged onto it
      // sprite should have array of drag-actionable items to compare to

      // }// if has drag action
  }


  /**
   * Create speech text and room description
   */
  createText () {
      this.speech = this.add.text()
      this.speech.font = 'kyrandia'
      this.speech.fontSize = 6 * window.app.scaleFactor
      this.speech.stroke = '#000000'
      this.speech.strokeThickness = 3
      this.speech.kill()

      this.roomText = this.add.text()
      this.roomText.font = 'kyrandia'
      this.roomText.fontSize = 6 * window.app.scaleFactor
      this.roomText.x = 8 * window.app.scaleFactor
      this.roomText.y = 145 * window.app.scaleFactor
      this.roomText.fill = '#bbbbbb'
  }


  /**
   * Whether the game can be saved now: not while a sequence is running, a line
   * is being said or a room is being changed, as none of that is in a save
   */
  canSave () {
    const run = this.runtime
    return !run.queue.busy && !run.queue.length && !run.changingRoom && !this.speech.alive
  }


  /** Keys to save and load: F1 to F3 save to a slot, F6 to F8 load one, F9 loads the autosave */
  createSaveKeys () {
    const bind = (code: number, action: () => void) => {
      this.input.keyboard.addKeyCapture(code)
      this.input.keyboard.addKey(code).onDown.add(action, this)
    }
    const { F1, F2, F3, F6, F7, F8, F9 } = Phaser.KeyCode

    bind(F1, () => this.saveGame('slot1'))
    bind(F2, () => this.saveGame('slot2'))
    bind(F3, () => this.saveGame('slot3'))
    bind(F6, () => this.loadGame('slot1'))
    bind(F7, () => this.loadGame('slot2'))
    bind(F8, () => this.loadGame('slot3'))
    bind(F9, () => this.loadGame('auto'))
  }


  /** Save the game to a slot, telling the player how it went unless it is quiet */
  saveGame (slot: Slot, tell = true) {
    if (!this.canSave()) {
      if (tell) this.changeRoomText('Cannot save right now')
      return false
    }

    try {
      this.savePlayer()
      writeSave(localStorage, slot, this.gameState)
    } catch (error) {
      log(`saving failed: ${error}`, LOG_LEVEL.ERROR)
      if (tell) this.changeRoomText(error instanceof SaveError ? `Cannot save: ${error.message}` : 'Cannot save')
      return false
    }

    if (tell) this.changeRoomText(`Saved to ${slotLabel(slot)}`)
    return true
  }


  /**
   * Load a saved game: rebuild the scene from it. Entering the room is not done
   * again, as what it set off is already in the save.
   */
  loadGame (slot: Slot) {
    let state: GameState
    try {
      const save = readSave(localStorage, slot)
      if (!save) return this.changeRoomText(`Nothing saved in ${slotLabel(slot)}`)

      checkAgainst(save.state, {
        rooms: this.roomDefs.map(r => r.name),
        hasItem: name => Object.hasOwn(itemAtlas, name)
      })
      state = save.state
    } catch (error) {
      log(`loading failed: ${error}`, LOG_LEVEL.ERROR)
      return this.changeRoomText(error instanceof SaveError ? `Cannot load: ${error.message}` : 'Cannot load')
    }

    this.closeRoom()
    this.gameState = state
    this.enterWorld()
    this.changeRoomText(`Loaded ${slotLabel(slot)}`)
  }


  /** Note in the state where the player is, in art pixels */
  savePlayer () {
    const scale = window.app.scaleFactor
    this.gameState.player.x = this.player.x / scale
    this.gameState.player.y = this.player.y / scale
  }


  /** A room as it is now: its definition with what has happened to it laid over */
  resolveRoom (name: string): RoomData {
    return resolveRoom(this.roomDefs.find(r => r.name == name), this.gameState)
  }


  /** A sprite as it is now: its definition with changes laid over, or undefined if there is none */
  spriteDef (name: string): SpriteData {
    const definition = this.spriteDefs.find(s => s.name == name)
    return definition && resolveSprite(definition, this.gameState)
  }


  /**
   * Record something that happened to the current room, then look at the room
   * again as it is now
   */
  changeCurrentRoom (change: (room: string) => void) {
    const before = opCount(this.gameState, this.currentRoom.name)
    change(this.currentRoom.name)
    this.currentRoom = this.resolveRoom(this.currentRoom.name)

    // once, as the log passes the limit
    if (before < OP_WARNING) this.warnOfOps()
  }


  /** Warn if the room's log of changes is long, as it makes saves and loading rooms slower */
  warnOfOps () {
    const count = opCount(this.gameState, this.currentRoom.name)
    if (count >= OP_WARNING) {
      log(`room ${this.currentRoom.name} has ${count} logged changes (warning at ${OP_WARNING}); its log needs compacting`, LOG_LEVEL.WARN)
    }
  }


  /** Record that a sprite was killed by an animation, so it is not there next time */
  forgetSprite (name: string) {
    if (this.roomHasSprite(name)) this.changeCurrentRoom(room => removeSprite(this.gameState, room, name))
  }


  /** Whether the room has a sprite of this name, so that what happens to it is to be saved */
  roomHasSprite (name: string) {
    return this.currentRoom.sprites.some(s => s.name == name)
  }


  /**
   * Make the scene as the game state has it: the room the player is in, with
   * them standing where they are. This does not raise the room's entry event,
   * which is for entering a room in play and not for loading one; see openRoom.
   */
  enterWorld () {
    this.resetRuntime()
    this.currentRoom = this.resolveRoom(this.gameState.player.room)
    this.buildRoom(this.currentRoom)
    this.placePlayer()
  }


  /** Put the player where the game state says */
  placePlayer () {
    const { x, y } = this.gameState.player
    this.player.x = x * window.app.scaleFactor
    this.player.y = y * window.app.scaleFactor
    this.player.alpha = 1
  }


  /**
   * Forget what was going on: actions waiting, a speech, a walk, a door being
   * gone through. It is not part of a save, so loading one starts from here.
   */
  resetRuntime () {
    const run = this.runtime

    run.queue.clear()
    // timers are only for speech, waits and tidying up items, none of which outlive a load
    this.time.events.removeAll()
    run.speechDone = null
    run.speechEvent = null
    run.talkingSprite = null
    this.speech.kill()

    run.autosave = false
    run.changingRoom = false
    run.door = null
    run.previousRoom = null
    this.tweens.removeAll()
    this.tween = null
    this.between = null
  }


  /**
   * Create GUI
   */
  createGui () {
      this.gui = this.add.image( 0, 0, 'gui');
      this.gui.scale.setTo(window.app.scaleFactor);
  }


  /**
   * Create amulet and animations
   */
  createAmulet () {
      this.amulet = this.add.sprite( 224 * window.app.scaleFactor, 152 * window.app.scaleFactor, 'amulet');
      this.amulet.inputEnabled = true;
      this.amulet.scale.setTo(window.app.scaleFactor);
      this.amulet.alpha = 0;

      this.amulet.animations.add('on', [
      "amulet-1", "amulet-2", "amulet-3", "amulet-4", "amulet-5", "amulet-6",
      "amulet-7", "amulet-8", "amulet-9", "amulet-10", "amulet-11", "amulet-12",
      "amulet-13", "amulet-14", "amulet-15", "amulet-16", "amulet-17", "amulet-18",
      "amulet-19", "amulet-20", "amulet-21", "amulet-22", "amulet-23"],
      8, true, false);
  }


  /**
   * Create room items
   */
  createItems () {
    this.syncItems()
  }


  /**
   * Create player and animations
   */
  createPlayer () {
    const { x, y } = this.gameState.player
    const spriteData = this.spriteDef('player')

    this.player = this.createSprite(spriteData, x, y, 'midground')
    this.player.anchor.x = 0.5;
    this.player.anchor.y = 0.9;
    this.physics.arcade.enableBody(this.player);
    this.parkPlayer()
  }


  /** Keep the player out of the room's groups, which are emptied when the room is closed */
  parkPlayer () {
    this.mgSprites.remove(this.player);
    this.world.addAt(this.player, 1);
  }


  /**
   * Create input events
   */
  createInputs () {
    this.room.events.onInputUp.add((obj: any, pointer: Phaser.Pointer, isOver: boolean) => {
      if (this.skipSpeech()) return
      if (this.held) return this.dropHeld()

      this.closeDoor();
      this.stopMoving();
      
      let { x, y } = this.game.input.position;
      this.walkTo({ x, y })
    }, this);
  }


  /**
   * Create room doors
   */
  createDoors () {
    this.doors = this.currentRoom.doors;

    const doors = Door.parseDoors(this.game, this.currentRoom.doors as DoorData[]);

    for (const door of doors) {
      let { x, y, height, width, entry, offPoint, animation } = door;
      this.doorGroup.add(door);
      this.physics.arcade.enable(door);

      door.events.onInputUp.add(this.moveToDoor, this);
    }
  }


  // Update chain


  /** Draw the player, items and cut-outs from the back of the room to the front */
  changeSpriteIndex () {
    this.mgSprites.customSort((a: Phaser.Image, b: Phaser.Image) => this.depth(a) - this.depth(b), this);
  }


  /** How far towards the front of the room something stands, in screen pixels */
  depth (sprite: Phaser.Image) {
    // the player's position is where their feet are
    if (sprite === this.player) return sprite.y

    // feet level with a baseline are in front of it
    if (sprite instanceof Cutout) return sprite.baseline * window.app.scaleFactor - 0.5

    return sprite.bottom
  }


  /** Whether something dropped here would be out of sight behind the room art */
  isHidden (item: Item) {
    if (!this.priorityMap) return false

    const scale = window.app.scaleFactor
    const { width, cells } = this.priorityMap
    const cell = Math.floor(item.centerY / scale) * width + Math.floor(item.centerX / scale)

    return cells[cell] * scale > item.bottom
  }


  /** Items on the floor of the room */
  roomItems () {
    return this.mgSprites.children.filter(child => child instanceof Item) as Item[]
  }


  // Change player animation based on movement vector
  changePlayerAnimation () {

    if (Math.abs(this.player.deltaY) > Math.abs(this.player.deltaX)) {
      // change to up//down texture

      if (this.player.deltaY > 0) {

        this.player.animations.play('walk-down');
        this.direction = 'down';

      } else if ( this.player.deltaY < 0) {

        this.player.animations.play('walk-up');
        this.direction = 'up';
      }

    } else if (this.player.deltaX > 0) {

      this.player.animations.play('walk-right');
      this.direction = 'right';

    } else if (this.player.deltaX < 0) {

      this.player.animations.play('walk-left');
      this.direction = 'left';

    } else if (this.speech.alive) {

      if (this.speech.name == 'player') {
        this.player.animations.play('talk');
      } else {
        // this.runtime.talkingSprite = this.getSprite(this.speech.name);
        // this.runtime.talkingSprite.animations.play('talk');
        this.player.animations.stop();
      }

    } else {
      //stop
      this.runtime.talkingSprite ? this.runtime.talkingSprite.animations.stop():null;

      if (this.direction == 'left' || this.direction == 'up') {
        this.player.animations.stop();
        this.player.frameName = 'stand-left';
      } else {
        this.player.animations.stop();
        this.player.frameName = 'stand-right';
      }
    }
  }


  // Quest event functions


  // Sprite talking
  say (action: SayAction, done: Done) {
    let text = action.text
    let key = action.sprite
    let color = action.color

    // include key for event evaluation
    var sprite = key ? this.getSprite(key): this.player
    var textColor = color ? color: "player"

    this.speech.revive()
    this.speech.x = sprite.x
    this.speech.y = sprite.top - 40
    this.speech.text = text
    this.speech.stroke = '#000000'
    this.speech.strokeThickness = 5
    this.speech.fill = colorAtlas[textColor]
    this.speech.name = key

    if (this.speech.right > 306 * window.app.scaleFactor) {
      this.speech.x -= this.speech.right - (306 * window.app.scaleFactor)
    }

    if (this.speech.top < 40) {
      this.speech.y = 40
    }

    this.runtime.speechDone = () => done(sprite.key as string)
    this.runtime.speechEvent = this.time.events.add(text.split(' ').length * 400, this.endSpeech, this)
  }


  /** Remove the current line, whether it timed out or was skipped */
  endSpeech () {
    const speechDone = this.runtime.speechDone
    if (!speechDone) return

    this.runtime.speechDone = null
    this.time.events.remove(this.runtime.speechEvent)
    this.speech.kill()
    speechDone()
  }


  /** A click while someone is talking only skips the line */
  skipSpeech () {
    if (!this.speech.alive) return false

    this.endSpeech()
    return true
  }


  // Change player sprite frame
  turnPlayer (action: TurnAction, done: Done) {
    let direction = action.direction
    dlog('turning ' + direction);
    // the idle animation faces this way; without it the new frame is overwritten
    this.direction = direction;

    if (direction == 'left') {
      this.player.frameName = 'stand-left';
    } else if (direction == 'right') {
      this.player.frameName = 'stand-right';
    }

    done(direction);
  }


  // Delay events
  wait (action: WaitAction, done: Done) {
    let time = action.duration

    dlog('wait called for ' + time + ' ms');

    this.time.events.add(time, () => done())
  }


  // Change sprite animation
  toggleAnimation (action: TogAnimAction, done: Done) {
    var sprite = action.sprite;
    var animation = action.animName;
    var toggle = action.start;

    setAnimationStart(this.gameState, sprite, animation, toggle);

    done(animation);
  }


  // Modify a sprite's meta information
  modMeta (action: ModMetaAction, done: Done) {
    var sprite = action.sprite;
    var attr = action.attr;
    var val = action.value;

    setSpriteMeta(this.gameState, sprite, attr, val);

    done(`mod-${sprite}-${attr}`);
  }


  // Modify a room's meta information
  modRoomMeta (action: ModRoomMetaAction, done: Done) {
    var room = action.room;
    var attr = action.attr;
    var value = action.value;
    var door = action.door || null;

    changeRoom(this.gameState, room, attr, value, door);
    this.currentRoom = this.resolveRoom(this.currentRoom.name)

    done(`${room}-${attr}`);
  }


  // Modify an object's meta information
  modAttribute (action: ModAttrAction, done: Done) {
    // much more powerful function to modify sprites, images
    // can find objects within groups
    // this.world.set(child, key, value);
    var key = action.sprite;
    var attr = action.attr;
    var value = action.value;

    let sprite = this.getSprite(key);
    sprite[attr] = value
    if (this.roomHasSprite(key)) {
      const saved = SCALED_ATTRS.includes(attr) ? value / window.app.scaleFactor : value
      this.changeCurrentRoom(room => setSpriteAttr(this.gameState, room, key, attr, saved))
    }
    done('mod-' + key);
  }


  // Play sprite animation
  playAnimation (action: PlayAnimAction, done: Done) {
    log(`play anim ${action.animName} for sprite ${action.sprite}`)

    var key = action.sprite;
    var animName = action.animName;
    var kill = action.kill || false;
    var hide = action.hide || false;
    var loop = this.spriteDef(key).animations[animName].loop;

    let sprite = this.getSprite(key);
    if (!sprite)
      throw new Error(`sprite for animation not found: ${key}`)

    this.showSprite(sprite, true);

    sprite.events.onAnimationComplete.addOnce(function () {
      hide ? this.showSprite(sprite, false):null;
      if (kill) this.forgetSprite(key)
      done(animName);
    }, this);

    sprite.animations.play(animName, null, loop, kill);
  }


  // Play animation with simultaneous speech
  sayAnim (action: SayAnimAction, done: Done) {
    // event called by call to this.say()
    dlog(`sayAnim: ${action.sprite} anim: ${action.animName}`)

    var key = action.sprite;
    var animName = action.animName;
    var kill = action.kill ? action.kill: false;
    var hide = action.hide ? action.hide: false;
    var text = action.text;
    var color = action.color;
    var loop = this.spriteDef(key).animations[animName].loop;

    let sprite = this.getSprite(key);
    this.showSprite(sprite, true);

    this.say(
      new SayAction('say', { text, sprite: key, color }),
      trigger => {
        this.showSprite(sprite, !hide)
        if (kill) this.forgetSprite(key)
        done(trigger)
      });

    if (!loop)
        sprite.events.onAnimationComplete.addOnce(() => this.showSprite(sprite, !hide), this)

    sprite.animations.play(animName, null, loop, kill);
  }


  // Add an item to the room
  addItem (action: AddItemAction, done: Done) {
    this.floor()
    putFloorItem(this.gameState, this.currentRoom.name, action.item, action.x, action.y)
    this.syncItems()

    done(action.item);
  }


  // Remove an item from the room
  removeItem (action: RemoveItemAction, done: Done) {
    dlog(`removing item ${action.item}`)

    removeFloorItem(this.gameState, this.currentRoom.name, action.item)
    this.syncItems()

    done('remove-' + action.item)
  }


  // Change room to alternate version
  altRoom (action: AltRoomAction, done: Done) {
    let { roomName } = action;

    log(`altering ${roomName}`);

    this.closeRoom()
    alterRoom(this.gameState, this.roomDefs.find(r => r.name == roomName))
    this.currentRoom = this.resolveRoom(this.currentRoom.name)
    this.buildRoom(this.currentRoom)

    done(`alt-${roomName}`);
  }


  // Remove sprite by name
  killSprite (action: KillSpriteAction, done: Done) {
    let spriteName = action.sprite

    let sprite = this.getSprite(spriteName);
    sprite.destroy();
    if (this.roomHasSprite(spriteName)) this.changeCurrentRoom(room => removeSprite(this.gameState, room, spriteName))

    done(`kill-${spriteName}`);
  }


  // Movement functions


  // Move with intent to change rooms
  moveToDoor (door: Door) {
    if (this.skipSpeech()) return

    dlog(`moving to door ${door.name} at { ${door.entry.x}, ${door.entry.y} }`)

    this.stopMoving()
    this.closeDoor();
    
    door.open = true;
    
    this.walkTo({
      x: door.entry.x * window.app.scaleFactor,
      y: door.entry.y * window.app.scaleFactor
    })
  }


  /** Move player to scaled position */ 
  move (action: MoveAction, done: Done) {
    this.walkTo({x: action.x, y: action.y}, () => done('moved'))
  }


  /** Walk the player to a point on screen */
  walkTo (position: Point, onArrive: () => void = null) {
    dlog(`move to { ${position.x}, ${position.y} }`)

    let path = this.pathing.findWay(this.player.position, position);

    if (path) {
      this.tweenPath(path, onArrive);
    } else {
      dlog(`no path found to travel`)
      if (onArrive) onArrive();
    }
  }


  // Stop player
  stopMoving () {
    dlog('stop movement')

    if (this.tween && this.tween.isRunning) {
      this.tween.stop();
      this.tweens.remove(this.tween);
    }
  }


  /** Check if door will allow travel */
  peekInDoor (player: Sprite, door: Door) {
    if (door.open) {
      this.closeDoor()
      
      this.runtime.door = door;

      this.exitRoom();
    }
  }


  /** Close all doors */ 
  closeDoor () {
    this.doorGroup.forEach(d => d.open = false)
  }


  /** Transfer out of current rooms via current selected door */
  exitRoom () {
    // let myDoor = this.currentRoom.doors[this.runtime.door.name];
    this.runtime.previousRoom = this.currentRoom;

    this.runtime.changingRoom = true;

    // use exit animation if present
    if (this.runtime.door.animation && this.runtime.door.animation.exit) {
      this.exitRoomAnimation();
    } else if (this.runtime.door.offPoint) {
      this.tweenOut();
    }
  }


  // Transfer into room by currently selected door
  enterRoom () {
    enterRoom.dispatch();

    let myDoor = this.currentRoom.doors.find(d => d.name == this.runtime.previousRoom.name);

    // check for enter animation
    if (myDoor.animation) {
      this.enterRoomAnimation();
    } else {
       //move player into position for ontweening
      let startPoint = { ... myDoor.offPoint }

      // scale starting point coords
      startPoint.x *= window.app.scaleFactor
      startPoint.y *= window.app.scaleFactor

      dlog(`entering ${myDoor.name} at { ${startPoint.x}, ${startPoint.y} }`)

      this.player.alpha = 1;
      this.player.position.x = startPoint.x;
      this.player.position.y = startPoint.y;
      this.tweenIn(myDoor);

    }
  }


  // Run exiting animation
  exitRoomAnimation () {
    var myDoor = this.currentRoom.doors.find(d => d.name == this.runtime.door.name);
    var anim;

    this.player.alpha = 0;

    // find and play the entrance sprite from the room's this.spritesGroup
    let exitSpriteName = myDoor.animation.exit;
    let exitSprite;

    this.bgSprites.forEach(child => { if (child.key == exitSpriteName) exitSprite = child }, this)
    this.mgSprites.forEach(child => { if (child.key == exitSpriteName) exitSprite = child }, this)
    this.fgSprites.forEach(child => { if (child.key == exitSpriteName) exitSprite = child }, this)

    // remove exit sprite from spritesGroup to prevent preupdate error
    this.bgSprites.remove(exitSprite)
    this.mgSprites.remove(exitSprite)
    this.fgSprites.remove(exitSprite)

    //this.spritesGroup.remove(exitSprite);

    this.world.add(exitSprite);

    exitSprite.alpha = 1;
    exitSprite.bringToTop();
    anim = exitSprite.animations.play('on', null, false, true);
    anim.onComplete.add(function (data) {

      this.evalEvent('on');
      this.loadRoom();

    }, this);
  }


  // Run entering animation
  enterRoomAnimation () {
    var myDoor = this.currentRoom.doors.find(d => d.name == this.runtime.previousRoom.name);
    var anim;

    let startPoint = {...myDoor.entry}

    // scale starting point coords
    startPoint.x *= window.app.scaleFactor
    startPoint.y *= window.app.scaleFactor

    this.player.alpha = 0;

    // find and play the exiting sprite from the room's this.spritesGroup
    let enterSpriteName = myDoor.animation.enter;
    let enterSprite;

    this.bgSprites.forEach(child => { if (child.key == enterSpriteName) enterSprite = child }, this)
    this.mgSprites.forEach(child => { if (child.key == enterSpriteName) enterSprite = child }, this)
    this.fgSprites.forEach(child => { if (child.key == enterSpriteName) enterSprite = child }, this)

    enterSprite.alpha = 1;
    enterSprite.bringToTop();
    anim = enterSprite.animations.play('on', null, false, true);
    anim.onComplete.add(function (data) {
      this.evalEvent('on');
      // after animation end signal, change room
      this.player.position = startPoint;
      this.player.alpha = 1;
      this.openRoom();
    }, this);
  }


  // Move player into room
  tweenIn (door: DoorData) {

    let entryPoint = {...door.entry}

    // scale entry point coord
    entryPoint.x *= window.app.scaleFactor
    entryPoint.y *= window.app.scaleFactor

    let dist = this.physics.arcade.distanceBetween(this.player.position, entryPoint)/this.pathing.tileSize;

    dlog(`tweening in to { ${entryPoint.x}, ${entryPoint.y} }`);

    this.tween = this.add.tween(this.player);
    this.tween.to(entryPoint, dist*this.speed); //todo adjust tween speed
    this.tween.onComplete.addOnce(function () {
      dlog('tween in finished');
      this.openRoom();
    }, this);
    this.tween.start();
  }


  // Move player out of room
  tweenOut () {

    let offPoint = this.runtime.door.offPoint;

    // let offPoint = {...this.currentRoom.doors[this.runtime.door.name].offPoint}

    // scale off point coord
    offPoint.x *= window.app.scaleFactor
    offPoint.y *= window.app.scaleFactor

    let dist = this.physics.arcade.distanceBetween(this.player.position, offPoint)/this.pathing.tileSize;

    dlog(`tweening out to { ${offPoint.x}, ${offPoint.y} }`);

    this.between = this.game.add.tween(this.player)
    this.between.to(offPoint, dist*this.speed); //todo adjust betweening speed

    this.between.onComplete.addOnce(function () {
      //check for exit animations

      dlog('tween out finished');
      this.loadRoom();

    }, this);

    if (this.tween && this.tween.isRunning) {
      dlog('chaining tween');
      this.tween.chain(this.between);
    } else {
      dlog('running single tween');
      this.between.start();
    }
  }


  // Move a sprite
  tweenSprite (action: MoveSpriteAction, done: Done) {
    var path = action.path;
    var key = action.sprite;
    var sprite = this.getSprite(key);

    if (action.animName) {
      // plays for as long as the sprite moves, so there is nothing to wait for
      this.showSprite(sprite, true);
      sprite.animations.play(action.animName, null, this.spriteDef(key).animations[action.animName].loop);
    }

    const tween = this.add.tween(sprite);
    tween.onComplete.addOnce(() => {
      if (this.roomHasSprite(key)) {
        const scale = window.app.scaleFactor
        this.changeCurrentRoom(room => moveSprite(this.gameState, room, key, sprite.x / scale, sprite.y / scale))
      }
      done('moved')
    });

    this.addWaypoints(tween, sprite.position, path);

    tween.start();
  }


  // Move player along path
  tweenPath (path: [number, number][], onArrive: () => void = null) {
    if (!path) {
      log(`null path, cannot tween path`, LOG_LEVEL.ERROR)
      return
    }

    this.tween = this.add.tween(this.player);
    if (onArrive) this.tween.onComplete.addOnce(() => onArrive());

    // the first waypoint is the cell the player is already in
    this.addWaypoints(this.tween, this.player.position, path.slice(1));

    this.tween.start();
  }


  /** Add a leg to a tween for each grid cell in a path, at a steady speed */
  addWaypoints (tween: Phaser.Tween, start: Point, path: number[][]) {
    let previous = { x: start.x, y: start.y }

    for (const [x, y] of path) {
      const next = { x: x * this.pathing.tileSize, y: y * this.pathing.tileSize }
      const dist = this.physics.arcade.distanceBetween(previous, next) / this.pathing.tileSize

      // a tween leg with no duration would break the position
      if (dist == 0) continue

      tween.to(next, dist * this.speed)
      previous = next
    }
  }


  // Prepare a room for entrance
  loadRoom() {
    let nextRoom = this.resolveRoom(this.runtime.door.name);
    log(`loading room ${nextRoom.name}`, LOG_LEVEL.DEBUG);

    this.closeRoom();

    this.currentRoom = nextRoom;
    
    this.buildRoom(this.currentRoom);

    this.enterRoom();
  }


  /** Make everything of a room: its art, doors, blocks, items, sprites and so on */
  buildRoom(room: RoomData) {
    this.warnOfOps()
    this.room.loadTexture(room.path);
    this.changeRoomText(room.text);
    this.checkMusic();
    this.pathing.importGrid(room.grid);
    this.createDoors();
    this.createBlocks();
    this.createItems();
    this.createSprites();
    this.createEntities();  
    this.createCutouts();

    // return player sprite to spriteGroup
    this.world.remove(this.player);
    this.mgSprites.add(this.player);
  }


  // Prepare to leave current room
  closeRoom () {
    log(`closing room ${this.currentRoom.name}`, LOG_LEVEL.DEBUG);
    this.parkPlayer()

    this.blockGroup.removeAll(true)
    this.debugGroup.removeAll(true)
    this.doorGroup.removeAll(true)
    this.doorDebug.removeAll(true)
    this.bgSprites.removeAll(true)
    this.mgSprites.removeAll(true)
    this.fgSprites.removeAll(true)
  }


  // Enable input on room after entering
  openRoom (autosave = true) {
    log('opening room ' + this.currentRoom.name, LOG_LEVEL.DEBUG);

    this.runtime.changingRoom = false;
    this.runtime.autosave = autosave;
    this.gameState.player.room = this.currentRoom.name;
    this.evalEvent(this.currentRoom.name);
  }


  // Item and inventory functions


  /** Keep the held item under the cursor */
  moveHeldToPointer () {
    const { x, y } = this.game.input.position
    this.held.x = x - this.held.width / 2
    this.held.y = y - this.held.height / 2
  }


  /** Let an item be clicked; it is picked up even when a block or sprite lies over it */
  enableItemInput (item: Item) {
    item.inputEnabled = true
    // starting input again resets the priority
    item.input.priorityID = 1
  }


  /** The items on the floor of the room: the state's own entries */
  floor () {
    return floorItems(this.gameState, this.currentRoom.name, this.currentRoom.items)
  }


  /** A new item sprite, for the game state to put where it says */
  createItem (name: string) {
    const item = new Item(this.game, name, 0, 0)
    item.scale.setTo(0.5 * window.app.scaleFactor)
    item.events.onInputDown.add(this.clickItem, this)
    this.enableItemInput(item)

    return item
  }


  /**
   * Show the items as the game state has them: on the floor, in the inventory
   * slots, and on the cursor. Items of a name look alike, so any shown are used
   * again where they are wanted, rather than made afresh.
   */
  syncItems () {
    const scale = window.app.scaleFactor
    const { inventory, held } = this.gameState
    const spare = [...this.roomItems(), ...this.inventory.itemSprites(), ...this.heldItem.children as Item[]]
    const use = (name: string) => {
      const found = spare.findIndex(item => item.name == name)
      return found >= 0 ? spare.splice(found, 1)[0] : this.createItem(name)
    }

    for (const data of this.floor()) {
      const item = use(data.name)
      item.ref = data
      item.slot = null
      item.x = data.x * scale
      item.y = data.y * scale
      this.mgSprites.addChild(item)
      this.enableItemInput(item)
    }

    inventory.forEach((name, slot) => {
      if (!name) return

      const item = use(name)
      item.ref = null
      item.slot = slot
      moveToCenter(item, this.inventory.slots[slot])
      this.inventory.add(item)
      this.enableItemInput(item)
    })

    this.held = null
    if (held) {
      const item = use(held)
      item.ref = null
      item.slot = null
      // or it would take the click meant for what is under it
      item.inputEnabled = false
      this.heldItem.addChild(item)
      this.held = item
      this.moveHeldToPointer()
    }

    // what is left is no longer in the game; not destroyed while an event of its own may be running
    for (const item of spare) {
      item.parent?.removeChild(item)
      this.time.events.add(0, () => item.destroy())
    }
  }


  /** Click on an item: pick it up, or swap it with the one held */
  clickItem (item: Item) {
    if (this.skipSpeech() || item === this.held) return

    const room = this.currentRoom.name

    // in the inventory: it and what is held change places
    if (item.slot !== null) {
      swapWithSlot(this.gameState, item.slot)
      const { held } = this.gameState
      this.changeRoomText(held ? `${held} picked up` : `${item.name} placed`)
      this.syncItems()
      return
    }

    // on the floor: what is held goes where this was, or beside the player if it cannot
    const { name, x, y } = item.ref
    const scale = window.app.scaleFactor
    const spot = this.held ? this.placement(this.held, x * scale, y * scale) : null
    const previous = takeFloorItem(this.gameState, room, item.ref)
    if (previous) putFloorItem(this.gameState, room, previous, spot.x, spot.y)

    this.changeRoomText(`${name} picked up`)
    this.syncItems()
    // only taking an item from the room is a pickup; the inventory is where it has been kept
    this.evalEvent(`pickup-${name}`)
  }


  /** Whether an item put here would be in sight, clear of foreground sprites and reachable */
  canPlace (item: Item) {
    if (this.fgSprites.children.some((sprite: Phaser.Sprite) => sprite.overlap(item))) return false

    return !this.isHidden(item) && Boolean(this.pathing.findWay(this.player.position, { x: item.x, y: item.y }))
  }


  /**
   * Where an item would go if put at a spot in the room: there if it can be, or
   * else on a walkable spot beside the player
   * @returns the place, in art pixels
   */
  placement (item: Item, x = item.x, y = item.y) {
    item.x = x
    item.y = y

    if (!this.canPlace(item)) {
      item.x = this.player.x
      item.y = this.player.y - 25
      log(`${item.name} cannot go there, tossing it to { ${item.x}, ${item.y} }`, LOG_LEVEL.INFO)
    }

    return { x: item.x / window.app.scaleFactor, y: item.y / window.app.scaleFactor }
  }


  /** Put the held item where the cursor is: in an inventory slot, or the room */
  dropHeld () {
    const item = this.held
    if (!item) return

    this.moveHeldToPointer()
    const { name } = item

    // check if inventory hit
    const slot = this.inventory.slotAt(item)
    if (slot >= 0) {
      log(`item dropped onto inventory slot ${slot}`)

      // the item that was there is now the one held
      swapWithSlot(this.gameState, slot)
      this.changeRoomText(`${name} placed`)
      this.syncItems()
    } else if (inBounds(item, this.room)) {
      log('item hit room', LOG_LEVEL.DEBUG)

      // check for sprite and block hits
      const triggers: string[] = []

      this.bgSprites.forEach(function (sprite) {
        if (inBounds(item, sprite) && sprite.inputEnabled) { triggers.push(sprite.key + '-' + name) }
      }, this)

      this.mgSprites.forEach(function (sprite) {
        if (sprite instanceof Item) return
        if (inBounds(item, sprite) && sprite.inputEnabled) { triggers.push(sprite.key + '-' + name) }
      }, this)

      this.fgSprites.forEach(function (sprite) {
        if (sprite.overlap(item) && sprite.inputEnabled)
          triggers.push(sprite.key + '-' + name)
      }, this)

      this.blockGroup.forEach(function (block) {
        if (inBounds(item, block) && block.inputEnabled) { triggers.push(block.name + '-' + name) }
      }, this)

      const spot = this.placement(item)
      dropHeldItem(this.gameState, this.currentRoom.name, spot.x, spot.y)
      this.changeRoomText(`${name} placed`)
      this.syncItems()

      // fire events only once the item is in the room, so that they can remove it
      triggers.forEach(trigger => this.evalEvent(trigger))
    }
  }


  // Toggle player input
  enableInput (bool: boolean) {
    this.input.enabled = bool;
  }


  // Check if music needs to be updated
  checkMusic() {
    if (!this.playMusic)
      return

    if (this.currentMusic != this.currentRoom.music) {

      this.music ? this.music.fadeOut(): null;
      this.currentMusic = this.currentRoom.music;

      if (this.currentMusic != null) {

        log('playing music: '+this.currentMusic, LOG_LEVEL.INFO);
        this.music = this.game.sound.add(this.currentMusic, 1, true);
        this.music.onDecoded.add(function() {

          this.music.fadeIn();
        }, this);

      }
    }
  }


  toggleMusic() {
    this.playMusic = !this.playMusic

    log(`turning music ${this.playMusic ? 'on' : 'off'}`, LOG_LEVEL.DEBUG);

    if (this.playMusic) {
      this.checkMusic()

      if (this.music)
        this.music.play()
    } else if (!this.playMusic && this.music) {
      this.music.stop()
    }
  }


  // Change room GUI text
  changeRoomText (text: string) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
    this.roomText.text = text;
  }


  /** Retrieve active sprite by key from the scene */
  getSprite (key: string) {
    log(`get sprite from the scene: ${key}`, LOG_LEVEL.DEBUG)

    let sprites = [
      ...this.bgSprites.children,
      ...this.mgSprites.children,
      ...this.fgSprites.children
    ]

    let sprite: Sprite;

    sprites.forEach(spr => {
      if (spr['name'] == key) {
        sprite = spr as Sprite
      }
    })

    return sprite
  }


  // Toggle a sprite's alpha
  showSprite (sprite: Sprite, show: boolean) {
    log(`show sprite ${sprite.name} = ${show}`, LOG_LEVEL.DEBUG);
    let alpha = show ? 1:0;
    sprite.alpha = alpha;
  }
}

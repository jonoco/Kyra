import { inBounds } from './utils'
import Debugger, { DebugLevel } from './Debug'
import { INVENTORY_SIZE } from './state/items'
import Item from './Item';
import KSprite from './KSprite';
import { onDebug } from './signals';

class Slot extends KSprite {
  inventory: Inventory

  static of(game: Phaser.Game, inventory: Inventory, x: number, y: number) {
    const newSlot = new this(
      game, 
      x * window.app.scaleFactor, 
      y * window.app.scaleFactor, 
      null);

    newSlot.inventory = inventory;
    newSlot.name = `slot`;
    newSlot.height = 16 * window.app.scaleFactor;
    newSlot.width = 16 * window.app.scaleFactor;

    return newSlot;
  }
}

export default class Inventory extends Phaser.Group {
  game: Phaser.Game;
  slotDebug: Phaser.Group
  slots: Slot[]

  constructor(game: Phaser.Game) {
    super(game)

    this.name = `inventory`;
    this.slotDebug = this.game.add.group(this.game.world, 'slot debug');

    this.slots = [
      Slot.of(game, this, 95, 161),
      Slot.of(game, this, 115, 161),
      Slot.of(game, this, 135, 161),
      Slot.of(game, this, 155, 161),
      Slot.of(game, this, 175, 161),
      Slot.of(game, this, 95, 182),
      Slot.of(game, this, 115, 182),
      Slot.of(game, this, 135, 182),
      Slot.of(game, this, 155, 182),
      Slot.of(game, this, 175, 182)
    ];

    if (this.slots.length !== INVENTORY_SIZE) throw new Error(`the game state has ${INVENTORY_SIZE} inventory slots, but there are ${this.slots.length} to show`)

    onDebug.add(this.displayDebugSlots, this);
  }


  /**
   * Display inventory debug
   */
  displayDebugSlots() {
    if (Debugger.Level == DebugLevel.screen) {
      for (let s of this.slots) {
        let slotBackground = this.game.make.graphics();
        slotBackground.beginFill(0xffffff, 0.25);
        slotBackground.drawRect(s.x, s.y, s.width, s.height);
        slotBackground.endFill();
        this.slotDebug.add(slotBackground);
      }
    } else {
      this.slotDebug.removeAll(true)
    }
  }


  /**
   * The item sprites shown in the inventory. What is in each slot is in the
   * game state; this is only how it looks.
   */
  itemSprites () {
    return this.children.filter(child => child instanceof Item) as Item[]
  }


  /**
   * The slot an item is over, by its center
   * @returns the slot's number, else -1
   */
  slotAt (item: Item) {
    return this.slots.findIndex(s => inBounds(item, s))
  }
}

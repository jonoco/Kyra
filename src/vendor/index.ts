// Phaser CE's split builds talk to each other through globals.
// Order matters: PIXI and p2 must exist before Phaser is evaluated.
import './pixi'
import './p2'
import './phaser'

// workaround for an undeclared variable in a dependency
import './pathfinding'

/**
 * config.js
 * Global constants, tuning values, color palette, and the hand-crafted
 * dungeon layout data. Nothing in this file has side effects beyond
 * populating the shared DE namespace.
 */

window.DE = window.DE || {};

DE.CONFIG = {
  TILE_SIZE: 36,
  GRID_COLS: 26,
  GRID_ROWS: 19,

  get CANVAS_WIDTH() { return this.TILE_SIZE * this.GRID_COLS; },
  get CANVAS_HEIGHT() { return this.TILE_SIZE * this.GRID_ROWS; },

  COLORS: {
    background: '#F5F5F5',
    wall: '#333333',
    wallTop: '#4A4A4A',
    floor: '#FFFFFF',
    floorAlt: '#ECECEC',
    player: '#3B82F6',
    playerDark: '#2563EB',
    enemy: '#EF4444',
    enemyDark: '#B91C1C',
    key: '#F59E0B',
    exitLocked: '#9CA3AF',
    exitUnlocked: '#10B981',
    coin: '#FBBF24',
    coinDark: '#D97706',
    potion: '#F43F5E',
    potionDark: '#BE123C',
    hpBarBack: '#E5E7EB',
    hpBarFill: '#EF4444',
    text: '#1F1F1F',
  },

  PLAYER: {
    size: 24,
    speed: 165,          // px/sec
    maxHealth: 100,
    damagePerHit: 20,
    invulnerabilityMs: 900,
  },

  ENEMY: {
    size: 24,
    baseSpeed: 62,
    speedPerFloor: 4,
    maxSpeed: 96,
    detectRadiusBase: 105,
    detectRadiusPerFloor: 6,
    detectRadiusMax: 165,
    patrolRadius: 3,       // tiles, roam distance around home point
    damageCooldownMs: 850,
    idleBobSpeed: 2.4,
    idleBobAmount: 3,
  },

  COIN: {
    size: 12,
    floatSpeed: 2.2,
    floatAmount: 4,
  },

  KEY: {
    size: 16,
    floatSpeed: 2,
    floatAmount: 5,
  },

  POTION: {
    size: 15,
    floatSpeed: 2.4,
    floatAmount: 4,
    healAmount: 35,
    // Probability a floor spawns a potion at all. Never guaranteed.
    spawnChance: 0.55,
  },

  EXIT: {
    size: 30,
    pulseSpeed: 2.4,
  },

  /** Returns difficulty parameters for a given floor number (1-indexed). */
  getFloorDifficulty(floorNumber) {
    const enemyCount = Math.min(3 + (floorNumber - 1), 9);
    const coinCount = Math.min(6 + (floorNumber - 1) * 2, 18);
    const enemySpeed = Math.min(
      this.ENEMY.baseSpeed + (floorNumber - 1) * this.ENEMY.speedPerFloor,
      this.ENEMY.maxSpeed
    );
    const detectRadius = Math.min(
      this.ENEMY.detectRadiusBase + (floorNumber - 1) * this.ENEMY.detectRadiusPerFloor,
      this.ENEMY.detectRadiusMax
    );
    return { enemyCount, coinCount, enemySpeed, detectRadius };
  },
};

/**
 * MAP_DATA describes a single handcrafted dungeon layout: nine rooms in a
 * 3x3 arrangement, deliberately varied in size (small / medium / large),
 * joined by a guaranteed spanning-tree of fixed corridors. Four additional
 * "flex" corridors (carved as floor, but listed in optionalWalls) create
 * loop shortcuts that only sometimes exist, plus a handful of interior
 * pillars in the larger rooms break up empty rectangular space. Because
 * the eight fixedCorridors alone connect every room, the dungeon is
 * ALWAYS fully traversable regardless of which optional tiles resolve to
 * walls on a given run — the layout is semi-random, not procedural.
 *
 * Room sizes (tile count): A=16 (small), B=24 (medium), C=12 (small),
 * D=36 (large), E=30 (large), F=20 (medium), G=8 (small), H=12 (small),
 * I=10 (small).
 */
DE.MAP_DATA = {
  startRoomName: 'A',

  rooms: [
    { name: 'A', x1: 2, y1: 2, x2: 5, y2: 5 },     // top-left, small — start room
    { name: 'B', x1: 10, y1: 2, x2: 15, y2: 5 },   // top-center, medium
    { name: 'C', x1: 20, y1: 2, x2: 23, y2: 4 },   // top-right, small

    { name: 'D', x1: 2, y1: 9, x2: 7, y2: 14 },    // mid-left, large
    { name: 'E', x1: 11, y1: 9, x2: 16, y2: 13 },  // center, large
    { name: 'F', x1: 19, y1: 9, x2: 23, y2: 12 },  // mid-right, medium

    { name: 'G', x1: 3, y1: 16, x2: 6, y2: 17 },   // bottom-left, small
    { name: 'H', x1: 10, y1: 16, x2: 15, y2: 17 }, // bottom-center, small
    { name: 'I', x1: 19, y1: 16, x2: 23, y2: 17 }, // bottom-right, small
  ],

  // Guaranteed spanning tree (8 edges for 9 rooms) — always open, so every
  // room stays reachable no matter how the optional tiles below resolve.
  fixedCorridors: [
    { x1: 6, y1: 3, x2: 9, y2: 3 },    // A <-> B
    { x1: 16, y1: 3, x2: 19, y2: 3 },  // B <-> C
    { x1: 3, y1: 6, x2: 4, y2: 8 },    // A <-> D
    { x1: 12, y1: 6, x2: 13, y2: 8 },  // B <-> E
    { x1: 20, y1: 5, x2: 21, y2: 8 },  // C <-> F
    { x1: 4, y1: 15, x2: 5, y2: 15 },  // D <-> G
    { x1: 12, y1: 14, x2: 13, y2: 15 }, // E <-> H
    { x1: 20, y1: 13, x2: 21, y2: 15 }, // F <-> I
  ],

  // Carved as floor like fixedCorridors, but every tile inside also
  // appears in optionalWalls — so these read as loop "shortcuts" that
  // only exist on some runs, without ever risking overall connectivity.
  flexCorridors: [
    { x1: 8, y1: 11, x2: 10, y2: 11 },  // D <-> E loop shortcut
    { x1: 17, y1: 11, x2: 18, y2: 11 }, // E <-> F loop shortcut
    { x1: 7, y1: 16, x2: 9, y2: 16 },   // G <-> H loop shortcut
    { x1: 16, y1: 16, x2: 18, y2: 16 }, // H <-> I loop shortcut
  ],

  // chance = probability the tile becomes a wall on a given run. Includes
  // every flexCorridor tile (so the shortcut is only open when ALL of its
  // tiles happen to roll open) plus a few interior pillars in the larger
  // rooms so they don't read as empty rectangles.
  optionalWalls: [
    // D <-> E loop shortcut
    { x: 8, y: 11, chance: 0.45 },
    { x: 9, y: 11, chance: 0.45 },
    { x: 10, y: 11, chance: 0.45 },
    // E <-> F loop shortcut
    { x: 17, y: 11, chance: 0.45 },
    { x: 18, y: 11, chance: 0.45 },
    // G <-> H loop shortcut
    { x: 7, y: 16, chance: 0.45 },
    { x: 8, y: 16, chance: 0.45 },
    { x: 9, y: 16, chance: 0.45 },
    // H <-> I loop shortcut
    { x: 16, y: 16, chance: 0.45 },
    { x: 17, y: 16, chance: 0.45 },
    { x: 18, y: 16, chance: 0.45 },

    // Interior pillars — texture for the larger rooms only; small rooms
    // stay open so they never feel cramped.
    { x: 4, y: 11, chance: 0.4 },
    { x: 5, y: 13, chance: 0.4 },
    { x: 13, y: 10, chance: 0.35 },
    { x: 14, y: 12, chance: 0.35 },
    { x: 21, y: 10, chance: 0.4 },
    { x: 12, y: 4, chance: 0.35 },
  ],

  // Fixed player spawn point (tile coords), always inside the start room.
  playerSpawn: { x: 3, y: 3 },
};

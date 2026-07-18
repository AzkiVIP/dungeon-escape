/**
 * map.js
 * Builds one dungeon floor from the handcrafted layout in DE.MAP_DATA:
 * carves rooms/corridors, resolves optional walls, computes which tiles
 * are reachable and which are single-tile "doorway" pinch points, then
 * places the key/exit/potion/coins/enemies through a validated spawn
 * pipeline that guarantees every collectible is reachable and unoccupied.
 * Owns the tile grid and everything drawn as part of the dungeon itself
 * (floor, walls, key, exit, coins, potions). Player and enemies draw
 * themselves.
 */

DE.GameMap = class GameMap {
  constructor(floorNumber) {
    this.floorNumber = floorNumber;
    this.cfg = DE.CONFIG;
    this.tileSize = this.cfg.TILE_SIZE;
    this.cols = this.cfg.GRID_COLS;
    this.rows = this.cfg.GRID_ROWS;

    this.grid = [];       // 0 = floor, 1 = wall
    this.roomId = [];     // room name or null (border/corridor)
    this.floorTiles = []; // { x, y, room }
    this.doorwayTiles = new Set(); // "x,y" keys — single-tile pinch points

    this.keyTile = null;
    this.keyCollected = false;
    this.exitTile = null;
    this.exitUnlocked = false;
    this.coins = [];             // { x, y, tx, ty, collected }
    this.potions = [];           // { x, y, tx, ty, collected } — not guaranteed per floor
    this.enemySpawnPoints = [];  // { x, y } pixel centers

    this._generate();
  }

  // ---------- Generation ----------

  _generate() {
    const data = DE.MAP_DATA;
    this.startRoomName = data.startRoomName;

    for (let y = 0; y < this.rows; y++) {
      this.grid.push(new Array(this.cols).fill(1));
      this.roomId.push(new Array(this.cols).fill(null));
    }

    const carve = (x1, y1, x2, y2, room) => {
      for (let y = y1; y <= y2; y++) {
        for (let x = x1; x <= x2; x++) {
          this.grid[y][x] = 0;
          if (room) this.roomId[y][x] = room;
        }
      }
    };

    data.rooms.forEach(r => carve(r.x1, r.y1, r.x2, r.y2, r.name));
    data.fixedCorridors.forEach(c => carve(c.x1, c.y1, c.x2, c.y2, null));
    data.flexCorridors.forEach(c => carve(c.x1, c.y1, c.x2, c.y2, null));

    data.optionalWalls.forEach(w => {
      const becomesWall = Math.random() < w.chance;
      if (becomesWall) {
        this.grid[w.y][w.x] = 1;
        this.roomId[w.y][w.x] = null;
      } else {
        this.grid[w.y][w.x] = 0;
      }
    });

    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (this.grid[y][x] === 0) {
          this.floorTiles.push({ x, y, room: this.roomId[y][x] });
        }
      }
    }

    this._computeDoorwayTiles();
    this._placeEntities(data.playerSpawn);
  }

  /**
   * A floor tile is a "doorway" if exactly one axis is open (a 1-tile-wide
   * pinch point between two open sides), used both to keep collectibles
   * out of narrow passages and to stop enemies from camping chokepoints.
   */
  _computeDoorwayTiles() {
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (this.grid[y][x] !== 0) continue;
        const westOpen = !this.isWallTile(x - 1, y);
        const eastOpen = !this.isWallTile(x + 1, y);
        const northOpen = !this.isWallTile(x, y - 1);
        const southOpen = !this.isWallTile(x, y + 1);
        const horizontalPassage = westOpen && eastOpen && !northOpen && !southOpen;
        const verticalPassage = northOpen && southOpen && !westOpen && !eastOpen;
        if (horizontalPassage || verticalPassage) {
          this.doorwayTiles.add(this._tileKey(x, y));
        }
      }
    }
  }

  /** BFS flood-fill from the player's spawn tile over walkable floor tiles. */
  _computeReachableTiles(startX, startY) {
    const visited = new Set([this._tileKey(startX, startY)]);
    const queue = [{ x: startX, y: startY }];
    while (queue.length > 0) {
      const { x, y } = queue.shift();
      const neighbors = [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }];
      for (const n of neighbors) {
        if (this.isWallTile(n.x, n.y)) continue;
        const k = this._tileKey(n.x, n.y);
        if (visited.has(k)) continue;
        visited.add(k);
        queue.push(n);
      }
    }
    return visited;
  }

  _placeEntities(playerSpawnTile) {
    const occupied = new Set([this._tileKey(playerSpawnTile.x, playerSpawnTile.y)]);
    const reachable = this._computeReachableTiles(playerSpawnTile.x, playerSpawnTile.y);

    // The full spawn-validation contract for every collectible below:
    // walkable (it's a floor tile to begin with), reachable from the
    // player's spawn (BFS-verified, not just assumed from map design),
    // unoccupied, and never a single-tile doorway pinch point.
    const isValidSpawnTile = (t) =>
      t.room !== this.startRoomName &&
      !occupied.has(this._tileKey(t.x, t.y)) &&
      reachable.has(this._tileKey(t.x, t.y)) &&
      !this.isDoorwayTile(t.x, t.y);

    // Key/exit additionally require a *named room* tile (not a corridor)
    // for a sensible, findable placement.
    const roomCandidates = this.floorTiles.filter(t => t.room && isValidSpawnTile(t));

    const keyTile = this._pickRandom(roomCandidates);
    this.keyTile = { x: keyTile.x, y: keyTile.y };
    occupied.add(this._tileKey(keyTile.x, keyTile.y));

    let exitCandidates = roomCandidates.filter(
      t => t.room !== keyTile.room && !occupied.has(this._tileKey(t.x, t.y))
    );
    if (exitCandidates.length === 0) {
      exitCandidates = roomCandidates.filter(t => !occupied.has(this._tileKey(t.x, t.y)));
    }
    const exitTile = this._pickRandom(exitCandidates);
    this.exitTile = { x: exitTile.x, y: exitTile.y };
    occupied.add(this._tileKey(exitTile.x, exitTile.y));

    // Shared pool for the potion, enemies, and coins: any validated tile
    // outside the starting room (rooms AND open corridors, but never a
    // doorway pinch point).
    let openPool = this._shuffle(this.floorTiles.filter(isValidSpawnTile));

    const difficulty = this.cfg.getFloorDifficulty(this.floorNumber);

    // Healing potion is decided BEFORE enemies so an enemy can never claim
    // its tile.
    const potionCfg = this.cfg.POTION;
    if (openPool.length > 0 && Math.random() < potionCfg.spawnChance) {
      const t = openPool.shift();
      occupied.add(this._tileKey(t.x, t.y));
      const center = this.tileCenter(t.x, t.y);
      this.potions.push({ x: center.x, y: center.y, tx: t.x, ty: t.y, collected: false });
    }

    // Enemies: keep a buffer away from the player's spawn point so nothing
    // can ambush the player the instant a floor loads, and enforce minimum
    // spacing between spawn points so they start spread out rather than
    // clustered.
    const playerSpawnBufferTiles = 2; // Chebyshev distance
    const enemyCandidates = openPool.filter(t =>
      Math.max(Math.abs(t.x - playerSpawnTile.x), Math.abs(t.y - playerSpawnTile.y)) > playerSpawnBufferTiles
    );
    const minEnemySpacingTiles = 3;
    const enemyTiles = this._pickSpaced(
      enemyCandidates,
      Math.min(difficulty.enemyCount, enemyCandidates.length),
      minEnemySpacingTiles
    );

    enemyTiles.forEach(t => {
      occupied.add(this._tileKey(t.x, t.y));
      // Remove from the shared pool so coins never reuse an enemy's tile.
      const idx = openPool.findIndex(p => p.x === t.x && p.y === t.y);
      if (idx !== -1) openPool.splice(idx, 1);
      const center = this.tileCenter(t.x, t.y);
      this.enemySpawnPoints.push(center);
    });

    const coinTiles = openPool.splice(0, Math.min(difficulty.coinCount, openPool.length));
    coinTiles.forEach(t => {
      const center = this.tileCenter(t.x, t.y);
      this.coins.push({ x: center.x, y: center.y, tx: t.x, ty: t.y, collected: false });
    });

    this.playerSpawnPixel = this.tileCenter(playerSpawnTile.x, playerSpawnTile.y);
  }

  /**
   * Greedily selects up to `count` tiles from `pool`, preferring ones at
   * least `minDist` (Chebyshev, in tiles) from every tile already chosen.
   * Spacing relaxes by one tile at a time if it can't be satisfied, so a
   * tight dungeon never spawns fewer enemies than intended — it just
   * spaces them out as much as the room allows.
   */
  _pickSpaced(pool, count, minDist) {
    const chosen = [];
    const remaining = pool.slice();
    let currentMinDist = minDist;

    while (chosen.length < count && remaining.length > 0) {
      let pickedIndex = remaining.findIndex(c =>
        chosen.every(ch => Math.max(Math.abs(ch.x - c.x), Math.abs(ch.y - c.y)) >= currentMinDist)
      );
      if (pickedIndex === -1) {
        if (currentMinDist > 1) {
          currentMinDist -= 1;
          continue;
        }
        pickedIndex = 0; // spacing exhausted — take what's left rather than under-spawn
      }
      chosen.push(remaining[pickedIndex]);
      remaining.splice(pickedIndex, 1);
    }
    return chosen;
  }

  _pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  _shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  _tileKey(x, y) {
    return `${x},${y}`;
  }

  // ---------- Queries ----------

  tileCenter(tx, ty) {
    return {
      x: tx * this.tileSize + this.tileSize / 2,
      y: ty * this.tileSize + this.tileSize / 2,
    };
  }

  isWallTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return true;
    return this.grid[ty][tx] === 1;
  }

  isDoorwayTile(tx, ty) {
    return this.doorwayTiles.has(this._tileKey(tx, ty));
  }

  /** Axis-aligned rectangle vs. wall-tile collision test (pixel space). */
  isWallAtRect(px, py, w, h) {
    const left = Math.floor(px / this.tileSize);
    const right = Math.floor((px + w) / this.tileSize);
    const top = Math.floor(py / this.tileSize);
    const bottom = Math.floor((py + h) / this.tileSize);

    for (let ty = top; ty <= bottom; ty++) {
      for (let tx = left; tx <= right; tx++) {
        if (this.isWallTile(tx, ty)) return true;
      }
    }
    return false;
  }

  getKeyRect() {
    if (this.keyCollected || !this.keyTile) return null;
    const c = this.tileCenter(this.keyTile.x, this.keyTile.y);
    const s = this.cfg.KEY.size;
    return { x: c.x - s / 2, y: c.y - s / 2, w: s, h: s };
  }

  getExitRect() {
    const c = this.tileCenter(this.exitTile.x, this.exitTile.y);
    const s = this.cfg.EXIT.size;
    return { x: c.x - s / 2, y: c.y - s / 2, w: s, h: s };
  }

  collectKey() {
    this.keyCollected = true;
  }

  unlockExit() {
    this.exitUnlocked = true;
  }

  collectCoin(coin) {
    coin.collected = true;
  }

  collectPotion(potion) {
    potion.collected = true;
  }

  // ---------- Rendering ----------

  draw(ctx, elapsedSeconds) {
    const ts = this.tileSize;
    const colors = this.cfg.COLORS;

    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const px = x * ts;
        const py = y * ts;
        if (this.grid[y][x] === 1) {
          ctx.fillStyle = colors.wall;
          ctx.fillRect(px, py, ts, ts);
          ctx.fillStyle = colors.wallTop;
          ctx.fillRect(px, py, ts, 4);
        } else {
          ctx.fillStyle = (x + y) % 2 === 0 ? colors.floor : colors.floorAlt;
          ctx.fillRect(px, py, ts, ts);
        }
      }
    }

    this._drawKey(ctx, elapsedSeconds);
    this._drawExit(ctx, elapsedSeconds);
    this._drawCoins(ctx, elapsedSeconds);
    this._drawPotions(ctx, elapsedSeconds);
  }

  _drawKey(ctx, t) {
    if (this.keyCollected || !this.keyTile) return;
    const cfg = this.cfg.KEY;
    const c = this.tileCenter(this.keyTile.x, this.keyTile.y);
    const bob = Math.sin(t * cfg.floatSpeed) * cfg.floatAmount;
    const y = c.y + bob;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + cfg.size * 0.9, cfg.size * 0.55, cfg.size * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.cfg.COLORS.key;
    ctx.beginPath();
    ctx.arc(c.x, y - cfg.size * 0.3, cfg.size * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(c.x - cfg.size * 0.12, y - cfg.size * 0.1, cfg.size * 0.24, cfg.size * 0.7);
    ctx.fillRect(c.x - cfg.size * 0.12, y + cfg.size * 0.25, cfg.size * 0.22, cfg.size * 0.14);
    ctx.restore();
  }

  _drawExit(ctx, t) {
    const cfg = this.cfg.EXIT;
    const c = this.tileCenter(this.exitTile.x, this.exitTile.y);

    ctx.save();
    if (this.exitUnlocked) {
      const pulse = (Math.sin(t * cfg.pulseSpeed) + 1) / 2;
      ctx.strokeStyle = this.cfg.COLORS.exitUnlocked;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.35 + pulse * 0.4;
      ctx.beginPath();
      ctx.arc(c.x, c.y, cfg.size / 2 + pulse * 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = this.cfg.COLORS.exitUnlocked;
      ctx.fillRect(c.x - cfg.size / 2, c.y - cfg.size / 2, cfg.size, cfg.size);
    } else {
      ctx.fillStyle = this.cfg.COLORS.exitLocked;
      ctx.fillRect(c.x - cfg.size / 2, c.y - cfg.size / 2, cfg.size, cfg.size);
      ctx.strokeStyle = '#6B7280';
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x - cfg.size / 2 + 5, c.y - cfg.size / 2 + 5, cfg.size - 10, cfg.size - 10);
    }
    ctx.restore();
  }

  _drawCoins(ctx, t) {
    const cfg = this.cfg.COIN;
    ctx.save();
    for (const coin of this.coins) {
      if (coin.collected) continue;
      const bob = Math.sin(t * cfg.floatSpeed + coin.x) * cfg.floatAmount;
      ctx.fillStyle = this.cfg.COLORS.coin;
      ctx.beginPath();
      ctx.arc(coin.x, coin.y + bob, cfg.size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.cfg.COLORS.coinDark;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPotions(ctx, t) {
    const cfg = this.cfg.POTION;
    ctx.save();
    for (const potion of this.potions) {
      if (potion.collected) continue;
      const bob = Math.sin(t * cfg.floatSpeed + potion.x) * cfg.floatAmount;
      const y = potion.y + bob;
      const pulse = (Math.sin(t * 3 + potion.x) + 1) / 2;

      // Soft glow ring so it reads distinctly from a coin at a glance.
      ctx.fillStyle = `rgba(244, 63, 94, ${0.12 + pulse * 0.08})`;
      ctx.beginPath();
      ctx.arc(potion.x, y, cfg.size * 0.95, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.beginPath();
      ctx.ellipse(potion.x, potion.y + cfg.size * 0.85, cfg.size * 0.5, cfg.size * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = this.cfg.COLORS.potion;
      ctx.beginPath();
      ctx.arc(potion.x, y, cfg.size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.cfg.COLORS.potionDark;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(potion.x - cfg.size * 0.22, y);
      ctx.lineTo(potion.x + cfg.size * 0.22, y);
      ctx.moveTo(potion.x, y - cfg.size * 0.22);
      ctx.lineTo(potion.x, y + cfg.size * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }
};

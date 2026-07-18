/**
 * enemy.js
 * Slime enemy: wanders near its spawn point, switches to chasing the
 * player once within detection range, and deals contact damage on a
 * cooldown. Movement uses the same axis-separated wall collision as the
 * player so it never clips through walls while chasing.
 *
 * AI additions:
 *  - Separation: enemies gently push apart from one another so they
 *    don't stack on the same tile or cluster into a single clump.
 *  - Doorway protection: an enemy may pass through a doorway tile, but
 *    if it lingers there too long (patrol indecision, chase pathing,
 *    whatever the cause) it's forced to relocate off the doorway and
 *    resume normal behavior — a doorway can never be permanently blocked.
 *  - Patrol avoids deliberately camping the key, the exit, or a healing
 *    potion; chasing the player is unaffected, so pursuit near those
 *    spots is still fair difficulty, not camping.
 */

DE.Enemy = class Enemy {
  constructor(x, y, speed, detectRadius, map) {
    this.cfg = DE.CONFIG.ENEMY;
    this.size = this.cfg.size;
    this.speed = speed;
    this.detectRadius = detectRadius;
    this.map = map;

    this.homeX = x;
    this.homeY = y;
    this.x = x - this.size / 2;
    this.y = y - this.size / 2;

    this.state = 'patrol';
    this.patrolTarget = null;
    this.patrolWaitMs = 0;
    this.hitCooldownMs = 0;
    this.animPhase = Math.random() * Math.PI * 2;

    // Slight per-enemy variety so a group doesn't move in lockstep.
    this.patrolRadius = this.cfg.patrolRadius + (Math.random() * 1.4 - 0.7);
    this.wanderSpeedFactor = 0.5 + Math.random() * 0.14;

    // Doorway protection state.
    this.doorwayLingerMs = 0;
    this.relocateMs = 0;
    this.relocateTarget = null;
  }

  update(dtMs, player, map, allEnemies) {
    const dt = dtMs / 1000;
    const myCenter = this.getCenter();
    const myTileX = Math.floor(myCenter.x / map.tileSize);
    const myTileY = Math.floor(myCenter.y / map.tileSize);

    this._updateDoorwayProtection(dtMs, map, myTileX, myTileY);

    const playerCenter = player.getCenter();
    const dx = playerCenter.x - myCenter.x;
    const dy = playerCenter.y - myCenter.y;
    const distToPlayer = Math.hypot(dx, dy);

    this.state = distToPlayer <= this.detectRadius ? 'chase' : 'patrol';

    let targetX, targetY;
    if (this.relocateMs > 0) {
      // Forced relocation overrides normal AI until the doorway is clear.
      targetX = this.relocateTarget.x;
      targetY = this.relocateTarget.y;
    } else if (this.state === 'chase') {
      targetX = playerCenter.x;
      targetY = playerCenter.y;
    } else {
      if (this.patrolWaitMs > 0) {
        this.patrolWaitMs -= dtMs;
        targetX = myCenter.x;
        targetY = myCenter.y;
      } else {
        if (!this.patrolTarget || this._reachedTarget(myCenter, this.patrolTarget)) {
          this.patrolTarget = this._pickPatrolTarget(map);
          this.patrolWaitMs = 400 + Math.random() * 800;
        }
        targetX = this.patrolTarget.x;
        targetY = this.patrolTarget.y;
      }
    }

    const moveDx = targetX - myCenter.x;
    const moveDy = targetY - myCenter.y;
    const dist = Math.hypot(moveDx, moveDy);

    if (dist > 2) {
      let dirX = moveDx / dist;
      let dirY = moveDy / dist;

      // Blend in separation from nearby enemies so they spread out
      // instead of stacking or clumping together.
      const separation = this._computeSeparation(allEnemies);
      if (separation.x !== 0 || separation.y !== 0) {
        const sepWeight = 0.55;
        dirX += separation.x * sepWeight;
        dirY += separation.y * sepWeight;
        const blendedLen = Math.hypot(dirX, dirY) || 1;
        dirX /= blendedLen;
        dirY /= blendedLen;
      }

      const currentSpeed = this.relocateMs > 0
        ? this.speed * 1.15 // clear the doorway briskly
        : (this.state === 'chase' ? this.speed : this.speed * this.wanderSpeedFactor);

      const nextX = this.x + dirX * currentSpeed * dt;
      if (!map.isWallAtRect(nextX, this.y, this.size, this.size)) {
        this.x = nextX;
      }
      const nextY = this.y + dirY * currentSpeed * dt;
      if (!map.isWallAtRect(this.x, nextY, this.size, this.size)) {
        this.y = nextY;
      }
    }

    if (this.hitCooldownMs > 0) {
      this.hitCooldownMs = Math.max(0, this.hitCooldownMs - dtMs);
    }
  }

  /** Tracks time spent on a doorway tile and forces a relocation if it's too long. */
  _updateDoorwayProtection(dtMs, map, tileX, tileY) {
    const onDoorway = map.isDoorwayTile(tileX, tileY);

    if (this.relocateMs > 0) {
      this.relocateMs = Math.max(0, this.relocateMs - dtMs);
      if (!onDoorway) {
        this.relocateMs = 0; // cleared the doorway — resume normal behavior now
        this.doorwayLingerMs = 0;
      }
      return;
    }

    if (onDoorway) {
      this.doorwayLingerMs += dtMs;
    } else {
      this.doorwayLingerMs = 0;
      return;
    }

    const DOORWAY_LINGER_LIMIT_MS = 550;
    if (this.doorwayLingerMs > DOORWAY_LINGER_LIMIT_MS) {
      this.relocateTarget = this._pickReliefTarget(map, tileX, tileY);
      this.relocateMs = 450;
      this.doorwayLingerMs = 0;
    }
  }

  /** Finds the nearest open, non-doorway tile to step onto and clear the passage. */
  _pickReliefTarget(map, tileX, tileY) {
    for (let radius = 1; radius <= 3; radius++) {
      const candidates = [];
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          const tx = tileX + dx;
          const ty = tileY + dy;
          if (!map.isWallTile(tx, ty) && !map.isDoorwayTile(tx, ty)) {
            candidates.push(map.tileCenter(tx, ty));
          }
        }
      }
      if (candidates.length > 0) {
        return candidates[Math.floor(Math.random() * candidates.length)];
      }
    }
    return { x: this.homeX, y: this.homeY };
  }

  /** Soft repulsion away from nearby enemies to discourage stacking/clustering. */
  _computeSeparation(allEnemies) {
    if (!allEnemies || allEnemies.length < 2) return { x: 0, y: 0 };
    const myCenter = this.getCenter();
    const desiredSeparation = this.size * 1.7;
    let sepX = 0;
    let sepY = 0;

    for (const other of allEnemies) {
      if (other === this) continue;
      const otherCenter = other.getCenter();
      const dx = myCenter.x - otherCenter.x;
      const dy = myCenter.y - otherCenter.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < desiredSeparation) {
        const push = (desiredSeparation - dist) / desiredSeparation;
        sepX += (dx / dist) * push;
        sepY += (dy / dist) * push;
      }
    }
    return { x: sepX, y: sepY };
  }

  _reachedTarget(pos, target) {
    return Math.hypot(target.x - pos.x, target.y - pos.y) < 4;
  }

  _pickPatrolTarget(map) {
    const homeTileX = Math.floor(this.homeX / map.tileSize);
    const homeTileY = Math.floor(this.homeY / map.tileSize);
    const range = this.patrolRadius;

    for (let attempt = 0; attempt < 8; attempt++) {
      const tx = homeTileX + Math.floor((Math.random() * 2 - 1) * range);
      const ty = homeTileY + Math.floor((Math.random() * 2 - 1) * range);
      if (!map.isWallTile(tx, ty) && !this._isProtectedTile(map, tx, ty)) {
        return map.tileCenter(tx, ty);
      }
    }
    // Fall back to just avoiding walls if nothing unprotected was found
    // nearby, so patrol never gets stuck without a valid destination.
    for (let attempt = 0; attempt < 6; attempt++) {
      const tx = homeTileX + Math.floor((Math.random() * 2 - 1) * range);
      const ty = homeTileY + Math.floor((Math.random() * 2 - 1) * range);
      if (!map.isWallTile(tx, ty)) {
        return map.tileCenter(tx, ty);
      }
    }
    return { x: this.homeX, y: this.homeY };
  }

  /** Patrol shouldn't deliberately settle on a doorway or a key/exit/potion tile. */
  _isProtectedTile(map, tx, ty) {
    if (map.isDoorwayTile(tx, ty)) return true;
    if (!map.keyCollected && map.keyTile && map.keyTile.x === tx && map.keyTile.y === ty) return true;
    if (map.exitTile && map.exitTile.x === tx && map.exitTile.y === ty) return true;
    for (const potion of map.potions) {
      if (!potion.collected && potion.tx === tx && potion.ty === ty) return true;
    }
    return false;
  }

  canDamage() {
    return this.hitCooldownMs <= 0;
  }

  triggerHitCooldown() {
    this.hitCooldownMs = this.cfg.damageCooldownMs;
  }

  getRect() {
    return { x: this.x, y: this.y, w: this.size, h: this.size };
  }

  getCenter() {
    return { x: this.x + this.size / 2, y: this.y + this.size / 2 };
  }

  draw(ctx, elapsedSeconds) {
    const colors = DE.CONFIG.COLORS;
    const c = this.getCenter();
    const idleAnimEnabled = !(window.DE && DE.Settings) || DE.Settings.get('enemyIdleAnimation') !== false;
    const bob = idleAnimEnabled
      ? Math.sin(elapsedSeconds * this.cfg.idleBobSpeed + this.animPhase) * this.cfg.idleBobAmount
      : 0;
    const squish = idleAnimEnabled
      ? 1 + Math.sin(elapsedSeconds * this.cfg.idleBobSpeed + this.animPhase) * 0.06
      : 1;

    ctx.save();

    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + this.size * 0.42, this.size * 0.42, this.size * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();

    const rx = (this.size / 2) * squish;
    const ry = (this.size / 2) / squish;

    ctx.fillStyle = this.state === 'chase' ? colors.enemyDark : colors.enemy;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + bob * 0.2, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(c.x - 5, c.y - 2 + bob * 0.2, 2.6, 0, Math.PI * 2);
    ctx.arc(c.x + 5, c.y - 2 + bob * 0.2, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1F1F1F';
    ctx.beginPath();
    ctx.arc(c.x - 5, c.y - 2 + bob * 0.2, 1.2, 0, Math.PI * 2);
    ctx.arc(c.x + 5, c.y - 2 + bob * 0.2, 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
};

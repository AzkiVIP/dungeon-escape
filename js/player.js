/**
 * player.js
 * Player entity: position, health, coins, movement with wall collision,
 * and rendering. Health and coins persist across floors within a run;
 * only position is reset when advancing to a new floor.
 */

DE.Player = class Player {
  constructor(name, x, y) {
    this.name = name;
    this.cfg = DE.CONFIG.PLAYER;
    this.size = this.cfg.size;

    this.x = x - this.size / 2; // stored as top-left for AABB collision
    this.y = y - this.size / 2;

    this.health = this.cfg.maxHealth;
    this.maxHealth = this.cfg.maxHealth;
    this.coins = 0;

    this.invulnerableMs = 0;
    this.facing = { x: 0, y: 1 };
  }

  resetPosition(x, y) {
    this.x = x - this.size / 2;
    this.y = y - this.size / 2;
  }

  resetForNewRun(x, y) {
    this.health = this.maxHealth;
    this.coins = 0;
    this.invulnerableMs = 0;
    this.resetPosition(x, y);
  }

  update(dtMs, direction, map) {
    const dt = dtMs / 1000;
    const speed = this.cfg.speed;

    if (direction.x !== 0 || direction.y !== 0) {
      this.facing = direction;
    }

    if (direction.x !== 0) {
      const nextX = this.x + direction.x * speed * dt;
      if (!map.isWallAtRect(nextX, this.y, this.size, this.size)) {
        this.x = nextX;
      }
    }
    if (direction.y !== 0) {
      const nextY = this.y + direction.y * speed * dt;
      if (!map.isWallAtRect(this.x, nextY, this.size, this.size)) {
        this.y = nextY;
      }
    }

    if (this.invulnerableMs > 0) {
      this.invulnerableMs = Math.max(0, this.invulnerableMs - dtMs);
    }
  }

  takeDamage(amount) {
    if (this.invulnerableMs > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnerableMs = this.cfg.invulnerabilityMs;
    return true;
  }

  addCoins(amount) {
    this.coins += amount;
  }

  /** Restores health up to maxHealth. Returns the amount actually healed. */
  heal(amount) {
    const before = this.health;
    this.health = Math.min(this.maxHealth, this.health + amount);
    return Math.round(this.health - before);
  }

  isDead() {
    return this.health <= 0;
  }

  getRect() {
    return { x: this.x, y: this.y, w: this.size, h: this.size };
  }

  getCenter() {
    return { x: this.x + this.size / 2, y: this.y + this.size / 2 };
  }

  draw(ctx) {
    const colors = DE.CONFIG.COLORS;
    const isFlickering = this.invulnerableMs > 0 && Math.floor(this.invulnerableMs / 100) % 2 === 0;
    const c = this.getCenter();
    const r = this.size / 2;

    ctx.save();
    ctx.globalAlpha = isFlickering ? 0.4 : 1;

    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + r * 0.85, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    const radius = 6;
    ctx.fillStyle = colors.player;
    this._roundRect(ctx, this.x, this.y, this.size, this.size, radius);
    ctx.fill();

    ctx.fillStyle = colors.playerDark;
    this._roundRect(ctx, this.x, this.y + this.size - 6, this.size, 6, radius);
    ctx.fill();

    // Simple directional eyes so the player reads a facing direction.
    const eyeOffsetX = this.facing.x * 3;
    const eyeOffsetY = this.facing.y * 3;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(c.x - 4 + eyeOffsetX, c.y - 2 + eyeOffsetY, 3, 0, Math.PI * 2);
    ctx.arc(c.x + 4 + eyeOffsetX, c.y - 2 + eyeOffsetY, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
};

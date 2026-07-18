/**
 * game.js
 * Top-level controller. Owns the canvas, the game loop, and the state
 * machine (start -> playing -> paused/gameover). Wires together Map,
 * Player, Enemy, Controls, UI, Settings, and Audio, and resolves all
 * gameplay collisions.
 */

DE.Game = class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');

    DE.Settings.load();
    DE.Settings.applyTheme();

    this.audio = new DE.Audio();
    this.audio.setEnabled(DE.Settings.get('sfxEnabled'));
    this.audio.setMasterVolume(DE.Settings.get('masterVolume'));

    this.ui = new DE.UI();
    this.controls = new DE.Controls(this.ui.joystickBase, this.ui.joystickKnob);
    this.controls.onPauseToggle = () => this.togglePause();
    this.controls.setSensitivity(DE.Settings.get('joystickSensitivity'));

    this.state = 'start'; // 'start' | 'playing' | 'paused' | 'gameover'
    this.floorNumber = 1;
    this.map = null;
    this.player = null;
    this.enemies = [];

    this.elapsedSeconds = 0;
    this.lastTimestamp = null;

    // Screen shake (toggle-able in Settings > Gameplay).
    this.shakeTimeMs = 0;
    this.shakeDurationMs = 0;
    this.shakeMagnitude = 0;

    // Tracks whether Settings was opened from the start screen or the
    // pause screen, so "Done" returns to the right place.
    this._settingsOrigin = 'start';

    this._bindUiEvents();
    this._bindSettingsEvents();
    this._bindAutoPause();
    this._applyJoystickVisibility();
    this._applyAllSettingsVisuals();

    this.resizeCanvas();
    this._bindResizeHandlers();

    this.ui.showStartScreen();
    requestAnimationFrame((t) => this._loop(t));
  }

  _bindUiEvents() {
    this.ui.startButton.addEventListener('click', () => this._handleStart());
    this.ui.nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._handleStart();
    });

    this.ui.pauseButton.addEventListener('click', () => this.togglePause());
    this.ui.resumeButton.addEventListener('click', () => this.togglePause());
    this.ui.restartButtonPause.addEventListener('click', () => this._handleStart(true));
    this.ui.menuButtonPause.addEventListener('click', () => this._returnToMenu());

    this.ui.restartButtonGameOver.addEventListener('click', () => this._handleStart(true));
    this.ui.menuButtonGameOver.addEventListener('click', () => this._returnToMenu());

    this.ui.settingsButtonStart.addEventListener('click', () => this._openSettings('start'));
    this.ui.settingsButtonPause.addEventListener('click', () => this._openSettings('pause'));
  }

  _applyJoystickVisibility() {
    if (this.ui.isTouchDevice()) {
      document.body.classList.add('touch-device');
    }
  }

  // ---------- Settings menu ----------

  _openSettings(origin) {
    this._settingsOrigin = origin;
    this.ui.syncSettingsControls(DE.Settings.getAll());
    if (origin === 'start') {
      this.ui.startScreen.classList.add('hidden');
    } else {
      this.ui.pauseScreen.classList.add('hidden');
    }
    this.ui.showSettings();
  }

  _closeSettings() {
    this.ui.hideSettings();
    if (this._settingsOrigin === 'start') {
      this.ui.startScreen.classList.remove('hidden');
    } else {
      this.ui.pauseScreen.classList.remove('hidden');
    }
    // Larger UI / theme changes can alter HUD height, which changes the
    // space available to the canvas — always resync after closing.
    this._scheduleResize();
  }

  _bindSettingsEvents() {
    const ui = this.ui;

    ui.settingsCloseButton.addEventListener('click', () => this._closeSettings());

    ui.settingThemeSelect.addEventListener('change', (e) => {
      DE.Settings.set('theme', e.target.value);
      DE.Settings.applyTheme();
    });

    ui.settingCanvasQualitySelect.addEventListener('change', (e) => {
      DE.Settings.set('canvasQuality', e.target.value);
      this._scheduleResize();
    });

    ui.settingJoystickSensitivity.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      DE.Settings.set('joystickSensitivity', value);
      this.controls.setSensitivity(value);
      ui.settingJoystickSensitivityValue.textContent = `${value.toFixed(2)}x`;
    });

    ui.settingJoystickOpacity.addEventListener('input', (e) => {
      const value = parseInt(e.target.value, 10);
      DE.Settings.set('joystickOpacity', value);
      this._applyJoystickOpacity(value);
      ui.settingJoystickOpacityValue.textContent = `${value}%`;
    });

    ui.settingMasterVolume.addEventListener('input', (e) => {
      const value = parseInt(e.target.value, 10);
      DE.Settings.set('masterVolume', value);
      this.audio.setMasterVolume(value);
      ui.settingMasterVolumeValue.textContent = `${value}%`;
    });

    ui.settingSfxEnabled.addEventListener('change', (e) => {
      DE.Settings.set('sfxEnabled', e.target.checked);
      this.audio.setEnabled(e.target.checked);
    });

    ui.settingScreenShake.addEventListener('change', (e) => {
      DE.Settings.set('screenShake', e.target.checked);
    });

    ui.settingEnemyIdle.addEventListener('change', (e) => {
      DE.Settings.set('enemyIdleAnimation', e.target.checked);
    });

    ui.settingLargerUI.addEventListener('change', (e) => {
      DE.Settings.set('largerUI', e.target.checked);
      this._applyLargerUI(e.target.checked);
      this._scheduleResize();
    });

    ui.settingsResetButton.addEventListener('click', () => {
      const defaults = DE.Settings.reset();
      this.ui.syncSettingsControls(defaults);
      this._applyAllSettingsVisuals();
      this._scheduleResize();
    });
  }

  /** Re-applies every visual/audio setting — used on load and after Reset. */
  _applyAllSettingsVisuals() {
    DE.Settings.applyTheme();
    this._applyJoystickOpacity(DE.Settings.get('joystickOpacity'));
    this._applyLargerUI(DE.Settings.get('largerUI'));
    this.audio.setEnabled(DE.Settings.get('sfxEnabled'));
    this.audio.setMasterVolume(DE.Settings.get('masterVolume'));
    this.controls.setSensitivity(DE.Settings.get('joystickSensitivity'));
  }

  _applyJoystickOpacity(percent0to100) {
    document.documentElement.style.setProperty('--joystick-opacity', percent0to100 / 100);
  }

  _applyLargerUI(enabled) {
    document.body.classList.toggle('large-ui', !!enabled);
  }

  // ---------- Auto-pause (Page Visibility API) ----------

  _bindAutoPause() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') {
        this.state = 'paused';
        this.ui.showPause();
      }
      // Intentionally does NOT auto-resume on return — the player must
      // press Resume, which prevents unfair deaths from being away.
    });
  }

  // ---------- Run lifecycle ----------

  _handleStart(keepName) {
    this.audio.unlock(); // must run inside this click handler (user gesture)

    const name = keepName && this.player ? this.player.name : this.ui.getPlayerName();
    this.floorNumber = 1;
    this._generateFloor(this.floorNumber);
    this.player = new DE.Player(name, this.map.playerSpawnPixel.x, this.map.playerSpawnPixel.y);
    this._spawnEnemiesForCurrentMap();

    this.controls.reset();
    this.state = 'playing';
    this.ui.showHud();
    this.ui.updateHud(this.player, this.floorNumber);
    this.ui.showFloorBanner(this.floorNumber);

    // Showing/hiding the HUD changes the vertical space available to
    // #game-container, so the canvas must be re-measured every time.
    this._scheduleResize();
  }

  _returnToMenu() {
    this.state = 'start';
    this.ui.showStartScreen();
    this._scheduleResize();
  }

  _generateFloor(floorNumber) {
    this.map = new DE.GameMap(floorNumber);
  }

  _spawnEnemiesForCurrentMap() {
    const difficulty = DE.CONFIG.getFloorDifficulty(this.floorNumber);
    this.enemies = this.map.enemySpawnPoints.map(
      (p) => new DE.Enemy(p.x, p.y, difficulty.enemySpeed, difficulty.detectRadius, this.map)
    );
  }

  _advanceFloor() {
    this.floorNumber += 1;
    this._generateFloor(this.floorNumber);
    this.player.resetPosition(this.map.playerSpawnPixel.x, this.map.playerSpawnPixel.y);
    this._spawnEnemiesForCurrentMap();
    this.ui.showFloorBanner(this.floorNumber);
    this.audio.play('floor');
    this._scheduleResize();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.ui.showPause();
    } else if (this.state === 'paused') {
      this.audio.unlock();
      this.state = 'playing';
      this.ui.hidePause();
    }
  }

  _gameOver() {
    this.state = 'gameover';
    this.audio.play('gameover');
    this.ui.showGameOver({
      name: this.player.name,
      floor: this.floorNumber,
      coins: this.player.coins,
    });
  }

  // ---------- Loop ----------

  _loop(timestamp) {
    if (this.lastTimestamp === null) this.lastTimestamp = timestamp;
    const dtMs = Math.min(timestamp - this.lastTimestamp, 50); // clamp to avoid huge jumps on tab-switch
    this.lastTimestamp = timestamp;

    if (this.state === 'playing') {
      this.elapsedSeconds += dtMs / 1000;
      this._update(dtMs);
    }

    this._draw();
    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dtMs) {
    const direction = this.controls.getDirection();
    this.player.update(dtMs, direction, this.map);

    for (const enemy of this.enemies) {
      enemy.update(dtMs, this.player, this.map, this.enemies);
    }

    this._resolveCollisions();
    this.ui.updateHud(this.player, this.floorNumber);

    if (this.shakeTimeMs > 0) {
      this.shakeTimeMs = Math.max(0, this.shakeTimeMs - dtMs);
    }

    if (this.player.isDead()) {
      this._gameOver();
    }
  }

  _resolveCollisions() {
    const playerRect = this.player.getRect();

    const keyRect = this.map.getKeyRect();
    if (keyRect && this._rectsOverlap(playerRect, keyRect)) {
      this.map.collectKey();
      this.map.unlockExit();
      this.audio.play('key');
      setTimeout(() => this.audio.play('unlock'), 140);
    }

    for (const coin of this.map.coins) {
      if (coin.collected) continue;
      const s = DE.CONFIG.COIN.size;
      const coinRect = { x: coin.x - s / 2, y: coin.y - s / 2, w: s, h: s };
      if (this._rectsOverlap(playerRect, coinRect)) {
        this.map.collectCoin(coin);
        this.player.addCoins(1);
        this.audio.play('coin');
      }
    }

    for (const potion of this.map.potions) {
      if (potion.collected) continue;
      const s = DE.CONFIG.POTION.size;
      const potionRect = { x: potion.x - s / 2, y: potion.y - s / 2, w: s, h: s };
      if (this._rectsOverlap(playerRect, potionRect)) {
        this.map.collectPotion(potion);
        const healed = this.player.heal(DE.CONFIG.POTION.healAmount);
        this.audio.play('heal');
        this.ui.showToast(healed > 0 ? `+${healed} HP` : 'Health Full');
      }
    }

    if (this.map.exitUnlocked) {
      const exitRect = this.map.getExitRect();
      if (this._rectsOverlap(playerRect, exitRect)) {
        this._advanceFloor();
        return;
      }
    }

    for (const enemy of this.enemies) {
      if (!enemy.canDamage()) continue;
      if (this._rectsOverlap(playerRect, enemy.getRect())) {
        const damaged = this.player.takeDamage(DE.CONFIG.PLAYER.damagePerHit);
        if (damaged) {
          enemy.triggerHitCooldown();
          this.audio.play('damage');
          this._triggerScreenShake(5, 220);
        }
      }
    }
  }

  _rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  _triggerScreenShake(magnitude, durationMs) {
    if (!DE.Settings.get('screenShake')) return;
    this.shakeMagnitude = magnitude;
    this.shakeDurationMs = durationMs;
    this.shakeTimeMs = durationMs;
  }

  // ---------- Rendering ----------

  _draw() {
    const ctx = this.ctx;
    const cfg = DE.CONFIG;
    const margin = 14; // extra clear margin so shake never leaves ghosting at the edges
    ctx.clearRect(-margin, -margin, cfg.CANVAS_WIDTH + margin * 2, cfg.CANVAS_HEIGHT + margin * 2);

    if (!this.map || !this.player) return;

    ctx.save();
    if (this.shakeTimeMs > 0 && this.shakeDurationMs > 0) {
      const progress = this.shakeTimeMs / this.shakeDurationMs;
      const mag = this.shakeMagnitude * progress;
      ctx.translate((Math.random() * 2 - 1) * mag, (Math.random() * 2 - 1) * mag);
    }

    this.map.draw(ctx, this.elapsedSeconds);
    for (const enemy of this.enemies) {
      enemy.draw(ctx, this.elapsedSeconds);
    }
    this.player.draw(ctx);

    ctx.restore();
  }

  // ---------- Canvas sizing (see high-priority bug fix) ----------
  //
  // Root cause of the "shrinking map" bug: resizeCanvas() measures
  // #game-container's clientWidth/clientHeight, but that size changes
  // whenever the HUD is shown/hidden (the HUD takes up flex space only
  // while visible). The old code only ever called resizeCanvas() once,
  // at construction time — before the HUD was ever shown — and again on
  // window 'resize'. So the very first canvas layout was computed for
  // the *no-HUD* (taller) container, and once gameplay started and the
  // HUD appeared, the container shrank but the canvas's CSS size never
  // got recalculated, causing it to overflow its shrunken container and
  // get clipped by `overflow: hidden` on <body> — reading as "the map
  // got smaller". The fix is to re-measure and resize on every
  // screen/state transition that can change the HUD's visibility or the
  // page's layout (new game, restart, menu, floor change, settings
  // close, orientation change, and viewport resize), not just once.

  _bindResizeHandlers() {
    window.addEventListener('resize', () => this._scheduleResize());
    window.addEventListener('orientationchange', () => this._scheduleResize());
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this._scheduleResize());
    }
  }

  /** Debounces resize requests to the next animation frame(s) so layout has settled. */
  _scheduleResize() {
    if (this._resizeScheduled) return;
    this._resizeScheduled = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this._resizeScheduled = false;
        this.resizeCanvas();
      });
    });
  }

  resizeCanvas() {
    const cfg = DE.CONFIG;
    const dprCap = DE.Settings.getDprCap();
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const container = document.getElementById('game-container');
    const availableWidth = container.clientWidth;
    const availableHeight = container.clientHeight;

    const aspect = cfg.CANVAS_WIDTH / cfg.CANVAS_HEIGHT;
    let displayWidth = availableWidth;
    let displayHeight = displayWidth / aspect;

    if (displayHeight > availableHeight) {
      displayHeight = availableHeight;
      displayWidth = displayHeight * aspect;
    }

    this.canvas.style.width = `${displayWidth}px`;
    this.canvas.style.height = `${displayHeight}px`;
    this.canvas.width = cfg.CANVAS_WIDTH * dpr;
    this.canvas.height = cfg.CANVAS_HEIGHT * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  new DE.Game();
});

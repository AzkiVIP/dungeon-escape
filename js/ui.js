/**
 * ui.js
 * Thin wrapper around DOM elements for the start screen, HUD, pause
 * overlay, settings menu, floor banner, pickup toast, and game-over
 * screen. Contains no game logic; game.js decides when to call these
 * methods.
 */

DE.UI = class UI {
  constructor() {
    this.startScreen = document.getElementById('start-screen');
    this.nameInput = document.getElementById('player-name-input');
    this.startButton = document.getElementById('start-button');
    this.settingsButtonStart = document.getElementById('settings-button-start');

    this.hud = document.getElementById('hud');
    this.hudName = document.getElementById('hud-player-name');
    this.hudFloor = document.getElementById('hud-floor');
    this.hudHealthFill = document.getElementById('hud-health-fill');
    this.hudHealthText = document.getElementById('hud-health-text');
    this.hudCoins = document.getElementById('hud-coins');
    this.pauseButton = document.getElementById('pause-button');

    this.pauseScreen = document.getElementById('pause-screen');
    this.resumeButton = document.getElementById('resume-button');
    this.restartButtonPause = document.getElementById('restart-button-pause');
    this.menuButtonPause = document.getElementById('menu-button-pause');
    this.settingsButtonPause = document.getElementById('settings-button-pause');

    this.floorBanner = document.getElementById('floor-banner');
    this.floorBannerText = document.getElementById('floor-banner-text');

    this.pickupToast = document.getElementById('pickup-toast');

    this.gameOverScreen = document.getElementById('gameover-screen');
    this.gameOverName = document.getElementById('gameover-name');
    this.gameOverFloor = document.getElementById('gameover-floor');
    this.gameOverCoins = document.getElementById('gameover-coins');
    this.restartButtonGameOver = document.getElementById('restart-button-gameover');
    this.menuButtonGameOver = document.getElementById('menu-button-gameover');

    this.joystickBase = document.getElementById('joystick-base');
    this.joystickKnob = document.getElementById('joystick-knob');

    // ---------- Settings screen ----------
    this.settingsScreen = document.getElementById('settings-screen');
    this.settingsCloseButton = document.getElementById('settings-close-button');
    this.settingsResetButton = document.getElementById('settings-reset-button');

    this.settingThemeSelect = document.getElementById('setting-theme');
    this.settingCanvasQualitySelect = document.getElementById('setting-canvas-quality');

    this.settingJoystickSensitivity = document.getElementById('setting-joystick-sensitivity');
    this.settingJoystickSensitivityValue = document.getElementById('setting-joystick-sensitivity-value');
    this.settingJoystickOpacity = document.getElementById('setting-joystick-opacity');
    this.settingJoystickOpacityValue = document.getElementById('setting-joystick-opacity-value');

    this.settingMasterVolume = document.getElementById('setting-master-volume');
    this.settingMasterVolumeValue = document.getElementById('setting-master-volume-value');
    this.settingSfxEnabled = document.getElementById('setting-sfx-enabled');

    this.settingScreenShake = document.getElementById('setting-screen-shake');
    this.settingEnemyIdle = document.getElementById('setting-enemy-idle');
    this.settingLargerUI = document.getElementById('setting-larger-ui');

    this._bannerTimeout = null;
    this._toastTimeout = null;
  }

  getPlayerName() {
    const raw = this.nameInput.value.trim();
    return raw.length > 0 ? raw.slice(0, 18) : 'Explorer';
  }

  showStartScreen() {
    this.startScreen.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.gameOverScreen.classList.add('hidden');
    this.settingsScreen.classList.add('hidden');
    this.floorBanner.classList.add('hidden');
  }

  showHud() {
    this.startScreen.classList.add('hidden');
    this.gameOverScreen.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.settingsScreen.classList.add('hidden');
    this.hud.classList.remove('hidden');
  }

  updateHud(player, floorNumber) {
    this.hudName.textContent = player.name;
    this.hudFloor.textContent = `Floor ${floorNumber}`;
    const pct = Math.max(0, Math.min(100, (player.health / player.maxHealth) * 100));
    this.hudHealthFill.style.width = `${pct}%`;
    this.hudHealthText.textContent = `${Math.ceil(player.health)}/${player.maxHealth}`;
    this.hudCoins.textContent = player.coins;
  }

  showPause() {
    this.pauseScreen.classList.remove('hidden');
  }

  hidePause() {
    this.pauseScreen.classList.add('hidden');
  }

  showFloorBanner(floorNumber) {
    this.floorBannerText.textContent = `Floor ${floorNumber}`;
    this.floorBanner.classList.remove('hidden');
    this.floorBanner.classList.remove('fade-out');

    if (this._bannerTimeout) clearTimeout(this._bannerTimeout);
    this._bannerTimeout = setTimeout(() => {
      this.floorBanner.classList.add('fade-out');
      setTimeout(() => this.floorBanner.classList.add('hidden'), 400);
    }, 1100);
  }

  /** Brief floating feedback (e.g. "+35 HP") shown over the play area. */
  showToast(text) {
    if (!this.pickupToast) return;
    this.pickupToast.textContent = text;
    this.pickupToast.classList.remove('hidden');
    this.pickupToast.classList.remove('fade-out');
    // Force reflow so the pop-in animation restarts on rapid repeats.
    void this.pickupToast.offsetWidth;
    this.pickupToast.classList.add('pop');

    if (this._toastTimeout) clearTimeout(this._toastTimeout);
    this._toastTimeout = setTimeout(() => {
      this.pickupToast.classList.add('fade-out');
      setTimeout(() => {
        this.pickupToast.classList.add('hidden');
        this.pickupToast.classList.remove('pop');
      }, 300);
    }, 900);
  }

  showGameOver(stats) {
    this.hud.classList.add('hidden');
    this.gameOverName.textContent = stats.name;
    this.gameOverFloor.textContent = stats.floor;
    this.gameOverCoins.textContent = stats.coins;
    this.gameOverScreen.classList.remove('hidden');
  }

  // ---------- Settings screen ----------

  showSettings() {
    this.settingsScreen.classList.remove('hidden');
  }

  hideSettings() {
    this.settingsScreen.classList.add('hidden');
  }

  /** Pushes the current settings values into every control's displayed state. */
  syncSettingsControls(settings) {
    this.settingThemeSelect.value = settings.theme;
    this.settingCanvasQualitySelect.value = settings.canvasQuality;

    this.settingJoystickSensitivity.value = settings.joystickSensitivity;
    this.settingJoystickSensitivityValue.textContent = `${settings.joystickSensitivity.toFixed(2)}x`;

    this.settingJoystickOpacity.value = settings.joystickOpacity;
    this.settingJoystickOpacityValue.textContent = `${settings.joystickOpacity}%`;

    this.settingMasterVolume.value = settings.masterVolume;
    this.settingMasterVolumeValue.textContent = `${settings.masterVolume}%`;
    this.settingSfxEnabled.checked = settings.sfxEnabled;

    this.settingScreenShake.checked = settings.screenShake;
    this.settingEnemyIdle.checked = settings.enemyIdleAnimation;
    this.settingLargerUI.checked = settings.largerUI;
  }

  isTouchDevice() {
    return window.matchMedia('(pointer: coarse)').matches;
  }
};

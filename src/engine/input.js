/**
 * NG2 Rebuilt - Unified Input Manager
 * Supports Keyboard+Mouse (with optional Pointer Lock) AND Xbox/PlayStation Gamepads.
 * Includes 60Hz Input Buffering, X+A / Y+B Chord Detection, 360-Degree Spin Detector,
 * and Live Input History for the NG2 Combat HUD.
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});

  const ACTIONS = [
    'light',     // X / LMB / J
    'heavy',     // Y / RMB / K
    'jump',      // A / Space
    'shuriken',  // B / E / U
    'guard',     // LT / Shift
    'windRun',   // LB / F / (X+A chord)
    'ninpo',     // Q / (Y+B chord)
    'spin360',   // V / (360° stick + Y)
    'camReset',  // RT / RB / R / MMB
  ];

  const BUFFER_FRAMES = 10;

  class InputManager {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.mouseButtons = new Set();
      this.pointerLocked = false;
      this.mouseDragging = false;
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;

      // Active state per logical action
      this.state = {};
      for (const a of ACTIONS) {
        this.state[a] = {
          down: false,
          prevDown: false,
          pressed: false,
          released: false,
          holdFrames: 0,
          buffer: 0,
          sincePressed: 999,
          waitForRelease: false,
        };
      }
      this._uiSuppressFrames = 0;
      this._suppressNextActive = false;
      this._wasUiModalOpen = true;

      // Movement vector in camera-relative XZ (-1..1)
      this.moveX = 0;
      this.moveY = 0; // forward is +1, back is -1
      this.moveMag = 0;

      // Camera stick / mouse delta per frame
      this.camDeltaX = 0;
      this.camDeltaY = 0;

      // 360° stick/WASD rotation tracking
      this._dirHistory = []; // { angle, frame }
      this._frameCounter = 0;
      this.hasRecent360 = false;
      this._spin360Window = 0;

      // Platform ('PC' | 'MOBILE') & PC Input Device ('GAMEPAD' | 'KEYBOARD') tracking
      let savedPlatform = 'PC';
      try {
        const sp = window.localStorage && window.localStorage.getItem('ng2_platform_mode');
        if (sp === 'MOBILE' || sp === 'PC') {
          savedPlatform = sp;
        } else if (
          typeof window !== 'undefined' &&
          window.matchMedia &&
          window.matchMedia('(pointer: coarse)').matches &&
          ('ontouchstart' in window || navigator.maxTouchPoints > 0)
        ) {
          savedPlatform = 'MOBILE';
        }
      } catch (_) {}
      this.platformMode = savedPlatform;

      let savedMode = 'GAMEPAD';
      try {
        const s = window.localStorage && window.localStorage.getItem('ng2_input_mode');
        if (s === 'KEYBOARD' || s === 'GAMEPAD') savedMode = s;
      } catch (_) {}
      this.inputMode = savedMode;
      this.gamepadConnected = false;
      this.gamepadName = '';
      this.activeDevice = savedPlatform === 'MOBILE' ? 'MOBILE' : savedMode;
      this.rumbleEnabled = true;

      // Mobile Virtual Touch State (multi-touch joystick + screen swipe camera + ABXY + Guard/WindRun/Ninpo)
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchCamDeltaX = 0;
      this.touchCamDeltaY = 0;
      this.touchActions = {};
      for (const a of ACTIONS) {
        this.touchActions[a] = false;
      }
      this._gpPrevUI = { start: false, back: false, a: false, b: false, y: false, lb: false, rb: false, up: false, down: false, left: false, right: false };
      this._gpNavRepeat = { up: 0, down: 0, left: 0, right: 0 };
      this._activeGamepadIndex = -1;
      this.onGamepadUI = null; // callback(action: 'up'|'down'|'left'|'right'|'confirm'|'cancel'|'title'|'tabLeft'|'tabRight')

      // UI hotkeys callbacks
      this.onToggleMoveList = null;
      this.onToggleSandbox = null;
      this.onTogglePause = null;
      this.onFirstInteraction = null;
      this._interacted = false;

      // Live input history entries for HUD
      this.history = [];
      this._maxHistory = 14;

      this._bindEvents();
    }

    _notifyInteract() {
      if (!this._interacted) {
        this._interacted = true;
        if (this.onFirstInteraction) this.onFirstInteraction();
      }
    }

    _bindEvents() {
      window.addEventListener('keydown', (e) => {
        this._notifyInteract();
        const code = e.code;

        if (code === 'Tab') {
          e.preventDefault();
          if (!e.repeat && this.onToggleSandbox) this.onToggleSandbox();
          return;
        }
        if (code === 'KeyH') {
          if (!e.repeat && this.onToggleMoveList) this.onToggleMoveList();
          return;
        }
        if (code === 'Escape') {
          if (!e.repeat && this.onTogglePause) this.onTogglePause();
          return;
        }
        if (
          code === 'Space' ||
          code === 'ArrowUp' ||
          code === 'ArrowDown' ||
          code === 'ArrowLeft' ||
          code === 'ArrowRight'
        ) {
          e.preventDefault();
        }
        this.keys.add(code);
        this.activeDevice = 'KEYBOARD';
      });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });

      window.addEventListener('blur', () => {
        this.keys.clear();
        this.mouseButtons.clear();
        this.mouseDragging = false;
      });

      // Clicking ANY UI element outside canvas must NEVER stick or bleed into combat mouse inputs!
      document.addEventListener('mousedown', (e) => {
        if (e.target !== this.canvas) {
          this.mouseButtons.clear();
          this.mouseDragging = false;
        }
      }, true);

      this.canvas.addEventListener('mousedown', (e) => {
        this._notifyInteract();
        if (this.platformMode === 'MOBILE') {
          return;
        }
        if (e.button === 0 || e.button === 1 || e.button === 2) {
          e.preventDefault();
        }
        if (this._wasUiModalOpen || this._uiSuppressFrames > 0) {
          return;
        }
        this.mouseButtons.add(e.button);
        this.activeDevice = 'KEYBOARD';
        if (e.button === 1) {
          this.mouseDragging = true;
        }
      });

      window.addEventListener('mouseup', (e) => {
        this.mouseButtons.delete(e.button);
        if (e.button === 1) this.mouseDragging = false;
      });

      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      window.addEventListener('mousemove', (e) => {
        if (this.pointerLocked) {
          this.mouseDeltaX += e.movementX || 0;
          this.mouseDeltaY += e.movementY || 0;
        } else if (this.mouseDragging) {
          this.mouseDeltaX += (e.movementX || 0) * 1.4;
          this.mouseDeltaY += (e.movementY || 0) * 1.4;
        }
      });

      document.addEventListener('pointerlockchange', () => {
        this.pointerLocked = document.pointerLockElement === this.canvas;
      });

      window.addEventListener('gamepadconnected', (e) => {
        this.gamepadConnected = true;
        this.gamepadName = e.gamepad.id || 'Gamepad';
        this.activeDevice = 'GAMEPAD';
      });

      window.addEventListener('gamepaddisconnected', () => {
        this.gamepadConnected = false;
        this.gamepadName = '';
      });
    }

    setPlatformMode(mode) {
      const next = mode === 'MOBILE' ? 'MOBILE' : 'PC';
      this.platformMode = next;
      this.activeDevice = next === 'MOBILE' ? 'MOBILE' : this.inputMode;
      try {
        if (window.localStorage) window.localStorage.setItem('ng2_platform_mode', next);
      } catch (_) {}
      this.keys.clear();
      this.mouseButtons.clear();
      this.mouseDragging = false;
      this.clearTouchState();
      this.suppressHeldButtons(8);
      if (next === 'MOBILE' || this.inputMode === 'GAMEPAD') {
        this.exitPointerLock();
      }
    }

    setInputMode(mode) {
      const next = mode === 'KEYBOARD' ? 'KEYBOARD' : 'GAMEPAD';
      this.inputMode = next;
      if (this.platformMode === 'PC') {
        this.activeDevice = next;
      }
      try {
        if (window.localStorage) window.localStorage.setItem('ng2_input_mode', next);
      } catch (_) {}
      this.keys.clear();
      this.mouseButtons.clear();
      this.mouseDragging = false;
      this.suppressHeldButtons(6);
      if (next === 'GAMEPAD') {
        this.exitPointerLock();
      }
    }

    setTouchStick(x, y) {
      this._notifyInteract();
      this.touchMoveX = Math.max(-1, Math.min(1, x));
      this.touchMoveY = Math.max(-1, Math.min(1, y));
    }

    addTouchCamDelta(dx, dy) {
      this._notifyInteract();
      this.touchCamDeltaX += dx;
      this.touchCamDeltaY += dy;
    }

    setTouchAction(action, down) {
      this._notifyInteract();
      if (this.touchActions && action in this.touchActions) {
        this.touchActions[action] = !!down;
      }
    }

    clearTouchState() {
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchCamDeltaX = 0;
      this.touchCamDeltaY = 0;
      if (this.touchActions) {
        for (const a of ACTIONS) {
          this.touchActions[a] = false;
        }
      }
    }

    requestPointerLock() {
      if (this.canvas && this.canvas.requestPointerLock && !this.pointerLocked) {
        try {
          const res = this.canvas.requestPointerLock();
          if (res && typeof res.catch === 'function') res.catch(() => {});
        } catch (_) {}
      }
    }

    exitPointerLock() {
      if (document.pointerLockElement && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch (_) {}
      }
    }

    pushHistory(label, kind = 'btn') {
      this.history.unshift({
        label,
        kind, // 'btn' | 'tech' | 'warn'
        age: 0,
      });
      if (this.history.length > this._maxHistory) {
        this.history.length = this._maxHistory;
      }
    }

    _pollGamepad() {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let gp = null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) {
          gp = pads[i];
          break;
        }
      }
      if (!gp) {
        this.gamepadConnected = false;
        this._activeGamepadIndex = -1;
        return null;
      }
      this.gamepadConnected = true;
      this.gamepadName = gp.id || 'Gamepad';
      this._activeGamepadIndex = gp.index;

      const btn = (idx) => {
        const b = gp.buttons[idx];
        return b ? (b.pressed || b.value > 0.18) : false;
      };
      const deadzone = (v, dz = 0.16) => {
        if (Math.abs(v) < dz) return 0;
        return ((Math.abs(v) - dz) / (1 - dz)) * Math.sign(v);
      };

      const lx = deadzone(gp.axes[0] || 0);
      const ly = deadzone(-(gp.axes[1] || 0)); // up = +1
      const rx = deadzone(gp.axes[2] || 0);
      const ry = deadzone(gp.axes[3] || 0);

      const anyGp =
        Math.abs(lx) > 0.1 || Math.abs(ly) > 0.1 ||
        Math.abs(rx) > 0.1 || Math.abs(ry) > 0.1 ||
        btn(0) || btn(1) || btn(2) || btn(3) || btn(4) || btn(5) || btn(6) || btn(7);

      if (anyGp) {
        this._notifyInteract();
        this.activeDevice = 'GAMEPAD';
      }

      // UI Start / Back buttons & D-Pad / Face-Button UI Navigation
      const startDown = btn(9);
      const backDown = btn(8);
      if (startDown && !this._gpPrevUI.start && this.onToggleMoveList) {
        this.onToggleMoveList();
      }
      if (backDown && !this._gpPrevUI.back && this.onToggleSandbox) {
        this.onToggleSandbox();
      }
      this._gpPrevUI.start = startDown;
      this._gpPrevUI.back = backDown;

      const dpadUp = btn(12) || ly > 0.55;
      const dpadDown = btn(13) || ly < -0.55;
      const dpadLeft = btn(14) || lx < -0.55;
      const dpadRight = btn(15) || lx > 0.55;

      return {
        lx, ly, rx, ry,
        a: btn(0),
        b: btn(1),
        x: btn(2),
        y: btn(3),
        lb: btn(4),
        rb: btn(5),
        lt: btn(6),
        rt: btn(7),
        start: startDown,
        back: backDown,
        dpadUp, dpadDown, dpadLeft, dpadRight,
      };
    }

    /**
     * Poll Gamepad solely for UI Menus (Title Screen, MoveList/Pause, Sandbox Drawer, GameOver).
     * Runs every animation frame so D-Pad/Stick + A/B/Y/LB/RB work smoothly even when combat is paused!
     */
    pollMenuNavigation(isUiActive) {
      const gp = this._pollGamepad();
      if (!gp) return;

      const fireRepeat = (key, held) => {
        if (!held) {
          this._gpNavRepeat[key] = 0;
          this._gpPrevUI[key] = false;
          return false;
        }
        if (!this._gpPrevUI[key]) {
          this._gpPrevUI[key] = true;
          this._gpNavRepeat[key] = 18; // initial repeat delay frames
          return true;
        }
        this._gpNavRepeat[key]--;
        if (this._gpNavRepeat[key] <= 0) {
          this._gpNavRepeat[key] = 7; // snappy repeat
          return true;
        }
        return false;
      };

      const fireEdge = (key, held) => {
        const fired = held && !this._gpPrevUI[key];
        this._gpPrevUI[key] = held;
        return fired;
      };

      if (!isUiActive) {
        // Keep edge trackers synced so opening a menu doesn't ghost-click!
        this._gpPrevUI.a = gp.a;
        this._gpPrevUI.b = gp.b;
        this._gpPrevUI.y = gp.y;
        this._gpPrevUI.lb = gp.lb;
        this._gpPrevUI.rb = gp.rb;
        this._gpPrevUI.up = gp.dpadUp;
        this._gpPrevUI.down = gp.dpadDown;
        this._gpPrevUI.left = gp.dpadLeft;
        this._gpPrevUI.right = gp.dpadRight;
        return;
      }

      if (!this.onGamepadUI) return;
      if (fireRepeat('up', gp.dpadUp)) this.onGamepadUI('up');
      if (fireRepeat('down', gp.dpadDown)) this.onGamepadUI('down');
      if (fireRepeat('left', gp.dpadLeft)) this.onGamepadUI('left');
      if (fireRepeat('right', gp.dpadRight)) this.onGamepadUI('right');
      if (fireEdge('a', gp.a)) this.onGamepadUI('confirm');
      if (fireEdge('b', gp.b)) this.onGamepadUI('cancel');
      if (fireEdge('y', gp.y)) this.onGamepadUI('title');
      if (fireEdge('lb', gp.lb)) this.onGamepadUI('tabLeft');
      if (fireEdge('rb', gp.rb)) this.onGamepadUI('tabRight');
    }

    /**
     * Advance input state by 1 fixed physics frame (60Hz).
     */
    step(uiModalOpen = false) {
      this._frameCounter++;

      for (let i = 0; i < this.history.length; i++) {
        this.history[i].age++;
      }

      const gp = this._pollGamepad();

      if (uiModalOpen) {
        // Zero combat inputs while any modal / title / gameover / sandbox UI is open
        this._wasUiModalOpen = true;
        this.moveX = 0;
        this.moveY = 0;
        this.moveMag = 0;
        this.camDeltaX = 0;
        this.camDeltaY = 0;
        this.mouseDeltaX = 0;
        this.mouseDeltaY = 0;
        this.mouseButtons.clear();
        this.mouseDragging = false;
        this.clearTouchState();
        for (const a of ACTIONS) {
          const s = this.state[a];
          s.prevDown = false;
          s.down = false;
          s.pressed = false;
          s.released = false;
          s.buffer = 0;
          s.holdFrames = 0;
          s.sincePressed = 999;
        }
        return;
      }

      const useMobile = this.platformMode === 'MOBILE';
      const useKB = !useMobile && this.inputMode === 'KEYBOARD';
      const useGP = !useMobile && this.inputMode === 'GAMEPAD';

      // Keyboard movement (active only in PC KEYBOARD mode)
      let kx = 0, ky = 0;
      if (useKB) {
        if (this.keys.has('KeyA')) kx -= 1;
        if (this.keys.has('KeyD')) kx += 1;
        if (this.keys.has('KeyW')) ky += 1;
        if (this.keys.has('KeyS')) ky -= 1;
        const kLen = Math.hypot(kx, ky);
        if (kLen > 1) {
          kx /= kLen;
          ky /= kLen;
        }
      }

      // Movement vector strictly from selected platform & input device
      let mx = 0, my = 0;
      if (useMobile) {
        mx = this.touchMoveX;
        my = this.touchMoveY;
      } else if (useKB) {
        mx = kx;
        my = ky;
      } else if (useGP && gp) {
        mx = gp.lx;
        my = gp.ly;
      }
      this.moveX = mx;
      this.moveY = my;
      this.moveMag = Math.min(1, Math.hypot(mx, my));

      // Camera rotation strictly from selected platform & input device
      let cdx = 0;
      let cdy = 0;
      if (useMobile) {
        cdx = this.touchCamDeltaX;
        cdy = this.touchCamDeltaY;
      } else if (useKB) {
        cdx = this.mouseDeltaX * 0.0042;
        cdy = this.mouseDeltaY * 0.0036;
        if (this.keys.has('ArrowLeft')) cdx -= 0.048;
        if (this.keys.has('ArrowRight')) cdx += 0.048;
        if (this.keys.has('ArrowUp')) cdy -= 0.036;
        if (this.keys.has('ArrowDown')) cdy += 0.036;
      } else if (useGP && gp) {
        cdx += gp.rx * 0.068;
        cdy += gp.ry * 0.045;
      }
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
      this.touchCamDeltaX = 0;
      this.touchCamDeltaY = 0;
      this.camDeltaX = cdx;
      this.camDeltaY = cdy;

      // Track 360° directional sweep (works with Gamepad LS, WASD, AND Mobile Virtual Joystick!)
      this._update360Detector();

      // Raw action booleans strictly from selected platform & input device
      const raw = useMobile ? {
        light:    this.touchActions.light,
        heavy:    this.touchActions.heavy,
        jump:     this.touchActions.jump,
        shuriken: this.touchActions.shuriken,
        guard:    this.touchActions.guard,
        windRun:  this.touchActions.windRun,
        ninpo:    this.touchActions.ninpo,
        spin360:  this.touchActions.spin360,
        camReset: this.touchActions.camReset,
      } : useKB ? {
        light:    this.mouseButtons.has(0) || this.keys.has('KeyJ'),
        heavy:    this.mouseButtons.has(2) || this.keys.has('KeyK'),
        jump:     this.keys.has('Space'),
        shuriken: this.keys.has('KeyE') || this.keys.has('KeyU'),
        guard:    this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyL'),
        windRun:  this.keys.has('KeyF'),
        ninpo:    this.keys.has('KeyQ'),
        spin360:  this.keys.has('KeyV'),
        camReset: this.keys.has('KeyR') || this.mouseButtons.has(1),
      } : {
        light:    gp ? gp.x : false,
        heavy:    gp ? gp.y : false,
        jump:     gp ? gp.a : false,
        shuriken: gp ? gp.b : false,
        guard:    gp ? gp.rt : false,
        windRun:  gp ? gp.lb : false,
        ninpo:    false,
        spin360:  false,
        camReset: gp ? (gp.lt || gp.rb) : false,
      };

      // UI-to-Combat transition barrier: latch EVERY button still held from UI confirmation
      // (e.g. Gamepad A on Retry/Start, B on Close, LMB click, Space/Enter) until physically released!
      if (this._wasUiModalOpen || this._suppressNextActive) {
        for (const a of ACTIONS) {
          const s = this.state[a];
          if (raw[a]) s.waitForRelease = true;
          s.down = false;
          s.prevDown = false;
          s.pressed = false;
          s.released = false;
          s.buffer = 0;
          s.holdFrames = 0;
          s.sincePressed = 999;
        }
        this._uiSuppressFrames = Math.max(this._uiSuppressFrames, 8);
        this._wasUiModalOpen = false;
        this._suppressNextActive = false;
        this.camDeltaX = 0;
        this.camDeltaY = 0;
        this.mouseDeltaX = 0;
        this.mouseDeltaY = 0;
      }

      const inGrace = this._uiSuppressFrames > 0;
      if (inGrace) {
        this._uiSuppressFrames--;
        this.mouseButtons.clear();
      }

      // Update per-action edge states & buffers (respecting waitForRelease & UI grace lock)
      for (const a of ACTIONS) {
        const s = this.state[a];
        let isDownNow = raw[a];
        if (inGrace) {
          if (isDownNow) s.waitForRelease = true;
          isDownNow = false;
        } else if (s.waitForRelease) {
          if (!isDownNow) {
            s.waitForRelease = false;
          } else {
            isDownNow = false;
          }
        }
        s.prevDown = s.down;
        s.down = isDownNow;
        s.pressed = s.down && !s.prevDown;
        s.released = !s.down && s.prevDown;
        if (s.down) {
          s.holdFrames++;
        } else {
          s.holdFrames = 0;
        }
        if (s.pressed) {
          s.buffer = BUFFER_FRAMES;
          s.sincePressed = 0;
        } else {
          if (s.buffer > 0) s.buffer--;
          s.sincePressed++;
        }
      }

      // Authentic NG2 Chord Detection:
      // 1) X + A freshly pressed within 5 frames -> EXACTLY ONE Wind Run (ground) / Guillotine Throw (air) chord!
      //    Never re-trigger from a previously held X or A button, and consume both sincePressed timestamps cleanly!
      if (
        (this.state.light.pressed && this.state.jump.sincePressed <= 5) ||
        (this.state.jump.pressed && this.state.light.sincePressed <= 5)
      ) {
        this.state.windRun.pressed = true;
        this.state.windRun.buffer = BUFFER_FRAMES;
        this.state.light.buffer = 0;
        this.state.jump.buffer = 0;
        this.state.light.sincePressed = 99;
        this.state.jump.sincePressed = 99;
      }

      // 2) Y + B within 4 frames -> Ninpo (Art of the Inferno)!
      if (
        (this.state.heavy.pressed && this.state.shuriken.sincePressed <= 4) ||
        (this.state.shuriken.pressed && this.state.heavy.sincePressed <= 4)
      ) {
        this.state.ninpo.pressed = true;
        this.state.ninpo.buffer = BUFFER_FRAMES;
        this.state.heavy.buffer = 0;
        this.state.shuriken.buffer = 0;
      }

      // 3) 360° directional spin + Y -> 360Y Gleaming Blade!
      if (this.state.heavy.pressed && this.hasRecent360) {
        this.state.spin360.pressed = true;
        this.state.spin360.buffer = BUFFER_FRAMES;
        this.state.heavy.buffer = 0;
        this._spin360Window = 0;
        this.hasRecent360 = false;
      }

      // Push notable fresh button presses to visual input history (matches selected platform & device!)
      if (useMobile) {
        if (this.state.ninpo.pressed) this.pushHistory('🔥 忍法', 'tech');
        else if (this.state.spin360.pressed) this.pushHistory('360°+Y', 'tech');
        else if (this.state.windRun.pressed) this.pushHistory('风驱/摔', 'tech');
        else {
          if (this.state.light.pressed) this.pushHistory('X', 'btn');
          if (this.state.heavy.pressed) this.pushHistory('Y', 'btn');
          if (this.state.jump.pressed) this.pushHistory('A', 'btn');
          if (this.state.shuriken.pressed) this.pushHistory('B', 'btn');
          if (this.state.guard.pressed) this.pushHistory('防御', 'btn');
        }
      } else if (useKB) {
        if (this.state.ninpo.pressed) this.pushHistory('Q 忍法', 'tech');
        else if (this.state.spin360.pressed) this.pushHistory('V 闪华', 'tech');
        else if (this.state.windRun.pressed) this.pushHistory('F 风驱/摔', 'tech');
        else {
          if (this.state.light.pressed) this.pushHistory('左键', 'btn');
          if (this.state.heavy.pressed) this.pushHistory('右键', 'btn');
          if (this.state.jump.pressed) this.pushHistory('Space', 'btn');
          if (this.state.shuriken.pressed) this.pushHistory('E 镖', 'btn');
          if (this.state.guard.pressed) this.pushHistory('Shift 防', 'btn');
        }
      } else {
        if (this.state.ninpo.pressed) this.pushHistory('Y+B 忍法', 'tech');
        else if (this.state.spin360.pressed) this.pushHistory('360°+Y', 'tech');
        else if (this.state.windRun.pressed) this.pushHistory('X+A', 'tech');
        else {
          if (this.state.light.pressed) this.pushHistory('X', 'btn');
          if (this.state.heavy.pressed) this.pushHistory('Y', 'btn');
          if (this.state.jump.pressed) this.pushHistory('A', 'btn');
          if (this.state.shuriken.pressed) this.pushHistory('B', 'btn');
          if (this.state.guard.pressed) this.pushHistory('RT 防', 'btn');
        }
      }
    }

    _update360Detector() {
      const f = this._frameCounter;
      if (this.moveMag > 0.55) {
        const ang = Math.atan2(this.moveY, this.moveX);
        this._dirHistory.push({ ang, f });
      }
      // Keep last 24 frames (~0.4s)
      while (this._dirHistory.length > 0 && f - this._dirHistory[0].f > 24) {
        this._dirHistory.shift();
      }
      if (this._dirHistory.length >= 6) {
        let totalTurn = 0;
        for (let i = 1; i < this._dirHistory.length; i++) {
          let d = this._dirHistory[i].ang - this._dirHistory[i - 1].ang;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          totalTurn += d;
        }
        if (Math.abs(totalTurn) >= Math.PI * 1.35) {
          this._spin360Window = 14;
          this._dirHistory.length = 0;
        }
      }
      if (this._spin360Window > 0) {
        this._spin360Window--;
        this.hasRecent360 = true;
      } else {
        this.hasRecent360 = false;
      }
    }

    isDown(action) {
      return this.state[action] ? this.state[action].down : false;
    }

    isPressed(action) {
      return this.state[action] ? this.state[action].pressed : false;
    }

    isReleased(action) {
      return this.state[action] ? this.state[action].released : false;
    }

    holdFrames(action) {
      return this.state[action] ? this.state[action].holdFrames : 0;
    }

    hasBuffered(action) {
      return this.state[action] ? this.state[action].buffer > 0 : false;
    }

    consume(action) {
      if (this.state[action] && this.state[action].buffer > 0) {
        this.state[action].buffer = 0;
        return true;
      }
      return false;
    }

    clearBuffer(action) {
      if (this.state[action]) this.state[action].buffer = 0;
    }

    /**
     * Suppress held UI confirmation buttons (e.g. A pressed on Start/Retry, B on Close, LMB click)
     * until physically released + brief grace window so UI clicks NEVER leak into Frame-1 combat actions!
     */
    suppressHeldButtons(graceFrames = 10) {
      this._suppressNextActive = true;
      this._uiSuppressFrames = Math.max(this._uiSuppressFrames, graceFrames);
      this.mouseButtons.clear();
      this.mouseDragging = false;
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
      for (const a of ACTIONS) {
        const s = this.state[a];
        s.down = false;
        s.prevDown = false;
        s.pressed = false;
        s.released = false;
        s.buffer = 0;
        s.holdFrames = 0;
        s.sincePressed = 999;
      }
    }

    /**
     * Trigger tactile dual-rumble haptic feedback on Xbox / DualSense / Switch Pro controllers!
     * Supports both Chrome/Edge `vibrationActuator.playEffect('dual-rumble')` AND `hapticActuators[0].pulse()`.
     */
    rumble(strong = 0.5, weak = 0.3, durationMs = 110) {
      if (!this.rumbleEnabled || !navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      let gp = this._activeGamepadIndex >= 0 ? pads[this._activeGamepadIndex] : null;
      if (!gp || !gp.connected) {
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected) {
            gp = pads[i];
            this._activeGamepadIndex = gp.index;
            break;
          }
        }
      }
      if (!gp) return;

      const s = Math.max(0, Math.min(1, strong));
      const w = Math.max(0, Math.min(1, weak));
      const dur = Math.max(25, Math.min(800, Math.round(durationMs)));

      if (gp.vibrationActuator && typeof gp.vibrationActuator.playEffect === 'function') {
        try {
          gp.vibrationActuator.playEffect('dual-rumble', {
            startDelay: 0,
            duration: dur,
            strongMagnitude: s,
            weakMagnitude: w,
          }).catch(() => {});
          return;
        } catch (_) {}
      }
      if (gp.hapticActuators && gp.hapticActuators.length > 0 && typeof gp.hapticActuators[0].pulse === 'function') {
        try {
          gp.hapticActuators[0].pulse(Math.max(s, w), dur);
        } catch (_) {}
      }
    }

    /**
     * Synthesize input programmatically (great for automated testing / demo triggers).
     */
    injectAction(action, hold = false) {
      if (!this.state[action]) return;
      const s = this.state[action];
      s.pressed = true;
      s.down = hold;
      s.buffer = BUFFER_FRAMES;
      s.sincePressed = 0;
    }
  }

  NG2.InputManager = InputManager;
})(window);

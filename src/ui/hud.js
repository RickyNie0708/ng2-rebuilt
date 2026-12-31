/**
 * NG2 Rebuilt - HUD & Training Sandbox Controller
 * Connects game state (Player, Director, Projectiles, Input, Sound) to the DOM UI.
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});

  class HUDController {
    constructor(callbacks) {
      this.cb = callbacks || {};

      // Cache DOM elements
      this.el = {
        hpCurrent: document.getElementById('hp-current'),
        hpWhite: document.getElementById('hp-white'),
        hpRedCap: document.getElementById('hp-red-cap'),
        guardFill: document.getElementById('guard-fill'),
        guardPips: document.querySelectorAll('#guard-pips .gpip'),
        guardCountLabel: document.getElementById('guard-count-label'),
        guardLockTag: document.getElementById('guard-lock-tag'),
        kiOrbs: document.querySelectorAll('.ki-orb'),
        wavePill: document.getElementById('wave-pill'),
        karmaVal: document.getElementById('karma-val'),
        aliveVal: document.getElementById('alive-val'),
        delimbVal: document.getElementById('delimb-val'),
        killsVal: document.getElementById('kills-val'),
        otVal: document.getElementById('ot-val'),
        izunaVal: document.getElementById('izuna-val'),
        deviceFps: document.getElementById('device-fps'),
        comboWrap: document.getElementById('hud-combo'),
        comboNum: document.getElementById('combo-num'),
        techBanner: document.getElementById('hud-tech-banner'),
        techTitle: document.getElementById('tech-title'),
        techSub: document.getElementById('tech-sub'),
        waveBanner: document.getElementById('hud-wave-banner'),
        alertOT: document.getElementById('alert-ot'),
        alertParry: document.getElementById('alert-parry'),
        alertIS: document.getElementById('alert-is'),
        alertGrab: document.getElementById('alert-grab'),
        grabFill: document.getElementById('grab-fill'),
        inputHistory: document.getElementById('hud-input-history'),

        startOverlay: document.getElementById('start-overlay'),
        movelistModal: document.getElementById('movelist-modal'),
        sandboxPanel: document.getElementById('sandbox-panel'),
        gameoverOverlay: document.getElementById('gameover-overlay'),
        goSummary: document.getElementById('go-summary'),
        mobileControls: document.getElementById('mobile-controls'),
        mobCamPad: document.getElementById('mob-cam-pad'),
        mobStickZone: document.getElementById('mob-stick-zone'),
        mobStickKnob: document.getElementById('mob-stick-knob'),
      };

      this._mobStickPointerId = null;
      this._mobStickOriginX = 0;
      this._mobStickOriginY = 0;
      this._mobCamPointerId = null;
      this._mobCamLastX = 0;
      this._mobCamLastY = 0;
      this._mobCamLastTap = 0;
      this._mobBtnPointers = new Map();
      this._mobBound = false;
      this._boundInput = null;

      this.movelistOpen = false;
      this.sandboxOpen = false;
      this.startOpen = true;
      this.gameoverOpen = false;

      this._focusedEl = null;
      this._lastHistKey = '';
      this._bindUIEvents();
      // Default gamepad cursor onto Start Wave button on initial load
      this.syncGamepadFocus(true);
    }

    isModalBlockingCombat() {
      return this.startOpen || this.movelistOpen || this.gameoverOpen || this.sandboxOpen;
    }

    isAnyUIOpen() {
      return this.startOpen || this.movelistOpen || this.sandboxOpen || this.gameoverOpen;
    }

    _getActiveUIContainer() {
      if (this.gameoverOpen) return this.el.gameoverOverlay;
      if (this.movelistOpen) return this.el.movelistModal;
      if (this.sandboxOpen) return this.el.sandboxPanel;
      if (this.startOpen) return this.el.startOverlay;
      return null;
    }

    _getFocusableControls(container) {
      if (!container) return [];
      const list = Array.from(container.querySelectorAll('button, input[type="range"]'));
      return list.filter((el) => el.offsetParent !== null && !el.disabled);
    }

    _setFocusEl(el) {
      if (this._focusedEl) this._focusedEl.classList.remove('gp-focus');
      this._focusedEl = el || null;
      if (this._focusedEl) {
        this._focusedEl.classList.add('gp-focus');
        try {
          this._focusedEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (_) {}
      }
    }

    syncGamepadFocus(preferPrimary = false) {
      const container = this._getActiveUIContainer();
      if (!container) {
        this._setFocusEl(null);
        return;
      }
      const items = this._getFocusableControls(container);
      if (items.length === 0) {
        this._setFocusEl(null);
        return;
      }
      if (!preferPrimary && this._focusedEl && items.includes(this._focusedEl)) {
        return;
      }
      // Pick the primary CTA button first on Start / GameOver
      const preferred =
        container.querySelector('.btn-primary') ||
        container.querySelector('.sb-btn.active') ||
        items[0];
      this._setFocusEl(preferred);
    }

    /**
     * Full 2D spatial Gamepad UI navigation (D-Pad/Stick + A confirm + B close + Y return to title + LB/RB slider/tabs!)
     */
    handleGamepadUI(action, rumbleFn) {
      const container = this._getActiveUIContainer();
      if (!container) return;

      // B button -> Close MoveList or Sandbox Drawer back to active combat!
      if (action === 'cancel') {
        if (this.movelistOpen) {
          this.setMoveListOpen(false);
          if (rumbleFn) rumbleFn(0.12, 0.25, 40);
          return;
        }
        if (this.sandboxOpen) {
          this.setSandboxOpen(false);
          if (rumbleFn) rumbleFn(0.12, 0.25, 40);
          return;
        }
        return;
      }

      // Y button inside MoveList / Sandbox / GameOver -> Instant Return to Title Screen!
      if (action === 'title') {
        if (!this.startOpen) {
          this.showStart();
          if (this.cb.onReturnTitle) this.cb.onReturnTitle();
          if (rumbleFn) rumbleFn(0.22, 0.40, 65);
        } else if (this.movelistOpen) {
          this.setMoveListOpen(false);
          if (rumbleFn) rumbleFn(0.14, 0.28, 45);
        }
        return;
      }

      const items = this._getFocusableControls(container);
      if (items.length === 0) return;
      if (!this._focusedEl || !items.includes(this._focusedEl)) {
        this.syncGamepadFocus(true);
      }
      const cur = this._focusedEl;

      // Confirm (A button)
      if (action === 'confirm') {
        if (cur) {
          cur.click();
          if (rumbleFn) rumbleFn(0.18, 0.35, 50);
        }
        return;
      }

      // Range slider Left / Right / LB / RB adjustment
      if (cur && cur.tagName === 'INPUT' && cur.type === 'range') {
        if (action === 'left' || action === 'tabLeft' || action === 'right' || action === 'tabRight') {
          const delta = (action === 'left' || action === 'tabLeft') ? -8 : 8;
          const nextVal = Math.max(0, Math.min(100, Number(cur.value) + delta));
          cur.value = String(nextVal);
          cur.dispatchEvent(new Event('input', { bubbles: true }));
          if (rumbleFn) rumbleFn(0.06, 0.16, 28);
          return;
        }
      }

      // LB / RB quick linear cycle
      if (action === 'tabLeft' || action === 'tabRight') {
        const idx = items.indexOf(cur);
        const step = action === 'tabRight' ? 1 : -1;
        this._setFocusEl(items[(idx + step + items.length) % items.length]);
        if (rumbleFn) rumbleFn(0.06, 0.16, 28);
        return;
      }

      // 2D Spatial Navigation (Up / Down / Left / Right) using exact bounding boxes!
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
        const cr = cur.getBoundingClientRect();
        const cx = cr.left + cr.width * 0.5;
        const cy = cr.top + cr.height * 0.5;
        const dirX = action === 'right' ? 1 : (action === 'left' ? -1 : 0);
        const dirY = action === 'down' ? 1 : (action === 'up' ? -1 : 0);

        let best = null;
        let bestScore = 1e9;
        for (let i = 0; i < items.length; i++) {
          const el = items[i];
          if (el === cur) continue;
          const r = el.getBoundingClientRect();
          const ex = r.left + r.width * 0.5;
          const ey = r.top + r.height * 0.5;
          const dx = ex - cx;
          const dy = ey - cy;
          const primary = dx * dirX + dy * dirY;
          if (primary <= 6) continue;
          const ortho = Math.abs(dx * dirY - dy * dirX);
          // Favor same-row neighbors strongly for Left/Right and closest-aligned column for Up/Down
          const score = primary + ortho * (dirX !== 0 ? 3.2 : 1.6);
          if (score < bestScore) {
            bestScore = score;
            best = el;
          }
        }
        if (!best) {
          // Wrap cleanly when reaching the edge
          const idx = items.indexOf(cur);
          const delta = (action === 'right' || action === 'down') ? 1 : -1;
          best = items[(idx + delta + items.length) % items.length];
        }
        this._setFocusEl(best);
        if (rumbleFn) rumbleFn(0.06, 0.16, 26);
      }
    }

    _bindUIEvents() {
      // Title Screen Difficulty Selection
      document.querySelectorAll('#start-overlay .diff-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('#start-overlay .diff-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (this.cb.onSetDifficulty) this.cb.onSetDifficulty(btn.dataset.diff);
          this._syncSandboxDifficulty(btn.dataset.diff);
        });
      });

      // Platform Mode Selector (PC vs MOBILE, synced on Title Screen & Sandbox Drawer!)
      document.querySelectorAll('[data-platform-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.platformMode;
          this.syncPlatformMode(mode);
          if (this.cb.onSetPlatformMode) this.cb.onSetPlatformMode(mode);
        });
      });

      // Input Device Selector (Title Screen & Sandbox Drawer synced!)
      document.querySelectorAll('[data-input-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.inputMode;
          this.syncInputMode(mode);
          if (this.cb.onSetInputMode) this.cb.onSetInputMode(mode);
        });
      });

      const btnStartWave = document.getElementById('btn-start-wave');
      const btnStartTraining = document.getElementById('btn-start-training');
      const btnStartSandbox = document.getElementById('btn-start-sandbox');
      const btnStartMoveList = document.getElementById('btn-start-movelist');
      if (btnStartMoveList) {
        btnStartMoveList.addEventListener('click', () => {
          this.setMoveListOpen(true);
        });
      }
      if (btnStartWave) {
        btnStartWave.addEventListener('click', () => {
          this.hideStart();
          this._syncSandboxMode('WAVE');
          this._syncSandboxAI('ACTIVE');
          if (this.cb.onStartGame) this.cb.onStartGame('WAVE');
        });
      }
      if (btnStartTraining) {
        btnStartTraining.addEventListener('click', () => {
          this.hideStart();
          this._syncSandboxMode('TRAINING');
          this._syncSandboxAI('PASSIVE');
          if (this.cb.onStartGame) this.cb.onStartGame('TRAINING');
        });
      }
      if (btnStartSandbox) {
        btnStartSandbox.addEventListener('click', () => {
          this.hideStart();
          this._syncSandboxMode('SANDBOX');
          this._syncSandboxAI('ACTIVE');
          this.setSandboxOpen(true);
          if (this.cb.onStartGame) this.cb.onStartGame('SANDBOX');
        });
      }

      // Footer & Modal Buttons
      document.getElementById('btn-open-movelist')?.addEventListener('click', () => this.toggleMoveList());
      document.getElementById('btn-open-sandbox')?.addEventListener('click', () => this.toggleSandbox());
      document.getElementById('btn-close-movelist')?.addEventListener('click', () => this.setMoveListOpen(false));
      document.getElementById('btn-close-sandbox')?.addEventListener('click', () => this.setSandboxOpen(false));

      // Return to Title Screen buttons (HUD footer, Sandbox drawer, MoveList modal, GameOver overlay)
      document.querySelectorAll('.btn-return-title').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.showStart();
          if (this.cb.onReturnTitle) this.cb.onReturnTitle();
        });
      });

      // Game Over Restart
      document.getElementById('btn-retry')?.addEventListener('click', () => {
        this.setGameOver(false);
        if (this.cb.onRestart) this.cb.onRestart();
      });

      // Sandbox Mode & Difficulty Buttons
      document.querySelectorAll('[data-sb-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('[data-sb-mode]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (this.cb.onSetMode) this.cb.onSetMode(btn.dataset.sbMode);
        });
      });

      document.querySelectorAll('[data-sb-diff]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._syncSandboxDifficulty(btn.dataset.sbDiff);
          if (this.cb.onSetDifficulty) this.cb.onSetDifficulty(btn.dataset.sbDiff);
        });
      });

      document.querySelectorAll('[data-sb-ai]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('[data-sb-ai]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (this.cb.onSetAIMode) this.cb.onSetAIMode(btn.dataset.sbAi);
        });
      });

      // Spawners
      document.querySelectorAll('[data-spawn]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (this.cb.onSpawn) this.cb.onSpawn(btn.dataset.spawn);
        });
      });

      // Utilities
      document.getElementById('sb-clear-enemies')?.addEventListener('click', () => this.cb.onAction && this.cb.onAction('clearEnemies'));
      document.getElementById('sb-spawn-essence')?.addEventListener('click', () => this.cb.onAction && this.cb.onAction('spawnEssence'));
      document.getElementById('sb-force-delimb')?.addEventListener('click', () => this.cb.onAction && this.cb.onAction('forceDelimb'));
      document.getElementById('sb-full-heal')?.addEventListener('click', () => this.cb.onAction && this.cb.onAction('fullHeal'));
      document.getElementById('sb-clear-blood')?.addEventListener('click', () => this.cb.onAction && this.cb.onAction('clearBlood'));

      // Toggle Switches
      document.querySelectorAll('[data-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const isOn = btn.classList.toggle('active');
          if (btn.dataset.toggle === 'sfx') btn.textContent = isOn ? '战斗音效: 开' : '战斗音效: 关';
          if (btn.dataset.toggle === 'bgm') btn.textContent = isOn ? '背景音乐: 开' : '背景音乐: 关';
          if (btn.dataset.toggle === 'rumble') btn.textContent = isOn ? '手柄震动: 开' : '手柄震动: 关';
          if (this.cb.onToggle) this.cb.onToggle(btn.dataset.toggle, isOn);
        });
      });

      const bgmVol = document.getElementById('sb-bgm-vol');
      const bgmVolVal = document.getElementById('sb-bgm-vol-val');
      bgmVol?.addEventListener('input', () => {
        const pct = Number(bgmVol.value);
        if (bgmVolVal) bgmVolVal.textContent = pct + '%';
        if (this.cb.onBgmVolume) this.cb.onBgmVolume(pct / 100);
      });

      document.getElementById('sb-test-rumble')?.addEventListener('click', () => {
        if (this.cb.onTestRumble) this.cb.onTestRumble();
      });

      // Custom Original NG2 SFX Pack & Ryu Voice Pack Importers
      const voiceInput = document.getElementById('input-ryu-voice');
      const fileInput = document.getElementById('input-sfx-files');
      const folderInput = document.getElementById('input-sfx-folder');
      document.getElementById('sb-import-ryu-voice')?.addEventListener('click', () => voiceInput && voiceInput.click());
      document.getElementById('sb-import-sfx-files')?.addEventListener('click', () => fileInput && fileInput.click());
      document.getElementById('sb-import-sfx-folder')?.addEventListener('click', () => folderInput && folderInput.click());

      voiceInput?.addEventListener('change', (ev) => {
        if (ev.target.files && ev.target.files.length > 0 && this.cb.onImportSFX) {
          this.cb.onImportSFX(ev.target.files, 'ryu_voice');
        }
      });
      const handleImport = (ev) => {
        if (ev.target.files && ev.target.files.length > 0 && this.cb.onImportSFX) {
          this.cb.onImportSFX(ev.target.files, 'auto');
        }
      };
      fileInput?.addEventListener('change', handleImport);
      folderInput?.addEventListener('change', handleImport);
    }

    setSfxImportStatus(text) {
      const el = document.getElementById('sfx-import-status');
      if (el) el.textContent = text;
    }

    syncPlatformMode(mode) {
      const m = mode === 'MOBILE' ? 'MOBILE' : 'PC';
      document.body.classList.toggle('platform-mobile', m === 'MOBILE');
      document.body.classList.toggle('platform-pc', m === 'PC');
      document.querySelectorAll('[data-platform-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.platformMode === m);
      });
      this._updateMobileOverlayVisibility();
    }

    _updateMobileOverlayVisibility() {
      if (!this.el.mobileControls) return;
      const show = document.body.classList.contains('platform-mobile') && !this.isModalBlockingCombat();
      this.el.mobileControls.classList.toggle('active', show);
      if (!show) {
        this.resetMobileControlsVisual();
      }
    }

    resetMobileControlsVisual() {
      this._mobStickPointerId = null;
      this._mobCamPointerId = null;
      if (this.el.mobStickZone) this.el.mobStickZone.classList.remove('dragging');
      if (this.el.mobStickKnob) this.el.mobStickKnob.style.transform = 'translate3d(0px, 0px, 0px)';
      this._mobBtnPointers.forEach((set, btn) => {
        set.clear();
        btn.classList.remove('pressed');
      });
      if (this._boundInput) {
        this._boundInput.clearTouchState();
      }
    }

    /**
     * Multi-Touch Pointer Events Binding for Mobile Mode:
     * - Left Virtual Joystick (independent pointerId, smooth continuous vector + 360° spin support!)
     * - Full-Screen Camera Swipe Pad (independent pointerId, drag to orbit 3D camera + double-tap recenter!)
     * - Right ABXY Diamond + 3 Separate Action Buttons (Guard, WindRun/Guillotine, Ninpo) with independent pointer tracking!
     */
    bindMobileTouchControls(input) {
      if (this._mobBound || !this.el.mobileControls) return;
      this._mobBound = true;
      this._boundInput = input;

      const tapVibrate = (ms = 12) => {
        try {
          if (input.rumbleEnabled && navigator.vibrate) navigator.vibrate(ms);
        } catch (_) {}
      };

      // 1. Left Virtual Joystick
      const stickZone = this.el.mobStickZone;
      const stickKnob = this.el.mobStickKnob;
      const MAX_STICK_R = 50;

      const updateStickFromClient = (cx, cy) => {
        let dx = cx - this._mobStickOriginX;
        let dy = cy - this._mobStickOriginY;
        const dist = Math.hypot(dx, dy);
        if (dist > MAX_STICK_R) {
          dx = (dx / dist) * MAX_STICK_R;
          dy = (dy / dist) * MAX_STICK_R;
        }
        if (stickKnob) {
          stickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px)`;
        }
        const dead = 7;
        const mag = Math.hypot(dx, dy);
        if (mag < dead) {
          input.setTouchStick(0, 0);
        } else {
          const normMag = Math.min(1, (mag - dead) / (MAX_STICK_R - dead));
          input.setTouchStick((dx / mag) * normMag, (-dy / mag) * normMag);
        }
      };

      if (stickZone) {
        stickZone.addEventListener('pointerdown', (e) => {
          if (this._mobStickPointerId !== null) return;
          e.preventDefault();
          e.stopPropagation();
          this._mobStickPointerId = e.pointerId;
          try { stickZone.setPointerCapture(e.pointerId); } catch (_) {}
          const rect = stickZone.getBoundingClientRect();
          this._mobStickOriginX = rect.left + rect.width * 0.5;
          this._mobStickOriginY = rect.top + rect.height * 0.5;
          stickZone.classList.add('dragging');
          updateStickFromClient(e.clientX, e.clientY);
        });

        stickZone.addEventListener('pointermove', (e) => {
          if (e.pointerId !== this._mobStickPointerId) return;
          e.preventDefault();
          updateStickFromClient(e.clientX, e.clientY);
        });

        const releaseStick = (e) => {
          if (e.pointerId !== this._mobStickPointerId) return;
          this._mobStickPointerId = null;
          stickZone.classList.remove('dragging');
          if (stickKnob) stickKnob.style.transform = 'translate3d(0px, 0px, 0px)';
          input.setTouchStick(0, 0);
        };
        stickZone.addEventListener('pointerup', releaseStick);
        stickZone.addEventListener('pointercancel', releaseStick);
        stickZone.addEventListener('lostpointercapture', releaseStick);
      }

      // 2. Full-Screen Camera Swipe Pad (Drag anywhere open to rotate camera; Double-tap to recenter!)
      const camPad = this.el.mobCamPad;
      if (camPad) {
        camPad.addEventListener('pointerdown', (e) => {
          if (this._mobCamPointerId !== null) return;
          e.preventDefault();
          this._mobCamPointerId = e.pointerId;
          this._mobCamLastX = e.clientX;
          this._mobCamLastY = e.clientY;
          this._mobCamMoved = 0;
          try { camPad.setPointerCapture(e.pointerId); } catch (_) {}
        });

        camPad.addEventListener('pointermove', (e) => {
          if (e.pointerId !== this._mobCamPointerId) return;
          e.preventDefault();
          const dx = e.clientX - this._mobCamLastX;
          const dy = e.clientY - this._mobCamLastY;
          this._mobCamLastX = e.clientX;
          this._mobCamLastY = e.clientY;
          this._mobCamMoved += Math.abs(dx) + Math.abs(dy);
          input.addTouchCamDelta(dx * 0.0068, dy * 0.0052);
        });

        const releaseCam = (e) => {
          if (e.pointerId !== this._mobCamPointerId) return;
          this._mobCamPointerId = null;
          // Quick double-tap on empty screen recenters camera behind Ryu!
          if (this._mobCamMoved < 14) {
            const now = performance.now();
            if (now - this._mobCamLastTap < 280) {
              input.injectAction('camReset', false);
              this._mobCamLastTap = 0;
            } else {
              this._mobCamLastTap = now;
            }
          }
        };
        camPad.addEventListener('pointerup', releaseCam);
        camPad.addEventListener('pointercancel', releaseCam);
        camPad.addEventListener('lostpointercapture', releaseCam);
      }

      // 3. Right ABXY Diamond + 3 Separate Action Buttons (Guard, WindRun/Guillotine, Ninpo)
      const btns = this.el.mobileControls.querySelectorAll('[data-mob-action]');
      btns.forEach((btn) => {
        const action = btn.dataset.mobAction;
        const activeIds = new Set();
        this._mobBtnPointers.set(btn, activeIds);

        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          activeIds.add(e.pointerId);
          try { btn.setPointerCapture(e.pointerId); } catch (_) {}
          btn.classList.add('pressed');
          input.setTouchAction(action, true);
          tapVibrate(action === 'ninpo' || action === 'windRun' ? 18 : 10);
        });

        const releaseBtn = (e) => {
          if (!activeIds.has(e.pointerId)) return;
          activeIds.delete(e.pointerId);
          if (activeIds.size === 0) {
            btn.classList.remove('pressed');
            input.setTouchAction(action, false);
          }
        };
        btn.addEventListener('pointerup', releaseBtn);
        btn.addEventListener('pointercancel', releaseBtn);
        btn.addEventListener('lostpointercapture', releaseBtn);
      });

      window.addEventListener('blur', () => this.resetMobileControlsVisual());
      this._updateMobileOverlayVisibility();
    }

    syncInputMode(mode) {
      const m = mode === 'KEYBOARD' ? 'KEYBOARD' : 'GAMEPAD';
      document.body.classList.toggle('mode-keyboard', m === 'KEYBOARD');
      document.body.classList.toggle('mode-gamepad', m === 'GAMEPAD');
      document.querySelectorAll('[data-input-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.inputMode === m);
      });
    }

    _syncSandboxDifficulty(diffId) {
      document.querySelectorAll('[data-sb-diff]').forEach((b) => {
        b.classList.toggle('active', b.dataset.sbDiff === diffId);
      });
    }

    _syncSandboxMode(modeId) {
      document.querySelectorAll('[data-sb-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.sbMode === modeId);
      });
    }

    _syncSandboxAI(aiId) {
      document.querySelectorAll('[data-sb-ai]').forEach((b) => {
        b.classList.toggle('active', b.dataset.sbAi === aiId);
      });
    }

    _blurActiveControl() {
      if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === 'function') {
        try {
          document.activeElement.blur();
        } catch (_) {}
      }
    }

    _notifyCombatResumeIfClear() {
      this._blurActiveControl();
      if (!this.isModalBlockingCombat() && this.cb.onResumeCombat) {
        this.cb.onResumeCombat();
      }
    }

    hideStart() {
      this.startOpen = false;
      this.el.startOverlay.classList.add('hidden');
      this.syncGamepadFocus(false);
      this._updateMobileOverlayVisibility();
      this._notifyCombatResumeIfClear();
    }

    showStart() {
      this.startOpen = true;
      this.movelistOpen = false;
      this.sandboxOpen = false;
      this.gameoverOpen = false;
      this.el.movelistModal.classList.add('hidden');
      this.el.sandboxPanel.classList.add('hidden');
      this.el.gameoverOverlay.classList.add('hidden');
      this.el.startOverlay.classList.remove('hidden');
      this._updateMobileOverlayVisibility();
      if (this.cb.onModalOpen) this.cb.onModalOpen();
      this.syncGamepadFocus(true);
    }

    setMoveListOpen(open) {
      const wasOpen = this.movelistOpen;
      this.movelistOpen = open;
      this.el.movelistModal.classList.toggle('hidden', !open);
      // Dynamically adjust header buttons depending on whether opened from Title Screen or mid-combat
      const closeBtn = document.getElementById('btn-close-movelist');
      const returnBtn = this.el.movelistModal ? this.el.movelistModal.querySelector('.btn-return-title') : null;
      if (closeBtn) {
        closeBtn.innerHTML = this.startOpen
          ? '<span class="ctrl-gp"><span class="xb xb-b">B</span> </span><span class="ctrl-kb"><span class="kb">Esc</span> </span>返回标题'
          : '<span class="ctrl-gp"><span class="xb xb-b">B</span> </span><span class="ctrl-kb"><span class="kb">Esc</span> </span>继续战斗';
      }
      if (returnBtn) {
        returnBtn.style.display = this.startOpen ? 'none' : '';
      }
      this._updateMobileOverlayVisibility();
      if (open && this.cb.onModalOpen) this.cb.onModalOpen();
      this.syncGamepadFocus(true);
      if (wasOpen && !open) this._notifyCombatResumeIfClear();
    }

    toggleMoveList() {
      this.setMoveListOpen(!this.movelistOpen);
    }

    setSandboxOpen(open) {
      const wasOpen = this.sandboxOpen;
      this.sandboxOpen = open;
      this.el.sandboxPanel.classList.toggle('hidden', !open);
      this._updateMobileOverlayVisibility();
      if (open && this.cb.onModalOpen) this.cb.onModalOpen();
      this.syncGamepadFocus(true);
      if (wasOpen && !open) this._notifyCombatResumeIfClear();
    }

    toggleSandbox() {
      this.setSandboxOpen(!this.sandboxOpen);
    }

    setGameOver(open, player) {
      const wasOpen = this.gameoverOpen;
      this.gameoverOpen = open;
      this.el.gameoverOverlay.classList.toggle('hidden', !open);
      if (open && player && this.el.goSummary) {
        this.el.goSummary.textContent =
          `得分 Karma: ${player.karma.toLocaleString()}  ·  击杀: ${player.kills}  ·  灭却 OT: ${player.otCount}  ·  饭纲落: ${player.izunaCount}`;
        if (this.cb.onModalOpen) this.cb.onModalOpen();
      }
      this._updateMobileOverlayVisibility();
      this.syncGamepadFocus(true);
      if (wasOpen && !open) this._notifyCombatResumeIfClear();
    }

    update(player, director, essenceSys, projectiles, input, fps) {
      // 1. Authentic NG2 Dual-Layer Red/White HP Bar
      const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
      const recPct = Math.max(hpPct, Math.min(100, (player.recoverableCap / player.maxHp) * 100));
      const redLostPct = Math.max(0, 100 - recPct);

      this.el.hpCurrent.style.width = hpPct.toFixed(1) + '%';
      this.el.hpCurrent.classList.toggle('low', hpPct < 30);
      this.el.hpWhite.style.width = recPct.toFixed(1) + '%';
      this.el.hpRedCap.style.width = redLostPct.toFixed(1) + '%';
      this.el.guardFill.style.width = Math.max(0, Math.min(100, player.guardMeter)).toFixed(1) + '%';
      this.el.guardFill.classList.toggle('hot', player.guardHits >= 5);
      if (this.el.guardPips) {
        for (let i = 0; i < this.el.guardPips.length; i++) {
          this.el.guardPips[i].classList.toggle('used', i < player.guardHits);
        }
      }
      if (this.el.guardCountLabel) {
        const rem = Math.max(0, player.maxGuardHits - player.guardHits);
        this.el.guardCountLabel.textContent = `防 ${rem}/${player.maxGuardHits}`;
        this.el.guardCountLabel.classList.toggle('danger', player.guardHits >= 6);
      }

      const guardLock = player.isHoldingGuardForEssence() && essenceSys.orbs.length > 0;
      this.el.guardLockTag.classList.toggle('active', guardLock);

      // 2. Ninpo Ki Orbs
      for (let i = 0; i < this.el.kiOrbs.length; i++) {
        this.el.kiOrbs[i].classList.toggle('filled', player.infiniteKi || i < player.ki);
      }

      // 3. Telemetry
      const diffLabel = director.getDiffConfig().label;
      this.el.wavePill.textContent =
        director.mode === 'WAVE'
          ? `第 ${director.wave} 波 · ${diffLabel}`
          : director.mode === 'TRAINING'
            ? `🎯 训练模式 (打木桩 · 敌人不攻击)`
            : `自由演武沙盒 · ${diffLabel}`;

      const trainTip = document.getElementById('training-badge');
      if (trainTip) {
        trainTip.classList.toggle('visible', director.mode === 'TRAINING');
        if (director.mode === 'TRAINING') {
          const mvInfo = player.move
            ? `当前招式: ${player.move.name} · 原版断肢率 ${Math.round((player.move.delimbRate || 0) * 100)}%`
            : '木桩不攻击 · 自动复活与补魂 · 北墙木桩可练断头摔撞墙断肢';
          trainTip.textContent = `🎯 ${mvInfo}`;
        }
      }
      this.el.karmaVal.textContent = player.karma.toLocaleString();
      this.el.aliveVal.textContent = String(director.getAliveCount());
      this.el.delimbVal.textContent = String(director.getDelimbedCount());
      this.el.killsVal.textContent = String(player.kills);
      this.el.otVal.textContent = String(player.otCount);
      this.el.izunaVal.textContent = String(player.izunaCount);

      const devLabel = input.platformMode === 'MOBILE'
        ? '📱 手机触屏模式'
        : input.inputMode === 'GAMEPAD'
          ? (input.gamepadConnected ? '🎮 电脑 · 手柄 (已连接)' : '🎮 电脑 · 手柄 (请按手柄唤醒)')
          : (input.pointerLocked ? '⌨ 电脑 · 键鼠 (视角已锁定)' : '⌨ 电脑 · 键鼠 (点击锁定视角)');
      this.el.deviceFps.textContent = `${devLabel}  |  ${Math.round(fps)} FPS`;

      // 4. Combo Counter
      if (player.comboCount >= 2) {
        this.el.comboWrap.classList.add('visible');
        this.el.comboNum.textContent = String(player.comboCount);
      } else {
        this.el.comboWrap.classList.remove('visible');
      }

      // 5. Technique Callout Banner
      if (player.techBanner.timer > 0) {
        this.el.techBanner.classList.add('visible');
        this.el.techTitle.textContent = player.techBanner.text;
        this.el.techTitle.style.color = player.techBanner.color;
        this.el.techSub.textContent = player.techBanner.sub;
      } else {
        this.el.techBanner.classList.remove('visible');
      }

      // 6. Wave Banner
      if (director.waveAnnounceTimer > 0) {
        this.el.waveBanner.classList.add('visible');
        this.el.waveBanner.textContent = director.waveAnnounceText;
      } else {
        this.el.waveBanner.classList.remove('visible');
      }

      // 7. Critical Combat Alerts (OT Prompt / Parry Follow-up / IS Tag Warning / Grab Escape)
      const otReady = !player.isDead() && player.state !== 'OT' && player.findDelimbedOTTarget(director.enemies) !== null;
      this.el.alertOT.classList.toggle('visible', otReady);

      if (this.el.alertParry) {
        this.el.alertParry.classList.toggle('visible', !player.isDead() && player.state === 'PARRY_SUCCESS');
      }

      const isWarn = projectiles.getPlayerISWarning();
      this.el.alertIS.classList.toggle('visible', isWarn.count > 0);
      if (isWarn.count > 0) {
        const dodgeKey = input.platformMode === 'MOBILE'
          ? '防御+摇杆里风 / Y灭却'
          : (input.inputMode === 'KEYBOARD' ? 'Shift里风 / 右键灭却' : 'RT里风 / Y灭却');
        this.el.alertIS.textContent =
          isWarn.count > 1
            ? `⚠ 爆标粘身 ×${isWarn.count}！立即用 ${dodgeKey} / 绝技 无敌帧躲爆！`
            : `⚠ 爆标粘身！用 ${dodgeKey} / 饭纲落 无敌帧穿爆炸！`;
      }

      const grabbed = player.state === 'GRABBED';
      this.el.alertGrab.classList.toggle('visible', grabbed);
      if (grabbed) {
        this.el.grabFill.style.width = Math.min(100, player.grabEscapeProgress * 100).toFixed(1) + '%';
      }

      // 8. Live Input History Strip
      const histKey = input.history.slice(0, 8).map((h) => h.label + h.kind).join('|');
      if (histKey !== this._lastHistKey) {
        this._lastHistKey = histKey;
        this.el.inputHistory.innerHTML = input.history
          .slice(0, 8)
          .reverse()
          .map((h) => `<span class="in-chip ${h.kind === 'tech' ? 'tech' : ''}">${h.label}</span>`)
          .join('');
      }
    }
  }

  NG2.HUDController = HUDController;
})(window);

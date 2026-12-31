/**
 * NG2 Rebuilt - Organic Acoustic Foley Engine + Original Ryu Hayabusa Voice & SFX Pack Importer
 *
 * ZERO electronic sine-beeps, ZERO chiptune buzzers, ZERO robotic synthetic voices!
 * - Built-in sounds use strictly organic filtered air-turbulence Foley, damped tempered-steel
 *   blade resonance, heavy sub-bass acoustic drums/impacts, and wooden/flint transients.
 * - Supports instant 1-click import of:
 *   1) Original Ryu Hayabusa Voice Pack (e.g. Hideyuki Hori JP / ENG battle shouts from
 *      DOA5LR/DOA6 Sounds Resource or NG2 Ryu Battle Effects — ZERO renaming required!)
 *   2) Full Original NG2 SFX Pack (auto-matched by filename or loaded from ./assets/sfx/)
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});

  const SFX_SLOTS = [
    { key: 'slash_light',    match: ['slash_light', 'light_slash', 'whoosh_light', 'swing_l', 'sw_l'] },
    { key: 'slash_heavy',    match: ['slash_heavy', 'heavy_slash', 'whoosh_heavy', 'swing_h', 'sw_h', 'cleave'] },
    { key: 'hit_flesh',      match: ['hit_flesh', 'flesh', 'blood_hit', 'cut', 'slice', 'impact'] },
    { key: 'delimb',         match: ['delimb', 'dismember', 'sever', 'limb', 'gore', 'crunch'] },
    { key: 'ot_execute',     match: ['ot_execute', 'obliteration', 'ot_', 'finish', 'exec'] },
    { key: 'guard_clang',    match: ['guard_clang', 'block', 'parry', 'clang', 'steel'] },
    { key: 'counter',        match: ['counter', 'deflect', 'perfect'] },
    { key: 'guard_break',    match: ['guard_break', 'shatter', 'break'] },
    { key: 'flying_swallow', match: ['flying_swallow', 'swallow', 'feiyan', 'dash_slash'] },
    { key: 'izuna_slam',     match: ['izuna', 'slam', 'drop', 'crash', 'quake'] },
    { key: 'shuriken',       match: ['shuriken', 'kunai', 'throw', 'star'] },
    { key: 'dodge',          match: ['dodge', 'reverse_wind', 'roll', 'dash', 'evade'] },
    { key: 'jump',           match: ['jump', 'wind_path', 'wind_run', 'stomp', 'leap'] },
    { key: 'essence',        match: ['essence', 'orb', 'soul', 'chime', 'absorb'] },
    { key: 'ut_charge1',     match: ['ut_charge1', 'et_charge', 'charge1', 'ut1'] },
    { key: 'ut_charge2',     match: ['ut_charge2', 'ut_charge', 'charge2', 'ut2'] },
    { key: 'ut_release',     match: ['ut_release', 'ut_boom', 'gleam', 'ultimate'] },
    { key: 'is_stick',       match: ['is_stick', 'stick', 'pin'] },
    { key: 'is_beep',        match: ['is_beep', 'beep', 'fuse', 'tick'] },
    { key: 'is_explode',     match: ['is_explode', 'explosion', 'explode', 'boom', 'bomb'] },
    { key: 'bow_release',    match: ['bow', 'arrow'] },
    { key: 'grab_warn',      match: ['grab', 'warn', 'alert', 'danger'] },
    { key: 'ninpo',          match: ['ninpo', 'inferno', 'fire', 'dragon'] },
    { key: 'ryu_kiai',       match: ['ryu', 'hayabusa', 'kiai', 'shout', 'voice', 'yell', 'attack', 'atk', 'vo_'] },
    { key: 'ryu_heavy_kiai', match: ['izuna_vo', 'ut_vo', 'heavy_vo', 'roar', 'scream', 'special'] },
    { key: 'player_hurt',    match: ['hurt', 'pain', 'damage', 'grunt', 'dmg'] },
    { key: 'wave_clear',     match: ['wave', 'clear', 'victory', 'hyoshigi'] },
    { key: 'bgm',            match: ['bgm', 'music', 'theme', 'ost', 'track'] },
  ];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.dryBus = null;
      this.reverbBus = null;
      this.convolver = null;
      this.shaper = null;

      this.customBuffers = new Map();
      this.bakedBuffers = new Map();
      this.bgmSource = null;
      this.bgmGain = null;
      this._activeVoiceNode = null;
      this._lastVoiceAt = 0;

      this.muted = false;
      this.bgmEnabled = true; // Extracted video BGM plays by default!
      this.bgmVolume = 0.48;
      this.masterVolume = 0.80;
      this._bgmAudioEl = null;
      this._bgmStarted = false;
      this._autoLoadAttempted = false;
      this.onCustomLoaded = null;
    }

    _ensureBgmElement() {
      if (this._bgmAudioEl) return this._bgmAudioEl;
      const el = document.getElementById('bgm-audio') || new Audio('./assets/bgm/bgm.m4a');
      el.loop = true;
      el.preload = 'auto';
      el.volume = (this.muted || !this.bgmEnabled) ? 0 : this.bgmVolume;
      this._bgmAudioEl = el;
      return el;
    }

    startBgmIfEnabled() {
      if (this.customBuffers.has('bgm')) {
        if (this.bgmEnabled && !this.bgmSource) this._startCustomBgm();
        return;
      }
      const el = this._ensureBgmElement();
      el.volume = (this.muted || !this.bgmEnabled) ? 0 : this.bgmVolume;
      if (this.bgmEnabled && !this.muted && el.paused) {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        this._bgmStarted = true;
      }
    }

    stopBgm() {
      this._bgmStarted = false;
      if (this._bgmAudioEl) {
        try {
          this._bgmAudioEl.pause();
          this._bgmAudioEl.currentTime = 0;
        } catch (_) {}
      }
      if (this.bgmSource) {
        try { this.bgmSource.stop(); } catch (_) {}
        this.bgmSource = null;
      }
    }

    setBgmVolume(v) {
      this.bgmVolume = Math.max(0, Math.min(1, v));
      if (this._bgmAudioEl) {
        this._bgmAudioEl.volume = (this.muted || !this.bgmEnabled) ? 0 : this.bgmVolume;
      }
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? this.bgmVolume : 0, this.ctx.currentTime, 0.05);
      }
    }

    unlock(autoStartBgm = false) {
      if (autoStartBgm) this.startBgmIfEnabled();
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();

        this.shaper = this.ctx.createWaveShaper();
        const curve = new Float32Array(2048);
        for (let i = 0; i < 2048; i++) {
          const x = (i / 1024) - 1;
          curve[i] = Math.tanh(x * 1.35);
        }
        this.shaper.curve = curve;

        this.comp = this.ctx.createDynamicsCompressor();
        this.comp.threshold.value = -8;
        this.comp.knee.value = 10;
        this.comp.ratio.value = 3.5;
        this.comp.attack.value = 0.002;
        this.comp.release.value = 0.11;

        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.masterVolume;

        this.dryBus = this.ctx.createGain();
        this.dryBus.gain.value = 0.92;

        // Crisp reflective Stone Dojo reverb (bright, airy, zero mud!)
        this.convolver = this.ctx.createConvolver();
        this.convolver.buffer = this._buildDojoReverbIR(0.68);
        this.reverbBus = this.ctx.createGain();
        this.reverbBus.gain.value = 0.20;

        this.dryBus.connect(this.shaper);
        this.convolver.connect(this.reverbBus);
        this.reverbBus.connect(this.shaper);
        this.shaper.connect(this.comp);
        this.comp.connect(this.master);
        this.master.connect(this.ctx.destination);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmEnabled ? 0.34 : 0.0;
        this.bgmGain.connect(this.master);

        this._bakeOrganicFoleyBuffers();
        this._tryAutoloadAssetsFolder();
      } catch (err) {
        console.warn('Web Audio init skipped:', err);
        this.ctx = null;
      }
    }

    _buildDojoReverbIR(seconds) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * seconds);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const env = Math.pow(1 - t, 3.4) * (i < sr * 0.008 ? i / (sr * 0.008) : 1);
          const n = Math.random() * 2 - 1;
          lp = lp * 0.48 + n * 0.52; // Brighter crisp stone reflection!
          d[i] = lp * env * 0.65;
        }
      }
      return buf;
    }

    /**
     * Crisp High-Impact Organic Acoustic Foley Buffers:
     * - Razor-sharp katana air-cut whips (bright high-mid focus, zero mud)
     * - Gleaming forged-steel katana clashes & counter rings
     * - Visceral 3-layer Flesh Cleave + High-Definition Wet Arterial Blood-Splatter Spray + Punchy Sub-Thud!
     */
    _bakeOrganicFoleyBuffers() {
      const sr = this.ctx.sampleRate;

      const makeBuf = (dur, fn) => {
        const len = Math.floor(sr * dur);
        const buf = this.ctx.createBuffer(2, len, sr);
        for (let ch = 0; ch < 2; ch++) {
          const d = buf.getChannelData(ch);
          const st = { lp1: 0, lp2: 0, lp3: 0, prev: 0, prev2: 0, dropEnv: 0 };
          for (let i = 0; i < len; i++) {
            d[i] = fn(i / sr, dur, ch, st, i);
          }
        }
        return buf;
      };

      // 1. Razor-Crisp Katana Air-Slice Whoosh (bright steel-edge whip!)
      const buildAirWhip = (dur, fLow, fHigh, edgeCrisp, lowBody) =>
        makeBuf(dur, (t, d, ch, st) => {
          const u = t / d;
          const env = Math.pow(Math.sin(Math.min(1, u) * Math.PI), 1.25) * Math.exp(-u * 1.3);
          const wn = Math.random() * 2 - 1;
          const hp = wn - st.prev; st.prev = wn;

          const fc = fLow + (fHigh - fLow) * Math.sin(u * Math.PI * 0.72);
          const a1 = Math.min(0.95, (2 * Math.PI * fc) / sr);
          const a2 = Math.min(0.95, (2 * Math.PI * (fc * 0.42)) / sr);
          st.lp1 += a1 * (wn - st.lp1);
          st.lp2 += a2 * (st.lp1 - st.lp2);
          const whoosh = (st.lp1 - st.lp2) * 3.4;

          // Razor-crisp katana blade slicing air sheen (high-passed crisp edge!)
          const bladeSheen = hp * Math.exp(-Math.pow((u - 0.24) * 5.2, 2)) * edgeCrisp;

          st.lp3 += 0.03 * (wn - st.lp3);
          const bassAir = st.lp3 * lowBody * 2.4;
          return Math.tanh((whoosh + bladeSheen + bassAir) * env * 1.22);
        });

      this.bakedBuffers.set('slash_light', buildAirWhip(0.135, 1350, 4800, 0.72, 0.16));
      this.bakedBuffers.set('slash_heavy', buildAirWhip(0.225, 760, 3200, 0.85, 0.62));
      this.bakedBuffers.set('flying_swallow', buildAirWhip(0.25, 1650, 5800, 1.05, 0.40));
      this.bakedBuffers.set('dodge', buildAirWhip(0.145, 650, 2200, 0.35, 0.48));
      this.bakedBuffers.set('jump', buildAirWhip(0.13, 850, 2600, 0.30, 0.38));
      this.bakedBuffers.set('shuriken', buildAirWhip(0.075, 2600, 6800, 0.85, 0.08));

      // 2. Gleaming Forged-Steel Katana Clash & Counter Ring (super crisp, bright!)
      const buildMetalClash = (dur, baseF, decayScale) =>
        makeBuf(dur, (t, d, ch, st) => {
          const modes = [
            [1.000, 0.30, 11.5],
            [2.756, 0.32, 14.5],
            [4.120, 0.26, 19.0],
            [5.890, 0.22, 25.0],
            [8.410, 0.16, 32.0],
          ];
          const det = ch === 0 ? 1.0 : 1.0055;
          let ring = 0;
          for (let m = 0; m < modes.length; m++) {
            ring += Math.sin(2 * Math.PI * baseF * modes[m][0] * det * t) * modes[m][1] * Math.exp(-t * modes[m][2] / decayScale);
          }
          // Ultra-crisp 4ms forged-steel spark impact click!
          const wn = Math.random() * 2 - 1;
          const hp = wn - st.prev; st.prev = wn;
          const sparkClick = hp * Math.exp(-t * 290) * 1.85;
          const edgeZing = Math.sin(2 * Math.PI * 5200 * det * t) * Math.exp(-t * 52) * 0.28;
          return Math.tanh((ring * 0.78 + sparkClick + edgeZing) * 1.15);
        });

      this.bakedBuffers.set('guard_clang', buildMetalClash(0.26, 1380, 1.05));
      this.bakedBuffers.set('counter', buildMetalClash(0.46, 1680, 1.85));

      // 3. Visceral Katana Flesh-Cleave + ULTRA-DISTINCT Wet Flesh-Tearing & Bone-Snapping Delimb!
      const buildFleshCut = (dur, isDelimb) =>
        makeBuf(dur, (t, d, ch, st) => {
          const wn = Math.random() * 2 - 1;
          const hp = wn - st.prev;
          const hp2 = hp - st.prev2;
          st.prev = wn;
          st.prev2 = hp;

          // Layer A: Razor steel entry cut (0..22ms crisp *TCHK-SHING!*)
          const razorCut = hp2 * Math.exp(-t * (isDelimb ? 58 : 135)) * (isDelimb ? 1.65 : 1.15);
          const steelBite = Math.sin(2 * Math.PI * (3350 + ch * 175) * t) * Math.exp(-t * (isDelimb ? 68 : 95)) * (isDelimb ? 0.45 : 0.34);

          // Layer B: Tight punchy kinetic meat thud
          const punchF = (isDelimb ? 210 : 165) * Math.exp(-t * 22) + 38;
          const punch = Math.sin(2 * Math.PI * punchF * t) * Math.exp(-t * (isDelimb ? 10.5 : 24)) * (isDelimb ? 1.05 : 0.62);

          // Layer C: Wet arterial blood spray & splatter droplets
          if (t > 0.008 && Math.random() < (isDelimb ? 0.045 : 0.016)) {
            st.dropEnv = Math.min(1.0, st.dropEnv + 0.62 + Math.random() * 0.45);
          }
          st.dropEnv *= 0.986;

          const sprayGate = Math.min(1, Math.max(0, (t - 0.006) / 0.010)) * Math.exp(-t * (isDelimb ? 4.4 : 14.0));
          st.lp1 += 0.44 * (wn - st.lp1);
          st.lp2 += 0.13 * (st.lp1 - st.lp2);
          const liquidBand = (st.lp1 - st.lp2) * (1.2 + st.dropEnv * 3.4);
          const bloodSpray = liquidBand * sprayGate * (isDelimb ? 3.8 : 2.3);

          // Layer D (DELIMB ONLY!): Unmistakable Triple Bone-Snap Crack + Fibrous Wet Flesh-Tearing Rip (*KRACK-SHLLK-RRRRIP!*)
          let goreTear = 0;
          if (isDelimb) {
            // Triple staggered bone-fracture cracks at 12ms, 34ms, 58ms (sharp woody/crunchy snaps!)
            const b1 = Math.exp(-Math.abs(t - 0.012) * 340) * (hp * 2.4 + Math.sin(2 * Math.PI * (1280 + ch * 90) * t) * 0.85);
            const b2 = Math.exp(-Math.abs(t - 0.034) * 310) * (hp2 * 2.6 + Math.sin(2 * Math.PI * (1740 - ch * 110) * t) * 0.92);
            const b3 = Math.exp(-Math.abs(t - 0.058) * 260) * (hp * 2.1 + Math.sin(2 * Math.PI * (960 + ch * 70) * t) * 0.78);
            const boneCrunch = (b1 + b2 + b3) * 1.18;

            // Thick fibrous wet flesh-ripping tear (20ms..320ms): jagged tendon modulation + wet squelch sweep!
            const tearWin = Math.min(1, Math.max(0, (t - 0.018) / 0.022)) * Math.exp(-Math.max(0, t - 0.035) * 6.8);
            const fiberMod = 0.55 + 0.45 * Math.sin(2 * Math.PI * (54 + 38 * Math.sin(t * 28)) * t);
            const squelchF = 380 + 1350 * Math.exp(-Math.max(0, t - 0.02) * 9.5) + 260 * Math.sin(t * 145);
            const aS = Math.min(0.92, (2 * Math.PI * squelchF) / sr);
            st.lp3 += aS * (wn - st.lp3);
            const ripTexture = (st.lp1 - st.lp3) * fiberMod * 4.2 + st.lp3 * Math.sin(2 * Math.PI * 195 * t) * 1.6;
            const wetTear = ripTexture * tearWin;

            goreTear = boneCrunch + wetTear;
          }

          return Math.tanh((razorCut + steelBite + punch + bloodSpray + goreTear) * (isDelimb ? 1.38 : 1.24));
        });

      this.bakedBuffers.set('hit_flesh', buildFleshCut(0.20, false));
      this.bakedBuffers.set('delimb', buildFleshCut(0.58, true));

      // 3b. Dedicated Obliteration Technique (OT / 处决) Multi-Stage Cinematic SFX Buffers!
      // (a) OT Activation: Chilling forged-blade draw ring + cinematic sub-bass focus drop + dash whip!
      this.bakedBuffers.set('ot_start', makeBuf(0.38, (t, d, ch, st) => {
        const wn = Math.random() * 2 - 1;
        const hp = wn - st.prev; st.prev = wn;
        const det = ch === 0 ? 1.0 : 1.006;
        // Razor unsheathe steel shimmer (*SHIIING!*)
        const shing = (
          Math.sin(2 * Math.PI * 2460 * det * t) * 0.42 * Math.exp(-t * 9.0) +
          Math.sin(2 * Math.PI * 4180 * det * t) * 0.34 * Math.exp(-t * 13.0) +
          Math.sin(2 * Math.PI * 6320 * det * t) * 0.22 * Math.exp(-t * 18.0)
        ) * Math.min(1, t / 0.014);
        // Sub-bass execution lock-on drop
        const subF = 118 * Math.exp(-t * 9.5) + 36;
        const subDrop = Math.sin(2 * Math.PI * subF * t) * Math.exp(-t * 7.2) * 0.82;
        // Dash air cut
        st.lp1 += 0.26 * (wn - st.lp1);
        const dash = (st.lp1 * 2.2 + hp * 0.75) * Math.exp(-t * 14.0);
        return Math.tanh((shing + subDrop + dash) * 1.25);
      }));

      // (b) OT Intermediate Piercing / Impale / Rip Strike (*SCHLUK-CRUNCH!*)
      this.bakedBuffers.set('ot_impale', makeBuf(0.42, (t, d, ch, st) => {
        const wn = Math.random() * 2 - 1;
        const hp = wn - st.prev;
        const hp2 = hp - st.prev2;
        st.prev = wn; st.prev2 = hp;
        const stab = hp2 * Math.exp(-t * 68) * 1.7 + Math.sin(2 * Math.PI * (2950 + ch * 140) * t) * Math.exp(-t * 62) * 0.45;
        const ribCrunch = Math.exp(-Math.abs(t - 0.020) * 280) * (hp * 2.5 + Math.sin(2 * Math.PI * 1120 * t) * 0.9);
        const bodyPunch = Math.sin(2 * Math.PI * (195 * Math.exp(-t * 20) + 42) * t) * Math.exp(-t * 12) * 0.98;
        const ripEnv = Math.min(1, Math.max(0, (t - 0.014) / 0.018)) * Math.exp(-t * 7.5);
        st.lp1 += 0.40 * (wn - st.lp1);
        st.lp2 += 0.12 * (st.lp1 - st.lp2);
        const wetMeat = (st.lp1 - st.lp2) * (1.8 + 1.4 * Math.sin(t * 240)) * ripEnv * 2.8;
        return Math.tanh((stab + ribCrunch + bodyPunch + wetMeat) * 1.32);
      }));

      // (c) OT Lethal Finisher / Decapitation (*SHWIIING + HEAVY SPINAL SEVER + ARTERIAL FOUNTAIN + SUB BOOM!*)
      this.bakedBuffers.set('ot_execute', makeBuf(0.80, (t, d, ch, st) => {
        const wn = Math.random() * 2 - 1;
        const hp = wn - st.prev;
        const hp2 = hp - st.prev2;
        st.prev = wn; st.prev2 = hp;
        const det = ch === 0 ? 1.0 : 1.005;

        // Supersonic Dragon Sword flash-cut + ringing forged steel harmonic
        const bladeFlash = hp2 * Math.exp(-t * 48) * 1.85;
        const bladeRing = (
          Math.sin(2 * Math.PI * 1840 * det * t) * 0.36 * Math.exp(-t * 6.5) +
          Math.sin(2 * Math.PI * 3690 * det * t) * 0.28 * Math.exp(-t * 9.5) +
          Math.sin(2 * Math.PI * 5780 * det * t) * 0.18 * Math.exp(-t * 14.0)
        );

        // Brutal spinal-bone & flesh sever crunch (16ms & 44ms)
        const c1 = Math.exp(-Math.abs(t - 0.016) * 260) * (hp * 2.6 + Math.sin(2 * Math.PI * 1420 * t) * 1.0);
        const c2 = Math.exp(-Math.abs(t - 0.044) * 220) * (hp2 * 2.8 + Math.sin(2 * Math.PI * 980 * t) * 0.95);
        const tearEnv = Math.min(1, Math.max(0, (t - 0.020) / 0.024)) * Math.exp(-Math.max(0, t - 0.04) * 4.8);
        st.lp1 += 0.42 * (wn - st.lp1);
        st.lp2 += 0.11 * (st.lp1 - st.lp2);
        const fleshRip = (st.lp1 - st.lp2) * (1.8 + 1.5 * Math.sin(t * 190)) * tearEnv * 3.1;

        // Massive cinematic sub-bass execution drop (chest punch!)
        const subF = 142 * Math.exp(-t * 11.5) + 32;
        const subBoom = Math.sin(2 * Math.PI * subF * t) * Math.exp(-t * 4.5) * 1.15;

        // Pressurized arterial blood geyser spray tail (40ms..780ms)
        if (t > 0.035 && Math.random() < 0.05) {
          st.dropEnv = Math.min(1.0, st.dropEnv + 0.65);
        }
        st.dropEnv *= 0.985;
        const gushEnv = Math.min(1, Math.max(0, (t - 0.035) / 0.03)) * Math.exp(-t * 3.2);
        const gush = (st.lp1 - st.lp2) * (1.0 + st.dropEnv * 3.2) * gushEnv * 2.4;

        return Math.tanh((bladeFlash + bladeRing + c1 + c2 + fleshRip + subBoom + gush) * 1.35);
      }));

      // 4. Deep Earth / Seismic Slam & Fire-Powder Detonation
      const buildEarthImpact = (dur, isBlast) =>
        makeBuf(dur, (t, d, ch, st) => {
          const wn = Math.random() * 2 - 1;
          const hp = wn - st.prev; st.prev = wn;
          st.lp1 += (isBlast ? 0.08 : 0.055) * (wn - st.lp1);
          const rumble = st.lp1 * Math.exp(-t * (isBlast ? 4.6 : 5.5)) * 2.9;
          const sub = Math.sin(2 * Math.PI * ((isBlast ? 115 : 102) * Math.exp(-t * 14) + 30) * t) * Math.exp(-t * 5.2) * 0.96;
          const crack = hp * Math.exp(-t * 110) * 1.25;
          return Math.tanh((sub + rumble + crack) * 1.25);
        });

      this.bakedBuffers.set('izuna_slam', buildEarthImpact(0.60, false));
      this.bakedBuffers.set('is_explode', buildEarthImpact(0.56, true));
      this.bakedBuffers.set('ut_release', buildEarthImpact(0.42, true));

      // 5. Crisp Wind Vortex Rush for UT Charge & Essence Absorption
      this.bakedBuffers.set('ut_charge1', buildAirWhip(0.32, 480, 2100, 0.55, 0.85));
      this.bakedBuffers.set('ut_charge2', buildAirWhip(0.40, 680, 3200, 0.78, 1.05));
      this.bakedBuffers.set('essence', buildAirWhip(0.18, 1500, 4400, 0.65, 0.20));

      // 6. Crisp Mechanical Flint-Fuse Spark Click for IS Countdown
      this.bakedBuffers.set('is_beep', makeBuf(0.048, (t, d, ch, st) => {
        const wn = Math.random() * 2 - 1;
        const hp = wn - st.prev; st.prev = wn;
        const spark = hp * Math.exp(-t * 165) * 0.95;
        const tick = Math.sin(2 * Math.PI * 2850 * t) * Math.exp(-t * 180) * 0.26;
        return Math.tanh((spark + tick) * 1.15);
      }));

      // 7. Crisp Japanese Hyoshigi Wooden Clappers (Wave Clear)
      this.bakedBuffers.set('wave_clear', makeBuf(0.40, (t, d, ch, st) => {
        const wn = Math.random() * 2 - 1;
        st.lp1 += 0.42 * (wn - st.lp1);
        const c1 = Math.exp(-t * 62) * (Math.sin(2 * Math.PI * 1640 * t) * 0.55 + st.lp1 * 0.72);
        const t2 = Math.max(0, t - 0.15);
        const c2 = t > 0.15 ? Math.exp(-t2 * 58) * (Math.sin(2 * Math.PI * 1820 * t2) * 0.65 + st.lp1 * 0.72) : 0;
        return Math.tanh((c1 + c2) * 1.15);
      }));
    }

    /**
     * Smoothly trim MP3 lead-in frame (26ms) and apply cosine fade-in/out so sliced clips have ZERO clicks!
     */
    _polishDecodedBuffer(buf) {
      if (!this.ctx || !buf) return buf;
      const sr = buf.sampleRate;
      const trimStart = Math.min(Math.floor(sr * 0.026), Math.floor(buf.length * 0.12));
      const newLen = Math.max(1, buf.length - trimStart);
      const out = this.ctx.createBuffer(buf.numberOfChannels, newLen, sr);
      const fadeIn = Math.min(Math.floor(sr * 0.012), Math.floor(newLen * 0.15));
      const fadeOut = Math.min(Math.floor(sr * 0.045), Math.floor(newLen * 0.25));

      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const src = buf.getChannelData(ch);
        const dst = out.getChannelData(ch);
        for (let i = 0; i < newLen; i++) {
          let v = src[i + trimStart];
          if (i < fadeIn) {
            v *= 0.5 - 0.5 * Math.cos((i / fadeIn) * Math.PI);
          } else if (i >= newLen - fadeOut) {
            const k = (newLen - 1 - i) / Math.max(1, fadeOut);
            v *= 0.5 - 0.5 * Math.cos(k * Math.PI);
          }
          dst[i] = v;
        }
      }
      return out;
    }

    async _tryAutoloadAssetsFolder() {
      if (this._autoLoadAttempted || !this.ctx) return;
      this._autoLoadAttempted = true;
      if (window.location.protocol === 'file:') return;

      // Probe any user-placed single-slot overrides (<slot>.wav/.ogg/.mp3) in ./assets/sfx/
      let loaded = 0;
      const exts = ['wav', 'ogg', 'mp3'];
      const tasks = SFX_SLOTS.map(async (slot) => {
        for (const ext of exts) {
          try {
            const resp = await fetch(`./assets/sfx/${slot.key}.${ext}`, { cache: 'no-cache' });
            if (!resp.ok) continue;
            const arr = await resp.arrayBuffer();
            const rawBuf = await this.ctx.decodeAudioData(arr);
            this._registerCustomBuffer(slot.key, rawBuf);
            loaded++;
            break;
          } catch (_) {}
        }
      });

      await Promise.all(tasks);
      if (loaded > 0 && this.onCustomLoaded) {
        this.onCustomLoaded(this.getLoadedSlotSummary());
      }
    }

    /**
     * Import local original NG2 audio files OR Ryu Hayabusa voice packs!
     * mode = 'auto' (match by filename) | 'ryu_voice' (map EVERY imported clip directly to Ryu's battle shouts!)
     */
    async importLocalFiles(fileList, mode = 'auto') {
      this.unlock();
      if (!this.ctx || !fileList || fileList.length === 0) return { count: 0, voiceCount: 0, matched: [] };
      let count = 0;
      let voiceCount = 0;
      const matched = [];

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const lower = file.name.toLowerCase();
        if (!/\.(wav|ogg|mp3|m4a|flac|webm)$/.test(lower)) continue;

        let slotKey = null;
        if (mode === 'ryu_voice') {
          // Every file in a Ryu Hayabusa voice pack (DOA5/DOA6/NG2 numbered clips!) maps directly!
          if (/hurt|dmg|pain|ko|death|die/.test(lower)) slotKey = 'player_hurt';
          else if (/izuna|ut|ninpo|heavy|roar|scream|super/.test(lower)) slotKey = 'ryu_heavy_kiai';
          else slotKey = 'ryu_kiai';
        } else {
          for (let s = 0; s < SFX_SLOTS.length; s++) {
            const sl = SFX_SLOTS[s];
            if (lower.startsWith(sl.key) || sl.match.some((m) => lower.includes(m))) {
              slotKey = sl.key;
              break;
            }
          }
        }
        if (!slotKey) continue;

        try {
          const arr = await file.arrayBuffer();
          const buf = await this.ctx.decodeAudioData(arr);
          this._registerCustomBuffer(slotKey, buf);
          count++;
          if (slotKey === 'ryu_kiai' || slotKey === 'ryu_heavy_kiai') voiceCount++;
          matched.push(`${file.name} → ${slotKey}`);
          if (slotKey === 'bgm') {
            this.setBgmEnabled(true);
            this._startCustomBgm();
          }
        } catch (e) {
          console.warn('Could not decode audio file:', file.name, e);
        }
      }

      if (this.onCustomLoaded) this.onCustomLoaded(this.getLoadedSlotSummary());
      return { count, voiceCount, matched };
    }

    _registerCustomBuffer(slotKey, audioBuf) {
      let arr = this.customBuffers.get(slotKey);
      if (!arr) {
        arr = [];
        this.customBuffers.set(slotKey, arr);
      }
      arr.push(audioBuf);
    }

    getLoadedSlotSummary() {
      let totalFiles = 0;
      for (const arr of this.customBuffers.values()) totalFiles += arr.length;
      const voices =
        (this.customBuffers.get('ryu_kiai')?.length || 0) +
        (this.customBuffers.get('ryu_heavy_kiai')?.length || 0);
      return { slots: this.customBuffers.size, totalFiles, voices };
    }

    _startCustomBgm() {
      if (!this.ctx || !this.bgmEnabled) return;
      const list = this.customBuffers.get('bgm');
      if (!list || list.length === 0) return;
      if (this._bgmAudioEl && !this._bgmAudioEl.paused) {
        try { this._bgmAudioEl.pause(); } catch (_) {}
      }
      if (this.bgmSource) {
        try { this.bgmSource.stop(); } catch (_) {}
      }
      const src = this.ctx.createBufferSource();
      src.buffer = list[0];
      src.loop = true;
      src.connect(this.bgmGain);
      src.start();
      this.bgmSource = src;
    }

    setMuted(m) {
      this.muted = m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(m ? 0 : this.masterVolume, this.ctx.currentTime, 0.02);
      }
      if (this._bgmAudioEl) {
        this._bgmAudioEl.volume = (m || !this.bgmEnabled) ? 0 : this.bgmVolume;
      }
    }

    setBgmEnabled(e) {
      this.bgmEnabled = e;
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(e ? this.bgmVolume : 0.0, this.ctx.currentTime, 0.08);
      }
      if (this.customBuffers.has('bgm')) {
        if (e && !this.bgmSource) this._startCustomBgm();
        return;
      }
      const el = this._ensureBgmElement();
      if (e && !this.muted) {
        el.volume = this.bgmVolume;
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } else {
        el.pause();
      }
    }

    _ready() {
      if (!this.ctx || this.muted) return false;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }

    _playSlot(slotKey, gainVal = 0.8, rate = 1.0, reverbSend = 0.28, delay = 0) {
      if (!this._ready()) return;
      let buf = null;
      const custom = this.customBuffers.get(slotKey);
      if (custom && custom.length > 0) {
        buf = custom[Math.floor(Math.random() * custom.length)];
      } else {
        buf = this.bakedBuffers.get(slotKey);
      }
      if (!buf) return;

      const now = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.max(0.5, Math.min(2.0, rate));

      const g = this.ctx.createGain();
      g.gain.value = gainVal;
      src.connect(g);
      g.connect(this.dryBus);

      if (reverbSend > 0.01 && this.convolver) {
        const rg = this.ctx.createGain();
        rg.gain.value = gainVal * reverbSend;
        src.connect(rg);
        rg.connect(this.convolver);
      }
      src.start(now);
    }

    _playRyuShout(heavy = false, gain = 0.90, forceInterrupt = false) {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      // Prevent overlapping chorus while letting major finishers interrupt cleanly!
      if (!forceInterrupt && now - this._lastVoiceAt < 0.28) return;

      let list = (heavy && this.customBuffers.has('ryu_heavy_kiai'))
        ? this.customBuffers.get('ryu_heavy_kiai')
        : this.customBuffers.get('ryu_kiai');
      if (!list || list.length === 0) return;

      if (forceInterrupt && this._activeVoiceNode) {
        try { this._activeVoiceNode.stop(); } catch (_) {}
      }

      const buf = list[Math.floor(Math.random() * list.length)];
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.96 + Math.random() * 0.08;

      const g = this.ctx.createGain();
      g.gain.value = gain;
      src.connect(g);
      g.connect(this.dryBus);
      if (this.convolver) {
        const rg = this.ctx.createGain();
        rg.gain.value = gain * 0.24;
        src.connect(rg);
        rg.connect(this.convolver);
      }
      src.start(now);
      this._activeVoiceNode = src;
      this._lastVoiceAt = now;
    }

    // ==================== PUBLIC COMBAT SFX API ====================
    playSlash(heavy = false, pitchMul = 1.0) {
      const jitter = 0.94 + Math.random() * 0.12;
      this._playSlot(heavy ? 'slash_heavy' : 'slash_light', heavy ? 0.94 : 0.78, pitchMul * jitter, 0.20);
      if (heavy) {
        this._playRyuShout(false, 0.92, false);
      } else if (Math.random() < 0.48) {
        this._playRyuShout(false, 0.74, false);
      }
    }

    playHitFlesh(heavy = false) {
      const jitter = 0.92 + Math.random() * 0.16;
      this._playSlot('hit_flesh', heavy ? 0.98 : 0.78, (heavy ? 0.90 : 1.04) * jitter, 0.14);
    }

    playGuardClang(isCounter = false) {
      const jitter = 0.94 + Math.random() * 0.14;
      this._playSlot(isCounter ? 'counter' : 'guard_clang', isCounter ? 1.0 : 0.88, jitter, isCounter ? 0.42 : 0.24);
      if (isCounter) this._playRyuShout(true, 0.95, true);
    }

    playGuardBreak() {
      this._playSlot('guard_break', 0.9, 0.95, 0.36);
      if (!this.customBuffers.has('guard_break')) {
        this._playSlot('guard_clang', 0.85, 0.65, 0.36);
        this._playSlot('izuna_slam', 0.45, 1.22, 0.20);
      }
    }

    playDelimb() {
      const rate = 0.92 + Math.random() * 0.14;
      this._playSlot('delimb', 1.24, rate, 0.28);
      // Subtle stereo-delayed secondary rip echo for unmistakable visceral flesh-tearing punch!
      this._playSlot('delimb', 0.52, rate * 0.82, 0.22, 0.032);
    }

    playOTStart() {
      this._playSlot('ot_start', 1.08, 0.96 + Math.random() * 0.08, 0.36);
      this._playRyuShout(false, 0.86, true);
    }

    playOTStrike(isRip = false) {
      const jit = 0.94 + Math.random() * 0.12;
      this._playSlot('slash_heavy', 0.72, (isRip ? 0.88 : 1.12) * jit, 0.20);
      this._playSlot(isRip ? 'delimb' : 'ot_impale', 1.12, jit, 0.26, 0.018);
    }

    playOTExecute() {
      this._playSlot('ot_execute', 1.22, 0.98 + Math.random() * 0.06, 0.42);
      this._playSlot('delimb', 0.78, 0.86, 0.24, 0.025);
      this._playRyuShout(true, 1.0, true);
    }

    playFlyingSwallow() {
      this._playSlot('flying_swallow', 0.98, 0.96 + Math.random() * 0.08, 0.28);
      if (!this.customBuffers.has('flying_swallow')) {
        this._playRyuShout(true, 0.95, true);
      }
    }

    playIzunaSpin() {
      this._playSlot('slash_heavy', 0.78, 1.18, 0.30);
      this._playRyuShout(true, 1.0, true);
    }

    playIzunaSlam() {
      this._playSlot('izuna_slam', 1.08, 0.98, 0.45);
    }

    playWindRun() {
      this._playSlot('jump', 0.82, 1.18, 0.22);
      this._playRyuShout(false, 0.72, false);
    }

    playShuriken() {
      this._playSlot('shuriken', 0.58, 0.92 + Math.random() * 0.18, 0.15);
    }

    playDodge() {
      this._playSlot('dodge', 0.70, 0.95 + Math.random() * 0.12, 0.20);
    }

    playJump(isWindPath = false) {
      this._playSlot('jump', isWindPath ? 0.78 : 0.45, isWindPath ? 1.22 : 0.95, 0.20);
    }

    playFootstep() {
      this._playSlot('dodge', 0.12, 1.85 + Math.random() * 0.3, 0.08);
    }

    playEssenceAbsorb(type = 'yellow') {
      const rate = type === 'blue' ? 1.15 : type === 'red' ? 0.88 : 1.0;
      this._playSlot('essence', 0.55, rate, 0.36);
    }

    playUTCharge(stage = 1) {
      this._playSlot(stage >= 2 ? 'ut_charge2' : 'ut_charge1', 0.82, 1.0, 0.42);
    }

    playUTRelease(stage = 2) {
      this._playSlot('ut_release', 1.0, stage >= 2 ? 0.95 : 1.15, 0.48);
      this._playRyuShout(true, 0.98);
    }

    playISStick() {
      this._playSlot('is_stick', 0.80, 1.0, 0.18);
      if (!this.customBuffers.has('is_stick')) {
        this._playSlot('shuriken', 0.68, 0.74, 0.18);
      }
    }

    playISBeep(urgency = 0) {
      this._playSlot('is_beep', 0.55 + urgency * 0.28, 0.92 + urgency * 0.45, 0.12);
    }

    playISExplosion() {
      this._playSlot('is_explode', 1.02, 0.94 + Math.random() * 0.12, 0.48);
    }

    playBowDraw() {
      this._playSlot('dodge', 0.26, 0.68, 0.12);
    }

    playBowRelease() {
      this._playSlot('bow_release', 0.72, 1.0, 0.22);
      if (!this.customBuffers.has('bow_release')) {
        this._playSlot('shuriken', 0.68, 0.82, 0.22);
      }
    }

    playGrabWarning() {
      this._playSlot('grab_warn', 0.82, 1.0, 0.28);
      if (!this.customBuffers.has('grab_warn')) {
        this._playSlot('guard_clang', 0.48, 1.45, 0.28);
      }
    }

    playNinpoCast() {
      this._playSlot('ninpo', 1.0, 1.0, 0.55);
      if (!this.customBuffers.has('ninpo')) {
        this._playSlot('izuna_slam', 0.9, 0.82, 0.55);
      }
      this._playRyuShout(true, 1.0);
    }

    playPlayerHurt() {
      this._playSlot('player_hurt', 0.92, 0.94, 0.22);
      if (!this.customBuffers.has('player_hurt')) {
        this._playSlot('hit_flesh', 0.90, 0.72, 0.22);
      }
    }

    playWaveClear() {
      this._playSlot('wave_clear', 0.88, 1.0, 0.48);
    }

    updateCombatMusic(dt, inCombat, intensity = 0.5) {
      // Real extracted video BGM (.m4a) loops seamlessly via HTML5 Audio element!
      if (this.bgmEnabled && !this.muted && this._bgmAudioEl && this._bgmAudioEl.paused && this._bgmStarted && !this.customBuffers.has('bgm')) {
        const p = this._bgmAudioEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    }
  }

  NG2.SoundEngine = SoundEngine;
  NG2.SFX_SLOTS = SFX_SLOTS;
})(window);

/**
 * NG2 Rebuilt - Black Spider Aggression Director & Wave / Sandbox Manager
 * Implements authentic Ninja Gaiden 2 multi-enemy concurrency:
 * - High simultaneous melee token cap (up to 3 simultaneous attackers on Master Ninja!)
 * - Coordinated off-angle IS & Bow ranged harassment tokens
 * - Turtle-guard Grab-Punish token assignment
 * - 4 Authentic NG2 Difficulties (Acolyte / Warrior / Mentor / Master Ninja)
 * - Endless Wave Survival + Free Practice Sandbox Spawner
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Vec3, randRange } = NG2.Math;

  const DIFFICULTIES = {
    acolyte: {
      id: 'acolyte',
      label: '忍之道 (Acolyte)',
      maxMelee: 1,
      maxRanged: 1,
      cooldownMul: 1.45,
      guardRate: 0.14,
      dmgScale: 0.65,
      hpScale: 0.85,
      suicideSpeed: 0.85,
      turtleThresholdFrames: 95,
    },
    warrior: {
      id: 'warrior',
      label: '强者之路 (Warrior)',
      maxMelee: 2,
      maxRanged: 1,
      cooldownMul: 1.00,
      guardRate: 0.28,
      dmgScale: 1.00,
      hpScale: 1.00,
      suicideSpeed: 1.00,
      turtleThresholdFrames: 68,
    },
    mentor: {
      id: 'mentor',
      label: '悟道之路 (Mentor)',
      maxMelee: 3,
      maxRanged: 2,
      cooldownMul: 0.78,
      guardRate: 0.42,
      dmgScale: 1.35,
      hpScale: 1.15,
      suicideSpeed: 1.18,
      turtleThresholdFrames: 50,
    },
    master: {
      id: 'master',
      label: '超忍之路 (Master Ninja)',
      maxMelee: 3,
      maxRanged: 3,
      cooldownMul: 0.58,
      guardRate: 0.54,
      dmgScale: 1.75,
      hpScale: 1.25,
      suicideSpeed: 1.35,
      turtleThresholdFrames: 38,
    },
  };

  // Curated Escalating Black Spider Waves
  const WAVE_PRESETS = [
    ['katana', 'katana', 'katana', 'is'],
    ['katana', 'katana', 'is', 'is', 'claw'],
    ['katana', 'claw', 'claw', 'is', 'bow'],
    ['katana', 'katana', 'claw', 'is', 'is', 'bow'],
    ['claw', 'claw', 'is', 'is', 'is', 'bow', 'katana'],
  ];

  class CombatDirector {
    constructor() {
      this.enemies = [];
      this.difficulty = 'warrior';
      this.mode = 'WAVE';      // 'WAVE' | 'TRAINING' | 'SANDBOX'
      this.aiMode = 'ACTIVE';  // 'ACTIVE' | 'PASSIVE' | 'GUARD'
      this.wave = 1;
      this.waveClearTimer = 0;
      this.waveAnnounceTimer = 0;
      this.waveAnnounceText = '';
      this._trainingRespawnTimer = 0;
      this._trainingEssenceTimer = 0;
      this._trainingSlots = [
        { type: 'katana', pos: [0.0, 0, -1.2] },   // Front combo / Izuna / XXY dummy
        { type: 'is',     pos: [4.6, 0, -2.6] },   // Side Wind Run / Flying Swallow dummy
        { type: 'claw',   pos: [0.0, 0, -17.6] },  // Near North Wall -> Guillotine Throw wall-splat dummy!
      ];
    }

    getDiffConfig() {
      return DIFFICULTIES[this.difficulty] || DIFFICULTIES.warrior;
    }

    setDifficulty(diffId) {
      if (DIFFICULTIES[diffId]) {
        this.difficulty = diffId;
      }
    }

    clearEnemies() {
      this.enemies.length = 0;
    }

    spawnEnemy(type, playerPos, essenceSys, player) {
      const cfg = this.getDiffConfig();
      const ang = Math.random() * Math.PI * 2;
      const rad = type === 'bow' ? randRange(13.5, 17.5) : randRange(7.5, 12.5);
      const sx = Math.max(-19.5, Math.min(19.5, (playerPos ? playerPos[0] : 0) + Math.cos(ang) * rad));
      const sz = Math.max(-19.5, Math.min(19.5, (playerPos ? playerPos[2] : 0) + Math.sin(ang) * rad));
      const e = new NG2.Enemy(type, [sx, 0, sz], cfg.hpScale);
      e.onDeathCallback = (deadEnemy, isOT) => {
        if (essenceSys && player) {
          essenceSys.spawnFromKill(deadEnemy.pos, isOT, player.hp / player.maxHp, player.ki, player.maxKi);
        }
      };
      this.enemies.push(e);
      return e;
    }

    startWave(waveNum, player, essenceSys, vfx) {
      this.wave = waveNum;
      this.waveClearTimer = 0;
      const idx = Math.min(waveNum - 1, WAVE_PRESETS.length - 1);
      let roster = WAVE_PRESETS[idx].slice();
      if (waveNum > WAVE_PRESETS.length) {
        // Endless scaling Black Spider assault!
        const extra = Math.min(3, waveNum - WAVE_PRESETS.length);
        const pool = ['katana', 'is', 'claw', 'bow'];
        for (let i = 0; i < extra; i++) {
          roster.push(pool[(waveNum + i) % pool.length]);
        }
      }

      for (let i = 0; i < roster.length; i++) {
        const ang = (i / roster.length) * Math.PI * 2 + randRange(-0.25, 0.25);
        const rad = roster[i] === 'bow' ? 15.5 : 10.5;
        const e = this.spawnEnemy(roster[i], player.pos, essenceSys, player);
        e.pos[0] = Math.max(-19.5, Math.min(19.5, player.pos[0] + Math.cos(ang) * rad));
        e.pos[2] = Math.max(-19.5, Math.min(19.5, player.pos[2] + Math.sin(ang) * rad));
        if (vfx) {
          vfx.spawnDust(e.pos, 8, 1.2);
        }
      }

      this.waveAnnounceText = `第 ${waveNum} 波 · 黑蜘蛛来袭`;
      this.waveAnnounceTimer = 2.4;
    }

    startTrainingMode(player, essenceSys, vfx) {
      this.mode = 'TRAINING';
      this.aiMode = 'PASSIVE'; // Dummies NEVER attack the player!
      this.clearEnemies();
      this._trainingRespawnTimer = 0;
      this._trainingEssenceTimer = 0;

      for (let i = 0; i < this._trainingSlots.length; i++) {
        const sl = this._trainingSlots[i];
        const e = this.spawnEnemy(sl.type, player.pos, essenceSys, player);
        e.pos[0] = sl.pos[0];
        e.pos[2] = sl.pos[2];
        e.trainingSlotIdx = i;
        if (vfx) vfx.spawnDust(e.pos, 8, 1.0);
      }

      if (essenceSys) {
        essenceSys.clear();
        essenceSys.spawn(-4.2, 1.0, 0.4, 'yellow');
        essenceSys.spawn(-5.4, 1.0, -0.6, 'yellow');
        essenceSys.spawn(-4.6, 1.0, -1.8, 'blue');
      }

      this.waveAnnounceText = '训练模式 · 木桩不攻击 · 自由练招';
      this.waveAnnounceTimer = 2.6;
    }

    getAliveCount() {
      let c = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].alive) c++;
      }
      return c;
    }

    getDelimbedCount() {
      let c = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].alive && this.enemies[i].isDelimbed()) c++;
      }
      return c;
    }

    /**
     * Re-allocate NG2 Aggression Tokens every fixed physics step!
     */
    _assignTokens(player, cfg) {
      const candidates = [];
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        e.hasMeleeToken = false;
        e.hasRangedToken = false;
        e.hasGrabToken = false;
        if (!e.alive || e.isBusyOrStunned() || e.isDelimbed()) continue;
        candidates.push({ e, d: Vec3.distXZ(e.pos, player.pos) });
      }
      // During Obliteration Technique (OT), surrounding enemies withhold ALL attacks and stay on vigilant watch!
      if (player.state === 'OT') {
        return;
      }
      candidates.sort((a, b) => a.d - b.d);

      // 1. Turtle-Guard Grab Punish Token (STRICT SINGLE-GRABBER RULE: never assign if player is grabbed or any enemy is already lunging/holding!)
      const anyoneGrabbing =
        player.state === 'GRABBED' ||
        player.grabber !== null ||
        player.grabImmunityFrames > 0 ||
        this.enemies.some((e) => e.alive && (e.state === 'GRAB_LUNGE' || e.state === 'GRAB_HOLD'));
      let grabAssigned = false;
      if (!anyoneGrabbing && player.guardHoldFrames >= cfg.turtleThresholdFrames && this.aiMode === 'ACTIVE') {
        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i];
          if (c.d < 5.8 && c.e.type !== 'bow') {
            c.e.hasGrabToken = true;
            grabAssigned = true;
            break;
          }
        }
      }

      // 2. Simultaneous Melee Attack Tokens (Katana, Claw, and close IS Ninjas!)
      let meleeCount = 0;
      for (let i = 0; i < candidates.length && meleeCount < cfg.maxMelee; i++) {
        const c = candidates[i];
        if (c.e.hasGrabToken || c.e.type === 'bow') continue;
        if (c.e.type === 'is' && c.d > 4.6) continue;
        c.e.hasMeleeToken = true;
        meleeCount++;
      }

      // 3. Off-Angle Ranged / Incendiary Shuriken Harassment Tokens!
      // Boost ranged slot by +1 when Ryu tries to raw-charge UT in the open (authentic NG2 anti-camping!)
      const rangedCap = player.isChargingUT() ? cfg.maxRanged + 1 : cfg.maxRanged;
      let rangedCount = 0;
      for (let i = 0; i < candidates.length && rangedCount < rangedCap; i++) {
        const c = candidates[i];
        if (c.e.hasMeleeToken || c.e.hasGrabToken) continue;
        if (c.e.type === 'is' || c.e.type === 'bow') {
          c.e.hasRangedToken = true;
          rangedCount++;
        }
      }
    }

    update(dt, player, essenceSys, projectiles, vfx, sound) {
      const cfg = this.getDiffConfig();
      if (this.waveAnnounceTimer > 0) {
        this.waveAnnounceTimer = Math.max(0, this.waveAnnounceTimer - dt);
      }

      this._assignTokens(player, cfg);

      // Step every enemy & prune fully faded corpses
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        e.step(dt, player, this.enemies, projectiles, vfx, sound, cfg, this.aiMode);
        if (!e.alive && e.deathFadeTimer <= 0) {
          this.enemies.splice(i, 1);
        }
      }

      // Training Mode maintenance: auto-respawn dummies, auto-replenish OLUT essence, keep HP/Ki topped up!
      if (this.mode === 'TRAINING') {
        player.hp = player.maxHp;
        player.recoverableCap = player.maxHp;
        if (player.ki < player.maxKi) {
          this._trainingKiTimer = (this._trainingKiTimer || 0) + dt;
          if (this._trainingKiTimer >= 2.8) {
            this._trainingKiTimer = 0;
            player.ki = player.maxKi;
          }
        }
        // Respawn missing training slots after 1.5s
        const alive = this.getAliveCount();
        if (alive < this._trainingSlots.length) {
          this._trainingRespawnTimer += dt;
          if (this._trainingRespawnTimer >= 1.5) {
            this._trainingRespawnTimer = 0;
            const occupied = new Set();
            for (let i = 0; i < this.enemies.length; i++) {
              if (this.enemies[i].alive && this.enemies[i].trainingSlotIdx !== undefined) {
                occupied.add(this.enemies[i].trainingSlotIdx);
              }
            }
            for (let s = 0; s < this._trainingSlots.length; s++) {
              if (!occupied.has(s)) {
                const sl = this._trainingSlots[s];
                const e = this.spawnEnemy(sl.type, player.pos, essenceSys, player);
                e.pos[0] = sl.pos[0];
                e.pos[2] = sl.pos[2];
                e.trainingSlotIdx = s;
                if (vfx) vfx.spawnDust(e.pos, 10, 1.2);
                break;
              }
            }
          }
        } else {
          this._trainingRespawnTimer = 0;
        }
        // Keep Essence orbs ready to practice RT Guard Lock -> Jump -> OLUT!
        if (essenceSys && essenceSys.orbs.length < 2) {
          this._trainingEssenceTimer += dt;
          if (this._trainingEssenceTimer >= 2.8) {
            this._trainingEssenceTimer = 0;
            essenceSys.spawn(-4.2, 1.0, 0.4, 'yellow');
            essenceSys.spawn(-5.4, 1.0, -0.6, 'yellow');
          }
        } else {
          this._trainingEssenceTimer = 0;
        }
      }

      // Wave progression logic (when in WAVE mode)
      if (this.mode === 'WAVE' && !player.isDead()) {
        const alive = this.getAliveCount();
        if (alive === 0) {
          if (this.waveClearTimer === 0) {
            sound.playWaveClear();
            player.onWaveClearHeal();
            this.waveClearTimer = 2.4;
          } else {
            this.waveClearTimer -= dt;
            if (this.waveClearTimer <= 0) {
              this.startWave(this.wave + 1, player, essenceSys, vfx);
            }
          }
        }
      }
    }
  }

  NG2.CombatDirector = CombatDirector;
  NG2.DIFFICULTIES = DIFFICULTIES;
})(window);

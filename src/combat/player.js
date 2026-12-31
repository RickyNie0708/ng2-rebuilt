/**
 * NG2 Rebuilt - Ryu Hayabusa 60Hz Fixed-Step Combat State Machine
 * Full authentic Ninja Gaiden 2 controls & mechanics:
 * - Zero-inertia high-speed movement & soft directional auto-targeting
 * - Guard + Guard-Essence Lock + Reverse Wind / Furious Wind + Counter Attack
 * - Wind Run (X+A) + Wind Path Head-Stomp + Guillotine Throw (Air X+A)
 * - Full Dragon Sword Moveset (XXXXX, XXYY, YYY, XY Launcher, Fwd+X, Fwd+Y, 360°Y)
 * - Izuna Drop (X,Y,X,X,X,Y) with 100% i-frames & radial shockwave
 * - 3x Chained Flying Swallow (Air Y) + Shuriken Cancel (B/E)
 * - Obliteration Technique (OT) on delimbed enemies with cinematic zoom
 * - Ultimate Technique (ET/UT) + On-Landing UT (OLUT) instant essence vacuum
 * - Art of the Inferno Ninpo (Y+B / Q)
 * - Red/White NG2 Health Bar + Grab Escape mashing
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Vec3, Mat4, clamp, lerp, wrapAngle, lerpAngle } = NG2.Math;
  const { MOVES, TRAIL_LIGHT, TRAIL_HEAVY, TRAIL_GOLD, TRAIL_OT } = NG2.Moveset;
  const { POSES, getRunPose, getDodgeRollPose, getWindRunFlipPose, getWindPathFlipPose, getAttackPose } = NG2.Poses;

  const ARENA_BOUND = 21.1;
  const GRAVITY = 28.5;

  class Player {
    constructor() {
      this.pos = [0, 0, 4];
      this.prevPos = [0, 0, 4];
      this.vel = [0, 0, 0];
      this.yaw = Math.PI; // Facing -Z (into arena center)
      this.prevYaw = Math.PI;
      this._renderPos = [0, 0, 4];
      this._bankRoll = 0;
      this._lookYaw = 0;
      this._lookPitch = 0;

      // NG2 Red/White Health Bar
      this.maxHp = 100;
      this.hp = 100;
      this.recoverableCap = 100; // Decreases on Permanent Red Damage!
      this.maxKi = 3;
      this.ki = 3;
      this.godMode = false;
      this.infiniteKi = false;

      // Authentic 9-Hit Guard Integrity (blade heats up red with each blocked hit; 9th hit = Guard Break stagger!)
      this.guardHits = 0;
      this.maxGuardHits = 9;
      this._guardCoolTimer = 0;
      this.guardMeter = 100;
      this.guardHoldFrames = 0;

      // Tap-Y vs Hold-Y Prep & On-Landing UT Buffer
      this.olutBufferFrames = 0;
      this._yPrepMoveDir = null;

      // Core State Machine
      this.state = 'IDLE';
      this.stateFrame = 0;
      this.move = null;
      this.hitEnemiesThisSwing = new Set();
      this.comboCount = 0;
      this.comboTimer = 0;
      this.karma = 0;
      this.kills = 0;
      this.otCount = 0;
      this.izunaCount = 0;
      this.essenceCount = 0;

      // Tech Timers & Counters
      this.invincibleFrames = 0;
      this.counterWindow = 0;
      this._parryCooldown = 0;
      this._lastGuardAttacker = null;
      this.justLandedFrames = 0;
      this.preLandHeavyBuffer = 0;
      this.flyingSwallowChain = 0;
      this._fsHitEnemy = false;
      this._fsCanChain = false;
      this._fsMustLand = false;
      this._fsBounceFrame = 0;
      this.airAttacksUsed = 0;
      this.hasUsedWindPath = false;
      this.hitFlash = 0;
      this.runPhase = 0;
      this._footstepTimer = 0;

      // Dynamic Wet Enemy Blood Accumulation on Ryu's Falcon Suit, Gauntlets, Mask & True Dragon Sword!
      this.blood = { body: 0, arms: 0, head: 0, blade: 0, seed: 1.7 };
      this._dripTimer = 0;
      this._idleBloodTimer = 0;

      // Special Action Targets
      this.actionTarget = null;
      this._otStyle = 'otNeckRend';
      this._otDuration = 66;
      this._otAnchor = [0, 0, 0];
      this._otDir = [0, 1];
      this._otBaseYaw = 0;
      this._otCamSide = 1;
      this._otStandCycle = 0;
      this._otCrawlCycle = 0;
      this.utStage = 0; // 0 = charging, 1 = ET, 2 = UT
      this.utChargeFrames = 0;
      this.utEssenceAbsorbed = 0;
      this.utBlitzHitsLeft = 0;
      this.utBlitzTimer = 0;
      this.isOLUT = false;

      // Grabbed Escape State (Strict Single-Grabber Lock + Slow Drain + IS Suicide Bomb!)
      this.grabber = null;
      this.grabEscapeProgress = 0;
      this.grabTimer = 0;
      this.grabDrainTimer = 0;
      this.grabIsSuicide = false;
      this.grabImmunityFrames = 0;
      this._windRunLockFrames = 0;
      this._gtThrowYaw = 0;

      // Banner / Callout feedback for HUD
      this.techBanner = { text: '', sub: '', timer: 0, color: '#f5c242' };

      // Camera & Haptics feedback request hooks (read by main loop)
      this.cameraEvent = null; // { mode: 'ot'|'izuna'|'ut'|null, targetPos, zoom }
      this.hitstopRequest = 0;
      this.shakeRequest = null;
      this.rumbleRequest = null; // { strong, weak, ms }
      this.windRunTarget = null;

      // 3D Rig (Official NG2 Legendary Black Falcon Ryu Hayabusa:
      // Jet-Black Sleeveless Leather Vest & Glossy Bodysuit, Bare Muscular Arms, Silver Buckles & Falcon Crown, Flowing Black Scarf, Red-Hilt Dragon Sword!)
      this.rig = new NG2.CharacterRig({
        isPlayer: true,
        scale: 1.05,
        suitColor: [0.036, 0.039, 0.048],    // Sleek glossy jet-black falcon bodysuit
        armorColor: [0.055, 0.058, 0.068],   // Matte charcoal-black tactical leather vest & greaves
        accentColor: [0.76, 0.07, 0.09],     // Authentic crimson-red Dragon Sword silk hilt wrap!
        skinColor: [0.76, 0.53, 0.39],       // Athletic bare human skin tone (shoulders, biceps, eye bridge, fingertips!)
        bladeColor: [0.92, 0.96, 1.0],
        bladeEmissive: [0.10, 0.22, 0.42],
        eyeEmissive: [0.58, 0.82, 0.48],     // Piercing natural emerald-hazel shinobi eyes!
        rimColor: [0.55, 0.68, 0.88, 0.52],
        weaponType: 'katana',
        hasScarf: true,
        hasScabbard: true,
      });

      this._mTmp = Mat4.create();
    }

    reset() {
      this.pos = [0, 0, 4];
      this.prevPos = [0, 0, 4];
      this.vel = [0, 0, 0];
      this.yaw = Math.PI;
      this.prevYaw = Math.PI;
      this._bankRoll = 0;
      this._lookYaw = 0;
      this._lookPitch = 0;
      this.hp = this.maxHp;
      this.recoverableCap = this.maxHp;
      this.ki = this.maxKi;
      this.guardHits = 0;
      this._guardCoolTimer = 0;
      this.guardMeter = 100;
      this.olutBufferFrames = 0;
      this._yPrepMoveDir = null;
      this.state = 'IDLE';
      this.stateFrame = 0;
      this.move = null;
      this.invincibleFrames = 0;
      this.counterWindow = 0;
      this._parryCooldown = 0;
      this._lastGuardAttacker = null;
      this.flyingSwallowChain = 0;
      this._fsHitEnemy = false;
      this._fsCanChain = false;
      this._fsMustLand = false;
      this._fsBounceFrame = 0;
      this.grabber = null;
      this.grabImmunityFrames = 0;
      this.grabDrainTimer = 0;
      this.grabIsSuicide = false;
      this._windRunLockFrames = 0;
      this.actionTarget = null;
      this.utStage = 0;
      this.utChargeFrames = 0;
      this.comboCount = 0;
      this.comboTimer = 0;
      this.cameraEvent = null;
      this.clearBlood();
      this.rig.setPoseImmediate(POSES.idle);
    }

    clearBlood() {
      this.blood.body = 0;
      this.blood.arms = 0;
      this.blood.head = 0;
      this.blood.blade = 0;
      this._idleBloodTimer = 0;
    }

    /**
     * Dynamically coats Ryu Hayabusa's True Dragon Sword, gauntlets, Falcon armor & mask in glistening wet enemy blood!
     */
    splatterBlood(intensity = 0.28, custom = null) {
      if (custom) {
        this.blood.body  = clamp(this.blood.body  + (custom.body  || 0), 0, 1);
        this.blood.arms  = clamp(this.blood.arms  + (custom.arms  || 0), 0, 1);
        this.blood.head  = clamp(this.blood.head  + (custom.head  || 0), 0, 1);
        this.blood.blade = clamp(this.blood.blade + (custom.blade || 0), 0, 1);
        return;
      }
      this.blood.blade = clamp(this.blood.blade + intensity * 1.35, 0, 1);
      this.blood.arms  = clamp(this.blood.arms  + intensity * 0.95, 0, 1);
      this.blood.body  = clamp(this.blood.body  + intensity * 0.78, 0, 1);
      this.blood.head  = clamp(this.blood.head  + intensity * 0.62, 0, 1);
      this._idleBloodTimer = 0;
    }

    isDead() {
      return this.state === 'DEAD';
    }

    isGrounded() {
      return this.pos[1] <= 0.001 && this.vel[1] <= 0.05;
    }

    isGuarding() {
      return this.state === 'GUARD' || this.state === 'GUARD_STUN';
    }

    isHoldingGuardForEssence() {
      return (
        this.state === 'GUARD' ||
        this.state === 'GUARD_STUN' ||
        this.state === 'PARRY_STANCE' ||
        this.state === 'PARRY_SUCCESS' ||
        this.state === 'DODGE'
      );
    }

    isChargingUT() {
      return this.state === 'UT_CHARGE';
    }

    isInvincible() {
      if (this.godMode) return true;
      if (this.invincibleFrames > 0) return true;
      return (
        this.state === 'OT' ||
        this.state === 'IZUNA_DROP' ||
        this.state === 'GUILLOTINE_THROW' ||
        this.state === 'PARRY_SUCCESS' ||
        this.state === 'UT_RELEASE' ||
        this.state === 'NINPO'
      );
    }

    showTech(text, sub = '', color = '#f7c948') {
      this.techBanner.text = text;
      this.techBanner.sub = sub;
      this.techBanner.timer = 1.65;
      this.techBanner.color = color;
    }

    queueRumble(strong, weak, ms) {
      if (!this.rumbleRequest || strong >= this.rumbleRequest.strong) {
        this.rumbleRequest = { strong, weak, ms };
      }
    }

    onIFrameDodge(label) {
      this.showTech(label, 'I-FRAME EVASION', '#4ae3ff');
      this.karma += 250;
    }

    onWaveClearHeal() {
      // Authentic NG2 post-fight white-damage recovery!
      if (this.hp < this.recoverableCap) {
        this.hp = this.recoverableCap;
        this.showTech('战后恢复', '白血已回满', '#4fd1ff');
      }
    }

    absorbEssencePassive(type) {
      this.essenceCount++;
      if (type === 'yellow') {
        this.karma += 400;
      } else if (type === 'blue') {
        this.recoverableCap = Math.min(this.maxHp, this.recoverableCap + 18);
        this.hp = Math.min(this.recoverableCap, this.hp + 34);
        this.showTech('蓝魂治愈', '+HP', '#44c4ff');
      } else if (type === 'red') {
        this.ki = Math.min(this.maxKi, this.ki + 1);
        this.showTech('红魂充能', '+1 忍法气', '#ff4d4d');
      }
    }

    absorbEssenceForUT(type) {
      this.essenceCount++;
      this.utEssenceAbsorbed++;
      const prevStage = this.utStage;
      if (type === 'blue' || type === 'red') {
        // Authentic NG2: 1 Blue or 1 Red orb instantly fills Stage-2 UT!
        this.utStage = 2;
        this.utChargeFrames = Math.max(this.utChargeFrames, 72);
      } else {
        // 1 Yellow orb = Stage 1 ET; 2 Yellow orbs = Stage 2 UT!
        this.utStage = Math.min(2, this.utStage + 1);
        this.utChargeFrames = this.utStage >= 2 ? 72 : 36;
      }
      if (this.utStage > prevStage) {
        const tag = this.isOLUT ? '落地吸魂 OLUT!' : (this.utStage === 2 ? '二段绝技 UT READY' : '一段绝技 ET READY');
        this.showTech(tag, this.utStage === 2 ? '真龙闪华蓄力完成' : '松开 Y 释放', this.utStage === 2 ? '#ff6430' : '#42d4ff');
      }
    }

    /**
     * Convert camera-relative input (moveX, moveY) into world XZ direction vector.
     */
    _getMoveWorldDir(input, camYaw) {
      if (input.moveMag < 0.12) return null;
      // Camera looks along (-sin(camYaw), -cos(camYaw))
      const fwdX = -Math.sin(camYaw);
      const fwdZ = -Math.cos(camYaw);
      const rightX = Math.cos(camYaw);
      const rightZ = -Math.sin(camYaw);
      let wx = rightX * input.moveX + fwdX * input.moveY;
      let wz = rightZ * input.moveX + fwdZ * input.moveY;
      const l = Math.hypot(wx, wz) || 1;
      return [wx / l, 0, wz / l];
    }

    /**
     * Authentic NG2 Soft Auto-Targeting (no hard lock-on button):
     * Picks best enemy biased by stick direction (or facing direction) and distance.
     */
    findBestTarget(enemies, desiredDir, maxRange = 9.0, preferDelimbed = false, airOnly = false) {
      let best = null;
      let bestScore = -1e9;
      const fx = desiredDir ? desiredDir[0] : Math.sin(this.yaw);
      const fz = desiredDir ? desiredDir[2] : Math.cos(this.yaw);

      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive) continue;
        if (airOnly && e.pos[1] < 0.16 && e.state !== 'AIR_JUGGLED') continue;
        const dx = e.pos[0] - this.pos[0];
        const dz = e.pos[2] - this.pos[2];
        const d = Math.hypot(dx, dz);
        if (d > maxRange) continue;
        const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1.0;
        let score = (maxRange - d) * 1.4 + dot * 4.5;
        if (preferDelimbed && e.isDelimbed()) score += 10.0;
        if (score > bestScore) {
          bestScore = score;
          best = e;
        }
      }
      return best;
    }

    findDelimbedOTTarget(enemies, maxRange = 4.4) {
      let best = null;
      let bestD = maxRange;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive || !e.isDelimbed() || e.pos[1] > 1.2) continue;
        const d = Math.hypot(e.pos[0] - this.pos[0], e.pos[2] - this.pos[2]);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      return best;
    }

    _faceTarget(target, snap = 1.0) {
      if (!target) return;
      const dx = target.pos[0] - this.pos[0];
      const dz = target.pos[2] - this.pos[2];
      if (Math.hypot(dx, dz) > 0.05) {
        const ty = Math.atan2(dx, dz);
        this.yaw = snap >= 1 ? ty : lerpAngle(this.yaw, ty, snap);
      }
    }

    _enterState(next) {
      if (this.rig) this.rig.snapSpinAngles();
      this.state = next;
      this.stateFrame = 0;
      if (next !== 'ATTACK') this.move = null;
      if (next !== 'OT' && next !== 'IZUNA_DROP' && next !== 'UT_RELEASE') {
        this.cameraEvent = null;
      }
    }

    _startAttack(moveId, enemies, moveDir, sound, vfx) {
      const mv = MOVES[moveId];
      if (!mv) return;
      this._enterState('ATTACK');
      this.move = mv;
      this.hitEnemiesThisSwing.clear();
      if (mv.invincibleEnd) {
        this.invincibleFrames = Math.max(this.invincibleFrames, mv.invincibleEnd);
      }

      // Soft auto-target snap toward nearest enemy in stick/facing direction!
      const tgt = this.findBestTarget(enemies, moveDir, mv.range + 2.4);
      if (tgt) {
        this._faceTarget(tgt, 1.0);
        // Subtle gap-close magnetic assist (iconic NG2 stickiness!)
        const d = Vec3.distXZ(this.pos, tgt.pos);
        if (d > 1.4 && d < mv.range + 2.0) {
          const boost = Math.min(11.0, (d - 1.1) * 4.5);
          this.vel[0] = Math.sin(this.yaw) * Math.max(mv.lungeSpeed, boost);
          this.vel[2] = Math.cos(this.yaw) * Math.max(mv.lungeSpeed, boost);
        } else {
          this.vel[0] = Math.sin(this.yaw) * mv.lungeSpeed * 0.45;
          this.vel[2] = Math.cos(this.yaw) * mv.lungeSpeed * 0.45;
        }
      } else {
        if (moveDir) this.yaw = Math.atan2(moveDir[0], moveDir[2]);
        this.vel[0] = Math.sin(this.yaw) * mv.lungeSpeed;
        this.vel[2] = Math.cos(this.yaw) * mv.lungeSpeed;
      }

      if (mv.airHoverVy !== undefined) {
        this.vel[1] = Math.max(this.vel[1], mv.airHoverVy);
        this.airAttacksUsed++;
      }

      sound.playSlash(mv.heavy, mv.id === 'SPIN_360Y' ? 0.85 : 1.0);
      this.queueRumble(mv.heavy ? 0.22 : 0.08, mv.heavy ? 0.35 : 0.20, mv.heavy ? 60 : 35);
      if (mv.id === 'SPIN_360Y') {
        this.showTech('360° 闪华', '99% 高断肢全周旋斩', '#ffd147');
        vfx.spawnRing(this.pos[0], 0.9, this.pos[2], 0.6, 3.6, TRAIL_GOLD, 0.28);
        this.queueRumble(0.55, 0.65, 130);
      } else if (mv.id === 'COUNTER') {
        this.showTech('弹反斩 Counter!', '92% 高断肢反击', '#fff078');
        vfx.spawnSparks([this.pos[0], this.pos[1] + 1.1, this.pos[2]], 22, [1.0, 0.95, 0.6]);
        this.queueRumble(0.75, 0.90, 145);
      } else if (mv.id === 'TRUE_DRAGON_GLEAM') {
        this.showTech('真龙闪华!!', '防反派生 · 全周小范围爆发斩 (96% 断肢)', '#ffb838');
        sound.playUTRelease(1);
        vfx.spawnRing(this.pos[0], 0.16, this.pos[2], 0.4, 4.4, [1.0, 0.24, 0.16], 0.34);
        vfx.spawnRing(this.pos[0], 0.95, this.pos[2], 0.5, 3.8, TRAIL_GOLD, 0.30);
        vfx.spawnSlashArc([this.pos[0], this.pos[1] + 1.05, this.pos[2]], this.yaw, -0.18, 3.65, 360, [1.0, 0.26, 0.18], 0.28, 1.05, -180);
        vfx.spawnSparks([this.pos[0], this.pos[1] + 1.15, this.pos[2]], 34, [1.0, 0.88, 0.42]);
        vfx.spawnGhost(this.rig.captureGhost(), [1.0, 0.72, 0.22], 0.28);
        this.shakeRequest = { intensity: 0.64, duration: 0.25 };
        this.queueRumble(0.95, 0.98, 220);
        this.karma += 600;
      }
    }

    _startParryStance(enemies, sound, vfx) {
      this._enterState('PARRY_STANCE');
      this.vel[0] *= 0.35;
      this.vel[2] *= 0.35;
      const nearest = this.findBestTarget(enemies, null, 7.5);
      if (nearest) this._faceTarget(nearest, 0.85);
      sound.playSlash(false, 1.55);
      this.queueRumble(0.14, 0.32, 42);
      const bladePos = [this.pos[0] + Math.sin(this.yaw) * 0.55, this.pos[1] + 1.22, this.pos[2] + Math.cos(this.yaw) * 0.55];
      vfx.spawnSparks(bladePos, 8, [1.0, 0.94, 0.65]);
    }

    _triggerParrySuccess(attacker, fromPos, vfx, sound) {
      this._enterState('PARRY_SUCCESS');
      this.invincibleFrames = Math.max(this.invincibleFrames, 38);
      this.grabImmunityFrames = Math.max(this.grabImmunityFrames, 38);
      this.counterWindow = 0;
      this.guardHits = 0;
      this.guardMeter = 100;
      this._lastGuardAttacker = null;
      this.vel[0] = 0;
      this.vel[2] = 0;

      if (attacker && attacker.alive) {
        this._faceTarget(attacker, 1.0);
        if (typeof attacker.onParried === 'function') {
          attacker.onParried(this, vfx, sound);
        }
      } else if (fromPos) {
        this.yaw = Math.atan2(fromPos[0] - this.pos[0], fromPos[2] - this.pos[2]);
      }

      // Unmistakable Glowing 3D X-Shaped Cross Flash directly at the steel clash point!
      const clashPos = [
        this.pos[0] + Math.sin(this.yaw) * 0.72,
        this.pos[1] + 1.24,
        this.pos[2] + Math.cos(this.yaw) * 0.72,
      ];
      vfx.spawnParryCrossX(clashPos, 1.48);
      vfx.spawnGhost(this.rig.captureGhost(), [1.0, 0.84, 0.32], 0.28);

      sound.playGuardClang(true);
      this.hitstopRequest = Math.max(this.hitstopRequest, 8);
      this.shakeRequest = { intensity: 0.40, duration: 0.18 };
      this.queueRumble(0.78, 0.96, 140);
      this.karma += 500;
      this.showTech('弹反成功 PARRY!!', '按 Y 派生【真龙闪华】小范围爆发斩！', '#ffe45e');
    }

    _startOT(target, sound, vfx) {
      this._enterState('OT');
      this.actionTarget = target;
      this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
      this.otCount++;

      // Pick from 5 distinct extended OT choreographies (3 standing + 2 crawler), cycling smoothly!
      // Original crisp NG2 speed: 64f-74f!
      const isCrawler = target.isCrawler();
      const STAND_OTS = [
        { id: 'otNeckRend',        dur: 66, title: '灭却 · 龙牙穿心断首!!', sub: '穿心连斩 · 全程无敌处决' },
        { id: 'otFlashBisect',     dur: 70, title: '灭却 · 居合瞬闪两断!!', sub: '穿身居合 · 背后贯脊斩首' },
        { id: 'otVaultGuillotine', dur: 74, title: '灭却 · 飞跃旋身斩首!!', sub: '腾空越顶 · 旋身绝命处决' },
      ];
      const CRAWL_OTS = [
        { id: 'otCrawlerImpale',     dur: 68, title: '灭却 · 飞身贯心拔刀斩!!', sub: '凌空贯心 · 扭刃断颈处决' },
        { id: 'otCrawlerGuillotine', dur: 64, title: '灭却 · 双斩断头处刑!!',   sub: '低身连斩 · 凌厉断首处决' },
      ];
      const chosen = isCrawler
        ? CRAWL_OTS[(this._otCrawlCycle++) % CRAWL_OTS.length]
        : STAND_OTS[(this._otStandCycle++) % STAND_OTS.length];

      this._otStyle = chosen.id;
      this._otDuration = chosen.dur;
      this._otKillDone = false;
      this.invincibleFrames = chosen.dur + 20;

      // Execution Stage Anchor & Direction (位移补正: pull safely inside wall margin so blade & camera never clip!)
      const ax = clamp(target.pos[0], -ARENA_BOUND + 2.5, ARENA_BOUND - 2.5);
      const az = clamp(target.pos[2], -ARENA_BOUND + 2.5, ARENA_BOUND - 2.5);
      this._otAnchor = [ax, 0, az];
      let dx = ax - this.pos[0];
      let dz = az - this.pos[2];
      let dl = Math.hypot(dx, dz);
      if (dl < 0.05) {
        dx = Math.sin(this.yaw);
        dz = Math.cos(this.yaw);
        dl = 1;
      }
      this._otDir = [dx / dl, dz / dl];
      this._otBaseYaw = Math.atan2(this._otDir[0], this._otDir[1]);
      this._otCamSide = (this.otCount % 2 === 0) ? 1 : -1;

      this.yaw = this._otBaseYaw;
      target.pos[0] = ax;
      target.pos[1] = 0;
      target.pos[2] = az;
      target.beginOTVictim(this);
      target.yaw = this._otBaseYaw + Math.PI;

      this.showTech(chosen.title, chosen.sub, '#ff3038');
      sound.playOTStart();
      this.queueRumble(0.45, 0.72, 110);
      vfx.spawnGhost(this.rig.captureGhost(), [1.0, 0.16, 0.22], 0.28);
      vfx.spawnRing(ax, 0.14, az, 0.25, 2.4, [1.0, 0.15, 0.18], 0.26);

      // Natural Medium-Close Cinematic Execution Camera (full body + blade arc + arena awareness!)
      this.cameraEvent = {
        mode: 'ot',
        targetPos: [ax, 0, az],
        zoom: isCrawler ? 0.66 : 0.70,
        fov: 48,
        pitch: isCrawler ? 0.34 : 0.25,
        otYaw: this._otBaseYaw,
        sideAngle: this._otCamSide * 0.92,
        progress: 0,
        focusY: isCrawler ? 0.72 : 1.18,
      };
    }

    _canStartFlyingSwallow() {
      if (this._fsMustLand || this.flyingSwallowChain >= 3) return false;
      if (this.flyingSwallowChain === 0) return true;
      // 2nd & 3rd Flying Swallow REQUIRE hitting an enemy and vault-bouncing first!
      return this._fsCanChain;
    }

    _startFlyingSwallow(enemies, moveDir, sound, vfx) {
      if (!this._canStartFlyingSwallow()) return;
      // Directional Flying Swallow: follows player's Left Stick direction (`moveDir`),
      // soft-homing ONLY onto an enemy within a tight ~55° cone of that stick direction!
      let tgt = null;
      if (moveDir) {
        let bestScore = -1e9;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.alive) continue;
          const dx = e.pos[0] - this.pos[0];
          const dz = e.pos[2] - this.pos[2];
          const d = Math.hypot(dx, dz);
          if (d > 11.5 || d < 0.2) continue;
          const dot = (dx * moveDir[0] + dz * moveDir[2]) / d;
          if (dot < 0.56) continue; // Strictly honor player's pushed stick direction!
          const score = dot * 8.0 + (11.5 - d);
          if (score > bestScore) {
            bestScore = score;
            tgt = e;
          }
        }
      } else {
        tgt = this.findBestTarget(enemies, null, 10.5);
      }

      this._enterState('FLYING_SWALLOW');
      this.flyingSwallowChain++;
      this._fsHitEnemy = false;
      this._fsCanChain = false;
      this._fsBounceFrame = 0;
      // 3rd Flying Swallow is ALWAYS the final dive — MUST land on the floor afterward!
      if (this.flyingSwallowChain >= 3) {
        this._fsMustLand = true;
      }
      this.hitEnemiesThisSwing.clear();

      // Authentic NG2 Diagonal Downward Dive-Dash toward target/floor!
      if (tgt) {
        this._faceTarget(tgt, 1.0);
        const dx = tgt.pos[0] - this.pos[0];
        const dz = tgt.pos[2] - this.pos[2];
        const dHoriz = Math.hypot(dx, dz) || 1;
        const speedH = 22.5;
        const tReach = clamp(dHoriz / speedH, 0.08, 0.34);
        const aimY = tgt.pos[1] + (tgt.isCrawler() ? 0.30 : 0.62);
        const rawVy = (aimY - this.pos[1]) / tReach + 0.5 * (GRAVITY * 0.55) * tReach;
        this.vel[0] = (dx / dHoriz) * speedH;
        this.vel[2] = (dz / dHoriz) * speedH;
        this.vel[1] = tgt.pos[1] > this.pos[1] + 0.4 ? clamp(rawVy, -4.5, 3.2) : clamp(rawVy, -11.5, -2.4);
      } else {
        if (moveDir) this.yaw = Math.atan2(moveDir[0], moveDir[2]);
        this.vel[0] = Math.sin(this.yaw) * 21.5;
        this.vel[2] = Math.cos(this.yaw) * 21.5;
        // Diagonal downward dive directly toward the floor!
        this.vel[1] = -clamp(this.pos[1] * 3.0 + 2.2, 4.2, 9.5);
      }
      this.invincibleFrames = 8;
      sound.playFlyingSwallow();
      this.showTech(
        this.flyingSwallowChain >= 3
          ? '连环飞燕 ×3 (终结落地!)'
          : (this.flyingSwallowChain > 1 ? `连环飞燕 ×${this.flyingSwallowChain}` : '飞燕 Flying Swallow!'),
        this.flyingSwallowChain >= 3 ? '三连终结 · 必落地收招' : '斜下贯通斩 · 砍中敌人弹起方可连击',
        '#5ce1ff'
      );
      this.queueRumble(0.32, 0.58, 80);
      vfx.spawnGhost(this.rig.captureGhost(), [0.45, 0.85, 1.0], 0.24);
    }

    _startHelmBreaker(sound) {
      this._enterState('HELM_BREAKER');
      this.hitEnemiesThisSwing.clear();
      this._helmLanded = false;
      this._helmLandFrame = 0;
      this.vel[0] *= 0.25;
      this.vel[2] *= 0.25;
      this.vel[1] = -21.0;
      sound.playSlash(true, 0.85);
    }

    _startIzunaDrop(target, sound, vfx) {
      this._enterState('IZUNA_DROP');
      this.actionTarget = target;
      this.invincibleFrames = 60;
      this.izunaCount++;
      target.beginIzunaVictim(this);
      this.vel[0] = 0;
      this.vel[1] = 5.2; // Brief apex hang before deadly dive!
      this.vel[2] = 0;
      this.showTech('饭纲落 IZUNA DROP!!', '全程无敌 · 冲击波清场', '#ffb830');
      sound.playIzunaSpin();
      vfx.spawnSparks([this.pos[0], this.pos[1] + 1.0, this.pos[2]], 18, TRAIL_GOLD);
      this.cameraEvent = { mode: 'izuna', targetPos: this.pos, zoom: 0.78 };
    }

    _findCloseGuillotineTarget(enemies, maxDist = 2.95) {
      // Strictly find the closest live standing OR airborne/juggled humanoid enemy within proximity
      // (ignores stick direction so player can aim Guillotine Throw in ANY 360° direction, even backward toward a wall!)
      let best = null;
      let bestDist = maxDist;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive || e.isCrawler() || Math.abs(e.pos[1] - this.pos[1]) > 2.45) continue;
        if (e.state === 'GUILLOTINE_VICTIM' || e.state === 'OT_VICTIM' || e.state === 'IZUNA_VICTIM' || e.state === 'THROWN') continue;
        const d = Vec3.distXZ(this.pos, e.pos);
        if (d <= bestDist) {
          bestDist = d;
          best = e;
        }
      }
      return best;
    }

    _triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx) {
      // Close to an enemy (<= 2.95m) + X+A -> GUARANTEED Guillotine Throw (aimed by Left Stick)!
      // Farther from enemies (> 2.95m) + X+A -> Wind Run front-flip homing jump toward distant enemy!
      const closeTarget = this._findCloseGuillotineTarget(enemies, 2.95);
      if (closeTarget) {
        this._startGuillotineThrow(closeTarget, moveDir, sound, vfx);
        return;
      }
      this._performWindRun(enemies, moveDir, sound, vfx);
    }

    _startGuillotineThrow(target, moveDir, sound, vfx) {
      this._enterState('GUILLOTINE_THROW');
      this.actionTarget = target;
      // Honor player's Left Stick direction immediately (and allow live 360° steering during frames 1..13)!
      if (moveDir) {
        this._gtThrowYaw = Math.atan2(moveDir[0], moveDir[2]);
        this.yaw = this._gtThrowYaw;
      } else {
        this._faceTarget(target, 1.0);
        this._gtThrowYaw = this.yaw;
      }
      // Full invincibility through the entire Guillotine Throw AND airborne backflip landing!
      this.invincibleFrames = Math.max(this.invincibleFrames, 44);
      this.grabImmunityFrames = Math.max(this.grabImmunityFrames, 42);
      target.beginGuillotineVictim(this);
      // Vault cleanly up over the enemy's shoulders (both grounded & mid-air juggled victims!)
      this.pos[0] = clamp(lerp(this.pos[0], target.pos[0], 0.45), -ARENA_BOUND + 0.3, ARENA_BOUND - 0.3);
      this.pos[2] = clamp(lerp(this.pos[2], target.pos[2], 0.45), -ARENA_BOUND + 0.3, ARENA_BOUND - 0.3);
      this.pos[1] = Math.max(this.pos[1], target.pos[1] + 0.12, 0.55);
      this.vel[0] = 0;
      this.vel[1] = this.pos[1] > 1.3 ? 4.4 : 6.2;
      this.vel[2] = 0;
      this.showTech('断头摔 Guillotine Throw!', '推左摇杆控制甩出方向 · 撞墙必断肢 / 砸敌大硬直!', '#6ee7ff');
      this.queueRumble(0.42, 0.65, 95);
      sound.playDodge();
      vfx.spawnGhost(this.rig.captureGhost(), [0.35, 0.85, 1.0], 0.22);
    }

    _startUTCharge(isOLUT, essenceSys, sound, vfx) {
      this._enterState('UT_CHARGE');
      this.utStage = 0;
      this.utChargeFrames = 0;
      this.utEssenceAbsorbed = 0;
      this.isOLUT = isOLUT && essenceSys.countAvailableNear(this.pos, 15.0) > 0;
      this.vel[0] *= 0.2;
      this.vel[2] *= 0.2;
      if (this.isOLUT) {
        sound.playUTCharge(1);
        vfx.spawnRing(this.pos[0], 0.12, this.pos[2], 3.8, 0.35, [0.35, 0.82, 1.0], 0.22);
        this.showTech('落地吸魂 OLUT!', '瞬吸精华直出绝技', '#4ce0ff');
      }
    }

    _startUTRelease(sound, vfx) {
      this._enterState('UT_RELEASE');
      const isUT = this.utStage >= 2;
      this.utBlitzHitsLeft = isUT ? 9 : 5;
      this.utBlitzTimer = 0;
      this.invincibleFrames = isUT ? 74 : 44;
      sound.playUTRelease(this.utStage);
      const col = isUT ? [1.0, 0.45, 0.18] : [0.35, 0.82, 1.0];
      vfx.spawnRing(this.pos[0], 0.15, this.pos[2], 0.5, isUT ? 5.6 : 3.8, col, 0.36);
      this.showTech(
        isUT ? '真龙闪华 UT!!' : '龙剑绝技 ET!',
        isUT ? '二段满级绝技 · 全程无敌' : '一段绝技 · 高速乱舞',
        isUT ? '#ff6a28' : '#4ce0ff'
      );
      this.shakeRequest = { intensity: isUT ? 0.45 : 0.24, duration: 0.22 };
      this.cameraEvent = { mode: 'ut', targetPos: this.pos, zoom: 0.84 };
    }

    _startReverseWind(moveDir, sound, vfx, isFurious = false) {
      this._enterState('DODGE');
      this.invincibleFrames = 14;
      if (moveDir) {
        this.yaw = Math.atan2(moveDir[0], moveDir[2]);
      }
      const spd = 16.5;
      this.vel[0] = Math.sin(this.yaw) * spd;
      this.vel[2] = Math.cos(this.yaw) * spd;
      sound.playDodge();
      this.queueRumble(0.20, 0.42, 55);
      vfx.spawnGhost(this.rig.captureGhost(), [0.22, 0.78, 1.0], 0.24);
      vfx.spawnDust(this.pos, 8, 1.1);
      if (isFurious) {
        this.showTech('狂风脱离!', '受击防御瞬闪', '#5ce1ff');
      }
    }

    _startShuriken(enemies, moveDir, projectiles, sound) {
      const tgt = this.findBestTarget(enemies, moveDir, 15.0);
      if (tgt) this._faceTarget(tgt, 1.0);
      else if (moveDir) this.yaw = Math.atan2(moveDir[0], moveDir[2]);

      const dir = tgt
        ? Vec3.normalize([0, 0, 0], [tgt.pos[0] - this.pos[0], (tgt.pos[1] + 1.0) - (this.pos[1] + 1.25), tgt.pos[2] - this.pos[2]])
        : [Math.sin(this.yaw), 0, Math.cos(this.yaw)];

      projectiles.spawnPlayerShuriken([this.pos[0], this.pos[1] + 1.28, this.pos[2]], dir, tgt);
      sound.playShuriken();
      this.queueRumble(0.08, 0.24, 30);

      if (!this.isGrounded()) {
        // Air shuriken stalls fall briefly (authentic NG2!)
        this.vel[1] = Math.max(this.vel[1], 1.6);
      }
      this._enterState('SHURIKEN');
    }

    _startNinpo(enemies, projectiles, sound, vfx) {
      if (!this.infiniteKi && this.ki <= 0) {
        this.showTech('忍法气不足', '吸收红魂补充', '#ff6b6b');
        return;
      }
      if (!this.infiniteKi) this.ki--;
      this._enterState('NINPO');
      this.invincibleFrames = 44;
      this.vel[0] *= 0.15;
      this.vel[2] *= 0.15;
      const tgt = this.findBestTarget(enemies, null, 18.0);
      if (tgt) this._faceTarget(tgt, 1.0);
      this.actionTarget = tgt;
      sound.playNinpoCast();
      vfx.spawnRing(this.pos[0], 0.25, this.pos[2], 0.4, 4.5, [1.0, 0.35, 0.08], 0.45);
      this.showTech('忍法 · 火炎龙!!', 'Art of the Inferno', '#ff5b1f');
      this.shakeRequest = { intensity: 0.4, duration: 0.28 };
    }

    /**
     * Called when an enemy attack / projectile hits Ryu!
     */
    receiveAttack(hit, vfx, sound) {
      if (this.isDead()) return false;
      if (this.isInvincible()) {
        if (hit.isExplosion || hit.isGrab) {
          this.onIFrameDodge(hit.isExplosion ? '无敌帧穿爆标!' : '无敌帧躲投技!');
        }
        return false;
      }

      // Grab check (unblockable, STRICT SINGLE-GRABBER LOCK!)
      if (hit.isGrab && hit.attacker) {
        // NEVER allow a second enemy to grab Ryu while already grabbed or in post-grab immunity!
        if (this.state === 'GRABBED' || this.grabber !== null || this.grabImmunityFrames > 0) {
          return false;
        }
        const isISBomb = hit.attacker.type === 'is';
        const isSuicide = !!(hit.isSuicide || isISBomb || hit.attacker.isDelimbed());
        this._enterState('GRABBED');
        this.grabber = hit.attacker;
        this.grabEscapeProgress = 0;
        this.grabIsSuicide = isSuicide;
        this.grabDrainTimer = 0.22;
        this.grabTimer = isISBomb ? 1.45 : (isSuicide ? 1.35 : 2.05);
        this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
        sound.playGrabWarning();
        this.showTech(
          isISBomb ? '爆忍自爆抓取!!' : (isSuicide ? '断肢自爆抓取!!' : '敌人抓取持续扣血!'),
          isISBomb ? '快狂按 X/Y/A 挣脱，爆忍即将引爆自爆!!' : '狂按 X/Y/A 挣脱!!',
          '#ff2e3a'
        );
        return true;
      }

      // Active Guard-Parry Interception (RT + X/Y Parry Stance catches incoming melee & projectiles -> X-Cross VFX!)
      if (this.state === 'PARRY_STANCE' && !hit.isExplosion && !hit.isGrab) {
        this._triggerParrySuccess(hit.attacker || null, hit.fromPos || null, vfx, sound);
        return false;
      }

      // Authentic 9-Hit Guard Check (blade heats redder every hit; 9th blocked hit -> Guard Break Stagger!)
      if (this.isGuarding() && !hit.unblockable) {
        this.guardHits = Math.min(this.maxGuardHits, this.guardHits + 1);
        this._guardCoolTimer = 1.6;
        this.guardMeter = Math.max(0, Math.round(((this.maxGuardHits - this.guardHits) / this.maxGuardHits) * 100));
        this.counterWindow = 14;
        this._lastGuardAttacker = hit.attacker || null;
        const sparkPos = [this.pos[0] + Math.sin(this.yaw) * 0.5, this.pos[1] + 1.15, this.pos[2] + Math.cos(this.yaw) * 0.5];
        const heatRatio = this.guardHits / this.maxGuardHits;
        vfx.spawnSparks(sparkPos, 16, [1.0, 0.92 - heatRatio * 0.65, 0.55 - heatRatio * 0.45]);

        if (this.guardHits >= this.maxGuardHits) {
          // 9th Blocked Hit -> Genuine Guard Break Stagger!
          this._enterState('GUARD_BREAK');
          sound.playGuardBreak();
          this.showTech('破防 GUARD BREAK!!', '连防 9 次崩防硬直！', '#ff2e38');
          this.shakeRequest = { intensity: 0.68, duration: 0.30 };
          this.queueRumble(0.95, 0.85, 260);
          vfx.spawnSparks(sparkPos, 28, [1.0, 0.22, 0.14]);
          if (hit.fromPos) {
            const dx = this.pos[0] - hit.fromPos[0];
            const dz = this.pos[2] - hit.fromPos[2];
            const l = Math.hypot(dx, dz) || 1;
            this.vel[0] = (dx / l) * 6.8;
            this.vel[2] = (dz / l) * 6.8;
          }
        } else {
          this._enterState('GUARD_STUN');
          sound.playGuardClang(false);
          this.shakeRequest = { intensity: 0.20 + heatRatio * 0.16, duration: 0.11 };
          this.queueRumble(0.36 + heatRatio * 0.25, 0.78, 72);
          if (this.guardHits >= 7) {
            this.showTech(`刀刃过热 (${this.guardHits}/9)`, '即将破防！请里风脱离或弹反', '#ff4d3d');
          }
          if (hit.fromPos) {
            const dx = this.pos[0] - hit.fromPos[0];
            const dz = this.pos[2] - hit.fromPos[2];
            const l = Math.hypot(dx, dz) || 1;
            this.vel[0] = (dx / l) * 4.5;
            this.vel[2] = (dz / l) * 4.5;
          }
        }
        return false;
      }

      // Direct Hit Taken -> NG2 Red / White Damage split!
      const dmg = hit.damage || 15;
      if (!this.godMode) {
        this.hp = Math.max(0, this.hp - dmg);
        // 38% becomes permanent Red Damage cap reduction; 62% stays recoverable white damage!
        this.recoverableCap = Math.max(this.hp, this.recoverableCap - dmg * 0.38);
      }
      this.hitFlash = 1.0;
      this.comboCount = 0;
      this.splatterBlood(0.18, { body: 0.22, arms: 0.14, head: 0.10, blade: 0.0 });
      sound.playPlayerHurt();
      this.queueRumble(hit.isExplosion ? 1.0 : 0.82, hit.isExplosion ? 0.92 : 0.65, hit.isExplosion ? 260 : 165);
      vfx.spawnBloodBurst([this.pos[0], this.pos[1] + 1.1, this.pos[2]], null, hit.lightTag ? 6 : 14, !hit.lightTag);
      this.shakeRequest = { intensity: hit.isExplosion ? 0.78 : 0.42, duration: hit.isExplosion ? 0.32 : 0.20 };

      if (this.hp <= 0) {
        this._enterState('DEAD');
        this.showTech('力尽败北', '按重新开始或沙盒复活', '#ff2e3a');
        return true;
      }

      // Light IS stick tag doesn't heavy-stagger mid-combo unless neutral
      if (!hit.lightTag || this.state === 'IDLE' || this.state === 'RUN' || this.state === 'UT_CHARGE') {
        this._enterState('HURT');
        if (hit.fromPos) {
          const dx = this.pos[0] - hit.fromPos[0];
          const dz = this.pos[2] - hit.fromPos[2];
          const l = Math.hypot(dx, dz) || 1;
          const kb = hit.knockback || 5.2;
          this.vel[0] = (dx / l) * kb;
          this.vel[2] = (dz / l) * kb;
        }
        if (hit.isExplosion) this.vel[1] = 5.5;
      }
      return true;
    }

    /**
     * 60 Hz Fixed Physics & Combat Step
     */
    step(dt, input, camYaw, enemies, essenceSys, projectiles, vfx, sound) {
      this.prevPos[0] = this.pos[0];
      this.prevPos[1] = this.pos[1];
      this.prevPos[2] = this.pos[2];
      this.prevYaw = this.yaw;

      this.stateFrame++;
      if (this.invincibleFrames > 0) this.invincibleFrames--;
      if (this.grabImmunityFrames > 0) this.grabImmunityFrames--;
      if (this._windRunLockFrames > 0) this._windRunLockFrames--;
      if (this.counterWindow > 0) this.counterWindow--;
      if (this._parryCooldown > 0) this._parryCooldown--;
      if (this.justLandedFrames > 0) this.justLandedFrames--;
      if (this.preLandHeavyBuffer > 0) this.preLandHeavyBuffer--;
      if (this.olutBufferFrames > 0) this.olutBufferFrames--;
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
      if (this.techBanner.timer > 0) this.techBanner.timer = Math.max(0, this.techBanner.timer - dt);
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.comboCount = 0;
      }

      // Authentic 9-Hit Guard Integrity:
      // - While continuously holding Guard, hits accumulate strictly up to 9 (no auto-decay).
      // - The moment Guard (RT / Shift / L) is released or exited (outside GUARD_BREAK stagger),
      //   guard count immediately resets back to full 9 hits!
      if (this.state !== 'GUARD_BREAK' && this.state !== 'GUARD_STUN' && this.state !== 'PARRY_STANCE') {
        if (!input.isDown('guard') || !this.isGuarding()) {
          this.guardHits = 0;
          this._guardCoolTimer = 0;
        }
      }
      this.guardMeter = Math.max(0, Math.round(((this.maxGuardHits - this.guardHits) / this.maxGuardHits) * 100));

      // Emit subtle warning sparks from blade when 6-8 hits absorbed (near Guard Break!)
      if (this.guardHits >= 6 && this.stateFrame % 5 === 0) {
        vfx.particles.push({
          x: this.rig.weaponTip[0], y: this.rig.weaponTip[1], z: this.rig.weaponTip[2],
          vx: (Math.random() - 0.5) * 1.4, vy: 1.2 + Math.random(), vz: (Math.random() - 0.5) * 1.4,
          size: 0.14, r: 1.0, g: 0.24, b: 0.10, a: 0.88,
          life: 0.22, maxLife: 0.22, gravity: 2.0, additive: true,
        });
      }

      // Track turtle-guard duration for Black Spider Grab-Punish AI!
      if (this.isGuarding()) this.guardHoldFrames++;
      else this.guardHoldFrames = Math.max(0, this.guardHoldFrames - 2);

      // Wet Blood Dripping from Dragon Sword Tip + Authentic NG2 Chiburi (血振) Blood Shake when Idle!
      if (this.blood.blade > 0.22) {
        this._dripTimer -= dt;
        if (this._dripTimer <= 0) {
          this._dripTimer = 0.24 + (1.0 - this.blood.blade) * 0.35;
          vfx.spawnBloodDrip(this.rig.weaponTip);
        }
      }
      if (this.state === 'IDLE' && this.blood.blade > 0.42) {
        this._idleBloodTimer += dt;
        if (this._idleBloodTimer >= 3.2) {
          this._idleBloodTimer = 0;
          const sx = Math.cos(this.yaw);
          const sz = -Math.sin(this.yaw);
          vfx.spawnArterialJet(this.rig.weaponTip, [sx * 1.1, 0.25, sz * 1.1], 0.85);
          sound.playSlash(false, 1.55);
          this.blood.blade *= 0.32;
        }
      } else {
        this._idleBloodTimer = 0;
      }
      // Body & suit blood stays richly visible throughout combat, drying only very slowly (~75s)
      const dryRate = dt * 0.011;
      this.blood.body  = Math.max(0, this.blood.body  - dryRate);
      this.blood.arms  = Math.max(0, this.blood.arms  - dryRate);
      this.blood.head  = Math.max(0, this.blood.head  - dryRate);
      this.blood.blade = Math.max(0, this.blood.blade - dryRate * 0.55);

      // Buffer On-Landing UT when falling with NEUTRAL stick and pressing/holding Y!
      if (!this.isGrounded() && input.moveMag <= 0.25 && this.pos[1] <= 2.6 && this.vel[1] <= 3.2) {
        if (input.isPressed('heavy') || input.isDown('heavy')) {
          this.olutBufferFrames = 18;
        }
      }

      const moveDir = this._getMoveWorldDir(input, camYaw);
      const wasGrounded = this.isGrounded();

      // ==================== STATE MACHINE ====================
      switch (this.state) {
        case 'DEAD':
          this.vel[0] *= 0.85;
          this.vel[2] *= 0.85;
          break;

        case 'GRABBED':
          this._stepGrabbed(dt, input, enemies, vfx, sound);
          break;

        case 'HURT':
          this.vel[0] *= 0.86;
          this.vel[2] *= 0.86;
          if (this.stateFrame >= 16) {
            this._enterState(this.isGrounded() ? 'IDLE' : 'FALL');
          }
          break;

        case 'GUARD_BREAK':
          this.vel[0] *= 0.86;
          this.vel[2] *= 0.86;
          // Genuine 28-frame Guard Break stagger after 9 blocked hits!
          if (this.stateFrame >= 28) {
            this.guardHits = 0;
            this.guardMeter = 100;
            this._enterState('IDLE');
          }
          break;

        case 'Y_PREP':
          // Clean 10-frame Tap-Y vs Hold-Y decision (NEVER triggers both Y1 and UT Charge!)
          this.vel[0] *= 0.72;
          this.vel[2] *= 0.72;
          if (!input.isDown('heavy')) {
            // Released quickly (< 10 frames) -> Pure Short-Press Y (Heavy Slash / Launcher)!
            const dir = this._yPrepMoveDir || moveDir;
            this._yPrepMoveDir = null;
            if (dir && input.moveMag > 0.62) {
              this._startAttack('FWD_Y', enemies, dir, sound, vfx);
            } else {
              this._startAttack('Y1', enemies, dir, sound, vfx);
            }
            break;
          }
          if (this.stateFrame >= 10) {
            // Held cleanly past 10 frames -> Pure Long-Hold Y (UT Charge ONLY, zero Y1 swing!)
            this._yPrepMoveDir = null;
            this._startUTCharge(this.justLandedFrames > 0, essenceSys, sound, vfx);
            break;
          }
          break;

        case 'GUARD':
        case 'GUARD_STUN':
          this.vel[0] *= 0.82;
          this.vel[2] *= 0.82;

          // Guard-Parry (防反): while holding Guard, pressing X or Y triggers Parry!
          // - Right after blocking a hit (counterWindow > 0): instant Parry Success + X-Cross VFX!
          // - Before a hit lands: enters active 22-frame PARRY_STANCE to catch incoming steel/projectiles!
          if (input.consume('light') || input.consume('heavy')) {
            if (this.counterWindow > 0) {
              this.guardHits = Math.max(0, this.guardHits - 1);
              this.guardMeter = Math.max(0, Math.round(((this.maxGuardHits - this.guardHits) / this.maxGuardHits) * 100));
              this._triggerParrySuccess(this._lastGuardAttacker, null, vfx, sound);
              break;
            } else if (this._parryCooldown <= 0) {
              this._startParryStance(enemies, sound, vfx);
              break;
            }
          }
          // Close to enemy -> Guillotine Throw; Far from enemy -> Wind Run!
          if (input.consume('windRun')) {
            this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
            break;
          }
          // Reverse Wind / Furious Wind out of Guard!
          if (moveDir && (this.state === 'GUARD' || this.stateFrame >= 2)) {
            this._startReverseWind(moveDir, sound, vfx, this.state === 'GUARD_STUN');
            break;
          }
          if (this.state === 'GUARD_STUN') {
            if (this.stateFrame >= 10) {
              if (input.isDown('guard')) {
                this._enterState('GUARD');
              } else {
                this.guardHits = 0;
                this.guardMeter = 100;
                this._enterState('IDLE');
              }
            }
            break;
          }
          if (input.consume('jump')) {
            this.guardHits = 0;
            this.guardMeter = 100;
            this._performJump(moveDir, sound);
            break;
          }
          if (input.consume('ninpo')) {
            this.guardHits = 0;
            this.guardMeter = 100;
            this._startNinpo(enemies, projectiles, sound, vfx);
            break;
          }
          if (!input.isDown('guard')) {
            this.guardHits = 0;
            this.guardMeter = 100;
            this._enterState('IDLE');
          }
          break;

        case 'PARRY_STANCE':
          // 22-frame active deflection stance (any melee or projectile hit triggers PARRY_SUCCESS + X-Cross VFX!)
          this.vel[0] *= 0.78;
          this.vel[2] *= 0.78;
          if (this.stateFrame >= 6 && moveDir && input.isDown('guard')) {
            this._startReverseWind(moveDir, sound, vfx);
            break;
          }
          if (this.stateFrame >= 22) {
            this._parryCooldown = 6;
            if (input.isDown('guard')) {
              this._enterState('GUARD');
            } else {
              this.guardHits = 0;
              this.guardMeter = 100;
              this._enterState('IDLE');
            }
          }
          break;

        case 'PARRY_SUCCESS':
          // Invincible golden flash window after X-Cross Parry!
          // Press Y -> True Dragon Gleam (真龙闪华 small-area 360° burst)! Press X -> Fast Counter Slash!
          this.vel[0] *= 0.75;
          this.vel[2] *= 0.75;
          if (this.stateFrame >= 2) {
            if (input.consume('heavy')) {
              this._startAttack('TRUE_DRAGON_GLEAM', enemies, moveDir, sound, vfx);
              break;
            }
            if (input.consume('light')) {
              this._startAttack('COUNTER', enemies, moveDir, sound, vfx);
              break;
            }
            if (input.consume('windRun')) {
              this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
              break;
            }
          }
          if (this.stateFrame >= 36) {
            this._enterState(input.isDown('guard') ? 'GUARD' : 'IDLE');
          }
          break;

        case 'DODGE':
          this.vel[0] *= 0.94;
          this.vel[2] *= 0.94;
          if (this.stateFrame === 4 || this.stateFrame === 8) {
            vfx.spawnGhost(this.rig.captureGhost(), [0.22, 0.78, 1.0], 0.20);
          }
          // Reverse Wind -> X+A (Close enemy = Guillotine Throw; Far enemy = Wind Run!)
          if (this.stateFrame >= 7 && input.consume('windRun')) {
            this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
            break;
          }
          if (this.stateFrame >= 12) {
            if (input.consume('jump')) {
              this._performJump(moveDir, sound);
              break;
            }
            // Instant OLUT / UT Charge or Attack out of Reverse Wind!
            if (input.isDown('heavy') && input.holdFrames('heavy') >= 4 && essenceSys.countAvailableNear(this.pos, 15.0) > 0) {
              this._startUTCharge(true, essenceSys, sound, vfx);
              break;
            }
            if (input.consume('heavy')) {
              const ot = this.findDelimbedOTTarget(enemies);
              if (ot) {
                this._startOT(ot, sound, vfx);
              } else {
                this._yPrepMoveDir = moveDir ? [moveDir[0], 0, moveDir[2]] : null;
                this._enterState('Y_PREP');
              }
              break;
            }
            if (input.consume('light')) {
              this._startAttack(moveDir ? 'FWD_X' : 'X1', enemies, moveDir, sound, vfx);
              break;
            }
          }
          if (this.stateFrame >= 17) {
            this._enterState(input.isDown('guard') ? 'GUARD' : 'IDLE');
          }
          break;

        case 'IDLE':
        case 'RUN':
          this._stepGroundFree(dt, input, moveDir, enemies, essenceSys, projectiles, vfx, sound);
          break;

        case 'JUMP':
        case 'FALL':
        case 'WIND_RUN':
        case 'WIND_PATH':
          this._stepAirFree(dt, input, moveDir, enemies, projectiles, vfx, sound);
          break;

        case 'SHURIKEN':
          this.vel[0] *= 0.88;
          this.vel[2] *= 0.88;
          if (this.stateFrame >= 7) {
            // Instant responsiveness after shuriken cancel!
            if (this.isGrounded()) {
              if (input.consume('windRun')) { this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx); break; }
              if (input.isDown('guard') && moveDir) {
                this._startReverseWind(moveDir, sound, vfx);
                break;
              }
              if (input.consume('jump')) { this._performJump(moveDir, sound); break; }
              if (input.consume('light')) { this._startAttack('X1', enemies, moveDir, sound, vfx); break; }
              if (input.consume('heavy')) {
                const ot = this.findDelimbedOTTarget(enemies);
                if (ot) {
                  this._startOT(ot, sound, vfx);
                } else {
                  this._yPrepMoveDir = moveDir ? [moveDir[0], 0, moveDir[2]] : null;
                  this._enterState('Y_PREP');
                }
                break;
              }
            } else {
              if (input.consume('windRun')) {
                const gt = this._findCloseGuillotineTarget(enemies, 3.65);
                if (gt) {
                  this._startGuillotineThrow(gt, moveDir, sound, vfx);
                  break;
                } else if (this._canStartFlyingSwallow()) {
                  this._startFlyingSwallow(enemies, moveDir, sound, vfx);
                  break;
                }
              }
              if (input.consume('heavy')) {
                if (moveDir && input.moveMag > 0.25 && this._canStartFlyingSwallow()) {
                  this._startFlyingSwallow(enemies, moveDir, sound, vfx);
                } else if (this.pos[1] <= 2.6 && this.vel[1] <= 3.2) {
                  this.olutBufferFrames = 22;
                } else {
                  this._startHelmBreaker(sound);
                }
                break;
              }
              if (input.consume('light')) {
                this._startAttack('AIR_X1', enemies, moveDir, sound, vfx);
                break;
              }
            }
          }
          if (this.stateFrame >= 10) {
            this._enterState(this.isGrounded() ? 'IDLE' : 'FALL');
          }
          break;

        case 'ATTACK':
          this._stepAttack(dt, input, moveDir, enemies, essenceSys, projectiles, vfx, sound);
          break;

        case 'FLYING_SWALLOW':
          this._stepFlyingSwallow(dt, input, moveDir, enemies, projectiles, vfx, sound);
          break;

        case 'HELM_BREAKER':
          this._stepHelmBreaker(dt, input, moveDir, enemies, projectiles, vfx, sound);
          break;

        case 'GUILLOTINE_THROW':
          this._stepGuillotine(dt, moveDir, enemies, vfx, sound);
          break;

        case 'IZUNA_DROP':
          this._stepIzunaDrop(dt, enemies, vfx, sound);
          break;

        case 'OT':
          this._stepOT(dt, vfx, sound);
          break;

        case 'UT_CHARGE':
          this._stepUTCharge(dt, input, moveDir, enemies, essenceSys, vfx, sound);
          break;

        case 'UT_RELEASE':
          this._stepUTRelease(dt, enemies, vfx, sound);
          break;

        case 'NINPO':
          this._stepNinpo(dt, enemies, projectiles, vfx);
          break;
      }

      // ==================== PHYSICS INTEGRATION ====================
      if (this.state !== 'OT' && this.state !== 'UT_RELEASE') {
        const fsGrav = (this.flyingSwallowChain >= 3) ? 0.90 : (this._fsHitEnemy ? 0.92 : 0.55);
        const gravScale = (this.state === 'ATTACK' && !this.isGrounded()) ? 0.30 :
                          (this.state === 'FLYING_SWALLOW') ? fsGrav :
                          (this.state === 'WIND_RUN' && this.vel[1] < 0) ? 1.38 :
                          (this.state === 'IZUNA_DROP' && this.stateFrame < 12) ? 0.25 : 1.0;
        if (!this.isGrounded() || this.vel[1] > 0) {
          this.vel[1] -= GRAVITY * gravScale * dt;
        }
      }

      this.pos[0] += this.vel[0] * dt;
      this.pos[1] += this.vel[1] * dt;
      this.pos[2] += this.vel[2] * dt;

      // Bulletproof Ground Landing Detection + Neutral-Stick On-Landing UT (落地吸魂 OLUT)!
      const isAirState = (
        this.state === 'JUMP' ||
        this.state === 'FALL' ||
        this.state === 'WIND_RUN' ||
        this.state === 'WIND_PATH' ||
        this.state === 'FLYING_SWALLOW'
      );
      if (this.pos[1] <= 0) {
        this.pos[1] = 0;
        if (!wasGrounded || (isAirState && this.vel[1] <= 0)) {
          this.vel[1] = 0;
          this.flyingSwallowChain = 0;
          this._fsHitEnemy = false;
          this._fsCanChain = false;
          this._fsMustLand = false;
          this._fsBounceFrame = 0;
          this.airAttacksUsed = 0;
          this.hasUsedWindPath = false;
          this.windRunTarget = null;
          this.justLandedFrames = 12; // Crisp 12-frame OLUT window!
          this.rig.triggerLandingSquash(0.20);
          vfx.spawnDust(this.pos, 6, 0.85);
          sound.playFootstep();

          if (isAirState) {
            // Neutral-stick near-landing Y -> Instant 落地吸魂 OLUT (or UT Charge)!
            const wantsOLUT = (this.olutBufferFrames > 0) || (input.moveMag <= 0.25 && input.isDown('heavy'));
            if (wantsOLUT) {
              this.olutBufferFrames = 0;
              input.clearBuffer('heavy');
              this._startUTCharge(true, essenceSys, sound, vfx);
            } else {
              this._enterState('IDLE');
            }
          } else if (this.state === 'ATTACK' && this.move && this.move.airHoverVy !== undefined) {
            this._enterState('IDLE');
          }
        } else {
          this.vel[1] = 0;
        }
      }

      // Arena flat courtyard boundaries (50m x 50m playable stone flat!)
      this.pos[0] = clamp(this.pos[0], -ARENA_BOUND, ARENA_BOUND);
      this.pos[2] = clamp(this.pos[2], -ARENA_BOUND, ARENA_BOUND);

      // Soft separation against live enemies (except during invincible dashes/throws/OT/UT)
      if (!this.isInvincible() && this.state !== 'GRABBED') {
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.alive || e.pos[1] > 1.0) continue;
          const dx = this.pos[0] - e.pos[0];
          const dz = this.pos[2] - e.pos[2];
          const d = Math.hypot(dx, dz);
          const minD = 0.82;
          if (d > 0.001 && d < minD) {
            const push = (minD - d) * 0.5;
            this.pos[0] += (dx / d) * push;
            this.pos[2] += (dz / d) * push;
          }
        }
      }

      // Update subtle Turn Banking & Head Look-At tracking toward nearest threatening ninja!
      if (this.state === 'RUN') {
        const yawDelta = wrapAngle(this.yaw - this.prevYaw);
        this._bankRoll = clamp(-yawDelta * 2.4, -0.26, 0.26);
      } else {
        this._bankRoll = 0;
      }

      if (this.state === 'IDLE' || this.state === 'RUN' || this.state === 'GUARD') {
        const nearest = this.findBestTarget(enemies, null, 16.0);
        if (nearest) {
          const toAng = Math.atan2(nearest.pos[0] - this.pos[0], nearest.pos[2] - this.pos[2]);
          const relYaw = wrapAngle(toAng - this.yaw);
          this._lookYaw = Math.abs(relYaw) < 1.35 ? clamp(relYaw * 0.65, -0.68, 0.68) : 0;
          const dy = (nearest.pos[1] + (nearest.isCrawler() ? 0.3 : 1.3)) - (this.pos[1] + 1.5);
          const distXZ = Math.max(1.0, Vec3.distXZ(this.pos, nearest.pos));
          this._lookPitch = clamp(-Math.atan2(dy, distXZ) * 0.6, -0.30, 0.32);
        } else {
          this._lookYaw = 0;
          this._lookPitch = 0;
        }
      } else {
        this._lookYaw = 0;
        this._lookPitch = 0;
      }

      // Update Rig Animation Pose & Weapon Ribbon Trail
      this._updateVisuals(dt, vfx);
    }

    _performJump(moveDir, sound) {
      this._enterState('JUMP');
      this._isWindRunJump = false;
      this.vel[1] = 11.8;
      if (moveDir) {
        this.yaw = Math.atan2(moveDir[0], moveDir[2]);
        this.vel[0] = moveDir[0] * 10.5;
        this.vel[2] = moveDir[2] * 10.5;
      }
      sound.playJump(false);
    }

    _performWindRun(enemies, moveDir, sound, vfx) {
      // Authentic NG2 Wind Run (风驱 X+A): low, snappy, forward-arcing 360° front-flip straight onto enemy -> clean landing!
      const tgt = this.findBestTarget(enemies, moveDir, 18.0);
      this._enterState('WIND_RUN');
      this._isWindRunJump = true;
      this._windRunLockFrames = 10; // Prevent same-press X+A from ever hijacking Wind Run into Guillotine Throw!
      this.windRunTarget = tgt;
      this.invincibleFrames = Math.max(this.invincibleFrames, 6);
      this.pos[1] = Math.max(this.pos[1], 0.08);
      this.vel[1] = 8.6; // Crisp low-arc vault (total ~0.44s airtime — NEVER stalls or hangs in mid-air!)
      if (tgt) {
        this._faceTarget(tgt, 1.0);
        const dx = tgt.pos[0] - this.pos[0];
        const dz = tgt.pos[2] - this.pos[2];
        const d = Math.hypot(dx, dz) || 1;
        const spd = clamp(d * 2.4, 9.5, 15.5);
        this.vel[0] = (dx / d) * spd;
        this.vel[2] = (dz / d) * spd;
        this.showTech('风驱 WIND RUN!', '前空翻追敌 · 接 A 风路 / X+A 断头摔 / 推摇杆+Y 飞燕', '#7ae8ff');
      } else {
        if (moveDir) this.yaw = Math.atan2(moveDir[0], moveDir[2]);
        this.vel[0] = Math.sin(this.yaw) * 12.8;
        this.vel[2] = Math.cos(this.yaw) * 12.8;
        this.showTech('风驱 WIND RUN!', '前空翻跃进 · 推摇杆+Y 飞燕', '#7ae8ff');
      }
      sound.playWindRun ? sound.playWindRun() : sound.playJump(true);
      this.queueRumble(0.28, 0.52, 75);
      if (vfx) {
        vfx.spawnRing(this.pos[0], 0.14, this.pos[2], 0.3, 2.6, [0.42, 0.88, 1.0], 0.26);
        vfx.spawnGhost(this.rig.captureGhost(), [0.32, 0.85, 1.0], 0.26);
        vfx.spawnDust(this.pos, 10, 1.2);
      }
    }

    _stepGroundFree(dt, input, moveDir, enemies, essenceSys, projectiles, vfx, sound) {
      // Priority 1: Ninpo (Y+B / Q)
      if (input.consume('ninpo')) {
        this._startNinpo(enemies, projectiles, sound, vfx);
        return;
      }

      // Priority 2: X+A / LB — Close to enemy (<= 2.95m) -> GUARANTEED Guillotine Throw; Farther away -> Wind Run!
      if (input.consume('windRun')) {
        this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
        return;
      }

      // Priority 3: Guard, Guard-Parry (RT + Attack) & Reverse Wind (RT + LS)
      if (input.isDown('guard')) {
        if ((input.consume('light') || input.consume('heavy')) && this._parryCooldown <= 0) {
          this._startParryStance(enemies, sound, vfx);
          return;
        }
        if (moveDir && (input.isPressed('guard') || input.moveMag > 0.55)) {
          this._startReverseWind(moveDir, sound, vfx);
          return;
        }
        this._enterState('GUARD');
        return;
      }

      // Priority 4: Jump
      if (input.consume('jump')) {
        this._performJump(moveDir, sound);
        return;
      }

      // Priority 5: 360° Gleaming Blade (360+Y / V)
      if (input.consume('spin360')) {
        this._startAttack('SPIN_360Y', enemies, moveDir, sound, vfx);
        return;
      }

      // Priority 6: Instant On-Landing UT (OLUT) if just landed + Y pressed/held with neutral stick & Essence available!
      if (this.justLandedFrames > 0 && input.isDown('heavy') && input.moveMag <= 0.35 && essenceSys.countAvailableNear(this.pos, 15.0) > 0) {
        input.clearBuffer('heavy');
        this._startUTCharge(true, essenceSys, sound, vfx);
        return;
      }

      // Priority 7: Heavy Button (Y) -> OT on delimbed enemy FIRST, otherwise clean Tap-Y vs Hold-Y separation (`Y_PREP`)!
      if (input.consume('heavy')) {
        const otTarget = this.findDelimbedOTTarget(enemies);
        if (otTarget) {
          this._startOT(otTarget, sound, vfx);
          return;
        }
        // Enter 8-frame Y_PREP: release early = Pure Short-Press Y; hold >= 8 frames = Pure UT Charge (NEVER both!)
        this._yPrepMoveDir = moveDir ? [moveDir[0], 0, moveDir[2]] : null;
        this._enterState('Y_PREP');
        return;
      }

      // Priority 8: Light Attack (X)
      if (input.consume('light')) {
        this._startAttack(moveDir && input.moveMag > 0.78 && this.state === 'RUN' ? 'FWD_X' : 'X1', enemies, moveDir, sound, vfx);
        return;
      }

      // Priority 9: Shuriken (B/E)
      if (input.consume('shuriken')) {
        this._startShuriken(enemies, moveDir, projectiles, sound);
        return;
      }

      // High-speed crisp zero-inertia ninja sprint
      if (moveDir) {
        const maxSpd = 10.6;
        const targetYaw = Math.atan2(moveDir[0], moveDir[2]);
        this.yaw = lerpAngle(this.yaw, targetYaw, 0.38);
        this.vel[0] = moveDir[0] * maxSpd * input.moveMag;
        this.vel[2] = moveDir[2] * maxSpd * input.moveMag;
        this.state = 'RUN';
        this.runPhase += dt * 15.5 * input.moveMag;
        this._footstepTimer -= dt;
        if (this._footstepTimer <= 0) {
          this._footstepTimer = 0.24;
          sound.playFootstep();
        }
      } else {
        this.vel[0] *= 0.65;
        this.vel[2] *= 0.65;
        if (Math.hypot(this.vel[0], this.vel[2]) < 0.2) {
          this.vel[0] = 0; this.vel[2] = 0;
        }
        this.state = 'IDLE';
      }
    }

    _stepAirFree(dt, input, moveDir, enemies, projectiles, vfx, sound) {
      // Active mid-air homing + iconic Front-Flip Afterimage Trail during WIND_RUN!
      if (this.state === 'WIND_RUN') {
        if (this.stateFrame === 2 || this.stateFrame === 5 || this.stateFrame === 8 || this.stateFrame === 11 || this.stateFrame === 14) {
          vfx.spawnGhost(this.rig.captureGhost(), [0.34, 0.86, 1.0], 0.24);
        }
        if (this.stateFrame <= 15 && this.stateFrame % 2 === 0) {
          vfx.particles.push({
            x: this.pos[0] + (Math.random() - 0.5) * 0.4,
            y: this.pos[1] + 0.85 + (Math.random() - 0.5) * 0.3,
            z: this.pos[2] + (Math.random() - 0.5) * 0.4,
            vx: -this.vel[0] * 0.18, vy: 0.4, vz: -this.vel[2] * 0.18,
            size: 0.26, r: 0.48, g: 0.90, b: 1.0, a: 0.72,
            life: 0.22, maxLife: 0.22, gravity: 0, additive: true,
          });
        }
        if (this.windRunTarget && this.windRunTarget.alive && this.stateFrame < 14) {
          const dx = this.windRunTarget.pos[0] - this.pos[0];
          const dz = this.windRunTarget.pos[2] - this.pos[2];
          const d = Math.hypot(dx, dz);
          if (d > 1.25) {
            const desiredSpd = clamp(d * 2.5, 8.0, 14.8);
            this.vel[0] += ((dx / d) * desiredSpd - this.vel[0]) * Math.min(1, dt * 10.0);
            this.vel[2] += ((dz / d) * desiredSpd - this.vel[2]) * Math.min(1, dt * 10.0);
            this.yaw = lerpAngle(this.yaw, Math.atan2(dx, dz), 0.35);
          } else {
            // Reached enemy: release homing lock cleanly & glide smoothly down beside them — NEVER hover/stop mid-air!
            this.windRunTarget = null;
            this.vel[0] *= 0.65;
            this.vel[2] *= 0.65;
          }
        }
        // After front-flip completes (~18 frames), naturally transition to FALL so Ryu lands cleanly!
        if (this.stateFrame >= 18 && this.vel[1] <= 0) {
          this.windRunTarget = null;
          this._enterState('FALL');
        }
      } else if (moveDir) {
        // Air control (crisp directional steering)
        this.vel[0] += (moveDir[0] * 9.5 - this.vel[0]) * Math.min(1, dt * 6.0);
        this.vel[2] += (moveDir[2] * 9.5 - this.vel[2]) * Math.min(1, dt * 6.0);
        this.yaw = lerpAngle(this.yaw, Math.atan2(moveDir[0], moveDir[2]), 0.22);
      }

      // Priority 1: Air X+A
      // - Early ground-jump staggered X+A (frames 1..8) -> Close enemy = Guillotine Throw; Far = Wind Run!
      // - Skip during _windRunLockFrames (first 10 frames of WIND_RUN) so Wind Run doesn't double-trigger.
      // - Mid-air close to enemy (<= 3.65m) -> Directional Guillotine Throw (断头摔)!
      // - Mid/Long range or open air -> Flying Swallow (飞燕, up to 3x chain!)
      if (input.consume('windRun')) {
        if (this.state === 'JUMP' && this.stateFrame <= 8 && !this._isWindRunJump) {
          this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
          return;
        }
        if (this._windRunLockFrames > 0) {
          return;
        }
        // After 3rd Flying Swallow (or committed whiff dive), MUST land before doing more air actions!
        if (this._fsMustLand) {
          return;
        }
        const gtTarget = this._findCloseGuillotineTarget(enemies, 3.65);
        if (gtTarget) {
          this._startGuillotineThrow(gtTarget, moveDir, sound, vfx);
          return;
        }
        if (this._canStartFlyingSwallow()) {
          this._startFlyingSwallow(enemies, moveDir, sound, vfx);
          return;
        }
      }

      // Priority 2: Wind Path Head-Stomp OR Wall Kick (Bird Flip) against the 4 Dojo Walls!
      if (!this._fsMustLand && input.consume('jump')) {
        // Wall Kick against any of the 4 perimeter fortress walls!
        const nearWallX = Math.abs(this.pos[0]) >= ARENA_BOUND - 0.85;
        const nearWallZ = Math.abs(this.pos[2]) >= ARENA_BOUND - 0.85;
        if ((nearWallX || nearWallZ) && this.pos[1] > 0.35 && this.pos[1] < 5.5) {
          const pushX = nearWallX ? -Math.sign(this.pos[0]) : 0;
          const pushZ = nearWallZ ? -Math.sign(this.pos[2]) : 0;
          const pl = Math.hypot(pushX, pushZ) || 1;
          this.vel[0] = (pushX / pl) * 10.5;
          this.vel[1] = 12.6;
          this.vel[2] = (pushZ / pl) * 10.5;
          this.yaw = Math.atan2(this.vel[0], this.vel[2]);
          this.invincibleFrames = 10;
          this.flyingSwallowChain = 0;
          this._fsHitEnemy = false;
          this._fsCanChain = false;
          this._fsMustLand = false;
          this._enterState('WIND_PATH');
          sound.playJump(true);
          this.queueRumble(0.42, 0.65, 85);
          vfx.spawnDust(this.pos, 10, 1.2);
          this.showTech('飞鸟返 Wall Kick!', '蹬墙腾空 · 接飞燕 / 兜割', '#64e5ff');
          return;
        }

        if (!this.hasUsedWindPath) {
          const wpTarget = this.findBestTarget(enemies, moveDir, 2.8);
          if (wpTarget) {
            this.hasUsedWindPath = true;
            this._enterState('WIND_PATH');
            this.invincibleFrames = 11;
            this.vel[1] = 12.2;
            if (moveDir) {
              this.vel[0] = moveDir[0] * 8.5;
              this.vel[2] = moveDir[2] * 8.5;
            }
            wpTarget.onWindPathStomp(vfx, sound);
            sound.playJump(true);
            this.queueRumble(0.45, 0.68, 85);
            vfx.spawnRing(wpTarget.pos[0], wpTarget.pos[1] + 1.5, wpTarget.pos[2], 0.2, 1.8, [0.5, 0.9, 1.0], 0.22);
            this.showTech('风路 Wind Path!', '踩头硬直 · 接飞燕/断头摔/落地吸魂', '#64e5ff');
            return;
          }
        }
      }

      // Priority 3: Air Y
      // - Pushing Left Stick (`moveMag > 0.25`) + Y -> Directional Flying Swallow (ONLY if hit-chain unlocked or 1st FS!)
      // - Neutral Stick (`moveMag <= 0.25`) near landing (`y <= 2.6m`, descending) + Y -> Buffer On-Landing UT (落地吸魂 OLUT!)
      // - Neutral Stick high in the air + Y -> Plunging Helm Breaker (兜割!)
      if (input.consume('heavy')) {
        if (this._fsMustLand) {
          // Final Flying Swallow MUST land! Only allow buffering OLUT cleanly on touchdown.
          if (input.moveMag <= 0.25 && this.pos[1] <= 2.6) {
            this.olutBufferFrames = 22;
          }
          return;
        }
        if (moveDir && input.moveMag > 0.25) {
          if (this._canStartFlyingSwallow()) {
            this._startFlyingSwallow(enemies, moveDir, sound, vfx);
          } else {
            this._startHelmBreaker(sound);
          }
        } else if (this._fsCanChain && this.pos[1] > 1.35) {
          // Quick follow-up Flying Swallow during enemy-hit vault bounce!
          this._startFlyingSwallow(enemies, moveDir, sound, vfx);
        } else if (this.pos[1] <= 2.6 && this.vel[1] <= 3.2) {
          // Neutral stick near ground -> Buffer OLUT cleanly instead of firing Flying Swallow or Helm Breaker!
          this.olutBufferFrames = 22;
        } else {
          this._startHelmBreaker(sound);
        }
        return;
      }

      // Priority 4: Air Light Combo (X, X, X -> leads into Izuna Drop!)
      if (!this._fsMustLand && input.consume('light') && this.airAttacksUsed < 3) {
        this._startAttack('AIR_X1', enemies, moveDir, sound, vfx);
        return;
      }

      // Priority 5: Air Shuriken
      if (!this._fsMustLand && input.consume('shuriken')) {
        this._startShuriken(enemies, moveDir, projectiles, sound);
        return;
      }

      if (this.vel[1] < 0 && this.state === 'JUMP') {
        this.state = 'FALL';
      }
    }

    _stepAttack(dt, input, moveDir, enemies, essenceSys, projectiles, vfx, sound) {
      const mv = this.move;
      const total = mv.startup + mv.active + mv.recovery;
      const f = this.stateFrame;

      // Velocity damping during attack
      this.vel[0] *= (f <= mv.startup + mv.active ? 0.88 : 0.78);
      this.vel[2] *= (f <= mv.startup + mv.active ? 0.88 : 0.78);

      // Kara-Cancel Window (Frames 1..5):
      // Ensures staggered X+A chord inputs (pressing X 1-4 frames before A) ALWAYS trigger
      // Wind Run (ground) or Guillotine Throw / Flying Swallow (air)!
      if (f <= 5 && (mv.id === 'X1' || mv.id === 'FWD_X' || mv.id === 'AIR_X1') && input.consume('windRun')) {
        if (this.isGrounded() || this.pos[1] < 0.35) {
          this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
        } else {
          const gtTarget = this._findCloseGuillotineTarget(enemies, 3.65);
          if (gtTarget) {
            this._startGuillotineThrow(gtTarget, moveDir, sound, vfx);
          } else if (this._canStartFlyingSwallow()) {
            this._startFlyingSwallow(enemies, moveDir, sound, vfx);
          }
        }
        return;
      }

      // (Clean Tap-Y vs Hold-Y is handled in Y_PREP; mid-combo Y1 never hijacks into UT Charge!)

      // Active Hitbox Window
      if (f === mv.startup && mv.slashArc) {
        const sa = mv.slashArc;
        const arcCenter = [this.pos[0], this.pos[1] + (sa.yOff !== undefined ? sa.yOff : 1.12), this.pos[2]];
        vfx.spawnSlashArc(arcCenter, this.yaw, sa.tilt, sa.radius, sa.sweep, mv.trailColor, mv.heavy ? 0.20 : 0.14, sa.thick, sa.start);
        if (mv.id === 'SPIN_360Y') {
          vfx.spawnSlashArc([this.pos[0], this.pos[1] + 0.92, this.pos[2]], this.yaw + 1.2, -0.14, 3.6, 360, [1.0, 0.48, 0.16], 0.26, 0.95, -180);
        }
      }
      if (f >= mv.startup && f < mv.startup + mv.active) {
        this._checkMeleeHits(mv, enemies, vfx, sound);
      }

      // Guard / Reverse Wind cancel window
      if (f >= mv.dodgeCancelAt && this.isGrounded() && input.isDown('guard') && moveDir) {
        this._startReverseWind(moveDir, sound, vfx);
        return;
      }

      // Shuriken Cancel window (Iconic NG2 recovery killer!)
      if (f >= mv.shurikenCancelAt && input.consume('shuriken')) {
        this._startShuriken(enemies, moveDir, projectiles, sound);
        return;
      }

      // Combo Chain Cancel window
      if (f >= mv.cancelAt) {
        // Check 360Y mid-string!
        if (this.isGrounded() && input.consume('spin360')) {
          this._startAttack('SPIN_360Y', enemies, moveDir, sound, vfx);
          return;
        }
        // Check X+A cancel out of recovery (ground: close=Guillotine, far=Wind Run; air: Air Guillotine Throw!)
        if (input.consume('windRun')) {
          if (this.isGrounded()) {
            this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
            return;
          } else {
            const gtAir = this._findCloseGuillotineTarget(enemies, 3.85);
            if (gtAir) {
              this._startGuillotineThrow(gtAir, moveDir, sound, vfx);
              return;
            }
          }
        }
        // Check Y branch (or IZUNA DROP / OT!)
        if (input.consume('heavy')) {
          if (mv.nextY === 'IZUNA_TRIGGER' || mv.nextY === 'AIR_FINISH') {
            const airVictim = this.findBestTarget(enemies, moveDir, 4.8, false, true);
            if (mv.nextY === 'IZUNA_TRIGGER' && airVictim) {
              this._startIzunaDrop(airVictim, sound, vfx);
            } else {
              this._startHelmBreaker(sound);
            }
            return;
          }
          // OT override if delimbed enemy is right next to you!
          if (this.isGrounded()) {
            const ot = this.findDelimbedOTTarget(enemies);
            if (ot && mv.id !== 'XY_LAUNCH') {
              this._startOT(ot, sound, vfx);
              return;
            }
          }
          if (mv.nextY) {
            this._startAttack(mv.nextY, enemies, moveDir, sound, vfx);
            return;
          }
        }
        // Check X branch
        if (input.consume('light') && mv.nextX) {
          this._startAttack(mv.nextX, enemies, moveDir, sound, vfx);
          return;
        }
        // After Launcher launches an enemy, allow immediate Air X1 follow-up!
        if (mv.autoFollowJump && !this.isGrounded() && f >= mv.startup + 4 && input.consume('light')) {
          this._startAttack('AIR_X1', enemies, moveDir, sound, vfx);
          return;
        }
      }

      if (f >= total) {
        this._enterState(this.isGrounded() ? 'IDLE' : 'FALL');
      }
    }

    _checkMeleeHits(mv, enemies, vfx, sound) {
      const fx = Math.sin(this.yaw);
      const fz = Math.cos(this.yaw);
      const cosHalfArc = Math.cos((mv.arcDeg * 0.5) * Math.PI / 180);
      const hitCenter = [this.pos[0] + fx * (mv.range * 0.48), this.pos[1] + 1.0, this.pos[2] + fz * (mv.range * 0.48)];

      if (this.stateFrame === mv.startup) {
        vfx.pushDebugHitbox(hitCenter, mv.range * 0.52, mv.heavy ? [1, 0.35, 0.15] : [0.25, 0.85, 1], 0.14);
      }

      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive || this.hitEnemiesThisSwing.has(e)) continue;
        const dx = e.pos[0] - this.pos[0];
        const dy = Math.abs((e.pos[1] + 0.8) - (this.pos[1] + 0.9));
        const dz = e.pos[2] - this.pos[2];
        const d = Math.hypot(dx, dz);
        if (d > mv.range || dy > 2.2) continue;

        const dot = d > 0.05 ? (dx * fx + dz * fz) / d : 1.0;
        if (mv.arcDeg < 350 && dot < cosHalfArc && d > 1.1) continue;

        this.hitEnemiesThisSwing.add(e);
        const res = e.takeDamage({
          damage: mv.damage,
          delimbRate: mv.delimbRate,
          delimbLimbs: mv.delimbLimbs,
          decapChance: mv.decapChance || 0,
          guardDamage: mv.guardDamage,
          knockback: mv.knockback,
          launchVy: mv.launchVy || 0,
          airHoverVy: mv.airHoverVy || 0,
          fromPos: this.pos,
          heavy: mv.heavy,
          isCounter: mv.id === 'COUNTER' || mv.id === 'TRUE_DRAGON_GLEAM',
        }, this, vfx, sound);

        if (res.hit) {
          this.comboCount++;
          this.comboTimer = 3.2;
          this.karma += res.delimbed ? 450 : (mv.heavy ? 180 : 100);
          this.hitstopRequest = Math.max(this.hitstopRequest, res.delimbed ? 6 : mv.hitstop);
          if (res.blocked) {
            this.queueRumble(0.32, 0.72, 65);
          } else if (res.delimbed) {
            this.queueRumble(0.92, 0.90, 175);
          } else if (mv.heavy) {
            this.queueRumble(0.62, 0.72, 105);
          } else {
            this.queueRumble(0.24, 0.50, 52);
          }
          if (res.delimbed) {
            this.shakeRequest = { intensity: 0.56, duration: 0.22 };
          } else if (mv.heavy) {
            this.shakeRequest = { intensity: 0.34, duration: 0.15 };
          } else if (res.blocked) {
            this.shakeRequest = { intensity: 0.16, duration: 0.09 };
          } else {
            this.shakeRequest = { intensity: 0.15, duration: 0.09 };
          }
          if (res.delimbed) {
            this.showTech('断肢 DELIMB!', '按 Y 发动灭却 (OT) 处决', '#ff3b3b');
          }
          // Authentic NG2 Launcher Auto-Follow Jump!
          if (mv.autoFollowJump && this.isGrounded() && !res.blocked) {
            this.vel[1] = 10.6;
            this.pos[1] = 0.06;
            this.airAttacksUsed = 0;
          }
        }
      }
    }

    _stepFlyingSwallow(dt, input, moveDir, enemies, projectiles, vfx, sound) {
      const f = this.stateFrame;
      if (f % 3 === 1 && (!this._fsHitEnemy || f < this._fsBounceFrame + 6)) {
        vfx.spawnGhost(this.rig.captureGhost(), [0.4, 0.85, 1.0], 0.20);
      }

      // Active piercing diagonal-downward slash frames (before bounce completes)
      if (f === 3) {
        vfx.spawnSlashArc([this.pos[0], this.pos[1] + 1.0, this.pos[2]], this.yaw, 0.65, 2.3, 210, [0.45, 0.92, 1.0], 0.20, 0.72, -105);
      }
      if (f >= 1 && f <= 15 && (!this._fsHitEnemy || f <= this._fsBounceFrame + 2)) {
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.alive || this.hitEnemiesThisSwing.has(e)) continue;
          const d = Math.hypot(e.pos[0] - this.pos[0], e.pos[2] - this.pos[2]);
          const dy = Math.abs(e.pos[1] - this.pos[1]);
          if (d < 2.25 && dy < 2.15) {
            this.hitEnemiesThisSwing.add(e);
            const res = e.takeDamage({
              damage: 32,
              delimbRate: e.isAirborne() ? 0.20 : 0.28,
              delimbLimbs: ['leftArm', 'rightArm'],
              decapChance: 0.22,
              guardDamage: 48,
              knockback: 5.5,
              fromPos: this.pos,
              heavy: true,
            }, this, vfx, sound);
            if (res.hit) {
              this.comboCount++;
              this.comboTimer = 3.2;
              this.karma += res.decapitated ? 900 : 250;
              this.hitstopRequest = Math.max(this.hitstopRequest, res.decapitated ? 7 : 4);
              this.shakeRequest = { intensity: res.decapitated ? 0.68 : 0.34, duration: res.decapitated ? 0.26 : 0.14 };
              this.queueRumble(res.decapitated ? 0.95 : 0.58, res.decapitated ? 0.95 : 0.78, res.decapitated ? 180 : 95);
              if (res.decapitated) {
                this.showTech('飞燕斩首!!', 'HEADSHOT INSTANT KILL', '#ff3344');
              }

              // Authentic NG2 Kick-Off Bounce on first enemy struck during THIS Flying Swallow!
              if (!this._fsHitEnemy) {
                this._fsHitEnemy = true;
                this._fsBounceFrame = f;
                if (this.flyingSwallowChain < 3) {
                  // Kick off the enemy and vault UP a short height to unlock the next Flying Swallow!
                  this._fsCanChain = true;
                  this.pos[1] = Math.max(this.pos[1], 0.62);
                  this.vel[1] = 9.4;
                  this.vel[0] *= 0.42;
                  this.vel[2] *= 0.42;
                  vfx.spawnRing(e.pos[0], e.pos[1] + 1.05, e.pos[2], 0.2, 1.55, [0.45, 0.92, 1.0], 0.20);
                } else {
                  // 3rd (final) Flying Swallow NEVER bounces into a 4th — MUST dive cleanly to the ground!
                  this._fsCanChain = false;
                  this._fsMustLand = true;
                  this.vel[0] *= 0.48;
                  this.vel[2] *= 0.48;
                  this.vel[1] = Math.min(this.vel[1], -6.2);
                }
              }
            }
          }
        }
      }

      // Authentic NG2 Hit-Gated Chain (ONLY after hitting an enemy & vaulting off them, max 3x total!):
      if (this._fsCanChain && this.flyingSwallowChain < 3 && f >= this._fsBounceFrame + 4) {
        if (input.consume('windRun')) {
          this._startFlyingSwallow(enemies, moveDir, sound, vfx);
          return;
        }
        if (input.consume('heavy')) {
          if (moveDir && input.moveMag > 0.25) {
            this._startFlyingSwallow(enemies, moveDir, sound, vfx);
            return;
          } else if (this.pos[1] <= 1.35 && this.vel[1] < 0) {
            // Neutral stick near touchdown -> cleanly buffer OLUT!
            this.olutBufferFrames = 22;
            return;
          } else {
            this._startFlyingSwallow(enemies, moveDir, sound, vfx);
            return;
          }
        }
      }

      // Allow Shuriken cancel ONLY during a hit-vault bounce (NOT on the forced-landing 3rd Flying Swallow!)
      if (this._fsHitEnemy && !this._fsMustLand && f >= this._fsBounceFrame + 6 && input.consume('shuriken')) {
        this._startShuriken(enemies, moveDir, projectiles, sound);
        return;
      }

      // Horizontal drag & state finish
      if (this._fsHitEnemy && this.flyingSwallowChain < 3) {
        // Carry crisp parabolic vault arc off the enemy; allow generous follow-up window until landing/FALL
        this.vel[0] *= 0.96;
        this.vel[2] *= 0.96;
        if (f >= this._fsBounceFrame + 24) {
          this._enterState('FALL');
        }
      } else {
        // Whiffed diagonal dive OR 3rd/final Flying Swallow -> dive straight down to the ground!
        if (f >= 12) {
          this.vel[0] *= 0.88;
          this.vel[2] *= 0.88;
        }
        if (f >= 18) {
          this._fsMustLand = true;
          this._fsCanChain = false;
          this._enterState('FALL');
        }
      }
    }

    _stepHelmBreaker(dt, input, moveDir, enemies, projectiles, vfx, sound) {
      if (!this._helmLanded) {
        this.vel[1] = -24.0;
        if (this.pos[1] <= 0.15) {
          this._helmLanded = true;
          this._helmLandFrame = this.stateFrame;
          this.pos[1] = 0;
          this.vel[0] = 0;
          this.vel[1] = 0;
          this.vel[2] = 0;
          this.justLandedFrames = 11; // Allows OLUT right after Helm Breaker!
          this.rig.triggerLandingSquash(0.28);

          sound.playIzunaSlam();
          this.queueRumble(0.72, 0.82, 160);
          vfx.spawnRing(this.pos[0], 0.12, this.pos[2], 0.3, 3.2, TRAIL_HEAVY, 0.28);
          vfx.spawnSlashArc([this.pos[0], 0.9, this.pos[2]], this.yaw, 1.48, 2.35, 175, TRAIL_HEAVY, 0.20, 0.72, -85);
          vfx.spawnDust(this.pos, 14, 1.8);
          this.shakeRequest = { intensity: 0.48, duration: 0.22 };

          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (!e.alive) continue;
            if (Vec3.distXZ(this.pos, e.pos) < 3.1) {
              this.hitEnemiesThisSwing.add(e);
              e.takeDamage({
                damage: 36, delimbRate: 0.72, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'],
                guardDamage: 80, knockback: 6.5, fromPos: this.pos, heavy: true,
              }, this, vfx, sound);
              this.comboCount++;
              this.comboTimer = 3.2;
            }
          }
        }
        return;
      }

      // Grounded recovery after Helm Breaker impact (zero risk of getting stuck!)
      this.pos[1] = 0;
      this.vel[0] = 0;
      this.vel[1] = 0;
      this.vel[2] = 0;
      const rf = this.stateFrame - this._helmLandFrame;
      if (rf >= 4 && input.consume('shuriken')) {
        this._startShuriken(enemies, moveDir, projectiles, sound);
        return;
      }
      if (rf >= 6 && input.isDown('guard') && moveDir) {
        this._startReverseWind(moveDir, sound, vfx);
        return;
      }
      if (rf >= 8 && input.consume('windRun')) {
        this._triggerWindRunOrGuillotine(enemies, moveDir, sound, vfx);
        return;
      }
      if (rf >= 13 || this.stateFrame >= 60) {
        this._enterState('IDLE');
      }
    }

    _stepGuillotine(dt, moveDir, enemies, vfx, sound) {
      const f = this.stateFrame;
      const t = this.actionTarget;
      // Full 360° Left-Stick directional aim during spin-up frames 1..13!
      if (f < 14 && moveDir) {
        this._gtThrowYaw = Math.atan2(moveDir[0], moveDir[2]);
        this.yaw = lerpAngle(this.yaw, this._gtThrowYaw, 0.55);
      }
      if (t && t.alive && f < 14) {
        const ang = this._gtThrowYaw + (f / 14) * Math.PI;
        t.pos[0] = clamp(this.pos[0] + Math.sin(ang) * 0.85, -ARENA_BOUND + 0.2, ARENA_BOUND - 0.2);
        t.pos[1] = Math.max(0.35, this.pos[1] + 0.55);
        t.pos[2] = clamp(this.pos[2] + Math.cos(ang) * 0.85, -ARENA_BOUND + 0.2, ARENA_BOUND - 0.2);
      }
      if (f === 14 && t && t.alive) {
        // Snap facing cleanly to aimed Left-Stick direction and hurl enemy like a bowling missile!
        this.yaw = this._gtThrowYaw;
        const fx = Math.sin(this._gtThrowYaw);
        const fz = Math.cos(this._gtThrowYaw);
        t.launchThrown(fx * 26.5, 4.6, fz * 26.5, this, enemies, vfx, sound);
        // Keep Ryu 100% invincible through the post-throw backflip descent too!
        this.invincibleFrames = Math.max(this.invincibleFrames, 26);
        this.vel[0] = -fx * 4.5;
        this.vel[1] = 6.2;
        this.vel[2] = -fz * 4.5;
        sound.playSlash(true, 1.1);
        this.shakeRequest = { intensity: 0.34, duration: 0.15 };
        this.queueRumble(0.55, 0.72, 110);
        this.comboCount++;
        this.comboTimer = 3.2;
        this.karma += 400;
      }
      if (f >= 20) {
        this.actionTarget = null;
        if (this.pos[1] <= 0.05) {
          this.pos[1] = 0;
          this.vel[1] = 0;
          this._enterState('IDLE');
        } else {
          this._enterState('FALL');
        }
      }
    }

    _stepIzunaDrop(dt, enemies, vfx, sound) {
      const f = this.stateFrame;
      const t = this.actionTarget;
      // Spiral rapidly downward!
      if (f >= 10) {
        this.vel[1] = -25.0;
      }
      if (t && t.alive) {
        t.pos[0] = this.pos[0] + Math.sin(this.yaw + f * 0.55) * 0.35;
        t.pos[1] = Math.max(0.2, this.pos[1] - 0.15);
        t.pos[2] = this.pos[2] + Math.cos(this.yaw + f * 0.55) * 0.35;
        t.vel[0] = 0; t.vel[1] = 0; t.vel[2] = 0;
      }
      if (f % 3 === 0) {
        vfx.spawnGhost(this.rig.captureGhost(), TRAIL_GOLD, 0.18);
        this.queueRumble(0.24, 0.45, 50);
      }

      // IMPACT!!
      if (f >= 10 && this.pos[1] <= 0.15) {
        this.pos[1] = 0;
        this.vel[1] = 0;
        this.rig.triggerLandingSquash(0.32);
        sound.playIzunaSlam();
        this.queueRumble(1.0, 1.0, 380);
        vfx.spawnRing(this.pos[0], 0.14, this.pos[2], 0.5, 6.2, TRAIL_GOLD, 0.42);
        vfx.spawnRing(this.pos[0], 0.18, this.pos[2], 0.4, 4.2, [1.0, 0.3, 0.15], 0.34);
        vfx.spawnDust(this.pos, 24, 3.2);
        this.shakeRequest = { intensity: 1.05, duration: 0.42 };
        this.hitstopRequest = 8;

        if (t && t.alive) {
          t.pos[1] = 0;
          t.vel[1] = 0;
          t.takeDamage({
            damage: 140,
            delimbRate: 1.0,
            decapChance: 0.85,
            knockback: 2.5,
            fromPos: this.pos,
            heavy: true,
            isIzuna: true,
            isGroundSlam: true,
          }, this, vfx, sound);
        }

        // AoE shockwave knocks down / damages all nearby ninjas!
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.alive || e === t) continue;
          const d = Vec3.distXZ(this.pos, e.pos);
          if (d < 5.6) {
            e.takeDamage({
              damage: 42,
              delimbRate: 0.35,
              knockback: 10.5,
              launchVy: 6.2,
              fromPos: this.pos,
              heavy: true,
            }, this, vfx, sound);
          }
        }
        this.comboCount += 2;
        this.comboTimer = 3.5;
        this.karma += 1200;
        this.actionTarget = null;
        this.justLandedFrames = 12; // Authentic NG2: You can OLUT straight off an Izuna Drop!
        this._enterState('IDLE');
      }
    }

    _stepOT(dt, vfx, sound) {
      const f = this.stateFrame;
      const t = this.actionTarget;
      const dur = this._otDuration || 66;
      const style = this._otStyle || 'otNeckRend';
      if (!t || (!t.alive && !this._otKillDone)) {
        this.pos[1] = 0;
        this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
        this.actionTarget = null;
        this._enterState('IDLE');
        return;
      }

      // Lock zero physics drift so scripted blade-to-body displacement alignment is millimeter-accurate!
      this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
      const ax = this._otAnchor[0];
      const az = this._otAnchor[2];
      const fx = this._otDir[0];
      const fz = this._otDir[1];
      const baseYaw = this._otBaseYaw;
      const clampX = (v) => clamp(v, -ARENA_BOUND + 0.5, ARENA_BOUND - 0.5);

      // Helper: place Ryu cleanly at signed offset `signedDist` along approach axis
      // (+d = in front of victim facing +dir; -d = behind victim facing -dir) so the 1.15m blade cuts DEAD-CENTER through victim!
      const alignRyu = (signedDist, yVal, faceBack = false, rate = 0.38) => {
        const tx = clampX(ax - fx * signedDist);
        const tz = clampX(az - fz * signedDist);
        this.pos[0] = lerp(this.pos[0], tx, rate);
        this.pos[1] = yVal;
        this.pos[2] = lerp(this.pos[2], tz, rate);
        this.yaw = faceBack ? (baseYaw + Math.PI) : baseYaw;
      };

      // Update live cinematic camera progress & focus midpoint
      if (this.cameraEvent && this.cameraEvent.mode === 'ot') {
        this.cameraEvent.progress = clamp(f / dur, 0, 1);
        this.cameraEvent.targetPos = [ax, t.alive ? t.pos[1] : 0, az];
      }

      // Keep victim cleanly anchored on stage (subtle impact recoil shifts during hits)
      if (t.alive) {
        t.pos[0] = lerp(t.pos[0], ax, 0.35);
        t.pos[2] = lerp(t.pos[2], az, 0.35);
        t.yaw = baseYaw + Math.PI;
      }

      const emitKillFinisher = (slashTilt, slashY, slashSweep, ringRad) => {
        this._otKillDone = true;
        sound.playOTExecute();
        this.queueRumble(1.0, 1.0, 320);
        vfx.spawnSlashArc([ax, slashY, az], this.yaw, slashTilt, 2.95, slashSweep, [1.0, 0.18, 0.16], 0.36, 0.98, -slashSweep * 0.5);
        vfx.spawnSlashArc([ax, slashY - 0.12, az], this.yaw + 0.35, -slashTilt * 0.7, 2.45, 220, [1.0, 0.72, 0.32], 0.26, 0.52, -110);
        vfx.spawnBloodBurst([ax, slashY, az], [Math.sin(this.yaw), 0.85, Math.cos(this.yaw)], 56, true);
        vfx.spawnArterialJet([ax, slashY + 0.1, az], [Math.sin(this.yaw) * 0.4, 1.65, Math.cos(this.yaw) * 0.4], 2.5);
        vfx.spawnRing(ax, 0.15, az, 0.35, ringRad, TRAIL_OT, 0.36);
        vfx.spawnSparks([ax, slashY, az], 20, [1.0, 0.82, 0.48]);
        this.splatterBlood(0.62);
        if (t.alive) t.finishOTKill(this, vfx, sound);
        this.comboCount += 3;
        this.comboTimer = 4.0;
        this.karma += 1200;
        this.hitstopRequest = 9;
        this.shakeRequest = { intensity: 0.82, duration: 0.34 };
      };

      // ==================== CHOREOGRAPHY 1: 龙牙穿心断首 (66f) ====================
      if (style === 'otNeckRend') {
        if (f <= 11) {
          alignRyu(0.92, 0, false, 0.42);
          if (f === 4 || f === 8) vfx.spawnGhost(this.rig.captureGhost(), TRAIL_OT, 0.24);
        } else if (f <= 24) {
          alignRyu(0.74, 0, false, 0.48); // Deep blade-in-chest thrust spacing!
          if (f === 16) {
            sound.playOTStrike(false);
            if (t.alive) { t.setOTReaction('otImpaled', 1.0); t.pos[0] += fx * 0.14; t.pos[2] += fz * 0.14; }
            this.queueRumble(0.74, 0.86, 125);
            vfx.spawnSparks([ax, 1.15, az], 12, [1.0, 0.85, 0.55]);
            vfx.spawnBloodBurst([ax, 1.12, az], [fx, 0.45, fz], 32, true);
            vfx.spawnArterialJet([ax, 1.12, az], [fx * 1.1, 0.65, fz * 1.1], 1.75);
            this.splatterBlood(0.32);
            this.hitstopRequest = 5;
            this.shakeRequest = { intensity: 0.28, duration: 0.15 };
          }
        } else if (f <= 40) {
          alignRyu(0.78, 0, false, 0.45);
          if (t.alive && f >= 30 && f <= 38) t.pos[1] = Math.sin(((f - 30) / 8) * Math.PI) * 0.24;
          if (f === 32) {
            sound.playOTStrike(true);
            if (t.alive) t.setOTReaction('otStagger', 1.0);
            this.queueRumble(0.82, 0.90, 140);
            vfx.spawnSlashArc([ax, 1.18, az], this.yaw, 1.15, 2.35, 190, TRAIL_OT, 0.24, 0.78, -95);
            vfx.spawnBloodBurst([ax, 1.20, az], [fx * 0.5, 1.1, fz * 0.5], 38, true);
            vfx.spawnArterialJet([ax, 1.22, az], [fx * 0.4, 1.4, fz * 0.4], 1.9);
            this.splatterBlood(0.38);
            this.hitstopRequest = 5;
            this.shakeRequest = { intensity: 0.34, duration: 0.16 };
          }
        } else if (f <= 56) {
          alignRyu(0.84, 0, false, 0.45);
          if (t.alive) t.pos[1] = 0;
          if (f === 45) vfx.spawnGhost(this.rig.captureGhost(), TRAIL_OT, 0.22);
          if (f === 48) {
            emitKillFinisher(0.08, 1.42, 320, 3.6); // Razor-horizontal neck decapitation!
          }
        } else {
          alignRyu(0.95, 0, false, 0.25);
        }
      }
      // ==================== CHOREOGRAPHY 2: 居合瞬闪两断 (70f) ====================
      else if (style === 'otFlashBisect') {
        if (f <= 13) {
          alignRyu(1.18, 0, false, 0.40);
        } else if (f <= 25) {
          // Supersonic pass-through slash straight across victim (+1.18m -> -1.24m behind!)
          const u = clamp((f - 13) / 10, 0, 1);
          const sd = lerp(1.18, -1.24, u);
          alignRyu(sd, 0, false, 0.85);
          if (f === 16 || f === 19 || f === 22) vfx.spawnGhost(this.rig.captureGhost(), [1.0, 0.22, 0.26], 0.28);
          if (f === 18) {
            sound.playOTStrike(false);
            if (t.alive) t.setOTReaction('otStagger', 1.0);
            this.queueRumble(0.76, 0.88, 130);
            vfx.spawnSlashArc([ax, 1.05, az], baseYaw, 0.18, 2.75, 220, [1.0, 0.30, 0.22], 0.26, 0.85, -110);
            vfx.spawnBloodBurst([ax, 1.08, az], [fx, 0.55, fz], 36, true);
            this.splatterBlood(0.30);
            this.hitstopRequest = 5;
            this.shakeRequest = { intensity: 0.30, duration: 0.15 };
          }
        } else if (f <= 46) {
          // 180° pivot behind victim & lunge to -0.78m for ruthless back-spine impale!
          alignRyu(-0.78, 0, true, 0.42);
          if (f === 40) {
            sound.playOTStrike(true);
            if (t.alive) { t.setOTReaction('otImpaled', 1.0); t.pos[0] -= fx * 0.12; t.pos[2] -= fz * 0.12; }
            this.queueRumble(0.84, 0.92, 145);
            vfx.spawnSparks([ax, 1.12, az], 14, [1.0, 0.84, 0.48]);
            vfx.spawnBloodBurst([ax, 1.14, az], [-fx, 0.55, -fz], 40, true);
            vfx.spawnArterialJet([ax, 1.14, az], [-fx * 1.15, 0.72, -fz * 1.15], 1.85);
            this.splatterBlood(0.36);
            this.hitstopRequest = 6;
            this.shakeRequest = { intensity: 0.36, duration: 0.16 };
          }
        } else if (f <= 58) {
          alignRyu(-0.84, 0, true, 0.45);
          if (f === 52) {
            emitKillFinisher(1.42, 1.24, 240, 3.8); // Vertical overhead bisection cleave!
          }
        } else {
          alignRyu(-0.96, 0, true, 0.22);
        }
      }
      // ==================== CHOREOGRAPHY 3: 飞跃旋身斩首 (74f) ====================
      else if (style === 'otVaultGuillotine') {
        if (f <= 20) {
          alignRyu(0.82, 0, false, 0.46);
          if (f === 16) {
            sound.playOTStrike(false);
            if (t.alive) t.setOTReaction('otStagger', 1.0);
            this.queueRumble(0.70, 0.82, 110);
            vfx.spawnSlashArc([ax, 1.12, az], baseYaw, 1.18, 2.30, 195, TRAIL_OT, 0.22, 0.74, -95);
            vfx.spawnBloodBurst([ax, 1.12, az], [fx * 0.6, 1.0, fz * 0.6], 34, true);
            this.splatterBlood(0.28);
            this.hitstopRequest = 4;
            this.shakeRequest = { intensity: 0.26, duration: 0.13 };
          }
        } else if (f <= 40) {
          // Acrobatic vault leap HIGH over the enemy's head (+0.82m -> -0.84m behind)!
          const u = clamp((f - 20) / 20, 0, 1);
          const sd = lerp(0.82, -0.84, u);
          const arcY = Math.sin(u * Math.PI) * 1.82;
          alignRyu(sd, arcY, u > 0.55, 0.78);
          if (f % 4 === 0) vfx.spawnGhost(this.rig.captureGhost(), [0.95, 0.24, 0.34], 0.26);
          if (f === 22) sound.playJump(true);
        } else if (f <= 50) {
          alignRyu(-0.80, 0, true, 0.55);
          if (f === 44) {
            sound.playOTStrike(true);
            if (t.alive) t.setOTReaction('otImpaled', 1.0);
            this.rig.triggerLandingSquash(0.24);
            this.queueRumble(0.85, 0.90, 145);
            vfx.spawnDust([ax, 0, az], 12, 1.5);
            vfx.spawnSlashArc([ax, 1.18, az], baseYaw + Math.PI, 1.38, 2.40, 190, TRAIL_OT, 0.24, 0.80, -90);
            vfx.spawnBloodBurst([ax, 1.24, az], [-fx * 0.6, 0.75, -fz * 0.6], 40, true);
            this.splatterBlood(0.36);
            this.hitstopRequest = 5;
            this.shakeRequest = { intensity: 0.34, duration: 0.16 };
          }
        } else if (f <= 62) {
          alignRyu(-0.82, 0, true, 0.45);
          if (f === 56) {
            emitKillFinisher(-0.14, 1.40, 330, 3.8); // Reverse spin decapitation!
          }
        } else {
          alignRyu(-0.96, 0, true, 0.22);
        }
      }
      // ==================== CHOREOGRAPHY 4: 飞身贯心拔刀斩 (Crawler, 68f) ====================
      else if (style === 'otCrawlerImpale') {
        if (f <= 16) {
          // High leap landing tight over crawler (+1.35m -> +0.58m!)
          const u = clamp(f / 16, 0, 1);
          const sd = lerp(1.35, 0.58, u);
          const arcY = Math.sin(u * Math.PI) * 1.45;
          alignRyu(sd, arcY, false, 0.72);
          if (f === 5 || f === 10) vfx.spawnGhost(this.rig.captureGhost(), TRAIL_OT, 0.24);
        } else if (f <= 36) {
          alignRyu(0.58, 0, false, 0.60);
          if (f === 18) {
            sound.playOTStrike(false);
            if (t.alive) t.setOTReaction('otCrawlerPinned', 1.0);
            this.rig.triggerLandingSquash(0.28);
            this.queueRumble(0.84, 0.92, 150);
            vfx.spawnDust([ax, 0, az], 16, 1.8);
            vfx.spawnSparks([ax, 0.35, az], 14, [1.0, 0.85, 0.50]);
            vfx.spawnBloodBurst([ax, 0.42, az], [fx * 0.3, 1.3, fz * 0.3], 38, true);
            vfx.spawnArterialJet([ax, 0.38, az], [0, 1.6, 0], 1.9);
            this.splatterBlood(0.36);
            this.hitstopRequest = 6;
            this.shakeRequest = { intensity: 0.36, duration: 0.16 };
          }
          if (f === 29) {
            // Brutal blade twist while impaled!
            sound.playOTStrike(true);
            if (t.alive) t.setOTReaction('otCrawlerPinned', 1.0);
            this.queueRumble(0.76, 0.88, 125);
            vfx.spawnBloodBurst([ax, 0.42, az], [fx * 0.5, 1.2, fz * 0.5], 34, true);
            this.splatterBlood(0.30);
            this.hitstopRequest = 4;
            this.shakeRequest = { intensity: 0.28, duration: 0.13 };
          }
        } else if (f <= 54) {
          alignRyu(0.76, 0, false, 0.42);
          if (f === 48) {
            emitKillFinisher(0.16, 0.58, 320, 3.6); // Low spinning decapitation!
          }
        } else {
          alignRyu(0.92, 0, false, 0.22);
        }
      }
      // ==================== CHOREOGRAPHY 5: 双斩断头处刑 (Crawler, 64f) ====================
      else {
        if (f <= 12) {
          alignRyu(0.70, 0, false, 0.46);
          if (f === 4 || f === 8) vfx.spawnGhost(this.rig.captureGhost(), TRAIL_OT, 0.22);
        } else if (f <= 34) {
          alignRyu(0.66, 0, false, 0.50);
          if (f === 18) {
            sound.playOTStrike(false);
            if (t.alive) t.setOTReaction('otCrawlerPinned', 1.0);
            this.queueRumble(0.74, 0.84, 120);
            vfx.spawnSlashArc([ax, 0.52, az], baseYaw, 0.30, 2.35, 210, TRAIL_OT, 0.22, 0.72, -105);
            vfx.spawnBloodBurst([ax, 0.48, az], [fx, 0.8, fz], 34, true);
            this.splatterBlood(0.30);
            this.hitstopRequest = 5;
            this.shakeRequest = { intensity: 0.28, duration: 0.13 };
          }
          if (f === 30) {
            sound.playOTStrike(true);
            if (t.alive) t.setOTReaction('otCrawlerPinned', 1.0);
            this.queueRumble(0.80, 0.88, 130);
            vfx.spawnSlashArc([ax, 0.56, az], baseYaw, -0.35, 2.40, 215, TRAIL_OT, 0.22, 0.74, -105);
            vfx.spawnBloodBurst([ax, 0.52, az], [-fx * 0.4, 1.0, -fz * 0.4], 38, true);
            this.splatterBlood(0.34);
            this.hitstopRequest = 5;
            this.shakeRequest = { intensity: 0.32, duration: 0.14 };
          }
        } else if (f <= 52) {
          alignRyu(0.62, 0, false, 0.50);
          if (f === 45) {
            // Vertical guillotine execution slam into the stone floor!
            vfx.spawnDust([ax, 0, az], 22, 2.4);
            emitKillFinisher(1.48, 0.62, 210, 3.8);
          }
        } else {
          alignRyu(0.82, 0, false, 0.24);
        }
      }

      if (f >= dur) {
        this.pos[1] = 0;
        this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
        this.actionTarget = null;
        this._enterState('IDLE');
      }
    }

    _stepUTCharge(dt, input, moveDir, enemies, essenceSys, vfx, sound) {
      this.utChargeFrames++;
      this.vel[0] *= 0.78;
      this.vel[2] *= 0.78;

      // Natural charge progression (or accelerated by Essence absorption in EssenceSystem!)
      if (this.utStage === 0 && this.utChargeFrames >= 36) {
        this.utStage = 1;
        sound.playUTCharge(1);
        this.queueRumble(0.45, 0.70, 130);
        vfx.spawnRing(this.pos[0], 0.15, this.pos[2], 0.4, 3.2, [0.32, 0.82, 1.0], 0.32);
        this.showTech('一段绝技 ET READY', '继续蓄力至赤金进入 UT', '#44d4ff');
      } else if (this.utStage === 1 && this.utChargeFrames >= 72) {
        this.utStage = 2;
        sound.playUTCharge(2);
        this.queueRumble(0.75, 0.95, 190);
        vfx.spawnRing(this.pos[0], 0.15, this.pos[2], 0.5, 4.4, [1.0, 0.48, 0.14], 0.36);
        this.showTech('二段绝技 UT READY!!', '松开 Y 释放真龙闪华!', '#ff6e26');
      }

      // Swirling charge aura particles
      if (this.stateFrame % 2 === 0) {
        const col = this.utStage >= 2 ? [1.0, 0.42, 0.12] : (this.utStage === 1 ? [0.32, 0.82, 1.0] : [0.55, 0.72, 1.0]);
        const ang = this.stateFrame * 0.45;
        const rad = this.utStage >= 2 ? 1.15 : 0.85;
        vfx.particles.push({
          x: this.pos[0] + Math.cos(ang) * rad,
          y: this.pos[1] + 0.15,
          z: this.pos[2] + Math.sin(ang) * rad,
          vx: -Math.cos(ang) * 1.4, vy: 3.4, vz: -Math.sin(ang) * 1.4,
          size: this.utStage >= 2 ? 0.32 : 0.22,
          r: col[0], g: col[1], b: col[2], a: 0.85,
          life: 0.28, maxLife: 0.28, gravity: 0, additive: true,
        });
      }

      // Cancel charge cleanly with Guard/Reverse Wind or Jump!
      if (input.isDown('guard') && moveDir) {
        this._startReverseWind(moveDir, sound, vfx);
        return;
      }
      if (input.consume('jump')) {
        this._performJump(moveDir, sound);
        return;
      }

      // Release Y -> Unleash ET/UT if charged (or wait briefly for incoming OLUT essence orbs);
      // NEVER fire Y1 on early UT release so Short-Press Y and Long-Hold Y remain 100% mutually exclusive!
      if (!input.isDown('heavy')) {
        if (this.utStage >= 1) {
          this._startUTRelease(sound, vfx);
        } else if (this.isOLUT && this.utChargeFrames < 28 && essenceSys.countAvailableNear(this.pos, 15.0) > 0) {
          // Wait for incoming OLUT essence orbs to reach Ryu and auto-unleash!
        } else {
          this._enterState('IDLE');
        }
      }
    }

    _stepUTRelease(dt, enemies, vfx, sound) {
      this.utBlitzTimer -= dt;
      const isUT = this.utStage >= 2;
      const col = isUT ? [1.0, 0.52, 0.18] : [0.38, 0.85, 1.0];

      if (this.utBlitzTimer <= 0 && this.utBlitzHitsLeft > 0) {
        this.utBlitzHitsLeft--;
        this.utBlitzTimer = isUT ? 0.085 : 0.105;

        // Teleport-dash blitz to nearest live enemy within 10m!
        const tgt = this.findBestTarget(enemies, null, 11.5);
        vfx.spawnGhost(this.rig.captureGhost(), col, 0.26);
        if (tgt) {
          const ang = Math.random() * Math.PI * 2;
          const dist = Math.min(Vec3.distXZ(this.pos, tgt.pos), 1.45);
          this.pos[0] = clamp(tgt.pos[0] + Math.cos(ang) * 1.15, -ARENA_BOUND, ARENA_BOUND);
          this.pos[2] = clamp(tgt.pos[2] + Math.sin(ang) * 1.15, -ARENA_BOUND, ARENA_BOUND);
          this._faceTarget(tgt, 1.0);
        } else {
          this.pos[0] = clamp(this.pos[0] + Math.sin(this.yaw) * 1.8, -ARENA_BOUND, ARENA_BOUND);
          this.pos[2] = clamp(this.pos[2] + Math.cos(this.yaw) * 1.8, -ARENA_BOUND, ARENA_BOUND);
        }

        const isFinalHit = this.utBlitzHitsLeft === 0;
        sound.playSlash(true, isFinalHit ? 0.72 : 1.15 + Math.random() * 0.25);
        this.queueRumble(isFinalHit ? 1.0 : 0.55, isFinalHit ? 1.0 : 0.75, isFinalHit ? 310 : 75);
        vfx.spawnRing(this.pos[0], 0.95, this.pos[2], 0.4, isFinalHit ? 5.8 : 3.2, col, isFinalHit ? 0.36 : 0.20);
        // Blazing anime-speed multi-angle UT slash crescents across the arena!
        const tilt = isFinalHit ? 0.12 : ((this.utBlitzHitsLeft % 2 === 0 ? 0.75 : -0.75) + (Math.random() - 0.5) * 0.35);
        vfx.spawnSlashArc(
          [this.pos[0], this.pos[1] + 1.15, this.pos[2]],
          this.yaw,
          tilt,
          isFinalHit ? 4.4 : 2.9,
          isFinalHit ? 360 : 250,
          col,
          isFinalHit ? 0.34 : 0.22,
          isFinalHit ? 1.15 : 0.82,
          isFinalHit ? -180 : -125
        );

        const hitRadius = isFinalHit ? (isUT ? 5.5 : 4.2) : 3.4;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.alive) continue;
          if (Vec3.distXZ(this.pos, e.pos) <= hitRadius) {
            const res = e.takeDamage({
              damage: isFinalHit ? (isUT ? 78 : 52) : (isUT ? 28 : 22),
              delimbRate: isFinalHit ? 0.98 : 0.42,
              decapChance: isFinalHit && isUT ? 0.65 : 0,
              knockback: isFinalHit ? 11.0 : 1.5,
              launchVy: isFinalHit ? 7.5 : 0,
              fromPos: this.pos,
              heavy: true,
              isUT: true,
            }, this, vfx, sound);
            if (res.hit) {
              this.comboCount++;
              this.comboTimer = 3.5;
              this.karma += isUT ? 400 : 250;
            }
          }
        }
        if (isFinalHit) {
          sound.playIzunaSlam();
          this.shakeRequest = { intensity: 0.62, duration: 0.28 };
          this.hitstopRequest = 7;
        }
      }

      if (this.utBlitzHitsLeft <= 0 && this.utBlitzTimer <= -0.16) {
        this._enterState('IDLE');
      }
    }

    _stepNinpo(dt, enemies, projectiles, vfx) {
      if (this.stateFrame === 18) {
        const tgt = (this.actionTarget && this.actionTarget.alive)
          ? this.actionTarget
          : this.findBestTarget(enemies, null, 20.0);
        if (tgt) this._faceTarget(tgt, 1.0);
        const dir = [Math.sin(this.yaw), 0, Math.cos(this.yaw)];
        projectiles.spawnInfernoDragon([this.pos[0] + dir[0], this.pos[1] + 1.35, this.pos[2] + dir[2]], dir, tgt);
        vfx.spawnExplosion([this.pos[0] + dir[0], this.pos[1] + 1.35, this.pos[2] + dir[2]], 2.2, [1.0, 0.45, 0.1]);
      }
      if (this.stateFrame >= 36) {
        this.actionTarget = null;
        this._enterState('IDLE');
      }
    }

    _stepGrabbed(dt, input, enemies, vfx, sound) {
      if (!this.grabber || !this.grabber.alive) {
        this.grabber = null;
        this.grabImmunityFrames = 36;
        this._enterState('IDLE');
        return;
      }

      const isISBomb = this.grabber.type === 'is';
      const isSuicide = this.grabIsSuicide || isISBomb || this.grabber.isDelimbed();

      // Mash buttons (X / Y / A / B) to break free!
      if (input.isPressed('light') || input.isPressed('heavy') || input.isPressed('jump') || input.isPressed('shuriken')) {
        this.grabEscapeProgress += 0.25;
        vfx.spawnSparks([this.pos[0], this.pos[1] + 1.0, this.pos[2]], 6, [0.4, 0.9, 1.0]);
        this.queueRumble(0.22, 0.45, 45);
        if (this.grabEscapeProgress >= 1.0) {
          // Escaped!! Knock back grabber & grant grab immunity!
          this.grabber.onGrabEscaped(this.pos, vfx, sound);
          this.grabber = null;
          this.invincibleFrames = 22;
          this.grabImmunityFrames = 48;
          this._enterState('IDLE');
          sound.playDodge();
          this.showTech('挣脱投技!', '震退敌人并获得短暂无敌', '#4ee8ff');
          return;
        }
      }

      // Continuous Slow HP Drain while held by ANY enemy!
      this.grabDrainTimer -= dt;
      if (this.grabDrainTimer <= 0) {
        this.grabDrainTimer = 0.24;
        const tickDmg = isISBomb ? 2.5 : 3.8;
        if (!this.godMode) {
          this.hp = Math.max(0, this.hp - tickDmg);
          this.recoverableCap = Math.max(this.hp, this.recoverableCap - tickDmg * 0.35);
        }
        this.hitFlash = 0.65;
        this.splatterBlood(0.06, { body: 0.08, arms: 0.06, head: 0.02, blade: 0 });
        vfx.spawnBloodBurst([this.pos[0], this.pos[1] + 1.05, this.pos[2]], null, 7, false);
        this.queueRumble(0.32, 0.48, 65);
        if (isSuicide) {
          // Fiery armed-bomb warning sparks on IS Ninja / Suicide grabber!
          vfx.spawnSparks([this.grabber.pos[0], this.grabber.pos[1] + 1.15, this.grabber.pos[2]], 10, [1.0, 0.42, 0.08]);
          sound.playISTick ? sound.playISTick() : sound.playGuardClang(false);
        } else {
          sound.playHitFlesh(false);
        }
        if (this.hp <= 0) {
          this.grabber.endGrabAttack();
          this.grabber = null;
          this._enterState('DEAD');
          this.showTech('力尽败北', '被敌人抓死 · 按重新开始或沙盒复活', '#ff2e3a');
          return;
        }
      }

      // Intense flickering fire-bomb warning sparks on IS Ninja right before detonation!
      if (isSuicide && this.stateFrame % 4 === 0) {
        vfx.particles.push({
          x: this.grabber.pos[0] + (Math.random() - 0.5) * 0.4,
          y: this.grabber.pos[1] + 1.1,
          z: this.grabber.pos[2] + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 2.5, vy: 2.5, vz: (Math.random() - 0.5) * 2.5,
          size: 0.32, r: 1.0, g: 0.38, b: 0.08, a: 0.95,
          life: 0.16, maxLife: 0.16, gravity: 0, additive: true,
        });
      }

      this.grabTimer -= dt;
      if (this.grabTimer <= 0) {
        // Grab Finished -> IS Ninja / Delimbed Suicide Detonation OR Regular Grab Finisher!
        const finisherDmg = isISBomb ? 38 : (isSuicide ? 34 : 12);
        if (!this.godMode) {
          this.hp = Math.max(0, this.hp - finisherDmg);
          this.recoverableCap = Math.max(this.hp, this.recoverableCap - finisherDmg * 0.48);
        }
        this.hitFlash = 1.0;
        if (isSuicide) {
          vfx.spawnExplosion([this.pos[0], 0.9, this.pos[2]], 4.8, [1.0, 0.35, 0.08]);
          vfx.spawnRing(this.pos[0], 0.18, this.pos[2], 0.4, 5.4, [1.0, 0.28, 0.08], 0.36);
          sound.playISExplosion();
          this.queueRumble(1.0, 1.0, 380);
          this.showTech(isISBomb ? '爆忍自爆!!' : '断肢自爆!!', '遭遇重创击飞!', '#ff3b22');
          const bomber = this.grabber;
          bomber.killBySuicide(vfx);
          // Blast also knocks back any other nearby enemies caught in the explosion!
          if (enemies) {
            for (let i = 0; i < enemies.length; i++) {
              const e = enemies[i];
              if (!e.alive || e === bomber) continue;
              if (Vec3.distXZ(this.pos, e.pos) < 4.5) {
                e.takeDamage({
                  damage: 28, delimbRate: 0.35, knockback: 10.0, launchVy: 5.5,
                  fromPos: this.pos, heavy: true, isThrowImpact: true,
                }, this, vfx, sound);
              }
            }
          }
        } else {
          sound.playPlayerHurt();
          this.queueRumble(0.75, 0.65, 180);
          vfx.spawnBloodBurst([this.pos[0], 1.1, this.pos[2]], null, 20, true);
          this.grabber.endGrabAttack();
        }
        this.shakeRequest = { intensity: isSuicide ? 0.85 : 0.48, duration: isSuicide ? 0.38 : 0.24 };
        this.grabber = null;
        this.grabImmunityFrames = 54; // Guaranteed post-grab immunity so another enemy CANNOT chain-grab!
        this.vel[0] = -Math.sin(this.yaw) * (isSuicide ? 11.5 : 7.8);
        this.vel[1] = isSuicide ? 6.8 : 4.6;
        this.vel[2] = -Math.cos(this.yaw) * (isSuicide ? 11.5 : 7.8);
        this._enterState(this.hp <= 0 ? 'DEAD' : 'HURT');
      }
    }

    _updateVisuals(dt, vfx) {
      let targetPose = POSES.idle;
      let blend = 0.35;
      let emitTrail = false;
      let trailCol = TRAIL_LIGHT;

      switch (this.state) {
        case 'RUN':
          targetPose = getRunPose(this.runPhase, true);
          blend = 0.36;
          break;
        case 'GUARD':
        case 'GUARD_STUN':
          targetPose = POSES.guard;
          blend = 0.48;
          break;
        case 'PARRY_STANCE':
          targetPose = POSES.parryStance;
          blend = 0.72;
          break;
        case 'PARRY_SUCCESS':
          targetPose = POSES.parrySuccess;
          blend = 0.76;
          emitTrail = this.stateFrame <= 10;
          trailCol = TRAIL_GOLD;
          break;
        case 'DODGE':
          targetPose = getDodgeRollPose(this.stateFrame / 16);
          blend = 0.78;
          break;
        case 'JUMP':
          targetPose = POSES.jump;
          blend = 0.36;
          break;
        case 'WIND_RUN':
          targetPose = getWindRunFlipPose(this.stateFrame / 17);
          blend = 0.85;
          emitTrail = this.stateFrame <= 14;
          trailCol = [0.42, 0.90, 1.0];
          break;
        case 'WIND_PATH':
          targetPose = getWindPathFlipPose(this.stateFrame / 20);
          blend = 0.78;
          break;
        case 'FALL':
          targetPose = POSES.fall;
          blend = 0.28;
          break;
        case 'SHURIKEN':
          targetPose = POSES.shuriken;
          blend = 0.65;
          break;
        case 'UT_CHARGE':
          targetPose = POSES.utCharge;
          blend = 0.36;
          break;
        case 'Y_PREP':
          targetPose = POSES.utCharge;
          blend = 0.30;
          break;
        case 'UT_RELEASE':
          targetPose = getAttackPose(this.utBlitzHitsLeft % 2 === 0 ? 'slashR' : 'slashL', 0.85);
          blend = 0.80;
          emitTrail = true;
          trailCol = this.utStage >= 2 ? [1.0, 0.55, 0.16] : [0.35, 0.88, 1.0];
          break;
        case 'NINPO':
          targetPose = POSES.ninpoCast;
          blend = 0.42;
          break;
        case 'HURT':
        case 'GUARD_BREAK':
        case 'GRABBED':
          targetPose = POSES.hurt;
          blend = 0.48;
          break;
        case 'DEAD':
          targetPose = POSES.downed;
          blend = 0.22;
          break;
        case 'FLYING_SWALLOW':
          if (this._fsHitEnemy && this.flyingSwallowChain < 3 && this.stateFrame > this._fsBounceFrame + 2) {
            // Crisp kick-off vault-up pose off the struck enemy!
            targetPose = POSES.jump;
            blend = 0.52;
            emitTrail = false;
          } else {
            targetPose = getAttackPose('flyingSwallow', clamp(this.stateFrame / 16, 0, 1));
            blend = 0.82;
            emitTrail = this.stateFrame <= 14;
            trailCol = [0.55, 0.92, 1.0];
          }
          break;
        case 'HELM_BREAKER':
          targetPose = getAttackPose('helmBreaker', Math.min(1, this.stateFrame / 16));
          blend = 0.75;
          emitTrail = true;
          trailCol = TRAIL_HEAVY;
          break;
        case 'IZUNA_DROP':
          targetPose = getAttackPose('izunaSpin', 1.0, this.stateFrame * 0.72);
          blend = 0.84;
          emitTrail = true;
          trailCol = TRAIL_GOLD;
          break;
        case 'GUILLOTINE_THROW':
          targetPose = getAttackPose('spin360', this.stateFrame / 20);
          blend = 0.72;
          break;
        case 'OT':
          {
            const otStyle = this._otStyle || 'otNeckRend';
            const otDur = this._otDuration || 66;
            targetPose = getAttackPose(otStyle, clamp(this.stateFrame / otDur, 0, 1));
            blend = 0.82;
            emitTrail = this.stateFrame >= 10 && this.stateFrame <= otDur - 8;
            trailCol = TRAIL_OT;
          }
          break;
        case 'ATTACK':
          if (this.move) {
            const total = this.move.startup + this.move.active + this.move.recovery;
            const p = this.stateFrame / Math.max(1, total);
            targetPose = getAttackPose(this.move.animStyle, p);
            blend = 0.80;
            emitTrail = this.stateFrame >= Math.max(1, this.move.startup - 1) && this.stateFrame <= this.move.startup + this.move.active + 3;
            trailCol = this.move.trailColor;
          }
          break;
      }

      this.rig.blendToward(targetPose, blend);

      if (emitTrail) {
        vfx.pushTrailPoint('player', this.rig.weaponBase, this.rig.weaponTip, trailCol, 0.16);
      } else {
        vfx.breakTrail('player');
      }
    }

    render(renderer, meshes, dt, time, interpAlpha = 1.0) {
      const a = clamp(interpAlpha, 0, 1);
      this._renderPos[0] = this.prevPos[0] + (this.pos[0] - this.prevPos[0]) * a;
      this._renderPos[1] = this.prevPos[1] + (this.pos[1] - this.prevPos[1]) * a;
      this._renderPos[2] = this.prevPos[2] + (this.pos[2] - this.prevPos[2]) * a;
      const rYaw = lerpAngle(this.prevYaw, this.yaw, a);

      let bladeGlow = null;
      let bladeColorOverride = null;
      let bladeRimOverride = null;
      let rimOverride = null;

      // 9-Hit Guard Blade Heat Color Feedback (cool silver -> crimson -> blazing molten blood-red at 8/9!)
      if (this.guardHits > 0) {
        const heat = clamp(this.guardHits / (this.maxGuardHits - 1), 0, 1);
        bladeColorOverride = [
          0.92 + heat * 0.08,
          0.96 - heat * 0.84,
          1.00 - heat * 0.94,
        ];
        bladeGlow = [
          0.18 + heat * 1.85,
          0.32 * (1 - heat * 0.85),
          0.55 * (1 - heat * 0.92),
        ];
        bladeRimOverride = [1.0, 0.35 * (1 - heat), 0.25 * (1 - heat), 0.95];
        if (heat >= 0.6) {
          renderer.addPointLight(this._renderPos[0], this._renderPos[1] + 1.2, this._renderPos[2], 1.0, 0.14, 0.08, 4.5, 0.9 * heat);
        }
      }

      if (this.state === 'UT_CHARGE' || this.state === 'UT_RELEASE') {
        if (this.utStage >= 2) {
          bladeGlow = [1.8, 0.65, 0.16];
          bladeColorOverride = [1.0, 0.82, 0.42];
          rimOverride = [1.0, 0.55, 0.18, 0.95];
          renderer.addPointLight(this._renderPos[0], this._renderPos[1] + 1.2, this._renderPos[2], 1.0, 0.45, 0.12, 8.0, 2.2);
        } else if (this.utStage === 1) {
          bladeGlow = [0.35, 1.15, 1.8];
          bladeColorOverride = [0.65, 0.92, 1.0];
          rimOverride = [0.35, 0.85, 1.0, 0.90];
          renderer.addPointLight(this._renderPos[0], this._renderPos[1] + 1.2, this._renderPos[2], 0.30, 0.78, 1.0, 6.5, 1.6);
        } else {
          bladeGlow = [0.3, 0.55, 1.0];
        }
      } else if (this.state === 'OT' || this.state === 'IZUNA_DROP') {
        bladeGlow = [1.4, 0.35, 0.25];
        rimOverride = [1.0, 0.78, 0.30, 0.85];
      } else if (this.state === 'GUILLOTINE_THROW') {
        rimOverride = [0.65, 0.92, 1.0, 0.82];
      } else if (this.state === 'PARRY_STANCE') {
        bladeGlow = [1.1, 0.95, 0.55];
        bladeColorOverride = [1.0, 0.96, 0.82];
        rimOverride = [1.0, 0.90, 0.52, 0.86];
      } else if (this.state === 'PARRY_SUCCESS' || (this.state === 'ATTACK' && this.move && this.move.id === 'TRUE_DRAGON_GLEAM')) {
        bladeGlow = [2.0, 0.92, 0.25];
        bladeColorOverride = [1.0, 0.90, 0.48];
        rimOverride = [1.0, 0.75, 0.24, 0.96];
        renderer.addPointLight(this._renderPos[0], this._renderPos[1] + 1.25, this._renderPos[2], 1.0, 0.65, 0.20, 7.5, 2.0);
      } else if (this.counterWindow > 0) {
        rimOverride = [1.0, 0.95, 0.55, 0.92];
      }

      const breatheW = (this.state === 'IDLE' || this.state === 'GUARD' || this.state === 'UT_CHARGE') ? 1.0 : 0.15;
      this.rig.render(renderer, meshes, this._renderPos, rYaw, dt, this.vel[0], this.vel[2], time, {
        hitFlash: this.hitFlash,
        bladeGlowColor: bladeGlow,
        bladeColorOverride,
        bladeRimOverride,
        rimOverride,
        bloodZones: this.blood,
        bankRoll: this._bankRoll,
        lookYaw: this._lookYaw,
        lookPitch: this._lookPitch,
        breatheWeight: breatheW,
      });

      // Subtle glowing Guard / Parry ring when actively guarding or parrying
      if (this.isGuarding() || this.state === 'PARRY_STANCE' || this.state === 'PARRY_SUCCESS') {
        const isParryHot = this.state === 'PARRY_SUCCESS' || this.state === 'PARRY_STANCE' || this.counterWindow > 0;
        Mat4.fromTRSEuler(this._mTmp, this._renderPos[0], 0.12, this._renderPos[2], 0, time * (isParryHot ? 5.0 : 2.5), 0, isParryHot ? 1.32 : 1.15, 1, isParryHot ? 1.32 : 1.15);
        renderer.submitMesh(meshes.ring, this._mTmp, {
          color: isParryHot ? [1.0, 0.85, 0.32] : [0.88, 0.18, 0.22],
          emissive: isParryHot ? [1.4, 1.05, 0.28] : [0.95, 0.16, 0.20],
          alpha: isParryHot ? 0.62 : 0.40,
          castShadow: false,
        });
      }
    }
  }

  NG2.Player = Player;
})(window);

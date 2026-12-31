/**
 * NG2 Rebuilt - Black Spider Ninja Enemy Entity & State Machine
 * 4 Archetypes: Katana Ninja, Incendiary Shuriken (IS) Ninja, Claw Ninja, Bow Ninja.
 * Authentic NG2 AI:
 * - Active guarding + acrobatic backflip evasion against sloppy light-attack spam
 * - Coordinated multi-attacker melee rushes + off-angle IS/Bow harassment
 * - Unblockable Grab punish if player turtles in guard
 * - Physical 4-limb + head delimbing -> Crawling/Berserk Suicide Grab desperation phase!
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Vec3, Mat4, clamp, lerp, lerpAngle, randRange } = NG2.Math;
  const { POSES, getRunPose, getCrawlPose, getAttackPose } = NG2.Poses;

  const ARENA_BOUND = 21.0;
  const GRAVITY = 26.0;

  const ARCHETYPES = {
    katana: {
      name: '黑蜘蛛太刀忍',
      hp: 105,
      moveSpeed: 7.4,
      preferredDist: 2.8,
      suitColor: [0.12, 0.11, 0.16],
      armorColor: [0.24, 0.22, 0.29],
      accentColor: [0.76, 0.12, 0.16],
      bladeColor: [0.80, 0.84, 0.90],
      bladeEmissive: [0.12, 0.08, 0.12],
      eyeEmissive: [1.0, 0.24, 0.22],
      rimColor: [0.85, 0.25, 0.28, 0.44],
      weaponType: 'katana',
      hasScabbard: true,
      meleeDamage: 14,
      guardDamage: 24,
      delimbThreshold: 0.95,
    },
    is: {
      name: '黑蜘蛛爆标忍',
      hp: 95,
      moveSpeed: 7.8,
      preferredDist: 7.2,
      suitColor: [0.22, 0.09, 0.11],
      armorColor: [0.30, 0.16, 0.14],
      accentColor: [0.98, 0.46, 0.10],
      bladeColor: [0.90, 0.78, 0.65],
      bladeEmissive: [0.35, 0.14, 0.04],
      eyeEmissive: [1.0, 0.56, 0.14],
      rimColor: [1.0, 0.46, 0.16, 0.52],
      weaponType: 'dual',
      hasScabbard: false,
      meleeDamage: 12,
      guardDamage: 20,
      delimbThreshold: 0.88,
    },
    claw: {
      name: '黑蜘蛛白银爪忍',
      hp: 112,
      moveSpeed: 9.1,
      preferredDist: 2.6,
      suitColor: [0.16, 0.18, 0.23],
      armorColor: [0.76, 0.80, 0.86],
      accentColor: [0.86, 0.14, 0.26],
      bladeColor: [0.94, 0.97, 1.0],
      bladeEmissive: [0.32, 0.40, 0.62],
      eyeEmissive: [1.0, 0.28, 0.48],
      rimColor: [0.82, 0.88, 1.0, 0.58],
      weaponType: 'claws',
      hasScabbard: false,
      meleeDamage: 11,
      guardDamage: 34,
      delimbThreshold: 1.05,
    },
    bow: {
      name: '黑蜘蛛弓忍',
      hp: 82,
      moveSpeed: 6.8,
      preferredDist: 14.0,
      suitColor: [0.13, 0.18, 0.16],
      armorColor: [0.24, 0.30, 0.26],
      accentColor: [0.86, 0.42, 0.12],
      bladeColor: [0.75, 0.72, 0.68],
      bladeEmissive: [0.10, 0.08, 0.04],
      eyeEmissive: [1.0, 0.76, 0.20],
      rimColor: [0.55, 0.86, 0.48, 0.44],
      weaponType: 'bow',
      hasScabbard: false,
      meleeDamage: 10,
      guardDamage: 16,
      delimbThreshold: 0.78,
    },
  };

  let nextEnemyId = 1;

  class Enemy {
    constructor(type, pos, hpScale = 1.0) {
      this.id = nextEnemyId++;
      this.type = ARCHETYPES[type] ? type : 'katana';
      this.spec = ARCHETYPES[this.type];

      this.pos = [pos[0], pos[1] || 0, pos[2]];
      this.prevPos = [this.pos[0], this.pos[1], this.pos[2]];
      this._renderPos = [this.pos[0], this.pos[1], this.pos[2]];
      this.vel = [0, 0, 0];
      this.yaw = Math.atan2(-pos[0], -pos[2]);
      this.prevYaw = this.yaw;

      this.maxHp = Math.round(this.spec.hp * hpScale);
      this.hp = this.maxHp;
      this.alive = true;
      this.deathFadeTimer = 0;

      // Delimbing State
      this.delimbAccum = 0;
      this.delimbedLimb = null; // 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'
      this.blood = { body: 0, arms: 0, head: 0, blade: 0, seed: ((this.id * 2.37) % 10) + 0.5 };
      this._decapFountainTimer = 0;
      this._arterialPulseTimer = 0;

      // Combat & AI State
      this.state = 'STALK';
      this.stateFrame = 0;
      this.aiCooldown = randRange(0.25, 0.85);
      this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      this.strafeTimer = randRange(0.9, 2.2);
      this.guardHitsBlocked = 0;
      this.attackComboStep = 0;
      this.attackHitApplied = false;
      this.hitFlash = 0;
      this.runPhase = Math.random() * 6.28;
      this.isGrabbingPlayer = false;
      this.pendingAirDeath = false;
      this.thrownOwner = null;
      this.thrownHitSet = new Set();

      // Token assignment from Director
      this.hasMeleeToken = false;
      this.hasRangedToken = false;
      this.hasGrabToken = false;

      // 3D Rig
      this.rig = new NG2.CharacterRig({
        isPlayer: false,
        scale: this.type === 'claw' ? 1.03 : 1.0,
        suitColor: this.spec.suitColor,
        armorColor: this.spec.armorColor,
        accentColor: this.spec.accentColor,
        bladeColor: this.spec.bladeColor,
        bladeEmissive: this.spec.bladeEmissive,
        eyeEmissive: this.spec.eyeEmissive,
        rimColor: this.spec.rimColor,
        weaponType: this.spec.weaponType,
        hasScarf: true,
        hasScabbard: this.spec.hasScabbard,
      });

      this._mTmp = Mat4.create();
    }

    isDelimbed() {
      return this.delimbedLimb !== null;
    }

    isCrawler() {
      return this.delimbedLimb === 'leftLeg' || this.delimbedLimb === 'rightLeg';
    }

    isAirborne() {
      return this.pos[1] > 0.15;
    }

    isBusyOrStunned() {
      return (
        this.state === 'HURT' ||
        this.state === 'AIR_JUGGLED' ||
        this.state === 'DOWNED' ||
        this.state === 'THROWN' ||
        this.state === 'OT_VICTIM' ||
        this.state === 'IZUNA_VICTIM' ||
        this.state === 'GUILLOTINE_VICTIM' ||
        this.state === 'DEAD'
      );
    }

    _enter(next) {
      if (this.rig) this.rig.snapSpinAngles();
      this.state = next;
      this.stateFrame = 0;
      this.attackHitApplied = false;
    }

    _facePos(p, rate = 0.25) {
      const dx = p[0] - this.pos[0];
      const dz = p[2] - this.pos[2];
      if (Math.hypot(dx, dz) > 0.05) {
        this.yaw = lerpAngle(this.yaw, Math.atan2(dx, dz), rate);
      }
    }

    // ---- Victim / External Control Callbacks ----

    onWindPathStomp(vfx, sound) {
      if (!this.alive || this.state === 'OT_VICTIM' || this.state === 'IZUNA_VICTIM') return;
      this._enter('HURT');
      this.stateFrame = -18; // Longer 35-frame stagger so player can follow up!
      this.hitFlash = 0.8;
      this.vel[0] *= 0.2;
      this.vel[2] *= 0.2;
      vfx.spawnSparks([this.pos[0], this.pos[1] + 1.55, this.pos[2]], 10, [0.55, 0.9, 1.0]);
    }

    onHitByShuriken(player, vfx, sound) {
      if (!this.alive || this.state === 'OT_VICTIM' || this.state === 'IZUNA_VICTIM') return;
      this.hp -= 4;
      this.hitFlash = 0.65;
      sound.playHitFlesh(false);
      vfx.spawnBloodBurst([this.pos[0], this.pos[1] + 1.0, this.pos[2]], null, 5, false);

      if (this.hp <= 0) {
        this._die(player, vfx, sound, false);
        return;
      }
      if (this.state === 'AIR_JUGGLED') {
        // Authentic NG2: Shuriken suspends airborne enemies mid-air!
        this.vel[1] = Math.max(this.vel[1], 3.4);
      } else if (this.state !== 'GUARD' && this.state !== 'BACKFLIP') {
        // Interrupts enemy startup animations!
        this._enter('HURT');
        this.stateFrame = 6;
      }
    }

    beginOTVictim(player) {
      this._enter('OT_VICTIM');
      this._facePos(player.pos, 1.0);
      this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
      this.otReactionPose = this.isCrawler() ? 'crawlBase' : 'otStagger';
    }

    setOTReaction(poseName, hitFlashVal = 0.85) {
      this.otReactionPose = poseName;
      if (hitFlashVal > 0) this.hitFlash = Math.max(this.hitFlash, hitFlashVal);
    }

    finishOTKill(player, vfx, sound) {
      if (!this.alive) return;
      // Dramatic decapitation on OT + skyward arterial fountain + drench Ryu!
      if (!this.rig.severed.head) {
        this.rig.severed.head = true;
        this._decapFountainTimer = 0.85;
        vfx.spawnSeveredLimb(this.rig.jointWorld.head, 'head', this.spec.suitColor, [Math.sin(player.yaw), 1, Math.cos(player.yaw)]);
        vfx.spawnArterialJet(this.rig.jointWorld.head, [Math.sin(player.yaw) * 0.3, 1.4, Math.cos(player.yaw) * 0.3], 2.2);
      }
      this.blood.body = 1.0;
      this.blood.arms = 1.0;
      if (player && player.splatterBlood) player.splatterBlood(0.55);
      this._die(player, vfx, sound, true);
    }

    beginIzunaVictim(player) {
      this._enter('IZUNA_VICTIM');
      this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
    }

    beginGuillotineVictim(player) {
      this._enter('GUILLOTINE_VICTIM');
      this.vel[0] = 0; this.vel[1] = 0; this.vel[2] = 0;
    }

    /**
     * Called when Ryu successfully parries this enemy's strike (wide-open heavy deflection stagger!)
     */
    onParried(player, vfx, sound) {
      if (!this.alive || this.state === 'OT_VICTIM') return;
      this.attackHitApplied = true;
      this.isGrabbingPlayer = false;
      this._enter('HURT');
      // Negative starting frame gives a generous ~42-frame open stagger window for True Dragon Gleam follow-up!
      this.stateFrame = -26;
      this.hitFlash = 1.0;
      const dx = this.pos[0] - player.pos[0];
      const dz = this.pos[2] - player.pos[2];
      const l = Math.hypot(dx, dz) || 1;
      this.vel[0] = (dx / l) * 6.4;
      this.vel[2] = (dz / l) * 6.4;
      this._facePos(player.pos, 1.0);
      this.aiCooldown = Math.max(this.aiCooldown, 0.85);
      vfx.spawnSparks([this.pos[0], this.pos[1] + 1.15, this.pos[2]], 18, [1.0, 0.92, 0.45]);
    }

    launchThrown(vx, vy, vz, player, enemies, vfx, sound) {
      this._enter('THROWN');
      this.vel[0] = vx;
      this.vel[1] = vy;
      this.vel[2] = vz;
      this.thrownOwner = player;
      this.thrownHitSet.clear();
    }

    onGrabEscaped(playerPos, vfx, sound) {
      this.isGrabbingPlayer = false;
      this._enter('HURT');
      this.stateFrame = -8;
      const dx = this.pos[0] - playerPos[0];
      const dz = this.pos[2] - playerPos[2];
      const l = Math.hypot(dx, dz) || 1;
      this.vel[0] = (dx / l) * 9.5;
      this.vel[2] = (dz / l) * 9.5;
      vfx.spawnSparks([this.pos[0], 1.0, this.pos[2]], 12, [0.4, 0.9, 1.0]);
    }

    endGrabAttack() {
      this.isGrabbingPlayer = false;
      this._enter('STALK');
      this.aiCooldown = 1.0;
    }

    killBySuicide(vfx) {
      this.isGrabbingPlayer = false;
      this.alive = false;
      this.hp = 0;
      this._enter('DEAD');
      this.deathFadeTimer = 1.2;
      vfx.spawnBloodBurst([this.pos[0], 0.8, this.pos[2]], null, 34, true);
    }

    /**
     * Core Damage, Active Guard, Launch & Delimbing Handler
     */
    takeDamage(hit, player, vfx, sound) {
      if (!this.alive || this.state === 'OT_VICTIM') {
        return { hit: false, blocked: false, delimbed: false, decapitated: false };
      }

      // Check Active Enemy Guard (only if standing, grounded, not delimbed, not stunned, and non-unblockable!)
      const canBlock =
        !this.isDelimbed() &&
        !this.isAirborne() &&
        !hit.isUT &&
        !hit.isNinpo &&
        !hit.isIzuna &&
        !hit.isCounter &&
        !hit.isThrowImpact &&
        (this.state === 'GUARD' ||
          (this.state === 'STALK' && !hit.heavy && Math.random() < (this._activeGuardChance || 0.28)));

      if (canBlock) {
        this._facePos(player.pos, 1.0);
        this._enter('GUARD');
        this.guardHitsBlocked++;
        sound.playGuardClang(false);
        vfx.spawnSparks([this.pos[0], this.pos[1] + 1.15, this.pos[2]], 12, [1.0, 0.9, 0.5]);

        // Heavy strike or 3rd light hit breaks enemy guard or triggers acrobatic Backflip!
        if (hit.heavy || (hit.guardDamage || 0) >= 35) {
          this.guardHitsBlocked = 0;
          this._enter('HURT');
          sound.playGuardBreak();
        } else if (this.guardHitsBlocked >= 2 && this._aiMode === 'ACTIVE') {
          this.guardHitsBlocked = 0;
          this._startBackflip(player.pos, vfx, sound);
        }
        return { hit: true, blocked: true, delimbed: false, decapitated: false };
      }

      // Direct Hit Confirmed!
      this.guardHitsBlocked = 0;
      this.hp -= hit.damage;
      this.hitFlash = 1.0;

      const dir = hit.fromPos
        ? Vec3.normalize([0, 0, 0], [this.pos[0] - hit.fromPos[0], 0, this.pos[2] - hit.fromPos[2]])
        : [Math.sin(player.yaw), 0, Math.cos(player.yaw)];

      sound.playHitFlesh(!!hit.heavy);
      const woundPos = [this.pos[0], this.pos[1] + (this.isCrawler() ? 0.35 : 1.08), this.pos[2]];
      vfx.spawnBloodBurst(woundPos, dir, hit.heavy ? 28 : 16, !!hit.heavy);
      vfx.spawnArterialJet(woundPos, [dir[0] * 0.9, 0.55, dir[2] * 0.9], hit.heavy ? 1.35 : 0.72);

      // Coat wounded enemy AND splatter wet enemy blood onto Ryu's blade, arms & Falcon suit!
      this.blood.body = Math.min(1.0, this.blood.body + (hit.heavy ? 0.34 : 0.18));
      this.blood.arms = Math.min(1.0, this.blood.arms + (hit.heavy ? 0.28 : 0.14));
      if (player && player.splatterBlood) {
        const distP = Vec3.distXZ(this.pos, player.pos);
        if (distP < 4.5) {
          const prox = clamp(1.0 - distP / 4.8, 0.25, 1.0);
          player.splatterBlood((hit.heavy ? 0.34 : 0.20) * prox);
        }
      }

      // Authentic NG2 Airborne Invulnerable-to-Death Rule (浮空锁血 / 落地才死):
      // Launched or juggled enemies CANNOT die mid-air before touching the ground,
      // so Ryu can ALWAYS finish them with aerial throws (Izuna Drop, Air Guillotine Throw, etc.)!
      const isLaunchedNow = !!(hit.launchVy && hit.launchVy > 0 && !this.isCrawler());
      const isAirEntity = (
        this.state === 'AIR_JUGGLED' ||
        this.state === 'IZUNA_VICTIM' ||
        this.state === 'GUILLOTINE_VICTIM' ||
        this.state === 'THROWN' ||
        this.isAirborne() ||
        isLaunchedNow
      );
      const canDieImmediately = !isAirEntity || !!hit.isIzuna || !!hit.isWallSplat || !!hit.isGroundSlam || !!hit.isOT;

      // Instant Decapitation Check (Flying Swallow on grounded enemies, Izuna Drop slam, UT finisher!)
      let decapitated = false;
      if (canDieImmediately && hit.decapChance && Math.random() < hit.decapChance) {
        decapitated = true;
        this.rig.severed.head = true;
        this._decapFountainTimer = 0.90;
        this.blood.body = 1.0;
        vfx.spawnSeveredLimb(this.rig.jointWorld.head, 'head', this.spec.suitColor, dir);
        vfx.spawnArterialJet(this.rig.jointWorld.head, [dir[0] * 0.25, 1.5, dir[2] * 0.25], 2.2);
        vfx.spawnBloodBurst(this.rig.jointWorld.head, dir, 36, true);
        if (player && player.splatterBlood && Vec3.distXZ(this.pos, player.pos) < 5.0) {
          player.splatterBlood(0.58);
        }
        sound.playDelimb();
        this.pendingAirDeath = false;
        this._die(player, vfx, sound, false);
        return { hit: true, blocked: false, delimbed: true, decapitated: true };
      }

      // Authentic Original Xbox 360 NG2 Delimb Roll:
      // NOT a hidden limb-HP bar — each move rolls its own flat percentage chance
      // and targets its specific severable limb set!
      let delimbedNow = false;
      if (!this.isDelimbed() && (this.hp > 0 || hit.isWallSplat) && hit.delimbRate > 0) {
        if (Math.random() < hit.delimbRate) {
          delimbedNow = true;
          const choices = (hit.delimbLimbs && hit.delimbLimbs.length > 0)
            ? hit.delimbLimbs
            : ['rightArm', 'leftArm', 'leftLeg', 'rightLeg'];
          const limb = choices[Math.floor(Math.random() * choices.length)];
          this.delimbedLimb = limb;
          this.rig.severed[limb] = true;
          this.blood.body = Math.min(1.0, this.blood.body + 0.65);
          this.blood.arms = Math.min(1.0, this.blood.arms + 0.60);
          const jPos = this.rig.jointWorld[limb] || [this.pos[0], this.pos[1] + 1.0, this.pos[2]];
          vfx.spawnSeveredLimb(jPos, limb, this.spec.suitColor, dir);
          vfx.spawnBloodBurst(jPos, dir, 38, true);
          vfx.spawnArterialJet(jPos, [dir[0] * 0.85, 0.95, dir[2] * 0.85], 1.95);
          if (player && player.splatterBlood && Vec3.distXZ(this.pos, player.pos) < 4.8) {
            player.splatterBlood(0.46);
          }
          sound.playDelimb();
          // Ensure delimbed enemy has a sliver of HP so player can chain directly into OT (unless already pending air-death!)
          if (!this.pendingAirDeath) {
            this.hp = Math.max(this.hp, 22);
          }
        }
      }

      if (this.hp <= 0) {
        if (canDieImmediately) {
          this.pendingAirDeath = false;
          this._die(player, vfx, sound, false);
          return { hit: true, blocked: false, delimbed: delimbedNow, decapitated: false };
        }
        // Stay alive at 0 HP while airborne — will die on landing, wall-splat, or Izuna Drop ground slam!
        this.hp = 0;
        this.pendingAirDeath = true;
      }

      // Knockback / Launch / Air Juggle / Heavy Bowling Stagger reactions
      if (hit.isThrowImpact) {
        // Guillotine Throw body-bowling crash: guaranteed long stagger + knockback!
        this._enter('HURT');
        this.stateFrame = -24; // ~40 frames heavy reeling stagger!
        const kb = hit.knockback || 10.5;
        this.vel[0] = dir[0] * kb;
        this.vel[2] = dir[2] * kb;
        if (hit.launchVy) this.vel[1] = hit.launchVy;
      } else if (hit.launchVy && hit.launchVy > 0 && !this.isCrawler()) {
        this._enter('AIR_JUGGLED');
        this.pos[1] = Math.max(this.pos[1], 0.12);
        this.vel[1] = hit.launchVy;
        this.vel[0] = dir[0] * (hit.knockback || 1.5);
        this.vel[2] = dir[2] * (hit.knockback || 1.5);
      } else if (this.state === 'AIR_JUGGLED' || this.isAirborne()) {
        this._enter('AIR_JUGGLED');
        this.vel[1] = Math.max(this.vel[1], hit.airHoverVy ? hit.airHoverVy + 1.2 : 3.2);
        this.vel[0] = dir[0] * 1.4;
        this.vel[2] = dir[2] * 1.4;
      } else {
        this._enter('HURT');
        const kb = hit.knockback || 3.2;
        this.vel[0] = dir[0] * kb;
        this.vel[2] = dir[2] * kb;
      }

      return { hit: true, blocked: false, delimbed: delimbedNow, decapitated: false };
    }

    _die(player, vfx, sound, isOT) {
      if (!this.alive) return;
      this.alive = false;
      this.hp = 0;
      this.isGrabbingPlayer = false;
      this._enter('DEAD');
      this.deathFadeTimer = 2.6;
      player.kills++;
      player.karma += isOT ? 800 : 400;
      if (this.onDeathCallback) {
        this.onDeathCallback(this, isOT);
      }
      vfx.spawnBloodBurst([this.pos[0], 0.8, this.pos[2]], null, isOT ? 36 : 22, true);
    }

    _startBackflip(playerPos, vfx, sound) {
      this._enter('BACKFLIP');
      this._facePos(playerPos, 1.0);
      const bx = -Math.sin(this.yaw);
      const bz = -Math.cos(this.yaw);
      this.vel[0] = bx * 12.5;
      this.vel[1] = 6.8;
      this.vel[2] = bz * 12.5;
      sound.playDodge();
      vfx.spawnGhost(this.rig.captureGhost(), [0.75, 0.25, 0.28], 0.20);
    }

    /**
     * 60 Hz Fixed Physics & Authentic NG2 Enemy AI Step
     */
    step(dt, player, enemies, projectiles, vfx, sound, diffCfg, aiMode = 'ACTIVE') {
      this.prevPos[0] = this.pos[0];
      this.prevPos[1] = this.pos[1];
      this.prevPos[2] = this.pos[2];
      this.prevYaw = this.yaw;

      this._activeGuardChance = aiMode === 'GUARD' ? 0.98 : (aiMode === 'PASSIVE' ? 0 : diffCfg.guardRate);
      this._aiMode = aiMode;

      this.stateFrame++;
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);

      if (!this.alive) {
        this.deathFadeTimer -= dt;
        // Towering crimson arterial geyser erupting from headless neck while collapsing!
        if (this._decapFountainTimer > 0) {
          this._decapFountainTimer -= dt;
          if (this.stateFrame % 3 === 0) {
            const neck = this.rig.jointWorld.head || [this.pos[0], this.pos[1] + 0.9, this.pos[2]];
            vfx.spawnArterialJet(neck, [Math.sin(this.stateFrame * 0.7) * 0.3, 1.45, Math.cos(this.stateFrame * 0.7) * 0.3], 1.15);
          }
        }
        this.vel[0] *= 0.85;
        this.vel[2] *= 0.85;
        this.pos[0] += this.vel[0] * dt;
        this.pos[2] += this.vel[2] * dt;
        if (this.pos[1] > 0) {
          this.vel[1] -= GRAVITY * dt;
          this.pos[1] = Math.max(0, this.pos[1] + this.vel[1] * dt);
        }
        this.rig.blendToward(POSES.downed, 0.25);
        return;
      }

      // Continuous Pressurized Arterial Bleeding from Severed Limb Stump (authentic NG2 gore!)
      if (this.isDelimbed() && this.delimbedLimb) {
        this._arterialPulseTimer -= dt;
        if (this._arterialPulseTimer <= 0) {
          this._arterialPulseTimer = randRange(0.26, 0.42);
          const stumpPos = this.rig.jointWorld[this.delimbedLimb] || [this.pos[0], this.pos[1] + 0.75, this.pos[2]];
          const ang = this.yaw + (this.delimbedLimb.startsWith('left') ? -1.1 : 1.1) + randRange(-0.4, 0.4);
          vfx.spawnArterialJet(stumpPos, [Math.sin(ang) * 0.85, 0.85, Math.cos(ang) * 0.85], 0.92);
          vfx.spawnDecal(this.pos[0] + randRange(-0.35, 0.35), this.pos[2] + randRange(-0.35, 0.35), randRange(0.26, 0.52), 0.72);
          // Standing right next to a spurting enemy stains Ryu's boots/armor with blood!
          if (player && player.splatterBlood && Vec3.distXZ(this.pos, player.pos) < 2.6) {
            player.splatterBlood(0.09, { body: 0.12, arms: 0.06, head: 0.03, blade: 0.0 });
          }
        }
      }

      if (this.aiCooldown > 0) this.aiCooldown -= dt;

      // Special Locked States (OT / Izuna / Guillotine) with anti-freeze watchdog!
      if (this.state === 'OT_VICTIM' || this.state === 'IZUNA_VICTIM' || this.state === 'GUILLOTINE_VICTIM') {
        if (this.state === 'GUILLOTINE_VICTIM' && player.state !== 'GUILLOTINE_THROW' && this.stateFrame > 4) {
          this._enter('DOWNED');
        } else if (this.state === 'IZUNA_VICTIM' && player.state !== 'IZUNA_DROP' && this.stateFrame > 4) {
          this._enter('AIR_JUGGLED');
        } else if (this.state === 'OT_VICTIM' && player.state !== 'OT' && this.stateFrame > 4) {
          this._enter(this.isDelimbed() ? 'DELIMB_CHASE' : 'STALK');
        } else {
          let lockedPose = POSES.hurt;
          if (this.state === 'IZUNA_VICTIM') {
            lockedPose = POSES.airJuggled;
          } else if (this.state === 'OT_VICTIM') {
            lockedPose = POSES[this.otReactionPose] || (this.isCrawler() ? POSES.otCrawlerPinned : POSES.otStagger);
          }
          this.rig.blendToward(lockedPose, 0.50);
          return;
        }
      }

      const distToP = Vec3.distXZ(this.pos, player.pos);

      // Authentic NG2 OT Respect / Vigilance: while Ryu executes an enemy (OT), all other active enemies
      // immediately hold off attacking and circle warily on guard around the perimeter!
      if (
        player.state === 'OT' &&
        aiMode !== 'PASSIVE' &&
        this.state !== 'HURT' &&
        this.state !== 'AIR_JUGGLED' &&
        this.state !== 'THROWN' &&
        this.state !== 'DOWNED' &&
        this.state !== 'BACKFLIP'
      ) {
        if (this.state !== 'OT_WATCH') {
          this.attackHitApplied = true;
          this.isGrabbingPlayer = false;
          this._enter('OT_WATCH');
        }
      } else if (this.state === 'OT_WATCH' && player.state !== 'OT') {
        this._enter(this.isDelimbed() ? 'DELIMB_CHASE' : 'STALK');
      }

      // ==================== AI STATE MACHINE ====================
      switch (this.state) {
        case 'OT_WATCH':
          this._stepOTWatch(dt, player, distToP, diffCfg);
          break;

        case 'HURT':
          this.vel[0] *= 0.84;
          this.vel[2] *= 0.84;
          if (this.stateFrame >= 16) {
            this._enter(this.isDelimbed() ? 'DELIMB_CHASE' : 'STALK');
          }
          break;

        case 'AIR_JUGGLED':
          this.vel[0] *= 0.94;
          this.vel[2] *= 0.94;
          if (this.pos[1] <= 0.02 && this.vel[1] <= 0 && this.stateFrame > 8) {
            this.pos[1] = 0;
            this.vel[1] = 0;
            vfx.spawnDust(this.pos, 8, 1.0);
            if (this.pendingAirDeath || this.hp <= 0) {
              this.pendingAirDeath = false;
              this._die(player, vfx, sound, false);
              break;
            }
            this._enter('DOWNED');
          }
          break;

        case 'THROWN':
          // Flying human missile from Ryu's Guillotine Throw! Bowls into other ninjas with unblockable heavy stagger!
          for (let i = 0; i < enemies.length; i++) {
            const other = enemies[i];
            if (other === this || !other.alive || this.thrownHitSet.has(other)) continue;
            if (Vec3.distXZ(this.pos, other.pos) < 1.85) {
              this.thrownHitSet.add(other);
              other.takeDamage({
                damage: 24, delimbRate: 0.20, knockback: 11.5, launchVy: 3.4,
                fromPos: this.pos, heavy: true, isThrowImpact: true,
              }, this.thrownOwner || player, vfx, sound);
              vfx.spawnDust(other.pos, 14, 1.8);
              vfx.spawnSparks([other.pos[0], other.pos[1] + 1.0, other.pos[2]], 14, [1.0, 0.82, 0.45]);
              sound.playIzunaSlam();
              if (this.thrownOwner) {
                this.thrownOwner.hitstopRequest = Math.max(this.thrownOwner.hitstopRequest, 4);
                this.thrownOwner.shakeRequest = { intensity: 0.54, duration: 0.22 };
                this.thrownOwner.queueRumble(0.72, 0.68, 130);
                this.thrownOwner.showTech('断头摔砸敌硬直!', '保龄球式撞击产生大硬直!', '#7ae8ff');
                this.thrownOwner.comboCount++;
                this.thrownOwner.comboTimer = 3.2;
              }
            }
          }
          // Authentic NG2 Rule: Guillotine Throw ONLY guarantees 100% delimb when slammed into a WALL!
          if (Math.abs(this.pos[0]) >= ARENA_BOUND - 0.55 || Math.abs(this.pos[2]) >= ARENA_BOUND - 0.55) {
            this.vel[0] *= -0.28;
            this.vel[2] *= -0.28;
            this.vel[1] = 2.0;
            vfx.spawnDust(this.pos, 20, 2.4);
            vfx.spawnSparks([this.pos[0], Math.max(1.0, this.pos[1]), this.pos[2]], 18, [1.0, 0.72, 0.45]);
            vfx.spawnWallSplatter([this.pos[0], Math.max(1.1, this.pos[1] + 0.6), this.pos[2]], 6);
            sound.playIzunaSlam();
            const wallRes = this.takeDamage({
              damage: 36, delimbRate: 1.0, knockback: 1.5, fromPos: player.pos, heavy: true, isWallSplat: true,
            }, this.thrownOwner || player, vfx, sound);
            if (wallRes.delimbed && this.thrownOwner) {
              this.thrownOwner.showTech('断头摔撞墙 · 必断肢!!', 'WALL SPLAT 100% DELIMB · 按 Y 灭却', '#ff3b3b');
              this.thrownOwner.shakeRequest = { intensity: 0.76, duration: 0.28 };
              this.thrownOwner.queueRumble(1.0, 0.95, 240);
            }
            if (this.alive) this._enter('DOWNED');
            break;
          }
          // Landing on open flat ground: knockdown/stagger ONLY (0% delimb!), or die immediately if HP was emptied!
          if (this.pos[1] <= 0.05 && this.stateFrame > 10) {
            this.pos[1] = 0;
            this.vel[1] = 0;
            vfx.spawnDust(this.pos, 12, 1.6);
            this.takeDamage({
              damage: 16, delimbRate: 0.0, knockback: 2.0, fromPos: player.pos, heavy: false, isGroundSlam: true,
            }, this.thrownOwner || player, vfx, sound);
            if (this.alive) this._enter('DOWNED');
          }
          break;

        case 'DOWNED':
          this.vel[0] *= 0.80;
          this.vel[2] *= 0.80;
          if (this.stateFrame >= 32) {
            this._enter(this.isDelimbed() ? 'DELIMB_CHASE' : 'STALK');
          }
          break;

        case 'GUARD':
          this.vel[0] *= 0.80;
          this.vel[2] *= 0.80;
          this._facePos(player.pos, 0.35);
          if (this.stateFrame >= (aiMode === 'GUARD' ? 90 : 20)) {
            this._enter('STALK');
          }
          break;

        case 'BACKFLIP':
          if (this.pos[1] <= 0.02 && this.vel[1] <= 0 && this.stateFrame > 10) {
            this.pos[1] = 0;
            this.vel[1] = 0;
            this.vel[0] *= 0.25;
            this.vel[2] *= 0.25;
            this._enter('STALK');
            this.aiCooldown = 0.25 * diffCfg.cooldownMul;
          }
          break;

        case 'STALK':
          this._stepStalk(dt, player, distToP, diffCfg, aiMode, sound, vfx);
          break;

        case 'MELEE_ATTACK':
          this._stepMeleeAttack(dt, player, distToP, diffCfg, vfx, sound);
          break;

        case 'RANGED_ATTACK':
          this._stepRangedAttack(dt, player, projectiles, diffCfg, vfx, sound);
          break;

        case 'GRAB_LUNGE':
          this._stepGrabLunge(dt, player, distToP, diffCfg, vfx, sound);
          break;

        case 'GRAB_HOLD':
          this.vel[0] = 0; this.vel[2] = 0;
          this._facePos(player.pos, 0.5);
          if (player.state !== 'GRABBED' || player.grabber !== this) {
            this.isGrabbingPlayer = false;
            this._enter(this.isDelimbed() ? 'DELIMB_CHASE' : 'STALK');
          }
          break;

        case 'DELIMB_CHASE':
          this._stepDelimbChase(dt, player, distToP, diffCfg, aiMode, sound, vfx);
          break;
      }

      // ==================== PHYSICS INTEGRATION ====================
      const gravScale = this.state === 'AIR_JUGGLED' ? 0.62 : 1.0;
      if (this.pos[1] > 0 || this.vel[1] > 0) {
        this.vel[1] -= GRAVITY * gravScale * dt;
      }
      this.pos[0] += this.vel[0] * dt;
      this.pos[1] += this.vel[1] * dt;
      this.pos[2] += this.vel[2] * dt;
      if (this.pos[1] < 0) {
        this.pos[1] = 0;
        if (this.vel[1] < 0) this.vel[1] = 0;
      }

      // Ground-contact finalization for enemies whose HP emptied while airborne (NG2 浮空锁血落地才死)
      if (
        this.alive &&
        this.pendingAirDeath &&
        this.pos[1] <= 0.02 &&
        this.vel[1] <= 0 &&
        this.state !== 'IZUNA_VICTIM' &&
        this.state !== 'GUILLOTINE_VICTIM' &&
        this.state !== 'OT_VICTIM' &&
        (this.state !== 'AIR_JUGGLED' || this.stateFrame > 8) &&
        (this.state !== 'THROWN' || this.stateFrame > 10)
      ) {
        this.pendingAirDeath = false;
        this._die(player, vfx, sound, false);
      }

      // Arena Bounds
      this.pos[0] = clamp(this.pos[0], -ARENA_BOUND, ARENA_BOUND);
      this.pos[2] = clamp(this.pos[2], -ARENA_BOUND, ARENA_BOUND);

      // Enemy-to-Enemy Soft Separation (flank and surround instead of stacking!)
      for (let i = 0; i < enemies.length; i++) {
        const o = enemies[i];
        if (o === this || !o.alive || o.pos[1] > 1.0) continue;
        const dx = this.pos[0] - o.pos[0];
        const dz = this.pos[2] - o.pos[2];
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 1.05) {
          const push = (1.05 - d) * 0.45;
          this.pos[0] += (dx / d) * push;
          this.pos[2] += (dz / d) * push;
        }
      }

      // Update Rig Animation
      this._updatePose(dt, vfx);
    }

    _stepOTWatch(dt, player, distToP, diffCfg) {
      this._facePos(player.pos, 0.28);
      this.aiCooldown = Math.max(this.aiCooldown, randRange(0.28, 0.56) * diffCfg.cooldownMul);

      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = randRange(0.9, 1.9);
        this.strafeDir = -this.strafeDir;
      }

      const toPX = (player.pos[0] - this.pos[0]) / Math.max(0.01, distToP);
      const toPZ = (player.pos[2] - this.pos[2]) / Math.max(0.01, distToP);
      const tangX = -toPZ * this.strafeDir;
      const tangZ = toPX * this.strafeDir;

      // Keep a tense, respectful perimeter ring around the OT execution without attacking or crowding!
      const minRing = this.type === 'bow' ? 11.2 : (this.isDelimbed() ? 4.4 : 5.2);
      const maxRing = this.type === 'bow' ? 15.0 : (this.isDelimbed() ? 6.2 : 7.4);

      let radial = 0;
      if (distToP < minRing) radial = -0.95;      // Cautiously back off out of execution zone
      else if (distToP > maxRing) radial = 0.55;  // Creep slowly into flanking perimeter

      const lateral = this.isCrawler() ? 0.15 : 0.42;
      let mx = toPX * radial + tangX * lateral;
      let mz = toPZ * radial + tangZ * lateral;
      const ml = Math.hypot(mx, mz);
      if (ml < 0.05) {
        this.vel[0] *= 0.80;
        this.vel[2] *= 0.80;
      } else {
        const spd = this.spec.moveSpeed * (this.isCrawler() ? 0.28 : (radial < 0 ? 0.62 : 0.34));
        this.vel[0] = lerp(this.vel[0], (mx / ml) * spd, 0.25);
        this.vel[2] = lerp(this.vel[2], (mz / ml) * spd, 0.25);
        this.runPhase += dt * (radial < 0 ? 9.5 : 6.5);
      }
    }

    _stepStalk(dt, player, distToP, diffCfg, aiMode, sound, vfx) {
      if (this.isDelimbed()) {
        this._enter('DELIMB_CHASE');
        return;
      }
      if (aiMode === 'PASSIVE') {
        this.vel[0] *= 0.8; this.vel[2] *= 0.8;
        this._facePos(player.pos, 0.12);
        return;
      }
      if (aiMode === 'GUARD') {
        this.vel[0] *= 0.8; this.vel[2] *= 0.8;
        this._facePos(player.pos, 0.3);
        this._enter('GUARD');
        return;
      }
      if (player.isDead()) {
        this.vel[0] *= 0.85; this.vel[2] *= 0.85;
        return;
      }

      this._facePos(player.pos, 0.22);

      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = randRange(0.7, 1.8);
        this.strafeDir = -this.strafeDir;
      }

      // Priority 1: Turtle-Punish Grab Token (ONLY if Ryu is NOT already grabbed by another enemy!)
      if (this.hasGrabToken && distToP < 5.5 && this.aiCooldown <= 0 && !player.grabber && player.state !== 'GRABBED' && player.grabImmunityFrames <= 0) {
        this._enter('GRAB_LUNGE');
        sound.playGrabWarning();
        return;
      }

      // Priority 2: Ranged Token (IS Ninja throws Incendiary Shurikens / Bow Ninja snipes!)
      if (this.hasRangedToken && this.aiCooldown <= 0) {
        if (this.type === 'is' && distToP >= 3.6 && distToP <= 18.0) {
          this._enter('RANGED_ATTACK');
          return;
        }
        if (this.type === 'bow' && distToP >= 6.5 && distToP <= 24.0) {
          this._enter('RANGED_ATTACK');
          sound.playBowDraw();
          return;
        }
      }

      // Bow Ninja backflips away if Ryu rushes right into his face!
      if (this.type === 'bow' && distToP < 4.5 && this.aiCooldown <= 0) {
        this._startBackflip(player.pos, vfx, sound);
        return;
      }

      // Priority 3: Melee Token Rush!
      const meleeEngageDist = this.type === 'claw' ? 4.4 : 3.2;
      if (this.hasMeleeToken && distToP <= meleeEngageDist && this.aiCooldown <= 0) {
        this._enter('MELEE_ATTACK');
        this.attackComboStep = 0;
        return;
      }

      // Agile Ninja Movement: rush in if holding melee token, else circle/flank aggressively!
      const toPX = (player.pos[0] - this.pos[0]) / Math.max(0.01, distToP);
      const toPZ = (player.pos[2] - this.pos[2]) / Math.max(0.01, distToP);
      const tangX = -toPZ * this.strafeDir;
      const tangZ = toPX * this.strafeDir;

      const pref = this.hasMeleeToken ? 1.8 : this.spec.preferredDist;
      let radial = 0;
      if (distToP > pref + 0.9) radial = 1.0;
      else if (distToP < pref - 1.1) radial = -0.85;

      const lateral = this.hasMeleeToken ? 0.32 : 0.85;
      let mx = toPX * radial + tangX * lateral;
      let mz = toPZ * radial + tangZ * lateral;
      const ml = Math.hypot(mx, mz) || 1;
      const spd = this.spec.moveSpeed * (this.hasMeleeToken ? 1.12 : 0.82);

      this.vel[0] = (mx / ml) * spd;
      this.vel[2] = (mz / ml) * spd;
      this.runPhase += dt * 13.5;
    }

    _stepMeleeAttack(dt, player, distToP, diffCfg, vfx, sound) {
      const f = this.stateFrame;
      const isClaw = this.type === 'claw';
      const maxSteps = isClaw ? 3 : (this.type === 'katana' ? 2 : 1);
      const windup = isClaw ? 13 : 16;
      const activeEnd = windup + 6;
      const total = activeEnd + 11;

      if (f < windup) {
        this._facePos(player.pos, 0.32);
        const approach = distToP > 1.7 ? (isClaw ? 10.5 : 8.0) : 2.0;
        this.vel[0] = Math.sin(this.yaw) * approach;
        this.vel[2] = Math.cos(this.yaw) * approach;
      } else if (f === windup) {
        sound.playSlash(this.attackComboStep === maxSteps - 1, isClaw ? 1.35 : 0.92);
        this.vel[0] = Math.sin(this.yaw) * (isClaw ? 13.5 : 9.5);
        this.vel[2] = Math.cos(this.yaw) * (isClaw ? 13.5 : 9.5);
      } else {
        this.vel[0] *= 0.85;
        this.vel[2] *= 0.85;
      }

      if (f >= windup && f <= activeEnd && !this.attackHitApplied) {
        const range = isClaw ? 2.4 : 2.35;
        if (distToP < range && player.pos[1] < 1.6) {
          this.attackHitApplied = true;
          player.receiveAttack({
            damage: this.spec.meleeDamage * diffCfg.dmgScale,
            guardDamage: this.spec.guardDamage,
            fromPos: this.pos,
            attacker: this,
          }, vfx, sound);
        }
      }

      if (f >= total) {
        this.attackComboStep++;
        if (this.attackComboStep < maxSteps && distToP < 4.5 && !player.isDead()) {
          this.stateFrame = 0;
          this.attackHitApplied = false;
        } else {
          // IS Ninja & Claw Ninja frequently backflip out after a melee flurry!
          if ((this.type === 'is' || this.type === 'claw') && Math.random() < 0.45) {
            this._startBackflip(player.pos, vfx, sound);
          } else {
            this._enter('STALK');
          }
          this.aiCooldown = randRange(0.55, 1.15) * diffCfg.cooldownMul;
        }
      }
    }

    _stepRangedAttack(dt, player, projectiles, diffCfg, vfx, sound) {
      const f = this.stateFrame;
      this.vel[0] *= 0.80;
      this.vel[2] *= 0.80;
      this._facePos(player.pos, 0.35);

      if (this.type === 'is') {
        // Throws timed Incendiary Shuriken! (Higher difficulties can throw a quick fan of 2!)
        if (f === 14) {
          const leadX = player.pos[0] + player.vel[0] * 0.22;
          const leadZ = player.pos[2] + player.vel[2] * 0.22;
          const dir = Vec3.normalize([0, 0, 0], [leadX - this.pos[0], (player.pos[1] + 1.0) - (this.pos[1] + 1.3), leadZ - this.pos[2]]);
          projectiles.spawnIncendiaryShuriken([this.pos[0], this.pos[1] + 1.32, this.pos[2]], dir, diffCfg.dmgScale);
          sound.playShuriken();
          vfx.spawnSparks([this.pos[0] + dir[0] * 0.5, this.pos[1] + 1.32, this.pos[2] + dir[2] * 0.5], 6, [1.0, 0.5, 0.12]);
        }
        if (f >= 28) {
          this._enter('STALK');
          this.aiCooldown = randRange(1.05, 1.95) * diffCfg.cooldownMul;
        }
      } else if (this.type === 'bow') {
        // Clear red-orange glint telegraph during aim frames 1..28, fires on frame 28!
        if (f < 28 && f % 4 === 0) {
          vfx.particles.push({
            x: this.pos[0] + Math.sin(this.yaw) * 0.65,
            y: this.pos[1] + 1.38,
            z: this.pos[2] + Math.cos(this.yaw) * 0.65,
            vx: 0, vy: 0.4, vz: 0, size: 0.26,
            r: 1.0, g: 0.25, b: 0.10, a: 0.9,
            life: 0.12, maxLife: 0.12, gravity: 0, additive: true,
          });
        }
        if (f === 28) {
          const leadX = player.pos[0] + player.vel[0] * 0.18;
          const leadZ = player.pos[2] + player.vel[2] * 0.18;
          const dir = Vec3.normalize([0, 0, 0], [leadX - this.pos[0], (player.pos[1] + 1.0) - (this.pos[1] + 1.38), leadZ - this.pos[2]]);
          projectiles.spawnFireArrow([this.pos[0], this.pos[1] + 1.38, this.pos[2]], dir, diffCfg.dmgScale);
          sound.playBowRelease();
        }
        if (f >= 44) {
          this._enter('STALK');
          this.aiCooldown = randRange(1.4, 2.3) * diffCfg.cooldownMul;
        }
      }
    }

    _stepGrabLunge(dt, player, distToP, diffCfg, vfx, sound) {
      const f = this.stateFrame;
      const isSuicide = this.isDelimbed() || this.type === 'is';
      const windup = isSuicide ? 16 : 18;

      // Strict Single-Grabber Rule: immediately abort lunge if Ryu is already grabbed by another enemy!
      if (player.state === 'GRABBED' || player.grabber !== null || player.isDead()) {
        this._enter(this.isDelimbed() ? 'DELIMB_CHASE' : 'STALK');
        this.aiCooldown = 0.75 * diffCfg.cooldownMul;
        return;
      }

      if (f < windup) {
        this._facePos(player.pos, 0.35);
        this.vel[0] *= 0.8; this.vel[2] *= 0.8;
        // Bright crimson unblockable telegraph glow!
        if (f % 3 === 0) {
          vfx.particles.push({
            x: this.pos[0], y: this.pos[1] + (this.isCrawler() ? 0.4 : 1.2), z: this.pos[2],
            vx: 0, vy: 1.6, vz: 0, size: 0.34,
            r: 1.0, g: 0.12, b: 0.15, a: 0.92,
            life: 0.16, maxLife: 0.16, gravity: 0, additive: true,
          });
        }
      } else if (f === windup) {
        const spd = isSuicide ? 13.5 * diffCfg.suicideSpeed : 13.0;
        this.vel[0] = Math.sin(this.yaw) * spd;
        this.vel[2] = Math.cos(this.yaw) * spd;
        if (isSuicide && !this.isCrawler()) this.vel[1] = 4.2; // Kamikaze leap!
        sound.playDodge();
      } else {
        this.vel[0] *= 0.90;
        this.vel[2] *= 0.90;
      }

      if (f >= windup && f <= windup + 12 && !this.attackHitApplied) {
        if (distToP < 1.65 && player.pos[1] < 1.2) {
          this.attackHitApplied = true;
          const caught = player.receiveAttack({
            damage: 0,
            isGrab: true,
            isSuicide,
            unblockable: true,
            attacker: this,
            fromPos: this.pos,
          }, vfx, sound);
          if (caught) {
            this.isGrabbingPlayer = true;
            this._enter('GRAB_HOLD');
            return;
          }
        }
      }

      if (f >= windup + 22) {
        this._enter(this.isDelimbed() ? 'DELIMB_CHASE' : 'STALK');
        this.aiCooldown = (this.isDelimbed() ? 0.85 : 1.35) * diffCfg.cooldownMul;
      }
    }

    _stepDelimbChase(dt, player, distToP, diffCfg, aiMode, sound, vfx) {
      if (aiMode === 'PASSIVE' || player.isDead()) {
        this.vel[0] *= 0.8; this.vel[2] *= 0.8;
        return;
      }

      this._facePos(player.pos, 0.25);

      // Authentic NG2 Desperation: Crawlers & Armless Berserkers lunge aggressively for Suicide Grabs!
      const spd = (this.isCrawler() ? 4.4 : 6.6) * diffCfg.suicideSpeed;
      this.vel[0] = Math.sin(this.yaw) * spd;
      this.vel[2] = Math.cos(this.yaw) * spd;
      this.runPhase += dt * (this.isCrawler() ? 10.5 : 14.0);

      // Periodic blood drip while crippled!
      if (this.stateFrame % 16 === 0) {
        vfx.spawnDecal(this.pos[0], this.pos[2], randRange(0.22, 0.42), 0.55);
      }

      if (distToP < (this.isCrawler() ? 2.6 : 3.4) && this.aiCooldown <= 0 && !player.grabber && player.state !== 'GRABBED' && player.grabImmunityFrames <= 0) {
        this._enter('GRAB_LUNGE');
        sound.playGrabWarning();
      }
    }

    _updatePose(dt, vfx) {
      let targetPose = POSES.idle;
      let blend = 0.32;
      let emitTrail = false;

      if (this.state === 'OT_WATCH') {
        const spd = Math.hypot(this.vel[0], this.vel[2]);
        if (this.isCrawler()) {
          targetPose = spd > 0.6 ? getCrawlPose(this.runPhase) : POSES.crawlBase;
        } else {
          targetPose = spd > 2.2 ? getRunPose(this.runPhase, false) : POSES.guard;
        }
        blend = 0.42;
      } else if (this.state === 'STALK') {
        const spd = Math.hypot(this.vel[0], this.vel[2]);
        targetPose = spd > 1.0 ? getRunPose(this.runPhase, false) : POSES.idle;
      } else if (this.state === 'DELIMB_CHASE') {
        targetPose = this.isCrawler() ? getCrawlPose(this.runPhase) : getRunPose(this.runPhase, false);
        blend = 0.35;
      } else if (this.state === 'GUARD') {
        targetPose = POSES.guard;
        blend = 0.55;
      } else if (this.state === 'BACKFLIP') {
        targetPose = Object.assign({}, POSES.jump, { rootPitch: -this.stateFrame * 0.32 });
        blend = 0.65;
      } else if (this.state === 'HURT') {
        targetPose = this.isCrawler() ? POSES.crawlBase : POSES.hurt;
        blend = 0.5;
      } else if (this.state === 'AIR_JUGGLED' || this.state === 'THROWN') {
        targetPose = POSES.airJuggled;
        blend = 0.42;
      } else if (this.state === 'DOWNED') {
        targetPose = POSES.downed;
        blend = 0.3;
      } else if (this.state === 'RANGED_ATTACK') {
        targetPose = this.type === 'bow' ? POSES.bowAim : POSES.shuriken;
        blend = 0.45;
      } else if (this.state === 'GRAB_LUNGE' || this.state === 'GRAB_HOLD') {
        targetPose = this.isCrawler() ? getCrawlPose(this.stateFrame * 0.5) : POSES.grabTelegraph;
        blend = 0.5;
      } else if (this.state === 'MELEE_ATTACK') {
        const p = Math.min(1, this.stateFrame / 24);
        const style = this.type === 'claw' ? 'clawFlurry' : (this.attackComboStep % 2 === 0 ? 'slashR' : 'slashL');
        targetPose = getAttackPose(style, p);
        blend = 0.6;
        emitTrail = this.stateFrame >= 12 && this.stateFrame <= 22;
      }

      this.rig.blendToward(targetPose, blend);

      if (emitTrail && !this.rig.severed.rightArm) {
        vfx.pushTrailPoint('e_' + this.id, this.rig.weaponBase, this.rig.weaponTip, [1.0, 0.28, 0.24], 0.14);
      } else {
        vfx.breakTrail('e_' + this.id);
      }
    }

    render(renderer, meshes, dt, time, interpAlpha = 1.0) {
      const alpha = this.alive ? 1.0 : clamp(this.deathFadeTimer * 0.7, 0, 1);
      if (alpha <= 0.02) return;

      const a = clamp(interpAlpha, 0, 1);
      this._renderPos[0] = this.prevPos[0] + (this.pos[0] - this.prevPos[0]) * a;
      this._renderPos[1] = this.prevPos[1] + (this.pos[1] - this.prevPos[1]) * a;
      this._renderPos[2] = this.prevPos[2] + (this.pos[2] - this.prevPos[2]) * a;
      const rYaw = lerpAngle(this.prevYaw, this.yaw, a);

      let rimOverride = null;
      let emBoost = null;
      if (this.state === 'GRAB_LUNGE' || this.state === 'GRAB_HOLD') {
        const flash = 0.5 + 0.5 * Math.sin(time * 28);
        rimOverride = [1.0, 0.12, 0.12, 0.95];
        emBoost = [0.65 * flash, 0.06, 0.06];
      } else if (this.isDelimbed() && this.alive) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 10);
        rimOverride = [1.0, 0.18, 0.18, 0.6 + pulse * 0.35];
      }

      this.rig.render(renderer, meshes, this._renderPos, rYaw, dt, this.vel[0], this.vel[2], time, {
        hitFlash: this.hitFlash,
        rimOverride,
        emissiveBoost: emBoost,
        bloodZones: this.blood,
        alpha,
        tremor: this.hitFlash > 0.45 ? this.hitFlash * 0.075 : 0,
        breatheWeight: this.alive && this.state === 'STALK' ? 0.85 : 0.1,
      });

      // Pulsing Crimson Double-Ring OT Indicator + Glowing Severed Stump Beacon on Delimbed Enemies!
      if (this.alive && this.isDelimbed()) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 11);
        const s = 1.08 + pulse * 0.22;
        Mat4.fromTRSEuler(this._mTmp, this._renderPos[0], 0.055, this._renderPos[2], 0, time * 3.4, 0, s, 1, s);
        renderer.submitMesh(meshes.ring, this._mTmp, {
          color: [1.0, 0.10, 0.10],
          emissive: [1.8, 0.12, 0.12],
          alpha: 0.78,
          castShadow: false,
        });
        const sInner = 0.65 + (1.0 - pulse) * 0.18;
        Mat4.fromTRSEuler(this._mTmp, this._renderPos[0], 0.065, this._renderPos[2], 0, -time * 4.5, 0, sInner, 1, sInner);
        renderer.submitMesh(meshes.ring, this._mTmp, {
          color: [1.0, 0.42, 0.18],
          emissive: [1.6, 0.35, 0.10],
          alpha: 0.62,
          castShadow: false,
        });
        // Vivid wet crimson mist glow right on the severed stump socket!
        const stumpPos = this.rig.jointWorld[this.delimbedLimb];
        if (stumpPos) {
          renderer.submitBillboard(stumpPos[0], stumpPos[1], stumpPos[2], 0.36 + pulse * 0.14, 1.0, 0.08, 0.08, 0.62, true);
        }
      }
    }
  }

  NG2.Enemy = Enemy;
  NG2.ENEMY_ARCHETYPES = ARCHETYPES;
})(window);

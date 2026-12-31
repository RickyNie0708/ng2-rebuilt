/**
 * NG2 Rebuilt - Projectile System
 * 1. Ryu's Shuriken (rapid interrupt, air-juggle keeper, recovery cancel!)
 * 2. Black Spider IS Ninja's Incendiary Shuriken (sticks to Ryu or floor, escalating beep,
 *    i-frameable explosion — the signature NG2 threat!)
 * 3. Bow Ninja's Flaming Arrow
 * 4. Art of the Inferno (火炎龙) homing Fire Dragon Ninpo!
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Mat4, Vec3, randRange } = NG2.Math;

  class ProjectileSystem {
    constructor() {
      this.items = [];
      this._mTmp = Mat4.create();
    }

    clear() {
      this.items.length = 0;
    }

    spawnPlayerShuriken(pos, dir, targetEnemy = null) {
      const speed = 28.0;
      this.items.push({
        kind: 'shuriken',
        fromPlayer: true,
        x: pos[0], y: pos[1], z: pos[2],
        vx: dir[0] * speed, vy: dir[1] * speed, vz: dir[2] * speed,
        target: targetEnemy,
        speed,
        life: 1.1,
        rot: 0,
      });
    }

    spawnIncendiaryShuriken(pos, dir, dmgScale = 1.0) {
      const speed = 20.5;
      this.items.push({
        kind: 'is',
        fromPlayer: false,
        x: pos[0], y: pos[1], z: pos[2],
        vx: dir[0] * speed, vy: dir[1] * speed, vz: dir[2] * speed,
        state: 'FLY', // 'FLY' | 'STUCK_PLAYER' | 'STUCK_GROUND'
        offset: [0, 1.05, 0],
        fuse: 1.35,   // 1.35 seconds to detonation (iconic NG2 rhythm!)
        maxFuse: 1.35,
        beepTimer: 0,
        dmgScale,
        life: 2.2,
        rot: 0,
      });
    }

    spawnFireArrow(pos, dir, dmgScale = 1.0) {
      const speed = 27.0;
      this.items.push({
        kind: 'arrow',
        fromPlayer: false,
        x: pos[0], y: pos[1], z: pos[2],
        vx: dir[0] * speed, vy: dir[1] * speed, vz: dir[2] * speed,
        yaw: Math.atan2(dir[0], dir[2]),
        dmgScale,
        life: 1.8,
      });
    }

    spawnInfernoDragon(pos, dir, targetEnemy = null) {
      const speed = 18.5;
      this.items.push({
        kind: 'inferno',
        fromPlayer: true,
        x: pos[0], y: pos[1], z: pos[2],
        vx: dir[0] * speed, vy: dir[1] * speed, vz: dir[2] * speed,
        target: targetEnemy,
        speed,
        life: 2.0,
        age: 0,
      });
    }

    /**
     * Returns active stuck/imminent Incendiary Shuriken urgency (0..1) for HUD warning badge.
     */
    getPlayerISWarning() {
      let maxUrgency = 0;
      let count = 0;
      for (let i = 0; i < this.items.length; i++) {
        const p = this.items[i];
        if (p.kind === 'is' && p.state === 'STUCK_PLAYER') {
          count++;
          maxUrgency = Math.max(maxUrgency, 1.0 - p.fuse / p.maxFuse);
        }
      }
      return { count, urgency: maxUrgency };
    }

    update(dt, player, enemies, vfx, sound, cameraShakeFn) {
      const pPos = player.pos;

      for (let i = this.items.length - 1; i >= 0; i--) {
        const p = this.items[i];
        p.life -= dt;

        // ---- 1. Player Shuriken ----
        if (p.kind === 'shuriken') {
          if (p.life <= 0) {
            this.items.splice(i, 1);
            continue;
          }
          p.rot += 28 * dt;
          if (p.target && p.target.alive) {
            const dx = p.target.pos[0] - p.x;
            const dy = (p.target.pos[1] + 1.1) - p.y;
            const dz = p.target.pos[2] - p.z;
            const d = Math.hypot(dx, dy, dz) || 1;
            p.vx = (dx / d) * p.speed;
            p.vy = (dy / d) * p.speed;
            p.vz = (dz / d) * p.speed;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;

          let hit = false;
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (!e.alive) continue;
            const dx = e.pos[0] - p.x;
            const dy = (e.pos[1] + (e.isCrawler() ? 0.35 : 1.05)) - p.y;
            const dz = e.pos[2] - p.z;
            if (Math.hypot(dx, dy, dz) < 0.85) {
              e.onHitByShuriken(player, vfx, sound);
              hit = true;
              break;
            }
          }
          if (hit || p.y < 0.05) {
            if (!hit) vfx.spawnSparks([p.x, Math.max(0.05, p.y), p.z], 5);
            this.items.splice(i, 1);
          }
          continue;
        }

        // ---- 2. Art of the Inferno (火炎龙忍法) ----
        if (p.kind === 'inferno') {
          p.age += dt;
          if (p.target && p.target.alive) {
            const dx = p.target.pos[0] - p.x;
            const dy = (p.target.pos[1] + 1.0) - p.y;
            const dz = p.target.pos[2] - p.z;
            const d = Math.hypot(dx, dy, dz) || 1;
            p.vx += ((dx / d) * p.speed - p.vx) * Math.min(1, dt * 7);
            p.vy += ((dy / d) * p.speed - p.vy) * Math.min(1, dt * 7);
            p.vz += ((dz / d) * p.speed - p.vz) * Math.min(1, dt * 7);
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;

          // Blazing fire dragon trail particles
          vfx.particles.push({
            x: p.x + randRange(-0.25, 0.25),
            y: p.y + randRange(-0.2, 0.2),
            z: p.z + randRange(-0.25, 0.25),
            vx: randRange(-1.5, 1.5), vy: randRange(0.8, 3.0), vz: randRange(-1.5, 1.5),
            size: randRange(0.45, 0.88),
            r: 1.0, g: randRange(0.35, 0.72), b: 0.08, a: 0.95,
            life: 0.30, maxLife: 0.30, gravity: -1.5, additive: true,
          });

          let detonate = p.life <= 0 || p.y < 0.25;
          if (!detonate) {
            for (let j = 0; j < enemies.length; j++) {
              const e = enemies[j];
              if (!e.alive) continue;
              if (Math.hypot(e.pos[0] - p.x, e.pos[2] - p.z) < 1.35) {
                detonate = true;
                break;
              }
            }
          }
          if (detonate) {
            vfx.spawnExplosion([p.x, Math.max(0.5, p.y), p.z], 6.2, [1.0, 0.36, 0.08]);
            sound.playISExplosion();
            if (cameraShakeFn) cameraShakeFn(0.75, 0.35);
            for (let j = 0; j < enemies.length; j++) {
              const e = enemies[j];
              if (!e.alive) continue;
              const d = Math.hypot(e.pos[0] - p.x, e.pos[2] - p.z);
              if (d < 6.4) {
                e.takeDamage({
                  damage: 145,
                  delimbRate: 0.95,
                  knockback: 11.0,
                  launchVy: 8.5,
                  fromPos: [p.x, p.y, p.z],
                  isNinpo: true,
                }, player, vfx, sound);
              }
            }
            this.items.splice(i, 1);
          }
          continue;
        }

        // ---- 3. Enemy Fire Arrow ----
        if (p.kind === 'arrow') {
          if (p.life <= 0) {
            this.items.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          if (Math.random() < 0.7) {
            vfx.particles.push({
              x: p.x, y: p.y, z: p.z,
              vx: 0, vy: 0.5, vz: 0, size: 0.18,
              r: 1.0, g: 0.5, b: 0.1, a: 0.85,
              life: 0.14, maxLife: 0.14, gravity: 0, additive: true,
            });
          }
          const d = Math.hypot(pPos[0] - p.x, (pPos[1] + 1.05) - p.y, pPos[2] - p.z);
          if (d < 0.75) {
            if (player.isInvincible()) {
              // Whizzes cleanly past Ryu's invincibility frames (OT / Guillotine Throw / Dodge / Parry)!
            } else {
              player.receiveAttack({
                damage: 16 * p.dmgScale,
                guardDamage: 24,
                fromPos: [p.x - p.vx * 0.1, p.y, p.z - p.vz * 0.1],
                isProjectile: true,
                unblockable: false,
              }, vfx, sound);
              this.items.splice(i, 1);
              continue;
            }
          }
          if (p.y < 0.05 || Math.abs(p.x) > 25 || Math.abs(p.z) > 25) {
            vfx.spawnSparks([p.x, Math.max(0.08, p.y), p.z], 6, [1.0, 0.5, 0.15]);
            this.items.splice(i, 1);
          }
          continue;
        }

        // ---- 4. Enemy Incendiary Shuriken (IS — Iconic NG2 Mechanic!) ----
        if (p.kind === 'is') {
          if (p.state === 'FLY') {
            p.rot += 22 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            p.vy -= 2.2 * dt;

            if (Math.random() < 0.65) {
              vfx.particles.push({
                x: p.x, y: p.y, z: p.z,
                vx: 0, vy: 0.3, vz: 0, size: 0.16,
                r: 1.0, g: 0.45, b: 0.08, a: 0.9,
                life: 0.16, maxLife: 0.16, gravity: 0, additive: true,
              });
            }

            const distP = Math.hypot(pPos[0] - p.x, (pPos[1] + 1.0) - p.y, pPos[2] - p.z);
            if (distP < 0.85) {
              if (player.isInvincible()) {
                // Passes clean through i-frames!
              } else if (player.state === 'PARRY_STANCE') {
                // Parried flying Incendiary Shuriken! Shatter harmlessly & trigger X-Cross Parry Success!
                player.receiveAttack({
                  damage: 0,
                  guardDamage: 0,
                  fromPos: [p.x, p.y, p.z],
                  isProjectile: true,
                  unblockable: false,
                }, vfx, sound);
                this.items.splice(i, 1);
                continue;
              } else if (player.isGuarding()) {
                // Blocked! Deflects onto floor right near feet (authentic NG2!)
                sound.playGuardClang(false);
                vfx.spawnSparks([p.x, p.y, p.z], 12);
                p.state = 'STUCK_GROUND';
                p.x = pPos[0] + randRange(-0.9, 0.9);
                p.y = 0.08;
                p.z = pPos[2] + randRange(-0.9, 0.9);
                p.fuse = 1.15;
                p.maxFuse = 1.15;
              } else {
                // STUCK TO RYU!
                p.state = 'STUCK_PLAYER';
                p.offset = [randRange(-0.18, 0.18), randRange(0.85, 1.35), randRange(-0.15, 0.15)];
                sound.playISStick();
                player.queueRumble(0.45, 0.85, 85);
                player.receiveAttack({
                  damage: 4 * p.dmgScale,
                  guardDamage: 10,
                  fromPos: [p.x, p.y, p.z],
                  isProjectile: true,
                  lightTag: true,
                }, vfx, sound);
              }
              continue;
            }

            if (p.y <= 0.08) {
              p.y = 0.08;
              p.state = 'STUCK_GROUND';
              sound.playISStick();
              continue;
            }
            if (p.life <= 0) {
              this.items.splice(i, 1);
            }
          } else {
            // Counting down fuse!
            if (p.state === 'STUCK_PLAYER') {
              p.x = pPos[0] + p.offset[0];
              p.y = pPos[1] + p.offset[1];
              p.z = pPos[2] + p.offset[2];
            }

            p.fuse -= dt;
            const urgency = Math.max(0, Math.min(1, 1.0 - p.fuse / p.maxFuse));
            const beepInterval = 0.30 - urgency * 0.21;
            p.beepTimer -= dt;
            if (p.beepTimer <= 0) {
              p.beepTimer = Math.max(0.075, beepInterval);
              sound.playISBeep(urgency);
              vfx.spawnSparks([p.x, p.y, p.z], 4, [1.0, 0.65, 0.15]);
            }

            if (p.fuse <= 0) {
              // DETONATE!!
              const blastRadius = 3.2;
              vfx.spawnExplosion([p.x, Math.max(0.3, p.y), p.z], blastRadius, [1.0, 0.45, 0.12]);
              sound.playISExplosion();
              if (cameraShakeFn) cameraShakeFn(0.42, 0.22);
              player.queueRumble(0.95, 0.88, 250);

              const distP = Math.hypot(pPos[0] - p.x, (pPos[1] + 0.8) - p.y, pPos[2] - p.z);
              if (distP < blastRadius) {
                if (player.isInvincible()) {
                  // Authentic NG2 i-frame through IS explosion!!
                  player.onIFrameDodge('无敌帧穿爆标!');
                } else {
                  player.receiveAttack({
                    damage: 24 * p.dmgScale,
                    guardDamage: 65,
                    fromPos: [p.x, p.y, p.z],
                    isExplosion: true,
                    unblockable: p.state === 'STUCK_PLAYER',
                    knockback: 7.5,
                  }, vfx, sound);
                }
              }

              // Friendly-fire splash staggers nearby enemies slightly too!
              for (let j = 0; j < enemies.length; j++) {
                const e = enemies[j];
                if (!e.alive) continue;
                const de = Math.hypot(e.pos[0] - p.x, e.pos[2] - p.z);
                if (de < blastRadius * 0.75) {
                  e.takeDamage({
                    damage: 12,
                    delimbRate: 0.15,
                    knockback: 4.5,
                    fromPos: [p.x, p.y, p.z],
                  }, player, vfx, sound);
                }
              }

              this.items.splice(i, 1);
            }
          }
        }
      }
    }

    render(renderer, meshes, time) {
      for (let i = 0; i < this.items.length; i++) {
        const p = this.items[i];
        if (p.kind === 'shuriken') {
          Mat4.fromTRSEuler(this._mTmp, p.x, p.y, p.z, 0, p.rot, 0, 1.15, 1.15, 1.15);
          renderer.submitMesh(meshes.shuriken, this._mTmp, {
            color: [0.85, 0.92, 1.0],
            emissive: [0.25, 0.55, 0.85],
            metallic: 0.95,
            roughness: 0.15,
            castShadow: false,
          });
        } else if (p.kind === 'is') {
          const urgency = p.state === 'FLY' ? 0.2 : Math.max(0, 1.0 - p.fuse / p.maxFuse);
          const flash = Math.sin(time * (16 + urgency * 38)) > 0 ? 1.8 : 0.6;
          Mat4.fromTRSEuler(this._mTmp, p.x, p.y, p.z, p.state === 'FLY' ? Math.PI * 0.5 : 0.4, p.rot, 0, 1.1, 1.1, 1.1);
          renderer.submitMesh(meshes.kunai, this._mTmp, {
            color: [1.0, 0.45, 0.1],
            emissive: [1.0 * flash, 0.35 * flash, 0.05],
            castShadow: false,
          });
          renderer.submitBillboard(p.x, p.y, p.z, 0.32 + urgency * 0.32, 1.0, 0.48, 0.10, 0.78, true);
          renderer.addPointLight(p.x, p.y, p.z, 1.0, 0.42, 0.08, 4.2, 1.1 * flash);
        } else if (p.kind === 'arrow') {
          Mat4.fromTRSEuler(this._mTmp, p.x, p.y, p.z, Math.PI * 0.5, p.yaw, 0, 0.05, 0.95, 0.05);
          renderer.submitMesh(meshes.box, this._mTmp, {
            color: [0.95, 0.55, 0.18],
            emissive: [1.0, 0.42, 0.08],
            castShadow: false,
          });
          renderer.submitBillboard(p.x, p.y, p.z, 0.28, 1.0, 0.55, 0.12, 0.85, true);
        } else if (p.kind === 'inferno') {
          const s = 1.2 + Math.sin(time * 25) * 0.18;
          Mat4.fromTRSEuler(this._mTmp, p.x, p.y, p.z, time * 5, time * 7, 0, s, s, s);
          renderer.submitMesh(meshes.sphere, this._mTmp, {
            color: [1.0, 0.85, 0.25],
            emissive: [1.8, 0.65, 0.12],
            castShadow: false,
          });
          renderer.submitBillboard(p.x, p.y, p.z, 1.65, 1.0, 0.42, 0.08, 0.85, true);
          renderer.addPointLight(p.x, p.y, p.z, 1.0, 0.45, 0.10, 11.0, 2.5);
        }
      }
    }
  }

  NG2.ProjectileSystem = ProjectileSystem;
})(window);

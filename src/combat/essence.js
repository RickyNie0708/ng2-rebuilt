/**
 * NG2 Rebuilt - Authentic Ninja Gaiden 2 Essence (魂) System
 * Yellow Essence (Karma / 1=ET, 2=UT)
 * Blue Essence (HP + Red HP heal / 1=instant UT!)
 * Red Essence (Ninpo Ki restore / 1=instant UT!)
 *
 * Authentic NG2 Rule:
 * Holding Guard (LT/Shift) locks Essence in place so players can intentionally bank orbs
 * for On-Landing UT (落地吸魂 / OLUT)!
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Mat4, randRange } = NG2.Math;

  const COLORS = {
    yellow: { core: [1.0, 0.88, 0.24], glow: [1.0, 0.78, 0.12] },
    blue:   { core: [0.30, 0.78, 1.0], glow: [0.18, 0.62, 1.0] },
    red:    { core: [1.0, 0.24, 0.22], glow: [1.0, 0.12, 0.15] },
  };

  class EssenceSystem {
    constructor() {
      this.orbs = [];
      this._mTmp = Mat4.create();
    }

    clear() {
      this.orbs.length = 0;
    }

    spawn(x, y, z, type = 'yellow') {
      const a = Math.random() * Math.PI * 2;
      const spd = randRange(1.8, 3.6);
      this.orbs.push({
        x, y: Math.max(0.7, y), z,
        vx: Math.cos(a) * spd,
        vy: randRange(2.4, 4.2),
        vz: Math.sin(a) * spd,
        type, // 'yellow' | 'blue' | 'red'
        age: 0,
        life: 16.0,
        beingSucked: false,
        suckSpeed: 0,
      });
    }

    spawnFromKill(pos, isOT = false, playerHpRatio = 1.0, playerKi = 3, maxKi = 3) {
      // OT guarantees richer essence drop!
      let type = 'yellow';
      const r = Math.random();
      if (playerHpRatio < 0.62 && r < 0.34) {
        type = 'blue';
      } else if (playerKi < maxKi && r > 0.80) {
        type = 'red';
      }
      this.spawn(pos[0], pos[1] + 0.9, pos[2], type);
      if (isOT && Math.random() < 0.55) {
        this.spawn(pos[0] + randRange(-0.4, 0.4), pos[1] + 1.0, pos[2] + randRange(-0.4, 0.4), 'yellow');
      }
    }

    countAvailableNear(pos, radius = 14.0) {
      let c = 0;
      for (let i = 0; i < this.orbs.length; i++) {
        const o = this.orbs[i];
        if (o.age < 0.16) continue;
        const d = Math.hypot(o.x - pos[0], o.z - pos[2]);
        if (d <= radius) c++;
      }
      return c;
    }

    update(dt, player, vfx, sound) {
      const pPos = player.pos;
      const isChargingUT = player.isChargingUT();
      const isGuardingLock = player.isHoldingGuardForEssence();
      const canPassiveAbsorb = !isGuardingLock && !player.isDead() && player.pos[1] < 0.7;

      for (let i = this.orbs.length - 1; i >= 0; i--) {
        const o = this.orbs[i];
        o.age += dt;
        o.life -= dt;
        if (o.life <= 0) {
          this.orbs.splice(i, 1);
          continue;
        }

        // Initial pop settle
        if (!o.beingSucked) {
          o.vx *= Math.pow(0.08, dt);
          o.vz *= Math.pow(0.08, dt);
          o.x += o.vx * dt;
          o.z += o.vz * dt;
          if (o.y > 0.95) {
            o.vy -= 10.0 * dt;
            o.y = Math.max(0.95, o.y + o.vy * dt);
          } else {
            o.y = 0.95 + Math.sin(o.age * 4.5 + i) * 0.14;
          }
        }

        if (o.age < 0.18 || player.isDead()) continue;

        const dx = pPos[0] - o.x;
        const dy = (pPos[1] + 1.1) - o.y;
        const dz = pPos[2] - o.z;
        const dist = Math.hypot(dx, dy, dz);

        // Priority 1: UT / On-Landing UT high-speed Essence Vacuum!
        if (isChargingUT && player.utStage < 2 && dist < 15.0) {
          o.beingSucked = true;
          const baseSpd = player.isOLUT ? 24.0 : 15.0;
          const maxSpd = player.isOLUT ? 48.0 : 36.0;
          o.suckSpeed = Math.min(maxSpd, (o.suckSpeed || baseSpd) + 115.0 * dt);
          const step = o.suckSpeed * dt;
          if (dist <= step + 0.65) {
            player.absorbEssenceForUT(o.type);
            sound.playEssenceAbsorb(o.type);
            const col = COLORS[o.type].core;
            vfx.spawnSparks([pPos[0], pPos[1] + 1.1, pPos[2]], 10, col);
            this.orbs.splice(i, 1);
            continue;
          } else {
            o.x += (dx / dist) * step;
            o.y += (dy / dist) * step;
            o.z += (dz / dist) * step;
            // Energy stream trail while vacuuming!
            const col = COLORS[o.type].core;
            if (Math.random() < 0.7) {
              vfx.particles.push({
                x: o.x, y: o.y, z: o.z,
                vx: 0, vy: 0.4, vz: 0,
                size: 0.22, r: col[0], g: col[1], b: col[2], a: 0.85,
                life: 0.18, maxLife: 0.18, gravity: 0, additive: true,
              });
            }
          }
          continue;
        }

        // Release suction if player cancelled UT charge
        if (o.beingSucked && !isChargingUT) {
          o.beingSucked = false;
          o.suckSpeed = 0;
        }

        // Priority 2: Passive Absorption (blocked when Guarding!)
        if (canPassiveAbsorb && dist < 4.5) {
          const pull = 12.5 * dt;
          if (dist <= pull + 0.65) {
            player.absorbEssencePassive(o.type);
            sound.playEssenceAbsorb(o.type);
            const col = COLORS[o.type].core;
            vfx.spawnSparks([pPos[0], pPos[1] + 1.1, pPos[2]], 8, col);
            this.orbs.splice(i, 1);
            continue;
          }
          o.x += (dx / dist) * pull;
          o.y += (dy / dist) * pull;
          o.z += (dz / dist) * pull;
        }
      }
    }

    render(renderer, meshes, time) {
      for (let i = 0; i < this.orbs.length; i++) {
        const o = this.orbs[i];
        const pal = COLORS[o.type] || COLORS.yellow;
        const pulse = 1.0 + Math.sin(time * 9.0 + i * 1.7) * 0.15;
        const sz = (o.beingSucked ? 0.42 : 0.34) * pulse;
        const blink = o.life < 2.5 ? (Math.sin(time * 24) > 0 ? 1 : 0.3) : 1;

        Mat4.fromTRSEuler(this._mTmp, o.x, o.y, o.z, 0, time * 4, 0, sz, sz, sz);
        renderer.submitMesh(meshes.sphere, this._mTmp, {
          color: pal.core,
          emissive: [pal.core[0] * 1.5 * blink, pal.core[1] * 1.5 * blink, pal.core[2] * 1.5 * blink],
          rim: [1, 1, 1, 0.9],
          castShadow: false,
        });

        renderer.submitBillboard(o.x, o.y, o.z, sz * 1.85, pal.glow[0], pal.glow[1], pal.glow[2], 0.55 * blink, true);

        // Give top 3 nearest/newest orbs real dynamic point light illumination on the stone dojo floor!
        if (i < 3) {
          renderer.addPointLight(o.x, o.y, o.z, pal.glow[0], pal.glow[1], pal.glow[2], 5.5, 1.35 * blink);
        }
      }
    }
  }

  NG2.EssenceSystem = EssenceSystem;
})(window);

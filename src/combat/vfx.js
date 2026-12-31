/**
 * NG2 Rebuilt - Visceral Combat Visual Effects & Arterial Gore Engine
 * - 4x Catmull-Rom spline-subdivided 3D katana ribbon trails & 3D slash crescents
 * - High-pressure ballistic arterial blood streaks (velocity-stretched crimson ribbons!)
 * - Continuous rhythmic stump spurts & skyward decapitation fountains
 * - Glossy wet floor blood pools & vertical fortress wall blood splatters
 * - Blood-drenched tumbling 3D severed limbs (actual sculpted head/arm/leg meshes!)
 * - 3D translucent afterimage ghosts, metallic sparks, fire explosions & shockwave rings
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Mat4, randRange } = NG2.Math;

  const MAX_DECALS = 260;
  const MAX_WALL_DECALS = 72;
  const MAX_PARTICLES = 900;
  const MAX_STREAKS = 420;
  const MAX_GIBS = 34;
  const MAX_GHOSTS = 18;
  const WALL_FACE = 21.42;

  class VFXSystem {
    constructor() {
      this.trails = new Map();
      this.particles = [];
      this.bloodStreaks = [];
      this.decals = [];
      this.wallDecals = [];
      this.gibs = [];
      this.ghosts = [];
      this.rings = [];
      this.slashArcs = [];
      this.crossFlashes = [];
      this.debugSpheres = [];
      this._mTmp = Mat4.create();
    }

    clearBlood() {
      this.decals.length = 0;
      this.wallDecals.length = 0;
      this.bloodStreaks.length = 0;
      this.gibs.length = 0;
    }

    clearAll() {
      this.trails.clear();
      this.particles.length = 0;
      this.bloodStreaks.length = 0;
      this.decals.length = 0;
      this.wallDecals.length = 0;
      this.gibs.length = 0;
      this.ghosts.length = 0;
      this.rings.length = 0;
      this.slashArcs.length = 0;
      this.crossFlashes.length = 0;
      this.debugSpheres.length = 0;
    }

    pushTrailPoint(ownerId, base, tip, color, life = 0.16) {
      let tr = this.trails.get(ownerId);
      if (!tr) {
        tr = [];
        this.trails.set(ownerId, tr);
      }
      tr.push({
        base: [base[0], base[1], base[2]],
        tip: [tip[0], tip[1], tip[2]],
        color: [color[0], color[1], color[2]],
        life,
        maxLife: life,
      });
      if (tr.length > 26) tr.shift();
    }

    breakTrail(ownerId) {
      const tr = this.trails.get(ownerId);
      if (tr) {
        for (let i = 0; i < tr.length; i++) tr[i].life = Math.min(tr[i].life, 0.06);
      }
    }

    spawnDecal(x, z, radius, alpha = 0.86) {
      if (this.decals.length >= MAX_DECALS) {
        this.decals.shift();
      }
      this.decals.push({
        x,
        z,
        radius,
        rotY: Math.random() * Math.PI * 2,
        r: randRange(0.32, 0.54),
        g: randRange(0.008, 0.022),
        b: randRange(0.012, 0.028),
        a: alpha,
      });
    }

    spawnWallDecal(x, y, z, nx, nz, radius, alpha = 0.88) {
      if (this.wallDecals.length >= MAX_WALL_DECALS) {
        this.wallDecals.shift();
      }
      this.wallDecals.push({
        x, y: Math.max(0.35, Math.min(5.6, y)), z,
        nx, nz,
        radius,
        rot: Math.random() * Math.PI * 2,
        r: randRange(0.34, 0.56),
        g: randRange(0.008, 0.020),
        b: randRange(0.012, 0.026),
        a: alpha,
      });
    }

    /**
     * Huge bloody impact smear directly onto nearest castle wall (e.g. Guillotine Throw wall-splat!)
     */
    spawnWallSplatter(pos, count = 5) {
      let nx = 0, nz = 0, wx = pos[0], wz = pos[2];
      if (Math.abs(pos[0]) >= Math.abs(pos[2])) {
        nx = pos[0] > 0 ? -1 : 1;
        wx = pos[0] > 0 ? WALL_FACE : -WALL_FACE;
      } else {
        nz = pos[2] > 0 ? -1 : 1;
        wz = pos[2] > 0 ? WALL_FACE : -WALL_FACE;
      }
      for (let i = 0; i < count; i++) {
        const spread = i === 0 ? 0.15 : 1.15;
        this.spawnWallDecal(
          wx + (nx === 0 ? randRange(-spread, spread) : 0),
          Math.max(0.6, pos[1] + randRange(-0.5, 1.1)),
          wz + (nz === 0 ? randRange(-spread, spread) : 0),
          nx, nz,
          i === 0 ? randRange(1.05, 1.55) : randRange(0.42, 0.92),
          randRange(0.78, 0.94)
        );
      }
    }

    /**
     * High-Velocity Directional Arterial Blood Spray (Streaks + Fine Crimson Mist + Wet Floor/Wall Pools!)
     */
    spawnBloodBurst(pos, dir, count = 24, heavy = false) {
      const nStreaks = Math.min(Math.round(count * (heavy ? 1.15 : 0.85)), 48);
      const bx = dir ? dir[0] : 0;
      const by = dir && dir[1] !== undefined ? dir[1] : 0.35;
      const bz = dir ? dir[2] : 0;

      // 1. High-pressure velocity-stretched crimson blood arcs / ribbons!
      for (let i = 0; i < nStreaks; i++) {
        if (this.bloodStreaks.length >= MAX_STREAKS) this.bloodStreaks.shift();
        const spd = randRange(heavy ? 4.8 : 2.8, heavy ? 13.5 : 8.5);
        const spread = heavy ? 0.95 : 0.72;
        const dx = bx * 0.85 + randRange(-spread, spread);
        const dy = Math.max(0.15, by + randRange(0.18, heavy ? 1.45 : 0.95));
        const dz = bz * 0.85 + randRange(-spread, spread);
        const l = Math.hypot(dx, dy, dz) || 1;
        this.bloodStreaks.push({
          x: pos[0] + randRange(-0.14, 0.14),
          y: Math.max(0.12, pos[1] + randRange(-0.12, 0.22)),
          z: pos[2] + randRange(-0.14, 0.14),
          vx: (dx / l) * spd,
          vy: (dy / l) * spd + randRange(0.8, 2.8),
          vz: (dz / l) * spd,
          width: randRange(heavy ? 0.045 : 0.032, heavy ? 0.105 : 0.068),
          stretch: randRange(0.038, heavy ? 0.072 : 0.052),
          r: randRange(0.62, 0.92),
          g: randRange(0.015, 0.045),
          b: randRange(0.020, 0.055),
          a: randRange(0.86, 0.98),
          life: randRange(0.32, 0.75),
          maxLife: 0.75,
          gravity: 16.5,
          makeDecal: i % 2 === 0,
        });
      }

      // 2. Fine pressurized crimson blood mist cloud right at the slash wound!
      const nMist = Math.min(heavy ? 18 : 10, 22);
      for (let i = 0; i < nMist; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const spd = randRange(1.2, heavy ? 5.2 : 3.2);
        const dx = bx * 0.55 + randRange(-1, 1);
        const dy = randRange(0.1, 1.0);
        const dz = bz * 0.55 + randRange(-1, 1);
        const l = Math.hypot(dx, dy, dz) || 1;
        this.particles.push({
          x: pos[0] + randRange(-0.16, 0.16),
          y: Math.max(0.15, pos[1] + randRange(-0.12, 0.20)),
          z: pos[2] + randRange(-0.16, 0.16),
          vx: (dx / l) * spd,
          vy: (dy / l) * spd,
          vz: (dz / l) * spd,
          size: randRange(heavy ? 0.16 : 0.11, heavy ? 0.36 : 0.24),
          r: randRange(0.55, 0.80),
          g: randRange(0.012, 0.035),
          b: randRange(0.018, 0.042),
          a: heavy ? 0.68 : 0.54,
          life: randRange(0.18, 0.36),
          maxLife: 0.36,
          gravity: 4.5,
          additive: false,
          bloodDecal: false,
        });
      }

      // 3. Immediate glossy crimson splatter pools on the dark wet stone floor!
      this.spawnDecal(
        pos[0] + bx * 0.45 + randRange(-0.45, 0.45),
        pos[2] + bz * 0.45 + randRange(-0.45, 0.45),
        randRange(heavy ? 0.85 : 0.52, heavy ? 1.65 : 0.96),
        heavy ? 0.92 : 0.76
      );
      if (heavy) {
        this.spawnDecal(
          pos[0] + bx * 1.1 + randRange(-0.85, 0.85),
          pos[2] + bz * 1.1 + randRange(-0.85, 0.85),
          randRange(0.45, 1.05),
          0.84
        );
      }
    }

    /**
     * Pressurized Pulsing Arterial Fountain Jet (delimbed stumps, headless necks, or Ryu's Chiburi blade flick!)
     */
    spawnArterialJet(pos, dir, intensity = 1.0) {
      const n = Math.max(4, Math.round(10 * intensity));
      const dx0 = dir ? dir[0] : 0;
      const dy0 = dir ? dir[1] : 1.0;
      const dz0 = dir ? dir[2] : 0;
      const dl = Math.hypot(dx0, dy0, dz0) || 1;
      const nx = dx0 / dl, ny = dy0 / dl, nz = dz0 / dl;

      for (let i = 0; i < n; i++) {
        if (this.bloodStreaks.length >= MAX_STREAKS) this.bloodStreaks.shift();
        const spd = randRange(3.6, 8.8) * (0.75 + intensity * 0.35);
        const cone = 0.28;
        this.bloodStreaks.push({
          x: pos[0] + randRange(-0.04, 0.04),
          y: Math.max(0.10, pos[1] + randRange(-0.04, 0.04)),
          z: pos[2] + randRange(-0.04, 0.04),
          vx: (nx + randRange(-cone, cone)) * spd,
          vy: (ny + randRange(-cone * 0.5, cone)) * spd,
          vz: (nz + randRange(-cone, cone)) * spd,
          width: randRange(0.028, 0.064) * Math.min(1.4, intensity),
          stretch: randRange(0.042, 0.072),
          r: randRange(0.68, 0.96),
          g: randRange(0.012, 0.036),
          b: randRange(0.018, 0.046),
          a: 0.94,
          life: randRange(0.30, 0.65),
          maxLife: 0.65,
          gravity: 16.5,
          makeDecal: i % 2 === 0,
        });
      }
    }

    /**
     * Single Heavy Crimson Droplet dripping from Ryu's blood-soaked Dragon Sword tip!
     */
    spawnBloodDrip(pos) {
      if (this.bloodStreaks.length >= MAX_STREAKS) this.bloodStreaks.shift();
      this.bloodStreaks.push({
        x: pos[0], y: Math.max(0.12, pos[1]), z: pos[2],
        vx: randRange(-0.22, 0.22),
        vy: randRange(-0.4, 0.25),
        vz: randRange(-0.22, 0.22),
        width: 0.026,
        stretch: 0.038,
        r: 0.72, g: 0.014, b: 0.020, a: 0.94,
        life: 0.55, maxLife: 0.55,
        gravity: 15.0,
        makeDecal: true,
        smallDecal: true,
      });
    }

    spawnSparks(pos, count = 16, color = [1.0, 0.86, 0.45]) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const a = Math.random() * Math.PI * 2;
        const elev = randRange(-0.2, 1.1);
        const spd = randRange(4.0, 11.5);
        this.particles.push({
          x: pos[0],
          y: pos[1],
          z: pos[2],
          vx: Math.cos(a) * spd,
          vy: elev * spd,
          vz: Math.sin(a) * spd,
          size: randRange(0.08, 0.20),
          r: color[0],
          g: color[1],
          b: color[2],
          a: 1.0,
          life: randRange(0.14, 0.34),
          maxLife: 0.34,
          gravity: 12.0,
          additive: true,
        });
      }
    }

    spawnExplosion(pos, radius = 3.5, color = [1.0, 0.52, 0.14]) {
      this.spawnRing(pos[0], Math.max(0.08, pos[1]), pos[2], 0.4, radius * 1.15, color, 0.34);
      for (let i = 0; i < 36; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = randRange(2.5, radius * 3.4);
        const hot = i < 16;
        this.particles.push({
          x: pos[0] + randRange(-0.3, 0.3),
          y: pos[1] + randRange(0.05, 0.5),
          z: pos[2] + randRange(-0.3, 0.3),
          vx: Math.cos(a) * spd,
          vy: randRange(1.2, 7.5),
          vz: Math.sin(a) * spd,
          size: randRange(hot ? 0.32 : 0.22, hot ? 0.72 : 0.48),
          r: hot ? 1.0 : color[0],
          g: hot ? 0.85 : color[1],
          b: hot ? 0.35 : color[2],
          a: 0.95,
          life: randRange(0.22, 0.52),
          maxLife: 0.52,
          gravity: 5.5,
          additive: true,
        });
      }
    }

    spawnDust(pos, count = 12, radius = 1.4) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const a = (i / count) * Math.PI * 2 + randRange(-0.2, 0.2);
        const spd = randRange(2.0, radius * 3.0);
        this.particles.push({
          x: pos[0] + Math.cos(a) * 0.25,
          y: Math.max(0.08, pos[1] + 0.1),
          z: pos[2] + Math.sin(a) * 0.25,
          vx: Math.cos(a) * spd,
          vy: randRange(0.6, 2.4),
          vz: Math.sin(a) * spd,
          size: randRange(0.24, 0.48),
          r: 0.36, g: 0.40, b: 0.48, a: 0.36,
          life: randRange(0.28, 0.55),
          maxLife: 0.55,
          gravity: 1.8,
          additive: false,
        });
      }
    }

    spawnRing(x, y, z, rStart, rEnd, color, life = 0.32) {
      this.rings.push({
        x, y, z,
        rStart, rEnd,
        color: [color[0], color[1], color[2]],
        life,
        maxLife: life,
      });
    }

    spawnSlashArc(center, yaw, tiltRoll, radius, sweepDeg, color, life = 0.17, thickness = 0.48, startOffsetDeg = -75) {
      this.slashArcs.push({
        x: center[0], y: center[1], z: center[2],
        yaw,
        tiltRoll,
        radius,
        thickness,
        sweepRad: sweepDeg * Math.PI / 180,
        startRad: startOffsetDeg * Math.PI / 180,
        color: [color[0], color[1], color[2]],
        life,
        maxLife: life,
      });
    }

    /**
     * Iconic Blazing 3D X-Shaped Parry Cross Flash VFX (always camera-facing for unmistakable visual clarity!)
     */
    spawnParryCrossX(pos, scale = 1.42, colorCore = [1.45, 1.38, 0.98], colorOuter = [1.0, 0.32, 0.16], life = 0.46) {
      this.crossFlashes.push({
        x: pos[0],
        y: pos[1],
        z: pos[2],
        scale,
        colorCore: [colorCore[0], colorCore[1], colorCore[2]],
        colorOuter: [colorOuter[0], colorOuter[1], colorOuter[2]],
        life,
        maxLife: life,
      });
      this.spawnRing(pos[0], Math.max(0.18, pos[1] - 0.55), pos[2], 0.25, 2.4 * scale, [1.0, 0.85, 0.32], 0.30);
      // Burst of blazing golden-white sparks flying outward along the 4 diagonal X-rays!
      for (let i = 0; i < 24; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const diag = (i % 4) * (Math.PI * 0.5) + Math.PI * 0.25 + randRange(-0.14, 0.14);
        const spd = randRange(4.8, 12.5);
        const horiz = Math.cos(diag) * spd;
        const vert = Math.sin(diag) * spd;
        const angY = randRange(0, Math.PI * 2);
        this.particles.push({
          x: pos[0], y: pos[1], z: pos[2],
          vx: Math.cos(angY) * Math.abs(horiz),
          vy: vert,
          vz: Math.sin(angY) * Math.abs(horiz),
          size: randRange(0.10, 0.22),
          r: 1.0, g: randRange(0.75, 0.96), b: randRange(0.32, 0.65), a: 1.0,
          life: randRange(0.18, 0.38),
          maxLife: 0.38,
          gravity: 8.0,
          additive: true,
        });
      }
    }

    spawnSeveredLimb(pos, limbName, suitColor, impulseDir) {
      if (this.gibs.length >= MAX_GIBS) this.gibs.shift();
      // Use actual sculpted ninja head/arm/leg meshes!
      const meshKey =
        limbName === 'head' ? 'head' :
        (limbName === 'leftLeg' || limbName === 'rightLeg') ? 'thigh' : 'upperArm';
      const scale = limbName === 'head' ? 1.02 : 1.04;
      const spd = randRange(3.8, 8.2);
      const dx = (impulseDir ? impulseDir[0] : randRange(-1, 1)) + randRange(-0.45, 0.45);
      const dz = (impulseDir ? impulseDir[2] : randRange(-1, 1)) + randRange(-0.45, 0.45);
      const l = Math.hypot(dx, dz) || 1;
      this.gibs.push({
        x: pos[0], y: Math.max(0.25, pos[1]), z: pos[2],
        vx: (dx / l) * spd,
        vy: randRange(4.8, 8.4),
        vz: (dz / l) * spd,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        avx: randRange(-15, 15), avy: randRange(-15, 15), avz: randRange(-15, 15),
        meshKey,
        scale,
        color: [suitColor[0], suitColor[1], suitColor[2]],
        life: 10.5,
        bounces: 0,
      });
    }

    spawnGhost(parts, color = [0.25, 0.72, 1.0], life = 0.24) {
      if (!parts || parts.length === 0) return;
      if (this.ghosts.length >= MAX_GHOSTS) this.ghosts.shift();
      this.ghosts.push({
        parts,
        color: [color[0], color[1], color[2]],
        life,
        maxLife: life,
      });
    }

    pushDebugHitbox(pos, radius, color = [1, 0.2, 0.2], life = 0.12) {
      this.debugSpheres.push({
        x: pos[0], y: pos[1], z: pos[2],
        radius,
        color,
        life,
      });
    }

    update(dt) {
      // Sword trails decay
      for (const [id, pts] of this.trails.entries()) {
        for (let i = pts.length - 1; i >= 0; i--) {
          pts[i].life -= dt;
          if (pts[i].life <= 0) pts.splice(i, 1);
        }
        if (pts.length === 0) this.trails.delete(id);
      }

      // Ballistic Arterial Blood Streaks physics (splats onto floor AND fortress walls!)
      for (let i = this.bloodStreaks.length - 1; i >= 0; i--) {
        const s = this.bloodStreaks[i];
        s.life -= dt;
        if (s.life <= 0) {
          this.bloodStreaks.splice(i, 1);
          continue;
        }
        s.vy -= s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;

        // Fortress Wall splatter detection!
        if (Math.abs(s.x) >= WALL_FACE || Math.abs(s.z) >= WALL_FACE) {
          if (s.makeDecal) {
            const nx = Math.abs(s.x) >= WALL_FACE ? (s.x > 0 ? -1 : 1) : 0;
            const nz = nx === 0 ? (s.z > 0 ? -1 : 1) : 0;
            const wx = nx !== 0 ? (s.x > 0 ? WALL_FACE : -WALL_FACE) : s.x;
            const wz = nz !== 0 ? (s.z > 0 ? WALL_FACE : -WALL_FACE) : s.z;
            this.spawnWallDecal(wx, s.y, wz, nx, nz, randRange(0.28, 0.72), 0.86);
          }
          this.bloodStreaks.splice(i, 1);
          continue;
        }

        // Stone Courtyard Floor splatter!
        if (s.y <= 0.03) {
          if (s.makeDecal) {
            const rad = s.smallDecal ? randRange(0.14, 0.28) : randRange(0.32, 0.72);
            this.spawnDecal(s.x, s.z, rad, s.smallDecal ? 0.72 : 0.84);
          }
          this.bloodStreaks.splice(i, 1);
        }
      }

      // Standard Particles physics
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.04) {
          p.y = 0.04;
          if (p.bloodDecal) {
            this.spawnDecal(p.x, p.z, randRange(0.25, 0.58), 0.72);
            p.life = 0;
          } else {
            p.vy = -p.vy * 0.35;
            p.vx *= 0.6;
            p.vz *= 0.6;
          }
        }
      }

      // Severed limbs physics (with continuous crimson arterial streak trail!)
      for (let i = this.gibs.length - 1; i >= 0; i--) {
        const g = this.gibs[i];
        g.life -= dt;
        if (g.life <= 0) {
          this.gibs.splice(i, 1);
          continue;
        }
        if (g.y > 0.12 || Math.abs(g.vy) > 0.1) {
          g.vy -= 18.0 * dt;
          g.x += g.vx * dt;
          g.y += g.vy * dt;
          g.z += g.vz * dt;
          g.rx += g.avx * dt;
          g.ry += g.avy * dt;
          g.rz += g.avz * dt;
          if (Math.random() < 0.68 && this.bloodStreaks.length < MAX_STREAKS) {
            this.bloodStreaks.push({
              x: g.x, y: g.y, z: g.z,
              vx: g.vx * 0.35 + randRange(-1.4, 1.4),
              vy: g.vy * 0.35 + randRange(0.3, 1.8),
              vz: g.vz * 0.35 + randRange(-1.4, 1.4),
              width: 0.042, stretch: 0.055,
              r: 0.80, g: 0.015, b: 0.022, a: 0.92,
              life: 0.32, maxLife: 0.32, gravity: 15, makeDecal: true, smallDecal: true,
            });
          }
          if (Math.abs(g.x) > WALL_FACE - 0.15) {
            g.x = Math.sign(g.x) * (WALL_FACE - 0.15);
            g.vx *= -0.45;
            this.spawnWallSplatter([g.x, g.y, g.z], 2);
          }
          if (Math.abs(g.z) > WALL_FACE - 0.15) {
            g.z = Math.sign(g.z) * (WALL_FACE - 0.15);
            g.vz *= -0.45;
            this.spawnWallSplatter([g.x, g.y, g.z], 2);
          }
          if (g.y <= 0.10) {
            g.y = 0.10;
            g.vy = -g.vy * 0.38;
            g.vx *= 0.55;
            g.vz *= 0.55;
            g.avx *= 0.5; g.avy *= 0.5; g.avz *= 0.5;
            g.bounces++;
            if (g.bounces <= 2) {
              this.spawnDecal(g.x, g.z, randRange(0.55, 0.92), 0.84);
            }
            if (Math.abs(g.vy) < 0.65) {
              g.vy = 0; g.vx = 0; g.vz = 0;
              g.avx = 0; g.avy = 0; g.avz = 0;
            }
          }
        }
      }

      for (let i = this.ghosts.length - 1; i >= 0; i--) {
        this.ghosts[i].life -= dt;
        if (this.ghosts[i].life <= 0) this.ghosts.splice(i, 1);
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        this.rings[i].life -= dt;
        if (this.rings[i].life <= 0) this.rings.splice(i, 1);
      }
      for (let i = this.slashArcs.length - 1; i >= 0; i--) {
        this.slashArcs[i].life -= dt;
        if (this.slashArcs[i].life <= 0) this.slashArcs.splice(i, 1);
      }
      for (let i = this.crossFlashes.length - 1; i >= 0; i--) {
        this.crossFlashes[i].life -= dt;
        if (this.crossFlashes[i].life <= 0) this.crossFlashes.splice(i, 1);
      }
      for (let i = this.debugSpheres.length - 1; i >= 0; i--) {
        this.debugSpheres[i].life -= dt;
        if (this.debugSpheres[i].life <= 0) this.debugSpheres.splice(i, 1);
      }
    }

    render(renderer, meshes, showHitboxes = false) {
      // Glossy Wet Floor Blood Pools
      for (let i = 0; i < this.decals.length; i++) {
        const d = this.decals[i];
        renderer.submitDecal(d.x, d.z, d.radius, d.rotY, d.r, d.g, d.b, d.a);
      }

      // Glossy Wet Castle Wall Blood Splatters
      for (let i = 0; i < this.wallDecals.length; i++) {
        const w = this.wallDecals[i];
        renderer.submitWallDecal(w.x, w.y, w.z, w.nx, w.nz, w.radius, w.rot, w.r, w.g, w.b, w.a);
      }

      // Tumbling Blood-Drenched Severed 3D Limbs
      for (let i = 0; i < this.gibs.length; i++) {
        const g = this.gibs[i];
        const fade = Math.min(1, g.life * 0.7);
        Mat4.fromTRSEuler(this._mTmp, g.x, g.y, g.z, g.rx, g.ry, g.rz, g.scale, g.scale, g.scale);
        renderer.submitMesh(meshes[g.meshKey], this._mTmp, {
          color: g.color,
          emissive: [0.16, 0.01, 0.01],
          rim: [0.90, 0.12, 0.12, 0.65],
          metallic: 0.22,
          roughness: 0.35,
          bloodStain: [0.92, i * 1.7, 1.0, 0],
          alpha: fade,
        });
      }

      // Afterimage 3D Ghosts
      for (let i = 0; i < this.ghosts.length; i++) {
        const gh = this.ghosts[i];
        const a = (gh.life / gh.maxLife) * 0.36;
        for (let j = 0; j < gh.parts.length; j++) {
          const pt = gh.parts[j];
          renderer.submitMesh(pt.mesh, pt.model, {
            color: gh.color,
            emissive: [gh.color[0] * 0.8, gh.color[1] * 0.8, gh.color[2] * 0.8],
            rim: [gh.color[0], gh.color[1], gh.color[2], 0.9],
            alpha: a,
            castShadow: false,
          });
        }
      }

      // Shockwave Rings
      for (let i = 0; i < this.rings.length; i++) {
        const rg = this.rings[i];
        const t = 1.0 - rg.life / rg.maxLife;
        const rad = rg.rStart + (rg.rEnd - rg.rStart) * Math.pow(t, 0.65);
        const a = (1.0 - t) * 0.82;
        Mat4.fromTRSEuler(this._mTmp, rg.x, rg.y, rg.z, 0, t * 2.4, 0, rad, 1, rad);
        renderer.submitMesh(meshes.ring, this._mTmp, {
          color: rg.color,
          emissive: [rg.color[0] * 1.4, rg.color[1] * 1.4, rg.color[2] * 1.4],
          rim: [1, 1, 1, 0.6],
          alpha: a,
          castShadow: false,
        });
      }

      // 3D Curved Katana Slash Crescents
      const mArc = this._mTmp;
      for (let i = 0; i < this.slashArcs.length; i++) {
        const s = this.slashArcs[i];
        const ageRatio = 1.0 - s.life / s.maxLife;
        const fade = Math.pow(1.0 - ageRatio, 1.35);
        const reveal = Math.min(1.0, ageRatio * 4.2 + 0.25);
        const segs = 14;
        Mat4.fromTRSEuler(mArc, s.x, s.y, s.z, 0, s.yaw, s.tiltRoll, 1, 1, 1);

        let prevOut = null, prevIn = null, prevCO = null, prevCI = null;
        for (let k = 0; k <= segs; k++) {
          const u = (k / segs) * reveal;
          const ang = s.startRad + u * s.sweepRad;
          const taper = Math.sin((k / segs) * Math.PI);
          const rOut = s.radius * (0.94 + ageRatio * 0.14);
          const rIn = Math.max(0.2, rOut - s.thickness * (0.25 + 0.75 * taper));
          const sx = Math.sin(ang), cz = Math.cos(ang);

          const pOut = Mat4.transformPoint([0, 0, 0], mArc, [sx * rOut, 0, cz * rOut]);
          const pIn  = Mat4.transformPoint([0, 0, 0], mArc, [sx * rIn,  0, cz * rIn]);

          const bright = 0.35 + 0.65 * Math.pow(k / segs, 0.7);
          const cOut = [
            Math.min(1.5, s.color[0] * 1.15 + 0.25),
            Math.min(1.5, s.color[1] * 1.15 + 0.25),
            Math.min(1.5, s.color[2] * 1.15 + 0.25),
            fade * bright * 0.92,
          ];
          const cIn = [s.color[0] * 0.55, s.color[1] * 0.55, s.color[2] * 0.55, fade * bright * 0.08];

          if (prevOut) {
            renderer.submitQuad3D(prevIn, prevOut, pOut, pIn, prevCI, prevCO, cOut, cIn);
          }
          prevOut = pOut; prevIn = pIn; prevCO = cOut; prevCI = cIn;
        }
      }

      // Sword Ribbon Trails (4x Catmull-Rom spline-subdivided silky curved liquid-light ribbon!)
      const catmull = (p0, p1, p2, p3, t) => {
        const t2 = t * t, t3 = t2 * t;
        return [
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
          0.5 * ((2 * p1[2]) + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3),
        ];
      };
      for (const pts of this.trails.values()) {
        if (pts.length < 2) continue;
        const subSteps = 3;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[Math.max(0, i - 1)];
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const p3 = pts[Math.min(pts.length - 1, i + 2)];
          let prevB = p1.base, prevT = p1.tip;
          let prevAlpha = Math.max(0, p1.life / p1.maxLife);
          for (let s = 1; s <= subSteps; s++) {
            const u = s / subSteps;
            const curB = catmull(p0.base, p1.base, p2.base, p3.base, u);
            const curT = catmull(p0.tip, p1.tip, p2.tip, p3.tip, u);
            const curAlpha = Math.max(0, (p1.life + (p2.life - p1.life) * u) / p1.maxLife);
            const col = p1.color;
            const caTip  = [col[0], col[1], col[2], prevAlpha * 0.88];
            const cbTip  = [col[0], col[1], col[2], curAlpha * 0.88];
            const caBase = [col[0] * 0.45, col[1] * 0.45, col[2] * 0.45, prevAlpha * 0.12];
            const cbBase = [col[0] * 0.45, col[1] * 0.45, col[2] * 0.45, curAlpha * 0.12];
            renderer.submitQuad3D(prevB, prevT, curT, curB, caBase, caTip, cbTip, cbBase);
            prevB = curB; prevT = curT; prevAlpha = curAlpha;
          }
        }
      }

      // Velocity-Stretched Ballistic Arterial Blood Streaks!
      for (let i = 0; i < this.bloodStreaks.length; i++) {
        const s = this.bloodStreaks[i];
        const fade = Math.min(1.0, (s.life / s.maxLife) * 1.4);
        const tailX = s.x - s.vx * s.stretch;
        const tailY = Math.max(0.02, s.y - s.vy * s.stretch);
        const tailZ = s.z - s.vz * s.stretch;
        renderer.submitBloodStreak(tailX, tailY, tailZ, s.x, s.y, s.z, s.width, s.r, s.g, s.b, s.a * fade);
      }

      // Blazing Camera-Facing 3D X-Shaped Parry Cross Flashes!
      if (this.crossFlashes.length > 0 && renderer._camRight && renderer._camUp) {
        const R = renderer._camRight;
        const U = renderer._camUp;
        const INV_S2 = 0.70710678;
        // Diagonal +45° and -45° unit axes in camera plane
        const d1 = [(R[0] + U[0]) * INV_S2, (R[1] + U[1]) * INV_S2, (R[2] + U[2]) * INV_S2];
        const d2 = [(R[0] - U[0]) * INV_S2, (R[1] - U[1]) * INV_S2, (R[2] - U[2]) * INV_S2];
        const drawArm = (cx, cy, cz, dir, perp, halfLen, halfWid, cCenter, cTip) => {
          const pLeft  = [cx - perp[0] * halfWid, cy - perp[1] * halfWid, cz - perp[2] * halfWid];
          const pRight = [cx + perp[0] * halfWid, cy + perp[1] * halfWid, cz + perp[2] * halfWid];
          const pTipA  = [cx + dir[0] * halfLen,  cy + dir[1] * halfLen,  cz + dir[2] * halfLen];
          const pTipB  = [cx - dir[0] * halfLen,  cy - dir[1] * halfLen,  cz - dir[2] * halfLen];
          const pTipA2 = [pTipA[0] + perp[0] * (halfWid * 0.06), pTipA[1] + perp[1] * (halfWid * 0.06), pTipA[2] + perp[2] * (halfWid * 0.06)];
          const pTipB2 = [pTipB[0] + perp[0] * (halfWid * 0.06), pTipB[1] + perp[1] * (halfWid * 0.06), pTipB[2] + perp[2] * (halfWid * 0.06)];
          renderer.submitQuad3D(pLeft, pRight, pTipA2, pTipA, cCenter, cCenter, cTip, cTip);
          renderer.submitQuad3D(pRight, pLeft, pTipB, pTipB2, cCenter, cCenter, cTip, cTip);
        };
        for (let i = 0; i < this.crossFlashes.length; i++) {
          const cf = this.crossFlashes[i];
          const age = 1.0 - cf.life / cf.maxLife;
          const pop = age < 0.16 ? (0.35 + (age / 0.16) * 0.80) : (1.15 - (age - 0.16) * 0.22);
          const fade = Math.pow(1.0 - age, 1.25);
          const len = cf.scale * 1.18 * pop;
          const wid = cf.scale * 0.145 * (1.0 - age * 0.52);

          // Outer crimson-gold blazing aura X
          const oMid = [cf.colorOuter[0] * 1.25, cf.colorOuter[1] * 1.25, cf.colorOuter[2] * 1.25, fade * 0.88];
          const oTip = [cf.colorOuter[0], cf.colorOuter[1] * 0.5, cf.colorOuter[2] * 0.4, 0.0];
          drawArm(cf.x, cf.y, cf.z, d1, d2, len * 1.08, wid * 2.15, oMid, oTip);
          drawArm(cf.x, cf.y, cf.z, d2, d1, len * 1.08, wid * 2.15, oMid, oTip);

          // Inner razor white-gold core X
          const cMid = [cf.colorCore[0], cf.colorCore[1], cf.colorCore[2], Math.min(1.0, fade * 1.15)];
          const cTip = [cf.colorCore[0], cf.colorCore[1] * 0.88, cf.colorCore[2] * 0.55, 0.0];
          drawArm(cf.x, cf.y, cf.z, d1, d2, len, wid, cMid, cTip);
          drawArm(cf.x, cf.y, cf.z, d2, d1, len, wid, cMid, cTip);

          // Central blinding flash core + dynamic warm point light
          renderer.submitBillboard(cf.x, cf.y, cf.z, cf.scale * 0.58 * fade, 1.0, 0.92, 0.65, fade * 0.95, true);
          renderer.addPointLight(cf.x, cf.y, cf.z, 1.0, 0.62, 0.22, 6.5, fade * 2.4);
        }
      }

      // Standard Particles (Mist, Sparks, Fire, Dust)
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const a = Math.min(1, p.life / p.maxLife) * p.a;
        renderer.submitBillboard(p.x, p.y, p.z, p.size, p.r, p.g, p.b, a, p.additive);
      }

      // Optional Hitbox Debug Visualization
      if (showHitboxes) {
        for (let i = 0; i < this.debugSpheres.length; i++) {
          const d = this.debugSpheres[i];
          Mat4.fromTRSEuler(this._mTmp, d.x, d.y, d.z, 0, 0, 0, d.radius * 2, d.radius * 2, d.radius * 2);
          renderer.submitMesh(meshes.sphere, this._mTmp, {
            color: d.color,
            emissive: d.color,
            alpha: 0.25,
            castShadow: false,
          });
        }
      }
    }
  }

  NG2.VFXSystem = VFXSystem;
})(window);

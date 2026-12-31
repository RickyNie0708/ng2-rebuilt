/**
 * NG2 Rebuilt - Next-Gen 24-DOF Articulated Shinobi Rig
 * Fluidity & Realism Breakthroughs:
 * 1. Analytical 2-Bone Two-Handed Katana Grip IK (left hand locks physically onto the Dragon Sword hilt!)
 * 2. Frame-Rate-Independent Exponential Damping running at native 60/120/144/240Hz
 * 3. Shortest-Path Modulo-2PI Spin Angle Normalization (zero backwards-unwind jitter after 360° flips!)
 * 4. Additive Secondary Motion Layers:
 *    - Living combat breathing & subtle blade readiness poise
 *    - Dynamic Landing Compression Spring (squash-and-rebound on jump/flip/slam landings!)
 *    - Sprint Acceleration Lean & Turn Banking (body leans smoothly into sharp turns!)
 *    - Head Look-At Target Tracking (Ryu's head & eyes subtly track the nearest enemy!)
 *    - Hitstop Impact Micro-Tremor on struck enemies
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Mat4, clamp, lerp, wrapAngle } = NG2.Math;

  const DEFAULT_POSE = {
    rootY: 0,
    rootPitch: 0,
    rootRoll: 0,
    rootYaw: 0,
    pelvisPitch: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    torsoPitch: 0.08,
    torsoYaw: 0,
    torsoRoll: 0,
    headPitch: 0,
    headYaw: 0,
    lArmX: 0.2, lArmY: 0, lArmZ: 0.22,
    lForeX: -0.45, lForeY: 0,
    rArmX: 0.25, rArmY: 0, rArmZ: -0.22,
    rForeX: -0.5, rForeY: 0,
    wpnX: 0.2, wpnY: 0, wpnZ: 0,
    lThighX: -0.1, lThighY: 0.14, lThighZ: 0.06, lShinX: 0.16, lFootX: -0.06,
    rThighX: 0.1,  rThighY: -0.14, rThighZ: -0.06, rShinX: 0.16, rFootX: -0.06,
    twoHandGrip: 0, // 0 = independent left arm, 1 = analytical 2-bone IK gripping Dragon Sword tsuka hilt!
  };

  const POSE_KEYS = Object.keys(DEFAULT_POSE);

  class CharacterRig {
    constructor(config) {
      this.config = Object.assign({
        isPlayer: false,
        scale: 1.0,
        suitColor: [0.07, 0.08, 0.13],
        armorColor: [0.22, 0.26, 0.36],
        accentColor: [0.80, 0.12, 0.15],
        bladeColor: [0.90, 0.95, 1.0],
        bladeEmissive: [0.14, 0.28, 0.52],
        eyeEmissive: [0.95, 0.98, 1.0],
        rimColor: [0.45, 0.72, 1.0, 0.48],
        weaponType: 'katana',
        hasScarf: true,
        hasScabbard: true,
      }, config || {});

      this.pose = Object.assign({}, DEFAULT_POSE);
      this.targetPose = Object.assign({}, DEFAULT_POSE);
      this.blendSpeed = 24.0; // Exponential damping rate (rad/sec-equiv)

      // Secondary procedural springs for buttery lifelike weight!
      this.landingSquash = 0;
      this.landingSquashVel = 0;
      this.bankRoll = 0;
      this.lookYaw = 0;
      this.lookPitch = 0;
      this.breatheScale = 1.0;

      this.severed = {
        leftArm: false,
        rightArm: false,
        leftLeg: false,
        rightLeg: false,
        head: false,
      };

      this.weaponBase = [0, 1, 0];
      this.weaponTip = [0, 2, 0];
      this.jointWorld = {
        head: [0, 1.65, 0],
        leftArm: [0, 1.35, 0],
        rightArm: [0, 1.35, 0],
        leftLeg: [0, 0.85, 0],
        rightLeg: [0, 0.85, 0],
        chest: [0, 1.25, 0],
      };

      // Dramatic flowing ninja scarf (7 billowing cloth segments for Ryu's iconic wide black scarf!)
      this.scarfPts = this.config.isPlayer
        ? [
            [0, 1.48, 0], [0, 1.46, -0.22], [0, 1.42, -0.46], [0, 1.36, -0.70],
            [0, 1.28, -0.94], [0, 1.22, -1.18], [0, 1.18, -1.42],
          ]
        : [
            [0, 1.45, 0], [0, 1.40, -0.24], [0, 1.32, -0.50], [0, 1.22, -0.78], [0, 1.12, -1.04],
          ];
      this.tailPts = [
        [0, 1.56, 0], [0, 1.52, -0.22], [0, 1.46, -0.45], [0, 1.38, -0.68],
      ];
      this._scarfInit = false;

      this._mRoot = Mat4.create();
      this._mPelvis = Mat4.create();
      this._mTorso = Mat4.create();
      this._mHead = Mat4.create();
      this._mLArm = Mat4.create();
      this._mLFore = Mat4.create();
      this._mRArm = Mat4.create();
      this._mRFore = Mat4.create();
      this._mWpn = Mat4.create();
      this._mLThigh = Mat4.create();
      this._mLShin = Mat4.create();
      this._mRThigh = Mat4.create();
      this._mRShin = Mat4.create();
      this._mTmp = Mat4.create();
      this._mDraw = Mat4.create();
      this._mId = Mat4.create();
      this._hiltWorld = [0, 0, 0];

      // Smooth Dynamic GPU Cloth Ribbon buffers for real-time billowing scarf (ZERO chunky boxes!)
      this._scarfMesh = null;
      this._scarfVerts = null;
      this._scarfNorms = null;
      this._scarfUvs = null;

      this._lastDrawList = [];
    }

    /**
     * Build & update a silky smooth continuous Catmull-Rom 3D cloth ribbon mesh for the flowing ninja scarf!
     */
    _renderSmoothScarf(renderer, pts, wBase, wMidBoost, matOpts, time) {
      const subSteps = 3;
      const totalCols = (pts.length - 1) * subSteps + 1;
      const vertCount = totalCols * 2;
      if (!this._scarfMesh) {
        const idx = new Uint16Array((totalCols - 1) * 6);
        for (let i = 0; i < totalCols - 1; i++) {
          const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
          idx[i * 6] = a; idx[i * 6 + 1] = c; idx[i * 6 + 2] = b;
          idx[i * 6 + 3] = b; idx[i * 6 + 4] = c; idx[i * 6 + 5] = d;
        }
        this._scarfVerts = new Float32Array(vertCount * 3);
        this._scarfNorms = new Float32Array(vertCount * 3);
        this._scarfUvs   = new Float32Array(vertCount * 2);
        for (let i = 0; i < totalCols; i++) {
          const v = i / (totalCols - 1);
          this._scarfUvs[i * 4]     = 0; this._scarfUvs[i * 4 + 1] = v * 3.0;
          this._scarfUvs[i * 4 + 2] = 1; this._scarfUvs[i * 4 + 3] = v * 3.0;
        }
        this._scarfMesh = renderer.createDynamicMesh(vertCount, idx);
      }

      const catmull = (p0, p1, p2, p3, t) => {
        const t2 = t * t, t3 = t2 * t;
        return [
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
          0.5 * ((2 * p1[2]) + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3),
        ];
      };

      const spine = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];
        const steps = (i === pts.length - 2) ? subSteps : subSteps - 1;
        for (let s = 0; s <= steps; s++) {
          spine.push(catmull(p0, p1, p2, p3, s / subSteps));
        }
      }

      const vBuf = this._scarfVerts;
      const nBuf = this._scarfNorms;
      for (let i = 0; i < totalCols; i++) {
        const p = spine[i];
        const prev = spine[Math.max(0, i - 1)];
        const next = spine[Math.min(totalCols - 1, i + 1)];
        const tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
        const uRatio = i / (totalCols - 1);
        const twist = Math.sin(time * 7.5 - uRatio * 5.0) * 0.42;
        const upX = Math.sin(twist) * 0.38, upY = Math.cos(twist), upZ = Math.sin(twist) * 0.25;
        let sx = ty * upZ - tz * upY;
        let sy = tz * upX - tx * upZ;
        let sz = tx * upY - ty * upX;
        const sl = Math.hypot(sx, sy, sz) || 1;
        sx /= sl; sy /= sl; sz /= sl;

        let nx = sy * tz - sz * ty;
        let ny = sz * tx - sx * tz;
        let nz = sx * ty - sy * tx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        const halfW = (wBase + Math.sin(uRatio * Math.PI) * wMidBoost) * 0.5 * (1.0 - uRatio * 0.25);
        const vi0 = i * 6, vi1 = vi0 + 3;
        vBuf[vi0]     = p[0] - sx * halfW; vBuf[vi0 + 1] = p[1] - sy * halfW; vBuf[vi0 + 2] = p[2] - sz * halfW;
        vBuf[vi1]     = p[0] + sx * halfW; vBuf[vi1 + 1] = p[1] + sy * halfW; vBuf[vi1 + 2] = p[2] + sz * halfW;
        nBuf[vi0]     = nx; nBuf[vi0 + 1] = ny; nBuf[vi0 + 2] = nz;
        nBuf[vi1]     = nx; nBuf[vi1 + 1] = ny; nBuf[vi1 + 2] = nz;
      }

      renderer.updateDynamicMesh(this._scarfMesh, vBuf, nBuf, this._scarfUvs);
      Mat4.identity(this._mId);
      renderer.submitMesh(this._scarfMesh, this._mId, Object.assign({}, matOpts, { doubleSided: true, castShadow: false }));
    }

    /**
     * Normalize cumulative 360°/720° spin angles cleanly into (-PI, PI] when exiting a flip/spin
     * so the transition back to Idle/Run/Fall NEVER violently unwinds backwards!
     */
    snapSpinAngles() {
      this.pose.rootPitch = wrapAngle(this.pose.rootPitch);
      this.pose.rootYaw = wrapAngle(this.pose.rootYaw);
      this.pose.rootRoll = wrapAngle(this.pose.rootRoll);
      this.targetPose.rootPitch = wrapAngle(this.targetPose.rootPitch);
      this.targetPose.rootYaw = wrapAngle(this.targetPose.rootYaw);
      this.targetPose.rootRoll = wrapAngle(this.targetPose.rootRoll);
    }

    triggerLandingSquash(intensity = 0.22) {
      this.landingSquash = Math.min(0.32, Math.max(this.landingSquash, intensity));
      this.landingSquashVel = -intensity * 5.2;
    }

    /**
     * Set target pose & smoothing rate.
     * Note: accepts legacy 0..1 per-60Hz alpha OR explicit damping speed (>1.2).
     */
    blendToward(targetPose, alphaOrSpeed) {
      for (let i = 0; i < POSE_KEYS.length; i++) {
        const k = POSE_KEYS[i];
        this.targetPose[k] = targetPose[k] !== undefined ? targetPose[k] : DEFAULT_POSE[k];
      }
      if (alphaOrSpeed <= 1.0) {
        // Convert 60Hz lerp factor into equivalent frame-rate-independent damping speed
        const clamped = Math.min(0.96, Math.max(0.05, alphaOrSpeed));
        this.blendSpeed = -Math.log(1 - clamped) * 60.0;
      } else {
        this.blendSpeed = alphaOrSpeed;
      }
    }

    setPoseImmediate(targetPose) {
      for (let i = 0; i < POSE_KEYS.length; i++) {
        const k = POSE_KEYS[i];
        const v = targetPose[k] !== undefined ? targetPose[k] : DEFAULT_POSE[k];
        this.pose[k] = v;
        this.targetPose[k] = v;
      }
    }

    _advancePoseSmoothing(dt, targetBankRoll, targetLookYaw, targetLookPitch) {
      const safeDt = Math.min(0.05, Math.max(0.0005, dt));
      const f = 1.0 - Math.exp(-this.blendSpeed * safeDt);
      for (let i = 0; i < POSE_KEYS.length; i++) {
        const k = POSE_KEYS[i];
        this.pose[k] = lerp(this.pose[k], this.targetPose[k], f);
      }

      // Critically-damped landing compression spring
      const stiffness = 175.0;
      const damping = 22.0;
      const acc = -stiffness * this.landingSquash - damping * this.landingSquashVel;
      this.landingSquashVel += acc * safeDt;
      this.landingSquash += this.landingSquashVel * safeDt;
      if (Math.abs(this.landingSquash) < 0.001 && Math.abs(this.landingSquashVel) < 0.01) {
        this.landingSquash = 0;
        this.landingSquashVel = 0;
      }

      const secF = 1.0 - Math.exp(-13.0 * safeDt);
      this.bankRoll = lerp(this.bankRoll, targetBankRoll || 0, secF);
      this.lookYaw = lerp(this.lookYaw, clamp(targetLookYaw || 0, -0.72, 0.72), secF);
      this.lookPitch = lerp(this.lookPitch, clamp(targetLookPitch || 0, -0.35, 0.35), secF);
    }

    _stepChain(pts, anchorX, anchorY, anchorZ, segLen, dt, velX, velZ, time, phaseOff) {
      pts[0][0] = anchorX;
      pts[0][1] = anchorY;
      pts[0][2] = anchorZ;
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const cur = pts[i];
        const flutter = Math.sin(time * 13.5 - i * 1.45 + phaseOff) * 2.0;
        cur[0] += (-velX * 0.22 + flutter * 0.30) * dt;
        cur[1] += (-1.65 + Math.cos(time * 10.0 - i + phaseOff) * 0.68) * dt;
        cur[2] += (-velZ * 0.22 - 1.15) * dt;

        const dx = cur[0] - prev[0], dy = cur[1] - prev[1], dz = cur[2] - prev[2];
        const d = Math.hypot(dx, dy, dz) || 0.001;
        cur[0] = prev[0] + (dx / d) * segLen;
        cur[1] = Math.max(0.08, prev[1] + (dy / d) * segLen);
        cur[2] = prev[2] + (dz / d) * segLen;
      }
    }

    updateScarf(dt, velX, velZ, time) {
      const ch = this.jointWorld.chest;
      const hd = this.jointWorld.head;
      if (!this._scarfInit) {
        for (let i = 0; i < this.scarfPts.length; i++) {
          this.scarfPts[i] = [ch[0], ch[1] + 0.14 - i * 0.04, ch[2] - i * 0.22];
        }
        for (let i = 0; i < this.tailPts.length; i++) {
          this.tailPts[i] = [hd[0], hd[1] + 0.04 - i * 0.03, hd[2] - i * 0.20];
        }
        this._scarfInit = true;
      }
      this._stepChain(this.scarfPts, ch[0], ch[1] + 0.17, ch[2], 0.24 * this.config.scale, dt, velX, velZ, time, 0);
      this._stepChain(this.tailPts, hd[0], hd[1] + 0.05, hd[2], 0.21 * this.config.scale, dt, velX, velZ, time, 2.1);
    }

    /**
     * Analytical 2-Bone IK Solver for Ryu's Left Arm gripping the lower Dragon Sword tsuka hilt!
     * Solves in torso-local space so left hand tracks the moving katana hilt with millimeter accuracy.
     */
    _solveTwoHandLeftArmIK(s, gripWeight, p) {
      // Lower tsuka hilt point in world space (below handguard along -Y of weapon)
      Mat4.transformPoint(this._hiltWorld, this._mWpn, [0, -0.085, 0.0]);

      // Transform hiltWorld into torso-local coordinates (orthogonal basis with uniform scale s)
      const invS2 = 1.0 / (s * s);
      const dx = this._hiltWorld[0] - this._mTorso[12];
      const dy = this._hiltWorld[1] - this._mTorso[13];
      const dz = this._hiltWorld[2] - this._mTorso[14];

      const tx = (dx * this._mTorso[0] + dy * this._mTorso[1] + dz * this._mTorso[2]) * invS2;
      const ty = (dx * this._mTorso[4] + dy * this._mTorso[5] + dz * this._mTorso[6]) * invS2;
      const tz = (dx * this._mTorso[8] + dy * this._mTorso[9] + dz * this._mTorso[10]) * invS2;

      // Vector from left shoulder socket (-0.25, 0.43, 0) to hilt grip point
      const vx = tx - (-0.25);
      const vy = ty - 0.43;
      const vz = tz - 0.0;

      const L1 = 0.31, L2 = 0.29;
      const dist = clamp(Math.hypot(vx, vy, vz), 0.10, L1 + L2 - 0.012);

      // Law of cosines -> exact elbow flexion angle (forearm bends around -X toward +Z)
      const cosElbow = clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -0.98, 0.98);
      const elbowBend = Math.PI - Math.acos(cosElbow); // 0 = straight, >0 = bent forward
      const cosShoulderOff = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -0.98, 0.98);
      const shoulderPitchBias = Math.acos(cosShoulderOff);

      // Direction angles from shoulder (-Y is rest arm down, +Z is forward)
      // For local Ry * Rx * Rz applied to (0, -1, 0):
      // Base forward elevation in YZ plane & inward yaw toward chest
      const yawToHilt = Math.atan2(vx, Math.max(0.06, vz));
      const horiz = Math.hypot(vx, vz);
      const pitchToHilt = -Math.atan2(horiz, -vy); // 0 when straight down, -PI/2 horizontal forward, -PI straight up

      const ikArmX = clamp(pitchToHilt + shoulderPitchBias * 0.55, -2.85, 1.0);
      const ikArmY = clamp(yawToHilt * 0.85, -0.6, 1.35);
      const ikArmZ = -clamp(0.18 + shoulderPitchBias * 0.38, -0.3, 1.1); // Negated below so IK pulls left arm INWARD to hilt!
      const ikForeX = -clamp(elbowBend, 0.12, 2.25);

      return {
        armX: lerp(p.lArmX, ikArmX, gripWeight),
        armY: lerp(p.lArmY, ikArmY, gripWeight),
        armZ: lerp(p.lArmZ, ikArmZ, gripWeight),
        foreX: lerp(p.lForeX, ikForeX, gripWeight),
      };
    }

    render(renderer, meshes, pos, yaw, dt, velX, velZ, time, opts) {
      const o = opts || {};
      const s = this.config.scale;
      const hitFlash = o.hitFlash || 0;
      const alpha = o.alpha !== undefined ? o.alpha : 1.0;

      // Advance native-refresh-rate pose smoothing & secondary motion springs!
      if (dt > 0) {
        this._advancePoseSmoothing(dt, o.bankRoll || 0, o.lookYaw || 0, o.lookPitch || 0);
      }

      const p = this.pose;
      // Subtle living breathing layer (scaled down during airborne/flips)
      const breath = Math.sin(time * 2.8) * 0.028 * (o.breatheWeight !== undefined ? o.breatheWeight : 0.4);
      const squash = this.landingSquash;

      // Optional hitstop tremor offset on struck targets
      let txOff = 0, tzOff = 0;
      if (o.tremor && o.tremor > 0.001) {
        txOff = (Math.random() - 0.5) * o.tremor;
        tzOff = (Math.random() - 0.5) * o.tremor;
      }

      const legCollapsed = (this.severed.leftLeg || this.severed.rightLeg);
      const basePelvisY = (legCollapsed ? 0.23 : 0.88) * s + (p.rootY - squash * 0.65 - breath * 0.35) * s;

      // Unmistakable wounded body hunch & tilt when an arm is severed!
      const armDelimbRoll = this.severed.leftArm ? -0.26 : (this.severed.rightArm ? 0.26 : 0);
      const armDelimbPitch = (this.severed.leftArm || this.severed.rightArm) ? 0.24 : 0;

      Mat4.fromTRSEuler(
        this._mRoot,
        pos[0] + txOff, pos[1] + basePelvisY, pos[2] + tzOff,
        p.rootPitch, yaw + p.rootYaw, p.rootRoll + this.bankRoll,
        s, s, s
      );

      Mat4.fromTRSEuler(this._mTmp, 0, 0, 0, p.pelvisPitch + squash * 0.35, p.pelvisYaw, p.pelvisRoll, 1, 1, 1);
      Mat4.multiply(this._mPelvis, this._mRoot, this._mTmp);

      Mat4.fromTRSEuler(
        this._mTmp, 0, 0.04, 0,
        p.torsoPitch + squash * 0.42 + breath + armDelimbPitch,
        p.torsoYaw,
        p.torsoRoll + armDelimbRoll,
        1, 1, 1
      );
      Mat4.multiply(this._mTorso, this._mPelvis, this._mTmp);

      Mat4.fromTRSEuler(
        this._mTmp,
        0, 0.54, 0.02,
        p.headPitch + this.lookPitch - breath * 0.6,
        p.headYaw + this.lookYaw,
        0, 1, 1, 1
      );
      Mat4.multiply(this._mHead, this._mTorso, this._mTmp);

      // Compute Right Arm & Weapon FIRST so Left Arm 2-Bone IK can lock onto the Dragon Sword hilt!
      // Note: In fromTRSEuler, Rz rotates hanging limb (0,-1,0) to (+sin(rz), -cos(rz), 0),
      // so we pass -rArmZ / -lArmZ / -lThighZ / -rThighZ so pose abduction angles abduct OUTWARD cleanly!
      Mat4.fromTRSEuler(this._mTmp, 0.255, 0.43, 0.0, p.rArmX - breath * 0.5, p.rArmY, -p.rArmZ, 1, 1, 1);
      Mat4.multiply(this._mRArm, this._mTorso, this._mTmp);
      Mat4.fromTRSEuler(this._mTmp, 0, -0.31, 0, p.rForeX, p.rForeY, 0, 1, 1, 1);
      Mat4.multiply(this._mRFore, this._mRArm, this._mTmp);

      Mat4.fromTRSEuler(this._mTmp, 0, -0.29, 0.03, Math.PI * 0.5 + p.wpnX, p.wpnY, p.wpnZ, 1, 1, 1);
      Mat4.multiply(this._mWpn, this._mRFore, this._mTmp);

      // Left Arm (FK blended smoothly into Analytical 2-Bone Two-Handed Katana Grip IK!)
      let lArmX = p.lArmX - breath * 0.5, lArmY = p.lArmY, lArmZ = p.lArmZ, lForeX = p.lForeX;
      if (this.config.weaponType === 'katana' && !this.severed.rightArm && !this.severed.leftArm && p.twoHandGrip > 0.02) {
        const ik = this._solveTwoHandLeftArmIK(s, clamp(p.twoHandGrip, 0, 1), p);
        lArmX = ik.armX; lArmY = ik.armY; lArmZ = ik.armZ; lForeX = ik.foreX;
      }

      Mat4.fromTRSEuler(this._mTmp, -0.255, 0.43, 0.0, lArmX, lArmY, -lArmZ, 1, 1, 1);
      Mat4.multiply(this._mLArm, this._mTorso, this._mTmp);
      Mat4.fromTRSEuler(this._mTmp, 0, -0.31, 0, lForeX, p.lForeY, 0, 1, 1, 1);
      Mat4.multiply(this._mLFore, this._mLArm, this._mTmp);

      // Legs with Landing Compression Knee-Flexion & Martial-Arts Outward Stance!
      const kneeSquash = squash * 1.65;
      Mat4.fromTRSEuler(this._mTmp, -0.118, -0.06, 0, p.lThighX - kneeSquash * 0.6, p.lThighY, -p.lThighZ, 1, 1, 1);
      Mat4.multiply(this._mLThigh, this._mPelvis, this._mTmp);
      Mat4.fromTRSEuler(this._mTmp, 0, -0.42, 0, p.lShinX + kneeSquash, 0, 0, 1, 1, 1);
      Mat4.multiply(this._mLShin, this._mLThigh, this._mTmp);

      Mat4.fromTRSEuler(this._mTmp, 0.118, -0.06, 0, p.rThighX - kneeSquash * 0.6, p.rThighY, -p.rThighZ, 1, 1, 1);
      Mat4.multiply(this._mRThigh, this._mPelvis, this._mTmp);
      Mat4.fromTRSEuler(this._mTmp, 0, -0.42, 0, p.rShinX + kneeSquash, 0, 0, 1, 1, 1);
      Mat4.multiply(this._mRShin, this._mRThigh, this._mTmp);

      // Export world joint positions
      Mat4.transformPoint(this.jointWorld.head, this._mHead, [0, 0.14, 0]);
      Mat4.transformPoint(this.jointWorld.chest, this._mTorso, [0, 0.38, -0.06]);
      Mat4.transformPoint(this.jointWorld.leftArm, this._mLArm, [0, -0.12, 0]);
      Mat4.transformPoint(this.jointWorld.rightArm, this._mRArm, [0, -0.12, 0]);
      Mat4.transformPoint(this.jointWorld.leftLeg, this._mLThigh, [0, -0.22, 0]);
      Mat4.transformPoint(this.jointWorld.rightLeg, this._mRThigh, [0, -0.22, 0]);

      if (!this.severed.rightArm) {
        Mat4.transformPoint(this.weaponBase, this._mWpn, [0, 0.08, 0]);
        Mat4.transformPoint(this.weaponTip, this._mWpn, [0, 1.34, -0.07]);
      }

      if (this.config.hasScarf && dt > 0) {
        this.updateScarf(dt, velX, velZ, time);
      }

      // Material Palettes + Multi-Zone Dynamic Wet Blood Stains (Ryu's suit, arms, head & Dragon Sword!)
      const em = o.emissiveBoost || [0, 0, 0];
      const flashEm = [em[0] + hitFlash * 0.9, em[1] + hitFlash * 0.35, em[2] + hitFlash * 0.25];
      const rim = o.rimOverride || this.config.rimColor;
      const bz = o.bloodZones || null;
      const bSeed = bz ? (bz.seed || 1.3) : 1.3;
      const mkBlood = (amt, offset, isBlade = 0) => (amt > 0.005 ? [amt, bSeed + offset, 1.0, isBlade] : null);

      const bloodBody  = bz ? mkBlood(bz.body || 0, 0.0, 0) : null;
      const bloodArms  = bz ? mkBlood(bz.arms || 0, 2.7, 0) : null;
      const bloodHead  = bz ? mkBlood(bz.head || 0, 5.1, 0) : null;
      const bloodLegs  = bz ? mkBlood((bz.body || 0) * 0.92, 7.4, 0) : null;
      const bloodBlade = bz ? mkBlood(bz.blade || 0, 9.8, 1) : null;

      const withBlood = (base, blood) => (blood ? Object.assign({}, base, { bloodStain: blood }) : base);

      const suitBase   = { color: this.config.suitColor, emissive: flashEm, rim, metallic: 0.24, roughness: 0.36, alpha, tex: 'glossySuit', texScale: [2.5, 2.5], normalStrength: 0.95 };
      const armorBase  = { color: this.config.armorColor, emissive: flashEm, rim, metallic: 0.72, roughness: 0.24, alpha, tex: 'carbonLeather', texScale: [3.0, 3.0], normalStrength: 1.15 };
      const steelBase  = { color: [0.76, 0.80, 0.88], emissive: flashEm, rim, metallic: 0.96, roughness: 0.14, alpha, tex: 'engravedSteel', texScale: [2.0, 2.0], normalStrength: 1.0 };
      const goldBase   = { color: [0.92, 0.72, 0.24], emissive: [0.14 + flashEm[0], 0.09 + flashEm[1], 0.02], rim: [1, 0.88, 0.45, 0.65], metallic: 0.96, roughness: 0.16, alpha, tex: 'engravedSteel', texScale: [2.0, 2.0], normalStrength: 0.9 };
      const accentBase = {
        color: this.config.accentColor,
        emissive: [this.config.accentColor[0] * 0.16 + flashEm[0], this.config.accentColor[1] * 0.09 + flashEm[1], this.config.accentColor[2] * 0.09 + flashEm[2]],
        rim, metallic: 0.16, roughness: 0.50, alpha, tex: 'wovenCloth', texScale: [2.5, 2.5], normalStrength: 1.0,
      };
      const stumpMat = { color: [0.68, 0.02, 0.03], emissive: [0.85, 0.05, 0.05], rim: [1.0, 0.18, 0.18, 0.95], metallic: 0.14, roughness: 0.10, alpha };
      const boneMat  = { color: [0.94, 0.89, 0.78], emissive: [0.22, 0.18, 0.14], rim: [1.0, 0.82, 0.75, 0.65], metallic: 0.08, roughness: 0.36, alpha };

      const suitBody   = withBlood(suitBase, bloodBody);
      const armorBody  = withBlood(armorBase, bloodBody);
      const steelBody  = withBlood(steelBase, bloodBody);
      const goldBody   = withBlood(goldBase, bloodBody);
      const accentBody = withBlood(accentBase, bloodBody);

      const suitArm    = withBlood(suitBase, bloodArms);
      const armorArm   = withBlood(armorBase, bloodArms);
      const steelArm   = withBlood(steelBase, bloodArms);
      const accentArm  = withBlood(accentBase, bloodArms);

      const suitHead   = withBlood(suitBase, bloodHead);
      const armorHead  = withBlood(armorBase, bloodHead);
      const steelHead  = withBlood(steelBase, bloodHead);
      const accentHead = withBlood(accentBase, bloodHead);

      const suitLeg    = withBlood(suitBase, bloodLegs);
      const armorLeg   = withBlood(armorBase, bloodLegs);
      const steelLeg   = withBlood(steelBase, bloodLegs);
      const accentLeg  = withBlood(accentBase, bloodLegs);

      const record = this._lastDrawList;
      record.length = 0;
      const push = (mesh, mat, mOpts) => {
        renderer.submitMesh(mesh, mat, mOpts);
        if (alpha >= 0.99) record.push({ mesh, model: new Float32Array(mat) });
      };

      // ============================================================================================
      // OFFICIAL NG2 LEGENDARY BLACK FALCON RYU HAYABUSA — HIGH-POLY ANATOMY + 1024px PBR TEXTURES!
      // ============================================================================================
      if (this.config.isPlayer) {
        const glossyBase = { color: [0.040, 0.044, 0.056], emissive: flashEm, rim: [0.52, 0.70, 1.00, 0.50], metallic: 0.24, roughness: 0.18, alpha, tex: 'glossySuit', texScale: [3.0, 3.0], normalStrength: 1.05 };
        const vestBase   = { color: [0.056, 0.062, 0.076], emissive: flashEm, rim: [0.42, 0.56, 0.80, 0.38], metallic: 0.14, roughness: 0.56, alpha, tex: 'carbonLeather', texScale: [3.5, 3.5], normalStrength: 1.25 };
        const chromeBase = { color: [0.86, 0.90, 0.98],    emissive: flashEm, rim: [0.92, 0.96, 1.00, 0.76], metallic: 0.98, roughness: 0.11, alpha, tex: 'engravedSteel', texScale: [2.0, 2.0], normalStrength: 1.1 };
        const skinBase   = { color: [1.00, 0.94, 0.88],    emissive: flashEm, rim: [0.95, 0.62, 0.42, 0.28], metallic: 0.02, roughness: 0.44, alpha, tex: 'skin', texScale: [2.0, 2.0], texDirect: true, normalStrength: 0.80, subsurface: 0.72 };
        const faceBase   = { color: [1.00, 0.98, 0.96],    emissive: flashEm, rim: [0.56, 0.70, 0.96, 0.38], metallic: 0.06, roughness: 0.50, alpha, tex: 'ryuFace', texScale: [1.0, 1.0], texDirect: true, normalStrength: 1.15, subsurface: 0.24 };
        const scarfBase  = { color: [0.042, 0.046, 0.058], emissive: flashEm, rim: [0.44, 0.58, 0.82, 0.42], metallic: 0.04, roughness: 0.74, alpha, tex: 'wovenCloth', texScale: [3.0, 3.0], normalStrength: 1.25 };
        const hiltBase   = { color: [1.00, 0.98, 0.98],    emissive: flashEm, rim: [0.98, 0.24, 0.24, 0.42], metallic: 0.10, roughness: 0.50, alpha, tex: 'redHilt', texScale: [2.0, 4.0], texDirect: true, normalStrength: 1.35 };

        const glossyBody = withBlood(glossyBase, bloodBody);
        const vestBody   = withBlood(vestBase,   bloodBody);
        const silverBody = withBlood(chromeBase, bloodBody);

        const skinArm    = withBlood(skinBase,   bloodArms);
        const gauntArm   = withBlood(vestBase,   bloodArms);
        const silverArm  = withBlood(chromeBase, bloodArms);

        const faceHead   = withBlood(faceBase,   bloodHead);
        const silverHead = withBlood(chromeBase, bloodHead);

        const glossyLeg  = withBlood(glossyBase, bloodLegs);
        const padLeg     = withBlood(vestBase,   bloodLegs);
        const silverLeg  = withBlood(chromeBase, bloodLegs);

        // 1. HIGH-POLY ANATOMICAL GLOSSY BLACK BODYSUIT PELVIS & HIPS (1,600 tris!)
        push(meshes.pelvis, this._mPelvis, glossyBody);

        // 2. HIGH-POLY MUSCULAR SLEEVELESS KEVLAR LEATHER VEST (3,072 sculpted muscle tris + curved straps & chrome buckles!)
        push(meshes.torso, this._mTorso, vestBody);

        // 4 Pairs of Curved Form-Fitting Leather Straps + Gleaming Chrome-Silver Buckles hugging the sculpted chest & ribs!
        const buckleRows = [
          { y: 0.39, xMid: 0.105, xBuckle: 0.056, zMid: 0.158, zBuckle: 0.168, sx: 0.92 },
          { y: 0.31, xMid: 0.108, xBuckle: 0.056, zMid: 0.162, zBuckle: 0.171, sx: 0.96 },
          { y: 0.21, xMid: 0.126, xBuckle: 0.092, zMid: 0.144, zBuckle: 0.154, sx: 0.78 },
          { y: 0.13, xMid: 0.122, xBuckle: 0.088, zMid: 0.136, zBuckle: 0.146, sx: 0.74 },
        ];
        for (let r = 0; r < buckleRows.length; r++) {
          const br = buckleRows[r];
          for (const side of [-1, 1]) {
            Mat4.fromTRSEuler(this._mTmp, side * br.xMid, br.y, br.zMid, 0, side * 0.42, 0, br.sx, 1.0, 1.0);
            Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
            push(meshes.ryuStrap, this._mDraw, glossyBody);

            Mat4.fromTRSEuler(this._mTmp, side * br.xBuckle, br.y, br.zBuckle, 0, side * 0.22, 0, 0.036, 0.030, 0.016);
            Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
            push(meshes.box, this._mDraw, silverBody);
          }
        }
        // High-Poly Pleated Draped Matte-Black Cloth Neck Scarf Collar (44x16 pleats!)
        Mat4.fromTRSEuler(this._mTmp, 0, 0.485, 0.006, 0.06, 0, 0, 1.04, 1.04, 1.04);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.ryuNeckScarf, this._mDraw, withBlood(scarfBase, bloodBody));

        // Glossy Black Diagonal Back Scabbard (upper-RIGHT shoulder -> lower-LEFT hip) with GOLD Fittings!
        if (this.config.hasScabbard) {
          Mat4.fromTRSEuler(this._mTmp, -0.02, 0.26, -0.178, 0.06, 0, -0.72, 1.04, 1.04, 1.04);
          Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
          push(meshes.scabbard, this._mDraw, glossyBody);
          Mat4.fromTRSEuler(this._mTmp, 0.39, 0.72, -0.195, 0.06, 0, -0.72, 0.062, 0.072, 0.088);
          Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
          push(meshes.cylinder, this._mDraw, goldBody);
          Mat4.fromTRSEuler(this._mTmp, -0.42, -0.19, -0.195, 0.06, 0, -0.72, 0.056, 0.075, 0.078);
          Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
          push(meshes.cylinder, this._mDraw, goldBody);
        }

        // 3. HIGH-POLY SCULPTED HUMAN HEAD + NECK (2,816 tris) WITH 1024x512 REALISTIC FACE & EYES TEXTURE — ZERO LEGO BOXES!
        push(meshes.head, this._mHead, faceHead);
        // High-Poly 5-Feathered Engraved Chrome-Silver Falcon Forehead Crown!
        Mat4.fromTRSEuler(this._mTmp, 0, 0.174, 0.012, -0.05, 0, 0, 1.04, 1.06, 1.04);
        Mat4.multiply(this._mDraw, this._mHead, this._mTmp);
        push(meshes.ryuCrown, this._mDraw, silverHead);

        // 4. HIGH-POLY BARE MUSCULAR HUMAN ARMS (SUBSURFACE SKIN!) + CONTOURED BLACK/SILVER GAUNTLETS + MULTI-FINGER HANDS!
        const drawRyuArm = (mArm, mFore, isRight) => {
          const side = isRight ? 1 : -1;
          push(meshes.ryuBareArm, mArm, skinArm);
          push(meshes.ryuBareForeUpper, mFore, skinArm);

          Mat4.fromTRSEuler(this._mTmp, 0, -0.088, 0, 0, 0, 0, 1.0, 1.0, 1.0);
          Mat4.multiply(this._mDraw, mFore, this._mTmp);
          push(meshes.ryuGauntlet, this._mDraw, gauntArm);

          Mat4.fromTRSEuler(this._mTmp, side * 0.058, -0.188, 0.016, 0, 0, side * -0.07, 0.018, 0.195, 0.044);
          Mat4.multiply(this._mDraw, mFore, this._mTmp);
          push(meshes.box, this._mDraw, silverArm);
          Mat4.fromTRSEuler(this._mTmp, 0, -0.270, 0, 0, 0, 0, 0.126, 0.042, 0.114);
          Mat4.multiply(this._mDraw, mFore, this._mTmp);
          push(meshes.cylinder, this._mDraw, silverArm);

          // Real Anatomically Mirrored Left/Right Multi-Fingered Fingerless Gloves + Exposed Bare-Skin Fingertips!
          Mat4.fromTRSEuler(this._mTmp, 0, -0.292, 0.005, 0, 0, 0, 1.0, 1.0, 1.0);
          Mat4.multiply(this._mDraw, mFore, this._mTmp);
          push(isRight ? meshes.hand : meshes.handL, this._mDraw, gauntArm);
          push(isRight ? meshes.ryuExposedFingers : meshes.ryuExposedFingersL, this._mDraw, skinArm);
        };
        drawRyuArm(this._mLArm, this._mLFore, false);
        drawRyuArm(this._mRArm, this._mRFore, true);

        // 5. TRUE DRAGON SWORD (Crimson Diamond-Braided Silk Hilt + Gold Pommel + Round Gold Tsuba + Mirror Steel Blade!)
        const bEm = o.bladeGlowColor || this.config.bladeEmissive;
        const bCol = o.bladeColorOverride || this.config.bladeColor;
        const bladeMat = {
          color: bCol,
          emissive: [bEm[0] + hitFlash * 0.3, bEm[1] + hitFlash * 0.3, bEm[2] + hitFlash * 0.3],
          rim: o.bladeRimOverride || [0.92, 0.96, 1.0, 0.94],
          metallic: 0.99,
          roughness: 0.07,
          alpha,
          tex: 'engravedSteel',
          texScale: [1.0, 4.0],
          normalStrength: 0.45,
          bloodStain: bloodBlade,
        };
        Mat4.fromTRSEuler(this._mTmp, 0, 0.04, 0, 0, 0, 0, 1, 1, 1);
        Mat4.multiply(this._mDraw, this._mWpn, this._mTmp);
        push(meshes.hilt, this._mDraw, withBlood(hiltBase, bloodArms));
        Mat4.fromTRSEuler(this._mTmp, 0, -0.23, 0, 0, 0, 0, 0.056, 0.046, 0.056);
        Mat4.multiply(this._mDraw, this._mWpn, this._mTmp);
        push(meshes.sphere, this._mDraw, goldBody);
        Mat4.fromTRSEuler(this._mTmp, 0, 0.054, 0, 0, 0, 0, 1.05, 1.05, 1.05);
        Mat4.multiply(this._mDraw, this._mWpn, this._mTmp);
        push(meshes.ryuGoldTsuba, this._mDraw, goldBody);
        push(meshes.katana, this._mWpn, bladeMat);

        // 6. HIGH-POLY GLOSSY BLACK ATHLETIC LEGS + 3 SILVER KUNAI ON LEFT THIGH + CONTOURED SHIN GREAVES + SPLIT-TOE TABI!
        const drawRyuLeg = (mThigh, mShin, footX, isRight) => {
          const side = isRight ? 1 : -1;
          push(meshes.thigh, mThigh, glossyLeg);
          Mat4.fromTRSEuler(this._mTmp, side * 0.074, -0.20, 0.032, 0, side * 0.45, 0, 0.048, 0.24, 0.092);
          Mat4.multiply(this._mDraw, mThigh, this._mTmp);
          push(meshes.sphere, this._mDraw, padLeg);

          if (!isRight) {
            for (let k = 0; k < 3; k++) {
              const ky = -0.11 - k * 0.088;
              const kz = 0.025 - k * 0.014;
              Mat4.fromTRSEuler(this._mTmp, -0.092, ky, kz, 0, 0, 0.28, 0.036, 0.032, 0.078);
              Mat4.multiply(this._mDraw, mThigh, this._mTmp);
              push(meshes.box, this._mDraw, padLeg);
              Mat4.fromTRSEuler(this._mTmp, -0.106, ky - 0.018, kz + 0.012, 0.16, 0.24, 2.38, 1.05, 1.05, 1.05);
              Mat4.multiply(this._mDraw, mThigh, this._mTmp);
              push(meshes.ryuKunai, this._mDraw, silverLeg);
            }
          }

          Mat4.fromTRSEuler(this._mTmp, 0, -0.41, 0.048, 0, 0, 0, 0.96, 0.96, 0.96);
          Mat4.multiply(this._mDraw, mThigh, this._mTmp);
          push(meshes.kneeGuard, this._mDraw, padLeg);

          push(meshes.shin, mShin, glossyLeg);
          push(meshes.ryuGreave, mShin, padLeg);
          for (const ts of [-1, 1]) {
            Mat4.fromTRSEuler(this._mTmp, ts * 0.042, -0.195, 0.068, 0.04, ts * 0.30, ts * -0.07, 0.015, 0.31, 0.018);
            Mat4.multiply(this._mDraw, mShin, this._mTmp);
            push(meshes.box, this._mDraw, silverLeg);
          }
          Mat4.fromTRSEuler(this._mTmp, 0, -0.055, 0.076, 0, 0, 0, 0.095, 0.018, 0.020);
          Mat4.multiply(this._mDraw, mShin, this._mTmp);
          push(meshes.box, this._mDraw, silverLeg);
          Mat4.fromTRSEuler(this._mTmp, 0, -0.345, 0.058, 0, 0, 0, 0.088, 0.020, 0.024);
          Mat4.multiply(this._mDraw, mShin, this._mTmp);
          push(meshes.box, this._mDraw, silverLeg);

          Mat4.fromTRSEuler(this._mTmp, 0, -0.42, 0.02, footX - kneeSquash * 0.45, 0, 0, 1.02, 1.02, 1.02);
          Mat4.multiply(this._mDraw, mShin, this._mTmp);
          push(meshes.foot, this._mDraw, glossyLeg);
        };
        drawRyuLeg(this._mLThigh, this._mLShin, p.lFootX, false);
        drawRyuLeg(this._mRThigh, this._mRShin, p.rFootX, true);

        // 7. SMOOTH CONTINUOUS CATMULL-ROM 3D WOVEN BLACK CLOTH SCARF RIBBON (ZERO CHUNKY BOXES!)
        if (this.config.hasScarf && alpha >= 0.5) {
          this._renderSmoothScarf(renderer, this.scarfPts, 0.16, 0.09, withBlood(scarfBase, bloodBody), time);
        }
        return;
      }

      // ============================================================================================
      // BLACK SPIDER CLAN ENEMIES ASSEMBLY (Katana / IS / Silver-White Claw / Kasa Bow)
      // ============================================================================================
      // ==================== PELVIS, WAIST SASH & SCULPTED TASSETS ====================
      push(meshes.pelvis, this._mPelvis, suitBody);
      // Sculpted cylindrical waist sash (obi)
      Mat4.fromTRSEuler(this._mTmp, 0, 0.02, 0, 0, 0, 0, 0.36, 0.105, 0.27);
      Mat4.multiply(this._mDraw, this._mPelvis, this._mTmp);
      push(meshes.cylinder, this._mDraw, accentBody);
      // Ornate Belt Clasp
      Mat4.fromTRSEuler(this._mTmp, 0, 0.025, 0.145, 0, 0, 0, 0.115, 0.085, 0.036);
      Mat4.multiply(this._mDraw, this._mPelvis, this._mTmp);
      push(meshes.box, this._mDraw, this.config.isPlayer ? goldBody : steelBody);
      // Sculpted Flared Samurai/Falcon Hip Tassets (side + rear apron, 100% symmetrical!)
      for (const side of [-1, 1]) {
        Mat4.fromTRSEuler(this._mTmp, side * 0.168, 0.01, 0.01, 0, side * Math.PI * 0.5, 0, 1.05, 1.05, 1.05);
        Mat4.multiply(this._mDraw, this._mPelvis, this._mTmp);
        push(meshes.tasset, this._mDraw, armorBody);
      }
      if (this.config.isPlayer) {
        // Rear flared falcon tasset + belt waist-pouches
        Mat4.fromTRSEuler(this._mTmp, 0, 0.01, -0.12, 0, Math.PI, 0, 1.12, 0.95, 1.0);
        Mat4.multiply(this._mDraw, this._mPelvis, this._mTmp);
        push(meshes.tasset, this._mDraw, armorBody);
      }

      // ==================== SCULPTED TORSO, BEVELED PECTORAL CUIRASS & CLASS GEAR ====================
      push(meshes.torso, this._mTorso, suitBody);
      // Curved beveled pectoral armor plates (sculpted anatomy, flush proud of ribcage!)
      for (const side of [-1, 1]) {
        Mat4.fromTRSEuler(this._mTmp, side * 0.098, 0.34, 0.146, -0.06, side * 0.24, side * 0.05, 1.06, 1.02, 1.08);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.chestArmor, this._mDraw, armorBody);
      }
      // Segmented kevlar abdominal plates (3 tiers)
      for (let ab = 0; ab < 3; ab++) {
        Mat4.fromTRSEuler(this._mTmp, 0, 0.09 + ab * 0.068, 0.122 + ab * 0.008, 0.08, 0, 0, 0.21 - ab * 0.012, 0.048, 0.042);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.box, this._mDraw, this.config.isPlayer ? armorBody : suitBody);
      }

      if (this.config.isPlayer) {
        // Ryu's armored metallic clavicle guard + central Dragon sternum diamond + dorsal spine armor
        Mat4.fromTRSEuler(this._mTmp, 0, 0.455, 0.135, 0.14, 0, 0, 0.27, 0.042, 0.055);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.box, this._mDraw, steelBody);
        Mat4.fromTRSEuler(this._mTmp, 0, 0.34, 0.168, 0, 0, Math.PI * 0.25, 0.058, 0.058, 0.026);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.box, this._mDraw, goldBody);
        // Diagonal leather katana shoulder harness strap
        Mat4.fromTRSEuler(this._mTmp, 0.01, 0.29, 0.158, 0, 0, -0.62, 0.046, 0.48, 0.022);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.box, this._mDraw, accentBody);
        // Dorsal spine ridge plate + rear shuriken pouch
        Mat4.fromTRSEuler(this._mTmp, 0, 0.31, -0.148, 0, 0, 0, 0.095, 0.34, 0.048);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.box, this._mDraw, armorBody);
      } else if (this.config.weaponType === 'katana') {
        for (const side of [-1, 1]) {
          Mat4.fromTRSEuler(this._mTmp, 0, 0.28, 0.158, 0, 0, side * 0.65, 0.048, 0.46, 0.025);
          Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
          push(meshes.box, this._mDraw, accentBody);
        }
      } else if (this.config.weaponType === 'dual') {
        const glowBand = { color: [1.0, 0.48, 0.10], emissive: [1.15, 0.36, 0.04], rim: [1.0, 0.72, 0.22, 0.75], metallic: 0.45, roughness: 0.25, alpha };
        Mat4.fromTRSEuler(this._mTmp, 0, 0.28, 0.155, 0, 0, -0.62, 0.068, 0.48, 0.025);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.box, this._mDraw, suitBody);
        // 5 Sculpted Incendiary Kunai packed across IS Ninja chest bandolier!
        for (let k = -2; k <= 2; k++) {
          Mat4.fromTRSEuler(this._mTmp, k * 0.062, 0.26 + k * 0.042, 0.182, 0, 0, -0.62, 0.85, 0.65, 0.85);
          Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
          push(meshes.kunai, this._mDraw, glowBand);
        }
      } else if (this.config.weaponType === 'bow') {
        // Sculpted cylindrical Japanese Arrow Quiver (箙) + glowing feathered fire arrows!
        Mat4.fromTRSEuler(this._mTmp, 0.08, 0.29, -0.178, 0.12, 0, -0.35, 1.05, 1.05, 1.05);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.quiver, this._mDraw, armorBody);
        const arrowGlow = { color: [1.0, 0.45, 0.12], emissive: [1.1, 0.34, 0.06], alpha };
        for (let a = -1; a <= 1; a++) {
          Mat4.fromTRSEuler(this._mTmp, 0.16 + a * 0.036, 0.56, -0.20, 0.12, 0, -0.35, 0.022, 0.24, 0.022);
          Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
          push(meshes.cylinder, this._mDraw, arrowGlow);
        }
      }

      // Layered 3-Tier Curved Shoulder Pauldrons (100% symmetrical; ripped away if that arm is severed!)
      if (!this.severed.leftArm) {
        Mat4.fromTRSEuler(this._mTmp, -0.188, 0.46, 0.0, 0, Math.PI, 0.08, 1.08, 1.08, 1.08);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.pauldron, this._mDraw, this.config.weaponType === 'claws' ? steelArm : armorArm);
      }
      if (!this.severed.rightArm) {
        Mat4.fromTRSEuler(this._mTmp, 0.188, 0.46, 0.0, 0, 0, 0.08, 1.08, 1.08, 1.08);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.pauldron, this._mDraw, this.config.weaponType === 'claws' ? steelArm : armorArm);
      }

      if (this.config.hasScabbard) {
        Mat4.fromTRSEuler(this._mTmp, -0.02, 0.28, -0.185, 0.06, 0, -0.66, 1.0, 1.0, 1.0);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.scabbard, this._mDraw, suitBody);
        // Gold koiguchi ferrule + crimson sageo wrap on Dragon Sword scabbard
        Mat4.fromTRSEuler(this._mTmp, 0.35, 0.74, -0.19, 0.06, 0, -0.66, 0.068, 0.072, 0.088);
        Mat4.multiply(this._mDraw, this._mTorso, this._mTmp);
        push(meshes.box, this._mDraw, this.config.isPlayer ? goldBody : accentBody);
      }

      // ==================== SCULPTED HIGH-POLY ENEMY HEAD WITH REAL FACE TEXTURE (ZERO LEGO BOXES!) ====================
      if (!this.severed.head) {
        const enemyFaceMat = withBlood({
          color: [1.0, 1.0, 1.0],
          emissive: [0.06 + flashEm[0], 0.02 + flashEm[1], 0.02 + flashEm[2]],
          rim, metallic: 0.12, roughness: 0.48, alpha,
          tex: 'enemyFace', texScale: [1, 1], texDirect: true, normalStrength: 1.15,
        }, bloodHead);
        push(meshes.head, this._mHead, enemyFaceMat);
        Mat4.fromTRSEuler(this._mTmp, 0, 0.172, 0.104, -0.08, 0, 0, 1.08, 1.08, 1.08);
        Mat4.multiply(this._mDraw, this._mHead, this._mTmp);
        push(meshes.crest, this._mDraw, accentHead);

        // Curved Metallic Oni/Spider Horns on Black Spider Katana & Claw Ninjas (100% symmetrical!)
        if (this.config.weaponType === 'katana' || this.config.weaponType === 'claws') {
          for (const side of [-1, 1]) {
            Mat4.fromTRSEuler(this._mTmp, side * 0.056, 0.215, 0.105, -0.22, 0, side * -0.42, 1.05, 1.05, 1.05);
            Mat4.multiply(this._mDraw, this._mHead, this._mTmp);
            push(meshes.oniHorn, this._mDraw, steelHead);
          }
        }
        // Sculpted Metallic Oni Jaw Mask on IS Ninja (fitted properly to lower jawline!)
        if (this.config.weaponType === 'dual') {
          Mat4.fromTRSEuler(this._mTmp, 0, 0.068, 0.032, 0.08, 0, 0, 1.06, 1.06, 1.06);
          Mat4.multiply(this._mDraw, this._mHead, this._mTmp);
          push(meshes.oniMask, this._mDraw, steelHead);
        }
        // Ribbed Conical War-Hat (Kasa) with crimson rim on Bow Ninja
        if (this.config.weaponType === 'bow') {
          Mat4.fromTRSEuler(this._mTmp, 0, 0.195, 0.0, 0.08, 0, 0, 1.08, 1.08, 1.08);
          Mat4.multiply(this._mDraw, this._mHead, this._mTmp);
          push(meshes.kasa, this._mDraw, armorHead);
        }
      } else {
        // Decapitated bloody neck stump + protruding white spine vertebra!
        Mat4.fromTRSEuler(this._mTmp, 0, 0.015, 0, 0, 0, 0, 0.18, 0.12, 0.18);
        Mat4.multiply(this._mDraw, this._mHead, this._mTmp);
        push(meshes.sphere, this._mDraw, stumpMat);
        Mat4.fromTRSEuler(this._mTmp, 0, 0.03, 0, Math.PI, 0, 0, 0.85, 0.72, 0.85);
        Mat4.multiply(this._mDraw, this._mHead, this._mTmp);
        push(meshes.boneStump, this._mDraw, boneMat);
      }

      // ==================== LEFT ARM: SOLID DELTOID, MUSCULAR BICEP, ELBOW COP, ARMORED GAUNTLET & FIST ====================
      if (!this.severed.leftArm) {
        // Seamless sculpted deltoid shoulder joint cap
        Mat4.fromTRSEuler(this._mTmp, 0, 0.0, 0, 0, 0, 0, 0.175, 0.175, 0.175);
        Mat4.multiply(this._mDraw, this._mLArm, this._mTmp);
        push(meshes.sphere, this._mDraw, suitArm);

        push(meshes.upperArm, this._mLArm, suitArm);
        // Sculpted armored elbow cap
        Mat4.fromTRSEuler(this._mTmp, 0, -0.30, -0.018, 0, 0, 0, 0.142, 0.142, 0.142);
        Mat4.multiply(this._mDraw, this._mLArm, this._mTmp);
        push(meshes.sphere, this._mDraw, armorArm);

        push(meshes.forearm, this._mLFore, armorArm);
        Mat4.fromTRSEuler(this._mTmp, 0, -0.14, 0, 0, 0, 0, 0.155, 0.068, 0.155);
        Mat4.multiply(this._mDraw, this._mLFore, this._mTmp);
        push(meshes.cylinder, this._mDraw, accentArm);
        // Sculpted anatomical left multi-finger armored hand
        Mat4.fromTRSEuler(this._mTmp, 0, -0.285, 0.006, 0, 0, 0, 1.05, 1.05, 1.05);
        Mat4.multiply(this._mDraw, this._mLFore, this._mTmp);
        push(meshes.handL, this._mDraw, armorArm);

        if (this.config.isPlayer) {
          Mat4.fromTRSEuler(this._mTmp, -0.064, -0.03, 0, 0, -0.22, 0, 1.08, 1.08, 1.08);
          Mat4.multiply(this._mDraw, this._mLFore, this._mTmp);
          push(meshes.gauntletFin, this._mDraw, steelArm);
        }
        if (this.config.weaponType === 'claws') {
          Mat4.fromTRSEuler(this._mTmp, 0, -0.28, 0.02, Math.PI * 0.55, 0, 0, 1.08, 1.08, 1.08);
          Mat4.multiply(this._mDraw, this._mLFore, this._mTmp);
          push(meshes.claws, this._mDraw, {
            color: [0.92, 0.95, 1.0], emissive: [0.22, 0.30, 0.48], rim: [0.85, 0.94, 1.0, 0.9], metallic: 0.98, roughness: 0.12, alpha,
            bloodStain: bloodArms,
          });
        } else if (this.config.weaponType === 'bow') {
          Mat4.fromTRSEuler(this._mTmp, 0, -0.27, 0.10, 0, 0, 0, 1, 1, 1);
          Mat4.multiply(this._mDraw, this._mLFore, this._mTmp);
          push(meshes.bow, this._mDraw, armorArm);
        } else if (this.config.weaponType === 'dual') {
          Mat4.fromTRSEuler(this._mTmp, 0, -0.28, 0.02, Math.PI * 0.5, 0, 0, 1, 1, 1);
          Mat4.multiply(this._mDraw, this._mLFore, this._mTmp);
          push(meshes.shortBlade, this._mDraw, {
            color: this.config.bladeColor, emissive: this.config.bladeEmissive, rim: [1, 0.7, 0.4, 0.6], metallic: 0.94, roughness: 0.14, alpha,
          });
        }
      } else {
        // Unmistakable Delimbed Left Shoulder Stump: torn red flesh + protruding white snapped humerus bone!
        Mat4.fromTRSEuler(this._mTmp, 0, -0.02, 0, 0, 0, 0, 0.19, 0.16, 0.19);
        Mat4.multiply(this._mDraw, this._mLArm, this._mTmp);
        push(meshes.sphere, this._mDraw, stumpMat);
        Mat4.fromTRSEuler(this._mTmp, 0, -0.03, 0, 0.15, 0, -0.35, 1.15, 1.0, 1.15);
        Mat4.multiply(this._mDraw, this._mLArm, this._mTmp);
        push(meshes.boneStump, this._mDraw, boneMat);
      }

      // ==================== RIGHT ARM: SOLID DELTOID, MUSCULAR BICEP, GAUNTLET + TRUE DRAGON SWORD ====================
      if (!this.severed.rightArm) {
        Mat4.fromTRSEuler(this._mTmp, 0, 0.0, 0, 0, 0, 0, 0.175, 0.175, 0.175);
        Mat4.multiply(this._mDraw, this._mRArm, this._mTmp);
        push(meshes.sphere, this._mDraw, suitArm);

        push(meshes.upperArm, this._mRArm, suitArm);
        Mat4.fromTRSEuler(this._mTmp, 0, -0.30, -0.018, 0, 0, 0, 0.142, 0.142, 0.142);
        Mat4.multiply(this._mDraw, this._mRArm, this._mTmp);
        push(meshes.sphere, this._mDraw, armorArm);

        push(meshes.forearm, this._mRFore, armorArm);
        Mat4.fromTRSEuler(this._mTmp, 0, -0.14, 0, 0, 0, 0, 0.155, 0.068, 0.155);
        Mat4.multiply(this._mDraw, this._mRFore, this._mTmp);
        push(meshes.cylinder, this._mDraw, accentArm);
        Mat4.fromTRSEuler(this._mTmp, 0, -0.285, 0.006, 0, 0, 0, 1.05, 1.05, 1.05);
        Mat4.multiply(this._mDraw, this._mRFore, this._mTmp);
        push(meshes.hand, this._mDraw, armorArm);

        if (this.config.isPlayer) {
          Mat4.fromTRSEuler(this._mTmp, 0.064, -0.03, 0, 0, 0.22, 0, 1.08, 1.08, 1.08);
          Mat4.multiply(this._mDraw, this._mRFore, this._mTmp);
          push(meshes.gauntletFin, this._mDraw, steelArm);
        }

        const bEm = o.bladeGlowColor || this.config.bladeEmissive;
        const bCol = o.bladeColorOverride || this.config.bladeColor;
        const bladeMat = {
          color: bCol,
          emissive: [bEm[0] + hitFlash * 0.3, bEm[1] + hitFlash * 0.3, bEm[2] + hitFlash * 0.3],
          rim: o.bladeRimOverride || [0.90, 0.96, 1.0, 0.92],
          metallic: 0.98,
          roughness: 0.09,
          alpha,
          bloodStain: bloodBlade,
        };

        if (this.config.weaponType === 'katana') {
          Mat4.fromTRSEuler(this._mTmp, 0, 0.04, 0, 0, 0, 0, 1, 1, 1);
          Mat4.multiply(this._mDraw, this._mWpn, this._mTmp);
          push(meshes.hilt, this._mDraw, accentArm);
          // Gold pommel cap
          Mat4.fromTRSEuler(this._mTmp, 0, -0.23, 0, 0, 0, 0, 0.055, 0.045, 0.055);
          Mat4.multiply(this._mDraw, this._mWpn, this._mTmp);
          push(meshes.sphere, this._mDraw, this.config.isPlayer ? goldBody : steelArm);
          // Sculpted Ornate Winged Dragon Tsuba Handguard!
          Mat4.fromTRSEuler(this._mTmp, 0, 0.055, 0, 0, 0, 0, 1.0, 1.0, 1.0);
          Mat4.multiply(this._mDraw, this._mWpn, this._mTmp);
          push(meshes.dragonTsuba, this._mDraw, this.config.isPlayer ? goldBody : steelArm);
          if (this.config.isPlayer) {
            // Eye of the Dragon Sapphire Jewel
            Mat4.fromTRSEuler(this._mTmp, 0, 0.068, 0.032, 0, 0, 0, 0.048, 0.048, 0.048);
            Mat4.multiply(this._mDraw, this._mWpn, this._mTmp);
            push(meshes.sphere, this._mDraw, {
              color: [0.35, 0.94, 1.0], emissive: [0.65, 1.65, 2.3], rim: [1, 1, 1, 1], alpha, castShadow: false,
            });
          }
          push(meshes.katana, this._mWpn, bladeMat);
        } else if (this.config.weaponType === 'dual') {
          push(meshes.shortBlade, this._mWpn, bladeMat);
        } else if (this.config.weaponType === 'claws') {
          push(meshes.claws, this._mWpn, bladeMat);
        }
      } else {
        // Unmistakable Delimbed Right Shoulder Stump: torn red flesh + protruding white snapped humerus bone!
        Mat4.fromTRSEuler(this._mTmp, 0, -0.02, 0, 0, 0, 0, 0.19, 0.16, 0.19);
        Mat4.multiply(this._mDraw, this._mRArm, this._mTmp);
        push(meshes.sphere, this._mDraw, stumpMat);
        Mat4.fromTRSEuler(this._mTmp, 0, -0.03, 0, 0.15, 0, 0.35, 1.15, 1.0, 1.15);
        Mat4.multiply(this._mDraw, this._mRArm, this._mTmp);
        push(meshes.boneStump, this._mDraw, boneMat);
      }

      // ==================== SCULPTED LEGS, THIGH KUNAI HOLSTER, DIAMOND KNEE-COPS & GREAVES ====================
      const drawLeg = (severedFlag, mThigh, mShin, footX, isRight) => {
        if (!severedFlag) {
          push(meshes.thigh, mThigh, suitLeg);
          // Ryu's right-thigh kunai holster with 3 steel kunai!
          if (this.config.isPlayer && isRight) {
            Mat4.fromTRSEuler(this._mTmp, 0.088, -0.18, 0.015, 0, 0, 0.08, 0.052, 0.16, 0.11);
            Mat4.multiply(this._mDraw, mThigh, this._mTmp);
            push(meshes.box, this._mDraw, armorLeg);
            for (let k = -1; k <= 1; k++) {
              Mat4.fromTRSEuler(this._mTmp, 0.116, -0.14, 0.015 + k * 0.032, 0.08, Math.PI * 0.5, 0, 0.55, 0.45, 0.55);
              Mat4.multiply(this._mDraw, mThigh, this._mTmp);
              push(meshes.kunai, this._mDraw, steelLeg);
            }
          }
          // Sculpted diamond-beveled Armored Knee-Cop!
          Mat4.fromTRSEuler(this._mTmp, 0, -0.41, 0.048, 0, 0, 0, 1.0, 1.0, 1.0);
          Mat4.multiply(this._mDraw, mThigh, this._mTmp);
          push(meshes.kneeGuard, this._mDraw, armorLeg);

          push(meshes.shin, mShin, armorLeg);
          Mat4.fromTRSEuler(this._mTmp, 0, -0.18, 0.01, 0, 0, 0, 0.142, 0.062, 0.142);
          Mat4.multiply(this._mDraw, mShin, this._mTmp);
          push(meshes.cylinder, this._mDraw, accentLeg);
          // Claw Ninjas have metallic shin talons!
          if (this.config.weaponType === 'claws') {
            Mat4.fromTRSEuler(this._mTmp, isRight ? 0.06 : -0.06, -0.10, -0.02, 0, isRight ? 0.2 : -0.2, 0, 0.85, 0.85, 0.85);
            Mat4.multiply(this._mDraw, mShin, this._mTmp);
            push(meshes.gauntletFin, this._mDraw, steelLeg);
          }
          Mat4.fromTRSEuler(this._mTmp, 0, -0.42, 0.02, footX - kneeSquash * 0.45, 0, 0, 1.02, 1.02, 1.02);
          Mat4.multiply(this._mDraw, mShin, this._mTmp);
          push(meshes.foot, this._mDraw, suitLeg);
        } else {
          // Unmistakable Delimbed Leg Stump: raw glistening crimson thigh stump + protruding white snapped femur bone!
          Mat4.fromTRSEuler(this._mTmp, 0, -0.05, 0, 0, 0, 0, 0.22, 0.16, 0.22);
          Mat4.multiply(this._mDraw, mThigh, this._mTmp);
          push(meshes.sphere, this._mDraw, stumpMat);
          Mat4.fromTRSEuler(this._mTmp, 0, -0.07, 0.02, 0.25, 0, 0, 1.25, 1.1, 1.25);
          Mat4.multiply(this._mDraw, mThigh, this._mTmp);
          push(meshes.boneStump, this._mDraw, boneMat);
        }
      };
      drawLeg(this.severed.leftLeg, this._mLThigh, this._mLShin, p.lFootX, false);
      drawLeg(this.severed.rightLeg, this._mRThigh, this._mRShin, p.rFootX, true);

      // ==================== SMOOTH DYNAMIC 3D CLOTH SCARF FOR ENEMIES ====================
      if (this.config.hasScarf && !this.severed.head && alpha >= 0.5) {
        this._renderSmoothScarf(renderer, this.scarfPts, 0.11, 0.03, accentBody, time);
      }
    }

    captureGhost() {
      const parts = [];
      for (let i = 0; i < this._lastDrawList.length; i++) {
        parts.push({ mesh: this._lastDrawList[i].mesh, model: new Float32Array(this._lastDrawList[i].model) });
      }
      return parts;
    }
  }

  NG2.CharacterRig = CharacterRig;
  NG2.DEFAULT_POSE = DEFAULT_POSE;
})(window);

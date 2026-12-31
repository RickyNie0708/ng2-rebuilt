/**
 * NG2 Rebuilt - High-Craft Kinetic-Chain Martial-Arts Animation Library (24-DOF + Two-Handed Katana IK)
 * Features:
 * - Authentic kendo/ninjutsu kinetic-chain lead (Pelvis coil -> Torso whip -> Shoulder -> Forearm pronation -> Blade arc -> Overshoot -> Zanshin settle!)
 * - Two-handed Dragon Sword hilt gripping (`twoHandGrip`) on Guards, Heavy Cleaves, Launchers, Helm Breaker, UT Charge, & OT Impales!
 * - Grounded knee/foot stance turnout & ankle counter-flexion
 * - Fluid 360° Front-Flip Wind Run, 360° Wind Path Somersault, 360° Reverse Wind Roll, & expressive Enemy windup telegraphs!
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});

  const BASE = NG2.DEFAULT_POSE;
  const KEYS = Object.keys(BASE);

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeOutExpo(t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  function easeOutBack(t) {
    const c1 = 1.45, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function lerpPose(a, b, t) {
    const out = {};
    for (let i = 0; i < KEYS.length; i++) {
      const k = KEYS[i];
      const va = a[k] !== undefined ? a[k] : BASE[k];
      const vb = b[k] !== undefined ? b[k] : BASE[k];
      out[k] = va + (vb - va) * t;
    }
    return out;
  }

  function sampleTimeline(frames, p) {
    const t = Math.max(0, Math.min(1, p));
    if (t <= frames[0].t) return frames[0].pose;
    for (let i = 0; i < frames.length - 1; i++) {
      const a = frames[i];
      const b = frames[i + 1];
      if (t <= b.t) {
        let local = (t - a.t) / Math.max(0.0001, b.t - a.t);
        if (b.ease === 'out') local = easeOutCubic(local);
        else if (b.ease === 'expo') local = easeOutExpo(local);
        else if (b.ease === 'inout') local = easeInOutQuad(local);
        else if (b.ease === 'back') local = easeOutBack(local);
        return lerpPose(a.pose, b.pose, local);
      }
    }
    return frames[frames.length - 1].pose;
  }

  // ==================== CORE STANCES ====================
  const POSES = {
    // Low coiled Hayabusa battle stance (ready kiba-zenkutsu stance, katana poised low-right!)
    idle: {
      rootY: -0.09,
      pelvisYaw: -0.26, pelvisRoll: -0.04,
      torsoPitch: 0.22, torsoYaw: -0.32, torsoRoll: 0.05,
      headPitch: -0.15, headYaw: 0.52,
      lArmX: -0.88, lArmY: 0.52, lArmZ: 0.22, lForeX: -1.24, lForeY: 0.35,
      rArmX: 0.44, rArmY: -0.48, rArmZ: -0.34, rForeX: -0.52, rForeY: -0.25,
      wpnX: 0.46, wpnY: 0.22, wpnZ: -0.26,
      lThighX: -0.48, lThighY: 0.26, lThighZ: 0.16, lShinX: 0.74, lFootX: -0.26,
      rThighX: 0.34, rThighY: -0.28, rThighZ: -0.16, rShinX: 0.44, rFootX: -0.18,
      twoHandGrip: 0,
    },

    // Authentic Two-Handed Kendo Diagonal Steel Guard (Left hand physically grips Dragon Sword hilt!)
    guard: {
      rootY: -0.16,
      pelvisYaw: -0.36, pelvisRoll: -0.05,
      torsoPitch: 0.26, torsoYaw: -0.44, torsoRoll: 0.06,
      headPitch: -0.16, headYaw: 0.72,
      rArmX: -1.32, rArmY: -0.58, rArmZ: -0.12, rForeX: -1.08, rForeY: -0.42,
      wpnX: -0.68, wpnY: 0.32, wpnZ: 1.24,
      lThighX: -0.64, lThighY: 0.28, lThighZ: 0.20, lShinX: 0.96, lFootX: -0.32,
      rThighX: 0.42, rThighY: -0.30, rThighZ: -0.20, rShinX: 0.68, rFootX: -0.28,
      twoHandGrip: 1.0,
    },

    // Active Guard-Parry Deflection Stance (blade angled sharply forward to catch incoming steel!)
    parryStance: {
      rootY: -0.22,
      pelvisYaw: -0.52, pelvisRoll: -0.06,
      torsoPitch: 0.34, torsoYaw: -0.66, torsoRoll: 0.08,
      headPitch: -0.20, headYaw: 0.92,
      rArmX: -1.52, rArmY: -0.38, rArmZ: -0.22, rForeX: -0.64, rForeY: -0.55,
      wpnX: -0.42, wpnY: 0.58, wpnZ: 1.32,
      lThighX: -0.78, lThighY: 0.30, lThighZ: 0.20, lShinX: 1.14, lFootX: -0.36,
      rThighX: 0.56, rThighY: -0.30, rThighZ: -0.20, rShinX: 0.74, rFootX: -0.28,
      twoHandGrip: 1.0,
    },

    // Parry Success Coiled Flash-Ready Pose (blade swept wide & blazing gold, ready to unleash 真龙闪华 on Y!)
    parrySuccess: {
      rootY: -0.26,
      pelvisYaw: 0.48, pelvisRoll: 0.06,
      torsoPitch: 0.28, torsoYaw: 0.78, torsoRoll: -0.08,
      headPitch: -0.18, headYaw: -0.72,
      rArmX: -0.82, rArmY: 1.18, rArmZ: 0.24, rForeX: -0.36, rForeY: 0.58,
      wpnX: 0.16, wpnY: -0.22, wpnZ: 1.38,
      lArmX: -0.92, lArmY: 0.48, lArmZ: 0.38, lForeX: -1.12,
      lThighX: -0.82, lThighY: 0.30, lThighZ: 0.22, lShinX: 1.16, lFootX: -0.36,
      rThighX: 0.62, rThighY: -0.28, rThighZ: -0.22, rShinX: 0.68, rFootX: -0.24,
      twoHandGrip: 0.15,
    },

    jump: {
      rootY: 0.10,
      torsoPitch: 0.22,
      lArmX: -0.95, lArmZ: 0.58, lForeX: -0.95,
      rArmX: 0.72, rArmZ: -0.48, rForeX: -0.42,
      wpnX: 0.55, wpnZ: -0.22,
      lThighX: -1.08, lShinX: 1.52, lFootX: 0.45,
      rThighX: -0.40, rShinX: 0.92, rFootX: 0.35,
      twoHandGrip: 0,
    },

    fall: {
      rootY: 0.04,
      torsoPitch: 0.14,
      lArmX: -1.25, lArmZ: 0.82, lForeX: -0.45,
      rArmX: 0.52, rArmZ: -0.72, rForeX: -0.35,
      wpnX: 0.35,
      lThighX: -0.48, lShinX: 0.82, lFootX: 0.32,
      rThighX: 0.18, rShinX: 0.46, rFootX: 0.25,
      twoHandGrip: 0,
    },

    // Authentic Two-Handed Iaijutsu UT Charge Coil (Dragon Sword drawn low-right, BOTH hands locked on hilt!)
    utCharge: {
      rootY: -0.28,
      pelvisYaw: -0.58, pelvisRoll: -0.08,
      torsoPitch: 0.32, torsoYaw: -0.78, torsoRoll: -0.10,
      headPitch: -0.22, headYaw: 1.24,
      rArmX: 0.12, rArmY: -1.08, rArmZ: -0.52, rForeX: -0.98, rForeY: -0.35,
      wpnX: -0.32, wpnY: 0.25, wpnZ: -0.72,
      lThighX: -0.78, lThighY: 0.34, lThighZ: 0.24, lShinX: 1.22, lFootX: -0.44,
      rThighX: 0.58, rThighY: -0.34, rThighZ: -0.24, rShinX: 0.84, rFootX: -0.34,
      twoHandGrip: 0.95,
    },

    shuriken: {
      rootY: -0.10,
      pelvisYaw: 0.32,
      torsoPitch: 0.20, torsoYaw: 0.92,
      headYaw: -0.82,
      lArmX: -1.55, lArmY: -0.25, lArmZ: 0.08, lForeX: -0.06, lForeY: -0.45,
      rArmX: 0.72, rArmZ: -0.52, rForeX: -0.55,
      wpnX: 0.58,
      lThighX: -0.52, lShinX: 0.72, lFootX: -0.22,
      rThighX: 0.48, rShinX: 0.52, rFootX: -0.20,
      twoHandGrip: 0,
    },

    ninpoCast: {
      rootY: 0.20,
      torsoPitch: -0.16,
      lArmX: -1.58, lArmY: 0.62, lArmZ: 0.06, lForeX: -1.28,
      rArmX: -1.58, rArmY: -0.62, rArmZ: -0.06, rForeX: -1.28,
      wpnX: -0.82, wpnZ: 0.45,
      lThighX: -0.42, lShinX: 0.72, rThighX: -0.18, rShinX: 0.55,
      twoHandGrip: 0,
    },

    hurt: {
      rootY: -0.08, torsoPitch: -0.50, torsoYaw: -0.32, torsoRoll: -0.14,
      headPitch: -0.40,
      lArmX: -0.58, lArmZ: 0.98, lForeX: -0.55,
      rArmX: -0.48, rArmZ: -0.98, rForeX: -0.55,
      lThighX: 0.30, lShinX: 0.48, rThighX: -0.20, rShinX: 0.38,
      twoHandGrip: 0,
    },

    bowAim: {
      rootY: -0.12, pelvisYaw: -0.45, torsoPitch: 0.10, torsoYaw: -1.16,
      headYaw: 1.08,
      lArmX: -1.52, lArmY: 0.15, lArmZ: 0.05, lForeX: -0.06,
      rArmX: -1.48, rArmY: -0.72, rArmZ: -0.22, rForeX: -1.68,
      lThighX: -0.42, lThighY: 0.3, lThighZ: 0.20, lShinX: 0.58,
      rThighX: 0.36, rThighY: -0.3, rThighZ: -0.20, rShinX: 0.52,
      twoHandGrip: 0,
    },

    grabTelegraph: {
      rootY: -0.22, torsoPitch: 0.50,
      lArmX: -1.48, lArmY: -0.25, lArmZ: 0.62, lForeX: -0.38,
      rArmX: -1.48, rArmY: 0.25, rArmZ: -0.62, rForeX: -0.38,
      wpnX: 0.45,
      lThighX: -0.68, lShinX: 1.02, rThighX: 0.58, rShinX: 0.68,
      twoHandGrip: 0,
    },

    crawlBase: {
      rootY: 0.02, rootPitch: 1.38,
      torsoPitch: -0.38, headPitch: -0.75,
      lArmX: -1.95, lArmZ: 0.35, lForeX: -0.45,
      rArmX: -1.15, rArmZ: -0.35, rForeX: -0.55,
      lThighX: 0.25, lShinX: 0.2, rThighX: 0.25, rShinX: 0.2,
      twoHandGrip: 0,
    },

    airJuggled: {
      rootY: 0.0, rootPitch: -0.84,
      torsoPitch: -0.38,
      lArmX: -1.78, lArmZ: 1.08, lForeX: -0.35,
      rArmX: -1.58, rArmZ: -1.08, rForeX: -0.35,
      lThighX: -0.50, lShinX: 0.96, rThighX: 0.40, rShinX: 0.84,
      twoHandGrip: 0,
    },

    downed: {
      rootY: -0.68, rootPitch: -1.48,
      torsoPitch: -0.1,
      lArmX: -0.4, lArmZ: 0.95, lForeX: -0.2,
      rArmX: -0.4, rArmZ: -0.95, rForeX: -0.2,
      lThighX: 0.1, lShinX: 0.15, rThighX: 0.15, rShinX: 0.2,
      twoHandGrip: 0,
    },

    // Synchronized OT Victim Agony Poses (React physically to Ryu's Dragon Sword slices & impales!)
    otStagger: {
      rootY: -0.14, rootPitch: -0.24, torsoPitch: -0.34, torsoYaw: 0.35, headPitch: -0.52,
      lArmX: -0.68, lArmZ: 0.78, lForeX: -0.92,
      rArmX: -0.68, rArmZ: -0.78, rForeX: -0.92,
      lThighX: -0.42, lShinX: 0.72, rThighX: 0.32, rShinX: 0.65,
      twoHandGrip: 0,
    },
    otImpaled: {
      rootY: -0.04, rootPitch: -0.46, torsoPitch: -0.56, torsoYaw: -0.18, headPitch: -0.82,
      lArmX: -1.45, lArmZ: 1.18, lForeX: -0.35,
      rArmX: -1.45, rArmZ: -1.18, rForeX: -0.35,
      lThighX: -0.25, lShinX: 0.42, rThighX: 0.28, rShinX: 0.48,
      twoHandGrip: 0,
    },
    otCrawlerPinned: {
      rootY: -0.06, rootPitch: 1.48, torsoPitch: -0.55, torsoYaw: 0.22, headPitch: -0.95,
      lArmX: -1.85, lArmZ: 0.85, lForeX: -0.25,
      rArmX: -1.85, rArmZ: -0.85, rForeX: -0.25,
      lThighX: 0.15, lShinX: 0.15, rThighX: 0.15, rShinX: 0.15,
      twoHandGrip: 0,
    },
  };

  // ==================== 5-TO-6 KEYFRAME KINETIC-CHAIN ATTACK TIMELINES ====================
  const TIMELINES = {
    // X1: Diagonal Right-to-Left Kendo Draw-Cut (Hip leads -> Torso snaps -> Blade whips -> Zanshin settle!)
    slashR: [
      { t: 0.00, pose: { rootY: -0.14, pelvisYaw: -0.52, pelvisRoll: -0.08, torsoPitch: 0.24, torsoYaw: -1.24, torsoRoll: -0.12, headYaw: 1.24, rArmX: -0.20, rArmY: -1.42, rArmZ: -1.10, rForeX: -0.65, rForeY: -0.55, wpnX: 0.22, wpnZ: -1.30, lThighX: -0.56, lThighY: 0.28, lShinX: 0.84, lFootX: -0.28, rThighX: 0.50, rThighY: -0.30, rShinX: 0.58, rFootX: -0.22, twoHandGrip: 0.65 } },
      { t: 0.22, ease: 'inout', pose: { rootY: -0.18, pelvisYaw: 0.18, pelvisRoll: 0.06, torsoPitch: 0.34, torsoYaw: -0.18, torsoRoll: 0.04, headYaw: 0.24, rArmX: -1.52, rArmY: 0.08, rArmZ: -0.42, rForeX: -0.06, rForeY: 0.25, wpnX: 0.02, wpnZ: 0.28, lThighX: -0.74, lThighY: 0.22, lShinX: 0.96, lFootX: -0.32, rThighX: 0.72, rThighY: -0.26, rShinX: 0.46, rFootX: -0.18, twoHandGrip: 0.85 } },
      { t: 0.46, ease: 'expo', pose: { rootY: -0.16, pelvisYaw: 0.58, pelvisRoll: 0.10, torsoPitch: 0.36, torsoYaw: 1.26, torsoRoll: 0.14, headYaw: -1.12, rArmX: -1.15, rArmY: 1.44, rArmZ: 0.22, rForeX: -0.18, rForeY: 0.78, wpnX: 0.18, wpnZ: 1.54, lArmX: 0.82, lArmZ: 0.78, lForeX: -0.32, lThighX: -0.78, lThighY: 0.24, lShinX: 0.98, lFootX: -0.34, rThighX: 0.78, rThighY: -0.28, rShinX: 0.52, rFootX: -0.22, twoHandGrip: 0.15 } },
      { t: 0.68, ease: 'back', pose: { rootY: -0.12, pelvisYaw: 0.42, pelvisRoll: 0.06, torsoPitch: 0.28, torsoYaw: 1.02, torsoRoll: 0.08, headYaw: -0.92, rArmX: -1.04, rArmY: 1.28, rArmZ: 0.16, rForeX: -0.28, rForeY: 0.60, wpnX: 0.24, wpnZ: 1.38, lArmX: 0.62, lArmZ: 0.62, lForeX: -0.48, lThighX: -0.62, lShinX: 0.84, rThighX: 0.62, rShinX: 0.50, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: { rootY: -0.09, pelvisYaw: 0.20, torsoPitch: 0.22, torsoYaw: 0.68, headYaw: -0.62, rArmX: -0.82, rArmY: 0.96, rArmZ: 0.08, rForeX: -0.40, wpnX: 0.30, wpnZ: 1.08, lArmX: 0.35, lArmZ: 0.45, lForeX: -0.65, lThighX: -0.50, lShinX: 0.72, rThighX: 0.44, rShinX: 0.46, twoHandGrip: 0 } },
    ],

    // X2 / X4: Reverse Left-to-Right Rising Cross-Cut (Blazing backhand release!)
    slashL: [
      { t: 0.00, pose: { rootY: -0.16, pelvisYaw: 0.48, pelvisRoll: 0.08, torsoPitch: 0.28, torsoYaw: 1.20, torsoRoll: 0.10, headYaw: -1.08, rArmX: -1.08, rArmY: 1.40, rArmZ: 0.24, rForeX: -0.32, rForeY: 0.72, wpnX: 0.26, wpnZ: 1.48, lArmX: 0.68, lArmZ: 0.58, lForeX: -0.42, lThighX: 0.38, lShinX: 0.58, rThighX: -0.62, rShinX: 0.88, twoHandGrip: 0.35 } },
      { t: 0.24, ease: 'inout', pose: { rootY: -0.14, pelvisYaw: -0.08, pelvisRoll: -0.04, torsoPitch: 0.30, torsoYaw: 0.08, torsoRoll: -0.04, headYaw: -0.05, rArmX: -1.58, rArmY: -0.18, rArmZ: -0.36, rForeX: -0.06, rForeY: -0.22, wpnX: 0.0, wpnZ: -0.32, lThighX: -0.56, lShinX: 0.78, rThighX: 0.58, rShinX: 0.58, twoHandGrip: 0.80 } },
      { t: 0.48, ease: 'expo', pose: { rootY: -0.08, pelvisYaw: -0.52, pelvisRoll: -0.10, torsoPitch: 0.16, torsoYaw: -1.26, torsoRoll: -0.14, headYaw: 1.15, rArmX: -0.84, rArmY: -1.50, rArmZ: -1.22, rForeX: -0.10, rForeY: -0.78, wpnX: 0.16, wpnZ: -1.54, lArmX: -1.02, lArmZ: 0.78, lForeX: -0.96, lThighX: -0.64, lShinX: 0.84, rThighX: 0.58, rShinX: 0.46, twoHandGrip: 0.10 } },
      { t: 0.72, ease: 'back', pose: { rootY: -0.07, pelvisYaw: -0.38, torsoPitch: 0.18, torsoYaw: -1.02, headYaw: 0.94, rArmX: -0.68, rArmY: -1.28, rArmZ: -1.02, rForeX: -0.24, rForeY: -0.55, wpnX: 0.24, wpnZ: -1.32, lArmX: -0.86, lArmZ: 0.62, lForeX: -0.90, lThighX: -0.52, lShinX: 0.72, rThighX: 0.48, rShinX: 0.45, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],

    // Heavy Two-Handed Dragon Cleave (Y1, Y3, XXY, X5 — BOTH HANDS LOCKED ON DRAGON SWORD HILT!)
    heavy: [
      { t: 0.00, pose: { rootY: -0.14, pelvisYaw: -0.42, pelvisRoll: -0.08, torsoPitch: -0.28, torsoYaw: -0.62, torsoRoll: -0.08, headPitch: 0.18, headYaw: 0.58, rArmX: -2.92, rArmY: -0.34, rArmZ: -0.12, rForeX: -0.88, rForeY: -0.25, wpnX: -0.78, wpnZ: 0.0, lThighX: -0.46, lShinX: 0.74, lFootX: -0.24, rThighX: 0.52, rShinX: 0.68, rFootX: -0.24, twoHandGrip: 1.0 } },
      { t: 0.28, ease: 'inout', pose: { rootY: 0.08, pelvisYaw: -0.12, torsoPitch: -0.14, torsoYaw: -0.26, headPitch: 0.08, rArmX: -2.72, rArmY: -0.12, rArmZ: -0.08, rForeX: -0.22, rForeY: 0.0, wpnX: -0.36, wpnZ: 0.06, lThighX: -0.74, lShinX: 1.02, rThighX: 0.42, rShinX: 0.58, twoHandGrip: 1.0 } },
      { t: 0.48, ease: 'expo', pose: { rootY: -0.30, pelvisYaw: 0.44, pelvisRoll: 0.12, torsoPitch: 0.62, torsoYaw: 0.72, torsoRoll: 0.10, headPitch: -0.36, headYaw: -0.62, rArmX: -0.22, rArmY: 0.58, rArmZ: -0.16, rForeX: -0.05, rForeY: 0.45, wpnX: 1.02, wpnZ: 0.44, lThighX: -0.92, lThighY: 0.26, lShinX: 1.24, lFootX: -0.38, rThighX: 0.84, rThighY: -0.28, rShinX: 0.68, rFootX: -0.28, twoHandGrip: 0.92 } },
      { t: 0.72, ease: 'back', pose: { rootY: -0.24, pelvisYaw: 0.34, torsoPitch: 0.48, torsoYaw: 0.56, headPitch: -0.28, headYaw: -0.48, rArmX: -0.30, rArmY: 0.42, rArmZ: -0.20, rForeX: -0.18, wpnX: 0.84, wpnZ: 0.32, lThighX: -0.78, lShinX: 1.04, rThighX: 0.68, rShinX: 0.62, twoHandGrip: 0.65 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],

    // Launcher (XY / Fwd+Y — Deep steel coil into Two-Handed Rising Dragon Ascension!)
    launcher: [
      { t: 0.00, pose: { rootY: -0.36, pelvisYaw: -0.52, torsoPitch: 0.56, torsoYaw: -0.74, rArmX: 0.76, rArmY: -0.58, rArmZ: -0.30, rForeX: -0.18, wpnX: 1.08, wpnZ: -0.35, lThighX: -0.92, lShinX: 1.38, lFootX: -0.44, rThighX: 0.70, rShinX: 1.12, rFootX: -0.36, twoHandGrip: 0.95 } },
      { t: 0.32, ease: 'expo', pose: { rootY: 0.16, pelvisYaw: 0.18, torsoPitch: -0.06, torsoYaw: 0.28, rArmX: -1.58, rArmY: 0.18, rArmZ: -0.12, rForeX: -0.06, rForeY: 0.25, wpnX: 0.06, wpnZ: 0.12, lThighX: -0.98, lShinX: 1.22, rThighX: 0.24, rShinX: 0.46, twoHandGrip: 0.90 } },
      { t: 0.65, ease: 'out', pose: { rootY: 0.26, pelvisYaw: 0.46, torsoPitch: -0.28, torsoYaw: 0.66, headPitch: -0.14, headYaw: -0.52, rArmX: -2.82, rArmY: 0.34, rArmZ: -0.20, rForeX: -0.12, wpnX: -0.48, wpnZ: 0.22, lArmX: 0.88, lArmZ: 0.78, lForeX: -0.32, lThighX: -0.82, lShinX: 1.10, rThighX: 0.30, rShinX: 0.48, twoHandGrip: 0.10 } },
      { t: 1.00, ease: 'out', pose: POSES.jump },
    ],

    // Run X Stinger Thrust (Explosive low fencing lunge!)
    thrust: [
      { t: 0.00, pose: { rootY: -0.24, pelvisYaw: -0.68, torsoPitch: 0.44, torsoYaw: -0.82, headYaw: 0.78, rArmX: 0.24, rArmY: -0.58, rArmZ: -0.34, rForeX: -1.22, wpnX: 0.36, lArmX: -1.02, lArmZ: 0.42, lForeX: -0.88, lThighX: -0.74, lShinX: 1.08, rThighX: 0.72, rShinX: 0.76, twoHandGrip: 0 } },
      { t: 0.34, ease: 'expo', pose: { rootY: -0.28, pelvisYaw: -0.42, pelvisRoll: -0.06, torsoPitch: 0.60, torsoYaw: -0.52, headPitch: -0.36, headYaw: 0.52, rArmX: -1.56, rArmY: 0.16, rArmZ: -0.04, rForeX: -0.04, rForeY: 0.52, wpnX: 0.02, wpnZ: 0.0, lArmX: 0.98, lArmZ: 0.68, lForeX: -0.22, lThighX: -1.04, lShinX: 1.22, lFootX: -0.36, rThighX: 0.98, rShinX: 0.34, rFootX: -0.24, twoHandGrip: 0 } },
      { t: 0.68, ease: 'back', pose: { rootY: -0.22, pelvisYaw: -0.30, torsoPitch: 0.46, torsoYaw: -0.38, headYaw: 0.38, rArmX: -1.38, rArmY: 0.12, rForeX: -0.18, wpnX: 0.12, lArmX: 0.72, lArmZ: 0.58, lThighX: -0.84, lShinX: 1.04, rThighX: 0.76, rShinX: 0.44, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],

    // XXXY Low Crouching Spinning Leg-Reaper Sweep
    lowSweep: [
      { t: 0.00, pose: { rootY: -0.36, rootYaw: 0, torsoPitch: 0.60, torsoYaw: -0.98, rArmX: -0.35, rArmY: -0.88, rArmZ: -0.88, rForeX: -0.22, wpnX: 0.70, wpnZ: -1.15, lThighX: -0.98, lShinX: 1.44, rThighX: 0.76, rShinX: 1.10, twoHandGrip: 0.55 } },
      { t: 0.52, ease: 'expo', pose: { rootY: -0.38, rootYaw: Math.PI * 1.45, torsoPitch: 0.64, torsoYaw: 0.98, rArmX: -0.46, rArmY: 0.98, rArmZ: -0.66, rForeX: -0.08, rForeY: 0.62, lArmX: 0.80, lArmZ: 0.88, wpnX: 0.64, wpnZ: 1.42, lThighX: -0.92, lShinX: 1.32, rThighX: 0.82, rShinX: 0.98, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: { rootY: -0.12, rootYaw: Math.PI * 2.0, torsoPitch: 0.24, torsoYaw: 0.22, rArmX: -0.55, rArmY: 0.42, rArmZ: -0.34, wpnX: 0.45, lThighX: -0.50, lShinX: 0.74, rThighX: 0.44, rShinX: 0.56, twoHandGrip: 0 } },
    ],

    // 360° / 720° Whirlwind Gleaming Blade
    spin360: [
      { t: 0.00, pose: { rootY: -0.26, rootYaw: 0, torsoPitch: 0.38, torsoYaw: -0.80, rArmX: -1.38, rArmY: -0.68, rArmZ: -1.18, rForeX: -0.16, wpnX: 0.10, wpnZ: -1.38, lThighX: -0.76, lShinX: 1.10, rThighX: 0.66, rShinX: 0.86, twoHandGrip: 0.75 } },
      { t: 0.50, ease: 'inout', pose: { rootY: -0.18, rootYaw: Math.PI * 2.0, torsoPitch: 0.34, torsoYaw: 0.78, rArmX: -1.48, rArmY: 0.68, rArmZ: -1.28, rForeX: -0.05, rForeY: 0.65, lArmX: 0.88, lArmZ: 0.96, wpnX: 0.05, wpnZ: 1.52, lThighX: -0.68, lShinX: 0.96, rThighX: 0.72, rShinX: 0.82, twoHandGrip: 0.15 } },
      { t: 1.00, ease: 'out', pose: { rootY: -0.10, rootYaw: Math.PI * 4.0, torsoPitch: 0.22, torsoYaw: 0.32, rArmX: -0.85, rArmY: 0.82, rArmZ: -0.45, rForeX: -0.25, lArmX: 0.48, lArmZ: 0.58, wpnX: 0.25, wpnZ: 1.15, lThighX: -0.50, lShinX: 0.74, rThighX: 0.44, rShinX: 0.54, twoHandGrip: 0 } },
    ],

    // Flying Swallow: Blazing horizontal corkscrew torpedo dart!
    flyingSwallow: [
      { t: 0.00, pose: { rootY: 0.05, rootPitch: 1.24, rootRoll: 0, torsoPitch: 0.22, rArmX: -1.78, rArmY: 0.26, rArmZ: -0.35, rForeX: -0.06, lArmX: 1.08, lArmZ: 0.72, wpnX: 0.10, wpnZ: 0.88, lThighX: 0.44, lShinX: 0.76, rThighX: -0.26, rShinX: 1.08, twoHandGrip: 0 } },
      { t: 0.54, ease: 'inout', pose: { rootY: 0.05, rootPitch: 1.28, rootRoll: Math.PI * 2.0, torsoPitch: 0.24, rArmX: -1.56, rArmY: 0.48, rArmZ: -0.56, rForeX: -0.05, lArmX: 1.08, lArmZ: 0.78, wpnX: 0.06, wpnZ: 1.28, lThighX: 0.34, lShinX: 0.86, rThighX: -0.18, rShinX: 1.16, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: { rootY: 0.02, rootPitch: 0.62, rootRoll: Math.PI * 2.0, torsoPitch: 0.24, rArmX: -0.96, rArmY: 0.96, rArmZ: -0.25, wpnX: 0.35, wpnZ: 1.15, lThighX: -0.46, lShinX: 0.88, rThighX: 0.26, rShinX: 0.68, twoHandGrip: 0 } },
    ],

    // Two-Handed Plunging Helm Breaker
    helmBreaker: [
      { t: 0.00, pose: { rootY: 0.08, rootPitch: 0.24, torsoPitch: -0.24, rArmX: -2.82, rArmY: 0.08, rArmZ: -0.08, rForeX: -0.35, wpnX: -0.36, lThighX: -0.82, lShinX: 1.28, rThighX: 0.26, rShinX: 0.82, twoHandGrip: 1.0 } },
      { t: 0.46, ease: 'expo', pose: { rootY: 0.0, rootPitch: 0.46, torsoPitch: 0.58, rArmX: -0.34, rArmY: 0.14, rArmZ: -0.08, rForeX: -0.05, wpnX: 0.96, lThighX: -0.72, lShinX: 1.12, rThighX: 0.48, rShinX: 0.82, twoHandGrip: 1.0 } },
      { t: 1.00, ease: 'out', pose: { rootY: -0.26, rootPitch: 0.14, torsoPitch: 0.60, rArmX: -0.20, rArmY: 0.14, rArmZ: -0.08, wpnX: 0.98, lThighX: -0.92, lShinX: 1.32, lFootX: -0.42, rThighX: 0.78, rShinX: 0.88, rFootX: -0.32, twoHandGrip: 0.95 } },
    ],

    // ==================== 5 EXTENDED CINEMATIC OBLITERATION TECHNIQUE (OT / 处决) CHOREOGRAPHIES ====================

    // OT #1 (Standing): 龙牙穿心斩首 — Deep Heart Thrust -> Rising Torso Rip -> Full-Spin Two-Handed Decapitation -> Chiburi!
    otNeckRend: [
      { t: 0.00, pose: { rootY: -0.22, pelvisYaw: -0.68, torsoPitch: 0.42, torsoYaw: -0.78, headYaw: 0.72, rArmX: 0.28, rArmY: -0.62, rArmZ: -0.30, rForeX: -1.24, wpnX: 0.34, lThighX: -0.72, lShinX: 1.06, rThighX: 0.68, rShinX: 0.72, twoHandGrip: 0.45 } },
      { t: 0.16, ease: 'inout', pose: { rootY: -0.26, pelvisYaw: -0.74, torsoPitch: 0.46, torsoYaw: -0.86, headYaw: 0.80, rArmX: 0.32, rArmY: -0.68, rArmZ: -0.32, rForeX: -1.32, wpnX: 0.28, lThighX: -0.82, lShinX: 1.16, rThighX: 0.78, rShinX: 0.74, twoHandGrip: 0.85 } },
      // Strike 1 (t=0.25): Full-extension ribcage impale thrust straight through victim's chest!
      { t: 0.25, ease: 'expo', pose: { rootY: -0.28, pelvisYaw: -0.32, torsoPitch: 0.58, torsoYaw: -0.36, headPitch: -0.32, headYaw: 0.36, rArmX: -1.56, rArmY: 0.14, rArmZ: -0.04, rForeX: -0.04, rForeY: 0.42, wpnX: 0.02, wpnZ: 0.0, lThighX: -1.04, lShinX: 1.24, rThighX: 0.96, rShinX: 0.36, twoHandGrip: 0.95 } },
      { t: 0.38, ease: 'inout', pose: { rootY: -0.32, pelvisYaw: -0.45, torsoPitch: 0.54, torsoYaw: -0.58, rArmX: -0.65, rArmY: -0.52, rArmZ: -0.25, rForeX: -0.18, wpnX: 0.65, wpnZ: -0.30, lThighX: -0.94, lShinX: 1.28, rThighX: 0.80, rShinX: 0.78, twoHandGrip: 1.0 } },
      // Strike 2 (t=0.50): Violent upward diagonal gut-to-shoulder rip!
      { t: 0.50, ease: 'expo', pose: { rootY: 0.04, pelvisYaw: 0.42, torsoPitch: -0.16, torsoYaw: 0.76, headPitch: -0.08, headYaw: -0.64, rArmX: -2.42, rArmY: 0.48, rArmZ: -0.18, rForeX: -0.08, wpnX: -0.32, wpnZ: 0.46, lThighX: -0.64, lShinX: 0.84, rThighX: 0.48, rShinX: 0.58, twoHandGrip: 0.92 } },
      { t: 0.62, ease: 'inout', pose: { rootY: -0.18, rootYaw: -0.48, pelvisYaw: -0.54, torsoPitch: 0.24, torsoYaw: -1.12, headYaw: 0.96, rArmX: -1.32, rArmY: -1.38, rArmZ: -0.95, rForeX: -0.22, wpnX: 0.08, wpnZ: -1.34, lThighX: -0.72, lShinX: 1.02, rThighX: 0.68, rShinX: 0.72, twoHandGrip: 0.90 } },
      // Strike 3 (t=0.74): Blazing horizontal neck-level spinning decapitation!
      { t: 0.74, ease: 'expo', pose: { rootY: -0.16, rootYaw: Math.PI * 1.15, pelvisYaw: 0.58, torsoPitch: 0.30, torsoYaw: 1.28, headYaw: -1.06, rArmX: -1.46, rArmY: 1.48, rArmZ: 0.16, rForeX: -0.06, rForeY: 0.72, wpnX: 0.08, wpnZ: 1.56, lArmX: 0.84, lArmZ: 0.80, lThighX: -0.78, lShinX: 0.98, rThighX: 0.78, rShinX: 0.52, twoHandGrip: 0.20 } },
      { t: 0.88, ease: 'back', pose: { rootY: -0.10, rootYaw: Math.PI * 2.0, torsoPitch: 0.18, torsoYaw: 0.45, headYaw: -0.42, rArmX: -0.42, rArmY: -0.82, rArmZ: -0.84, rForeX: -0.24, wpnX: 0.56, wpnZ: -0.86, lThighX: -0.52, lShinX: 0.74, rThighX: 0.44, rShinX: 0.52, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],

    // OT #2 (Standing): 居合瞬闪 · 背后贯脊斩 — Iaijutsu Pass-Through Cut -> 180° Pivot -> Back Spine Impale -> Overhead Cleave!
    otFlashBisect: [
      { t: 0.00, pose: POSES.utCharge },
      { t: 0.16, ease: 'inout', pose: { rootY: -0.34, pelvisYaw: -0.58, torsoPitch: 0.56, torsoYaw: -1.08, headPitch: -0.34, headYaw: 0.95, rArmX: -0.22, rArmY: -1.36, rArmZ: -1.04, rForeX: -0.68, wpnX: 0.22, wpnZ: -1.32, lThighX: -0.96, lShinX: 1.34, rThighX: 0.86, rShinX: 0.78, twoHandGrip: 0.70 } },
      // Strike 1 (t=0.27): Supersonic iaijutsu draw-slash passing right through victim!
      { t: 0.27, ease: 'expo', pose: { rootY: -0.28, pelvisYaw: 0.62, torsoPitch: 0.50, torsoYaw: 1.32, headYaw: -1.10, rArmX: -1.42, rArmY: 1.50, rArmZ: 0.18, rForeX: -0.04, rForeY: 0.78, lArmX: 0.96, lArmZ: 0.84, wpnX: 0.08, wpnZ: 1.58, lThighX: -0.92, lShinX: 1.16, rThighX: 0.92, rShinX: 0.54, twoHandGrip: 0.05 } },
      { t: 0.44, ease: 'inout', pose: { rootY: -0.22, pelvisYaw: -0.52, torsoPitch: 0.36, torsoYaw: -0.68, headYaw: 0.62, rArmX: 0.24, rArmY: -0.56, rArmZ: -0.28, rForeX: -1.20, wpnX: 0.32, lThighX: -0.74, lShinX: 1.06, rThighX: 0.68, rShinX: 0.68, twoHandGrip: 0.85 } },
      // Strike 2 (t=0.58): Ruthless back-spine impale!
      { t: 0.58, ease: 'expo', pose: { rootY: -0.24, pelvisYaw: -0.28, torsoPitch: 0.54, torsoYaw: -0.28, headPitch: -0.30, headYaw: 0.28, rArmX: -1.56, rArmY: 0.12, rArmZ: -0.04, rForeX: -0.04, wpnX: 0.02, lThighX: -0.98, lShinX: 1.22, rThighX: 0.90, rShinX: 0.42, twoHandGrip: 1.0 } },
      { t: 0.67, ease: 'inout', pose: { rootY: 0.06, pelvisYaw: -0.22, torsoPitch: -0.28, torsoYaw: -0.34, rArmX: -2.92, rArmY: -0.18, rArmZ: -0.08, rForeX: -0.62, wpnX: -0.62, lThighX: -0.62, lShinX: 0.92, rThighX: 0.46, rShinX: 0.62, twoHandGrip: 1.0 } },
      // Strike 3 (t=0.76): Overhead two-handed Dragon Sword bisection cleave!
      { t: 0.76, ease: 'expo', pose: { rootY: -0.34, pelvisYaw: 0.46, torsoPitch: 0.68, torsoYaw: 0.74, headPitch: -0.38, headYaw: -0.62, rArmX: -0.18, rArmY: 0.62, rArmZ: -0.14, rForeX: -0.04, wpnX: 1.06, wpnZ: 0.42, lThighX: -0.96, lShinX: 1.32, rThighX: 0.86, rShinX: 0.76, twoHandGrip: 0.95 } },
      { t: 0.89, ease: 'back', pose: { rootY: -0.20, torsoPitch: 0.42, torsoYaw: 0.48, rArmX: -0.32, rArmY: 0.46, rForeX: -0.22, wpnX: 0.82, wpnZ: 0.28, lThighX: -0.68, lShinX: 0.94, rThighX: 0.62, rShinX: 0.62, twoHandGrip: 0.50 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],

    // OT #3 (Standing): 飞跃旋身斩 — Rising Cut -> Acrobatic Flip Vault OVER Enemy -> Plunging Back Cleave -> Reverse Spin Decapitation!
    otVaultGuillotine: [
      { t: 0.00, pose: { rootY: -0.28, torsoPitch: 0.50, torsoYaw: -0.78, rArmX: 0.68, rArmY: -0.54, rArmZ: -0.32, rForeX: -0.24, wpnX: 1.02, wpnZ: -0.34, lThighX: -0.84, lShinX: 1.24, rThighX: 0.70, rShinX: 0.96, twoHandGrip: 0.90 } },
      // Strike 1 (t=0.22): Rising diagonal upward slash!
      { t: 0.22, ease: 'expo', pose: { rootY: 0.14, torsoPitch: -0.12, torsoYaw: 0.58, rArmX: -2.62, rArmY: 0.36, rArmZ: -0.16, rForeX: -0.08, wpnX: -0.38, wpnZ: 0.28, lThighX: -0.82, lShinX: 1.12, rThighX: 0.34, rShinX: 0.54, twoHandGrip: 0.85 } },
      // High acrobatic somersault right over the enemy's head!
      { t: 0.42, ease: 'inout', pose: { rootY: 0.26, rootPitch: Math.PI * 1.15, torsoPitch: 0.62, rArmX: -1.42, rArmZ: -0.32, rForeX: -1.25, wpnX: 0.62, lArmX: -1.36, lArmZ: 0.32, lForeX: -1.35, lThighX: -1.48, lShinX: 2.10, rThighX: -1.22, rShinX: 1.92, twoHandGrip: 0 } },
      // Strike 2 (t=0.60): Plunging shoulder cleave straight down on landing!
      { t: 0.60, ease: 'expo', pose: { rootY: -0.32, rootPitch: Math.PI * 2.0, torsoPitch: 0.64, torsoYaw: 0.52, rArmX: -0.22, rArmY: 0.46, rArmZ: -0.14, rForeX: -0.05, wpnX: 1.04, wpnZ: 0.36, lThighX: -0.94, lShinX: 1.30, rThighX: 0.82, rShinX: 0.84, twoHandGrip: 1.0 } },
      // Strike 3 (t=0.77): Blazing reverse horizontal spin decapitation!
      { t: 0.77, ease: 'expo', pose: { rootY: -0.14, rootPitch: Math.PI * 2.0, rootYaw: -Math.PI * 1.05, torsoPitch: 0.24, torsoYaw: -1.32, headYaw: 1.12, rArmX: -1.38, rArmY: -1.48, rArmZ: -1.16, rForeX: -0.08, rForeY: -0.74, wpnX: 0.12, wpnZ: -1.56, lArmX: -0.94, lArmZ: 0.80, lThighX: -0.72, lShinX: 0.94, rThighX: 0.68, rShinX: 0.54, twoHandGrip: 0 } },
      { t: 0.90, ease: 'back', pose: { rootY: -0.12, rootPitch: Math.PI * 2.0, rootYaw: -Math.PI * 2.0, torsoPitch: 0.22, torsoYaw: -0.42, rArmX: -0.78, rArmY: -0.82, rArmZ: -0.72, rForeX: -0.35, wpnX: 0.38, wpnZ: -0.92, lThighX: -0.54, lShinX: 0.78, rThighX: 0.48, rShinX: 0.54, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],

    // OT #4 (Crawler): 飞身贯心 · 扭刃断颈 — High Leap -> Vertical Back/Heart Impale -> Blade Twist -> Pull-Out Low Spin Decapitation!
    otCrawlerImpale: [
      { t: 0.00, pose: POSES.jump },
      { t: 0.16, ease: 'out', pose: { rootY: 0.25, rootPitch: 0.32, torsoPitch: -0.28, rArmX: -2.92, rArmZ: -0.06, rForeX: -0.16, wpnX: -0.42, lThighX: -0.98, lShinX: 1.48, rThighX: 0.36, rShinX: 0.88, twoHandGrip: 1.0 } },
      // Strike 1 (t=0.27): Slam Dragon Sword straight vertically down into crawler's chest/back!
      { t: 0.27, ease: 'expo', pose: { rootY: -0.42, rootPitch: 0.24, torsoPitch: 0.76, headPitch: -0.45, rArmX: -0.12, rArmY: 0.08, rArmZ: -0.04, rForeX: -0.04, wpnX: 1.24, lThighX: -1.04, lShinX: 1.48, lFootX: -0.48, rThighX: 0.86, rShinX: 1.18, twoHandGrip: 1.0 } },
      // Strike 2 (t=0.43): Violent embedded blade twist & rip!
      { t: 0.43, ease: 'inout', pose: { rootY: -0.40, rootPitch: 0.20, torsoPitch: 0.68, torsoYaw: 0.56, rArmX: -0.24, rArmY: 0.68, rArmZ: -0.14, rForeX: -0.12, wpnX: 1.18, wpnZ: 0.68, lThighX: -1.00, lShinX: 1.42, rThighX: 0.84, rShinX: 1.12, twoHandGrip: 1.0 } },
      { t: 0.58, ease: 'inout', pose: { rootY: -0.26, rootYaw: -0.58, torsoPitch: 0.48, torsoYaw: -0.96, rArmX: -0.48, rArmY: -1.08, rArmZ: -0.88, wpnX: 0.72, wpnZ: -1.22, lThighX: -0.86, lShinX: 1.20, rThighX: 0.74, rShinX: 0.90, twoHandGrip: 0.70 } },
      // Strike 3 (t=0.72): Low spinning decapitation swipe right through crawler's neck!
      { t: 0.72, ease: 'expo', pose: { rootY: -0.24, rootYaw: Math.PI * 1.18, torsoPitch: 0.50, torsoYaw: 1.24, rArmX: -0.56, rArmY: 1.44, rArmZ: 0.14, rForeX: -0.06, wpnX: 0.62, wpnZ: 1.54, lArmX: 0.84, lArmZ: 0.82, lThighX: -0.82, lShinX: 1.14, rThighX: 0.72, rShinX: 0.82, twoHandGrip: 0 } },
      { t: 0.88, ease: 'back', pose: { rootY: -0.12, rootYaw: Math.PI * 2.0, torsoPitch: 0.22, torsoYaw: 0.42, rArmX: -0.68, rArmY: 0.82, rArmZ: -0.22, wpnX: 0.36, wpnZ: 0.94, lThighX: -0.54, lShinX: 0.78, rThighX: 0.48, rShinX: 0.54, twoHandGrip: 0 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],

    // OT #5 (Crawler): 双连低斩 · 断头处刑 — Low Cross Slash -> Backhand Tear -> High Two-Handed Execution Guillotine Slam!
    otCrawlerGuillotine: [
      { t: 0.00, pose: { rootY: -0.32, torsoPitch: 0.54, torsoYaw: -1.04, rArmX: -0.36, rArmY: -1.24, rArmZ: -0.96, rForeX: -0.45, wpnX: 0.68, wpnZ: -1.26, lThighX: -0.92, lShinX: 1.32, rThighX: 0.78, rShinX: 0.98, twoHandGrip: 0.75 } },
      // Strike 1 (t=0.28): Low slicing cross-cleave right across crawler!
      { t: 0.28, ease: 'expo', pose: { rootY: -0.34, torsoPitch: 0.58, torsoYaw: 1.18, rArmX: -0.52, rArmY: 1.38, rArmZ: 0.14, rForeX: -0.06, wpnX: 0.66, wpnZ: 1.48, lThighX: -0.94, lShinX: 1.32, rThighX: 0.82, rShinX: 0.92, twoHandGrip: 0.65 } },
      // Strike 2 (t=0.47): Backhand reverse rip!
      { t: 0.47, ease: 'expo', pose: { rootY: -0.28, torsoPitch: 0.48, torsoYaw: -1.16, rArmX: -0.56, rArmY: -1.38, rArmZ: -1.06, rForeX: -0.10, wpnX: 0.58, wpnZ: -1.46, lThighX: -0.84, lShinX: 1.18, rThighX: 0.74, rShinX: 0.88, twoHandGrip: 0.35 } },
      // Dramatic high two-handed execution raise!
      { t: 0.60, ease: 'inout', pose: { rootY: 0.04, torsoPitch: -0.28, torsoYaw: -0.18, headPitch: 0.18, rArmX: -2.96, rArmY: -0.10, rArmZ: -0.06, rForeX: -0.45, wpnX: -0.58, lThighX: -0.58, lShinX: 0.88, rThighX: 0.48, rShinX: 0.66, twoHandGrip: 1.0 } },
      // Strike 3 (t=0.72): Merciless vertical guillotine cleave slamming through neck into stone!
      { t: 0.72, ease: 'expo', pose: { rootY: -0.42, torsoPitch: 0.78, torsoYaw: 0.24, headPitch: -0.46, rArmX: -0.10, rArmY: 0.24, rArmZ: -0.06, rForeX: -0.04, wpnX: 1.24, wpnZ: 0.18, lThighX: -1.04, lShinX: 1.48, lFootX: -0.48, rThighX: 0.88, rShinX: 1.18, twoHandGrip: 1.0 } },
      { t: 0.88, ease: 'back', pose: { rootY: -0.26, torsoPitch: 0.52, torsoYaw: 0.18, rArmX: -0.28, rArmY: 0.22, rForeX: -0.18, wpnX: 0.96, lThighX: -0.78, lShinX: 1.08, rThighX: 0.68, rShinX: 0.84, twoHandGrip: 0.75 } },
      { t: 1.00, ease: 'out', pose: POSES.idle },
    ],
  };

  /**
   * High-fluidity athletic Ninja Sprint cycle (with hip roll, ankle push-off & swept Dragon Sword!)
   */
  function getRunPose(phase, isPlayer = true) {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const bounce = Math.abs(c);
    return {
      rootY: -0.12 + bounce * 0.085,
      rootPitch: 0.09,
      pelvisYaw: -s * 0.28,
      pelvisRoll: s * 0.09,
      torsoPitch: isPlayer ? 0.46 : 0.36,
      torsoYaw: s * 0.32,
      torsoRoll: -s * 0.08,
      headPitch: -0.34,
      headYaw: -s * 0.14,
      lArmX: -s * 1.22 - 0.18, lArmY: 0.15, lArmZ: 0.26, lForeX: -1.12 - bounce * 0.18, lForeY: 0.25,
      rArmX: isPlayer ? (0.94 + s * 0.16) : (s * 1.12 - 0.12),
      rArmY: isPlayer ? -0.34 : 0,
      rArmZ: isPlayer ? -0.38 : -0.24,
      rForeX: isPlayer ? -0.26 : -0.94,
      rForeY: isPlayer ? -0.22 : 0,
      wpnX: isPlayer ? 0.80 : 0.38,
      wpnZ: isPlayer ? -0.22 : 0,
      lThighX: s * 1.16 - 0.20, lThighY: 0.12, lThighZ: 0.05, lShinX: Math.max(0.18, -c * 1.38 + 0.64), lFootX: -s * 0.35,
      rThighX: -s * 1.16 - 0.20, rThighY: -0.12, rThighZ: -0.05, rShinX: Math.max(0.18, c * 1.38 + 0.64), rFootX: s * 0.35,
      twoHandGrip: 0,
    };
  }

  /**
   * Authentic Reverse Wind (里风) 360° low tucked acrobatic roll!
   */
  function getDodgeRollPose(progress) {
    const p = Math.max(0, Math.min(1, progress));
    const rollAngle = easeOutCubic(p) * Math.PI * 2.0;
    const tuck = Math.sin(p * Math.PI);
    return {
      rootY: -0.36 * tuck - 0.07,
      rootPitch: rollAngle,
      torsoPitch: 0.60 * tuck,
      lArmX: -1.22 * tuck, lArmZ: 0.32, lForeX: -1.42 * tuck,
      rArmX: 0.68, rArmZ: -0.34, rForeX: -0.98 * tuck,
      wpnX: 0.66, wpnZ: -0.35,
      lThighX: -1.42 * tuck, lShinX: 2.02 * tuck,
      rThighX: -1.22 * tuck, rShinX: 1.82 * tuck,
      twoHandGrip: 0,
    };
  }

  /**
   * Authentic Wind Run (风驱 X+A): explosive tucked 360° forward somersault homing vault!
   */
  function getWindRunFlipPose(progress) {
    const p = Math.max(0, Math.min(1, progress));
    const flip = easeOutCubic(p) * Math.PI * 2.0;
    const tuck = Math.sin(p * Math.PI);
    return {
      rootY: 0.14,
      rootPitch: flip + 0.32 * (1 - p),
      torsoPitch: 0.62 * tuck + 0.26,
      headPitch: -0.36,
      lArmX: -1.38 * tuck - 0.55, lArmZ: 0.26, lForeX: -1.48 * tuck - 0.35,
      rArmX: 0.96 - 0.68 * tuck, rArmZ: -0.38, rForeX: -0.88 * tuck - 0.25,
      wpnX: 0.74, wpnZ: -0.30,
      lThighX: -1.52 * tuck - 0.45, lShinX: 2.15 * tuck + 0.65,
      rThighX: -1.22 * tuck + 0.15, rShinX: 1.90 * tuck + 0.45,
      twoHandGrip: 0,
    };
  }

  function getWindPathFlipPose(progress) {
    const p = Math.max(0, Math.min(1, progress));
    return {
      rootY: 0.12,
      rootPitch: easeOutCubic(p) * Math.PI * 2.0,
      torsoPitch: 0.54,
      lArmX: -1.28, lArmZ: 0.24, lForeX: -1.48,
      rArmX: -0.88, rArmZ: -0.24, rForeX: -1.28,
      wpnX: 0.56,
      lThighX: -1.48, lShinX: 2.08,
      rThighX: -1.48, rShinX: 2.08,
      twoHandGrip: 0,
    };
  }

  function getCrawlPose(phase) {
    const s = Math.sin(phase);
    return {
      rootY: 0.02 + Math.abs(s) * 0.05,
      rootPitch: 1.38,
      torsoPitch: -0.38,
      torsoYaw: s * 0.40,
      headPitch: -0.82,
      lArmX: -1.74 + s * 0.80, lArmZ: 0.35, lForeX: -0.35,
      rArmX: -1.74 - s * 0.80, rArmZ: -0.35, rForeX: -0.35,
      wpnX: 0.45,
      lThighX: 0.2, lShinX: 0.2, rThighX: 0.2, rShinX: 0.2,
      twoHandGrip: 0,
    };
  }

  function getAttackPose(style, t, spinAngle = 0) {
    const p = Math.max(0, Math.min(1, t));
    if (TIMELINES[style]) {
      return sampleTimeline(TIMELINES[style], p);
    }
    if (style === 'izunaSpin') {
      return {
        rootY: 0.12,
        rootPitch: 2.98,
        rootYaw: spinAngle,
        torsoPitch: 0.28,
        rArmX: -1.36, rArmY: 0.78, rArmZ: 0.12, rForeX: -1.24,
        lArmX: -1.36, lArmY: -0.78, lArmZ: -0.12, lForeX: -1.24,
        wpnX: 0.56, wpnZ: 0.86,
        lThighX: -0.36, lShinX: 0.56, rThighX: -0.36, rShinX: 0.56,
        twoHandGrip: 0,
      };
    }
    if (style === 'clawFlurry') {
      const wave = Math.sin(p * Math.PI * 6);
      return {
        rootY: -0.20, pelvisYaw: -wave * 0.42, torsoPitch: 0.50, torsoYaw: wave * 1.02,
        lArmX: -1.48 + wave * 0.84, lArmZ: 0.38, lForeX: -0.30,
        rArmX: -1.48 - wave * 0.84, rArmZ: -0.38, rForeX: -0.30,
        lThighX: -0.68, lShinX: 0.96, rThighX: 0.58, rShinX: 0.68,
        twoHandGrip: 0,
      };
    }
    return sampleTimeline(TIMELINES.slashR, p);
  }

  NG2.Poses = {
    POSES,
    TIMELINES,
    lerpObj: lerpPose,
    sampleTimeline,
    getRunPose,
    getDodgeRollPose,
    getWindRunFlipPose,
    getWindPathFlipPose,
    getCrawlPose,
    getAttackPose,
  };
})(window);

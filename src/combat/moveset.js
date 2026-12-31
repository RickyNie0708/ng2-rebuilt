/**
 * NG2 Rebuilt - True Dragon Sword Lv.4 Authentic Move List & 60Hz Frame Data
 * Matches docs/NG2_MOVELIST.md with tight cancel windows, high-delimb Y routes,
 * X-Y-X-X-X-Y Izuna Drop path, 360Y Gleaming Blade, Counter, and 3x Flying Swallow.
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});

  const TRAIL_LIGHT = [0.45, 0.82, 1.0];
  const TRAIL_HEAVY = [1.0, 0.42, 0.22];
  const TRAIL_GOLD  = [1.0, 0.82, 0.28];
  const TRAIL_OT    = [1.0, 0.14, 0.18];

  const MOVES = {
    // ---- Ground Light String (X, X, X, X, X - Piercing Dragon's Fang) ----
    X1: {
      id: 'X1', name: '龙牙一式',
      startup: 5, active: 4, recovery: 12,
      cancelAt: 8, shurikenCancelAt: 10, dodgeCancelAt: 7,
      damage: 14, delimbRate: 0.08, delimbLimbs: ['leftArm', 'rightArm'], guardDamage: 12,
      hitstop: 3, range: 2.35, arcDeg: 135, lungeSpeed: 6.2, knockback: 2.0,
      animStyle: 'slashR', trailColor: TRAIL_LIGHT, heavy: false,
      slashArc: { tilt: 0.32, sweep: 155, radius: 1.95, thick: 0.45, start: -75 },
      nextX: 'X2', nextY: 'XY_LAUNCH',
    },
    X2: {
      id: 'X2', name: '龙牙二式',
      startup: 5, active: 4, recovery: 13,
      cancelAt: 9, shurikenCancelAt: 10, dodgeCancelAt: 7,
      damage: 16, delimbRate: 0.15, delimbLimbs: ['leftArm', 'rightArm'], guardDamage: 15,
      hitstop: 3, range: 2.45, arcDeg: 145, lungeSpeed: 6.8, knockback: 2.2,
      animStyle: 'slashL', trailColor: TRAIL_LIGHT, heavy: false,
      slashArc: { tilt: -0.38, sweep: -165, radius: 2.05, thick: 0.48, start: 80 },
      nextX: 'X3', nextY: 'XXY',
    },
    X3: {
      id: 'X3', name: '龙牙三式·旋斩',
      startup: 6, active: 5, recovery: 13,
      cancelAt: 10, shurikenCancelAt: 11, dodgeCancelAt: 8,
      damage: 18, delimbRate: 0.25, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 18,
      hitstop: 4, range: 2.65, arcDeg: 220, lungeSpeed: 7.4, knockback: 2.6,
      animStyle: 'spin360', trailColor: TRAIL_LIGHT, heavy: false,
      slashArc: { tilt: 0.14, sweep: 250, radius: 2.25, thick: 0.55, start: -120 },
      nextX: 'X4', nextY: 'XXXY',
    },
    X4: {
      id: 'X4', name: '龙牙四式 (XXXX)',
      startup: 6, active: 5, recovery: 14,
      cancelAt: 10, shurikenCancelAt: 12, dodgeCancelAt: 9,
      damage: 22, delimbRate: 0.70, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 22,
      hitstop: 4, range: 2.75, arcDeg: 185, lungeSpeed: 8.2, knockback: 3.2,
      animStyle: 'slashL', trailColor: TRAIL_GOLD, heavy: false,
      slashArc: { tilt: -0.58, sweep: -195, radius: 2.35, thick: 0.62, start: 95 },
      nextX: 'X5', nextY: 'XXYY',
    },
    X5: {
      id: 'X5', name: '龙牙五式·龙尾',
      startup: 8, active: 6, recovery: 18,
      cancelAt: 99, shurikenCancelAt: 14, dodgeCancelAt: 13,
      damage: 34, delimbRate: 0.85, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 38,
      hitstop: 6, range: 3.05, arcDeg: 210, lungeSpeed: 9.2, knockback: 8.0,
      animStyle: 'heavy', trailColor: TRAIL_HEAVY, heavy: true,
      slashArc: { tilt: 1.38, sweep: 185, radius: 2.55, thick: 0.78, start: -80 },
      nextX: null, nextY: null,
    },

    // ---- Tiger Roar & Fang of the Wolf (X, X, Y ~95% Delimb — Original NG2 Gold Standard!) ----
    XXY: {
      id: 'XXY', name: '虎啸 (XXY)',
      startup: 7, active: 6, recovery: 15,
      cancelAt: 12, shurikenCancelAt: 13, dodgeCancelAt: 11,
      damage: 30, delimbRate: 0.95, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 40,
      hitstop: 6, range: 2.95, arcDeg: 180, lungeSpeed: 9.0, knockback: 4.2,
      animStyle: 'heavy', trailColor: TRAIL_HEAVY, heavy: true,
      slashArc: { tilt: 0.72, sweep: 205, radius: 2.55, thick: 0.78, start: -95 },
      nextX: null, nextY: 'XXYY',
    },
    XXYY: {
      id: 'XXYY', name: '狼牙 (XXYY)',
      startup: 8, active: 6, recovery: 18,
      cancelAt: 99, shurikenCancelAt: 14, dodgeCancelAt: 13,
      damage: 38, delimbRate: 0.88, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 55,
      hitstop: 7, range: 3.20, arcDeg: 230, lungeSpeed: 9.8, knockback: 8.8,
      animStyle: 'spin360', trailColor: TRAIL_HEAVY, heavy: true,
      slashArc: { tilt: -0.45, sweep: 270, radius: 2.80, thick: 0.85, start: -130 },
      nextX: null, nextY: null,
    },
    // ---- XXXY (断钢 — Original NG2 ~40% leg-delimb / quick decapitation crowd sweep) ----
    XXXY: {
      id: 'XXXY', name: '断钢 (XXXY)',
      startup: 7, active: 6, recovery: 16,
      cancelAt: 99, shurikenCancelAt: 13, dodgeCancelAt: 12,
      damage: 32, delimbRate: 0.42, decapChance: 0.22, delimbLimbs: ['leftLeg', 'rightLeg'], guardDamage: 44,
      hitstop: 6, range: 3.15, arcDeg: 245, lungeSpeed: 8.4, knockback: 6.2,
      animStyle: 'lowSweep', trailColor: TRAIL_HEAVY, heavy: true,
      slashArc: { tilt: 0.05, sweep: 265, radius: 2.75, thick: 0.72, start: -125, yOff: 0.48 },
      nextX: null, nextY: null,
    },

    // ---- Launchers (X, Y and Forward + Y -> Izuna Drop setup!) ----
    XY_LAUNCH: {
      id: 'XY_LAUNCH', name: '升龙挑斩 (XY)',
      startup: 6, active: 6, recovery: 14,
      cancelAt: 10, shurikenCancelAt: 13, dodgeCancelAt: 11,
      damage: 22, delimbRate: 0.30, guardDamage: 32,
      hitstop: 5, range: 2.65, arcDeg: 140, lungeSpeed: 5.5, knockback: 1.2,
      launchVy: 11.6, autoFollowJump: true,
      animStyle: 'launcher', trailColor: TRAIL_GOLD, heavy: true,
      slashArc: { tilt: 1.48, sweep: 175, radius: 2.25, thick: 0.68, start: -80 },
      nextX: null, nextY: null,
    },
    FWD_Y: {
      id: 'FWD_Y', name: '前Y挑空',
      startup: 7, active: 6, recovery: 14,
      cancelAt: 11, shurikenCancelAt: 13, dodgeCancelAt: 11,
      damage: 24, delimbRate: 0.35, guardDamage: 36,
      hitstop: 5, range: 2.85, arcDeg: 145, lungeSpeed: 7.8, knockback: 1.2,
      launchVy: 11.8, autoFollowJump: true,
      animStyle: 'launcher', trailColor: TRAIL_GOLD, heavy: true,
      slashArc: { tilt: 1.45, sweep: 180, radius: 2.35, thick: 0.72, start: -85 },
      nextX: null, nextY: null,
    },
    FWD_X: {
      id: 'FWD_X', name: '奔跑突刺 (Run X)',
      startup: 5, active: 5, recovery: 13,
      cancelAt: 9, shurikenCancelAt: 10, dodgeCancelAt: 9,
      damage: 22, delimbRate: 0.70, delimbLimbs: ['leftArm', 'rightArm'], guardDamage: 26,
      hitstop: 4, range: 3.15, arcDeg: 95, lungeSpeed: 13.5, knockback: 3.6,
      animStyle: 'thrust', trailColor: TRAIL_LIGHT, heavy: false,
      slashArc: { tilt: 0.12, sweep: 110, radius: 2.55, thick: 0.48, start: -55 },
      nextX: 'X2', nextY: 'XY_LAUNCH',
    },

    // ---- Heavy String (Y, Y ~55% delimb, Y, Y, Y ~85% delimb) ----
    Y1: {
      id: 'Y1', name: '重斩一式',
      startup: 8, active: 6, recovery: 16,
      cancelAt: 12, shurikenCancelAt: 14, dodgeCancelAt: 12,
      damage: 28, delimbRate: 0.40, delimbLimbs: ['leftArm', 'rightArm'], guardDamage: 44,
      hitstop: 6, range: 2.85, arcDeg: 165, lungeSpeed: 7.0, knockback: 4.0,
      animStyle: 'heavy', trailColor: TRAIL_HEAVY, heavy: true,
      slashArc: { tilt: 0.95, sweep: 185, radius: 2.45, thick: 0.72, start: -85 },
      nextX: null, nextY: 'Y2',
    },
    Y2: {
      id: 'Y2', name: '重斩二式 (YY)',
      startup: 8, active: 6, recovery: 16,
      cancelAt: 13, shurikenCancelAt: 14, dodgeCancelAt: 12,
      damage: 34, delimbRate: 0.55, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 52,
      hitstop: 6, range: 3.00, arcDeg: 190, lungeSpeed: 8.2, knockback: 5.2,
      animStyle: 'slashL', trailColor: TRAIL_HEAVY, heavy: true,
      slashArc: { tilt: -0.62, sweep: -205, radius: 2.60, thick: 0.76, start: 100 },
      nextX: null, nextY: 'Y3',
    },
    Y3: {
      id: 'Y3', name: '断龙斩 (YYY)',
      startup: 10, active: 7, recovery: 20,
      cancelAt: 99, shurikenCancelAt: 16, dodgeCancelAt: 15,
      damage: 46, delimbRate: 0.85, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 75,
      hitstop: 8, range: 3.25, arcDeg: 225, lungeSpeed: 9.5, knockback: 10.0,
      animStyle: 'heavy', trailColor: TRAIL_HEAVY, heavy: true,
      slashArc: { tilt: 1.42, sweep: 215, radius: 2.85, thick: 0.92, start: -95 },
      nextX: null, nextY: null,
    },

    // ---- 360° Gleaming Blade (360° + Y / V — Original NG2 ~99% Delimb!) ----
    SPIN_360Y: {
      id: 'SPIN_360Y', name: '360° 闪华',
      startup: 8, active: 10, recovery: 16,
      cancelAt: 99, shurikenCancelAt: 17, dodgeCancelAt: 15,
      damage: 44, delimbRate: 0.99, decapChance: 0.25, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 85,
      hitstop: 7, range: 3.75, arcDeg: 360, lungeSpeed: 3.4, knockback: 7.8,
      invincibleEnd: 14,
      animStyle: 'spin360', trailColor: TRAIL_GOLD, heavy: true,
      slashArc: { tilt: 0.08, sweep: 360, radius: 3.35, thick: 1.05, start: -180 },
      nextX: null, nextY: null,
    },

    // ---- Counter Attack (Parry -> X Quick Riposte) ----
    COUNTER: {
      id: 'COUNTER', name: '弹反斩 (Counter)',
      startup: 4, active: 7, recovery: 12,
      cancelAt: 99, shurikenCancelAt: 11, dodgeCancelAt: 10,
      damage: 42, delimbRate: 0.92, delimbLimbs: ['leftArm', 'rightArm'], guardDamage: 90,
      hitstop: 8, range: 3.40, arcDeg: 260, lungeSpeed: 9.0, knockback: 6.5,
      invincibleEnd: 18,
      animStyle: 'slashR', trailColor: TRAIL_GOLD, heavy: true,
      slashArc: { tilt: 0.24, sweep: 270, radius: 2.95, thick: 0.95, start: -135 },
      nextX: null, nextY: null,
    },

    // ---- True Dragon Gleam (Parry Success -> Y Small-Area Burst Slash!) ----
    TRUE_DRAGON_GLEAM: {
      id: 'TRUE_DRAGON_GLEAM', name: '真龙闪华 (True Dragon Gleam)',
      startup: 6, active: 10, recovery: 18,
      cancelAt: 99, shurikenCancelAt: 20, dodgeCancelAt: 18,
      damage: 68, delimbRate: 0.96, decapChance: 0.35, delimbLimbs: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'], guardDamage: 120,
      hitstop: 9, range: 4.15, arcDeg: 360, lungeSpeed: 4.2, knockback: 9.0, launchVy: 4.6,
      invincibleEnd: 28,
      animStyle: 'spin360', trailColor: TRAIL_GOLD, heavy: true,
      slashArc: { tilt: 0.06, sweep: 360, radius: 3.85, thick: 1.22, start: -180 },
      nextX: null, nextY: null,
    },

    // ---- Aerial Combo (Air X, X, X -> leads directly to Izuna Drop on Y!) ----
    AIR_X1: {
      id: 'AIR_X1', name: '空连一式',
      startup: 4, active: 5, recovery: 10,
      cancelAt: 7, shurikenCancelAt: 9, dodgeCancelAt: 99,
      damage: 14, delimbRate: 0.18, guardDamage: 15,
      hitstop: 3, range: 2.55, arcDeg: 170, lungeSpeed: 2.4, knockback: 0.6,
      airHoverVy: 3.2,
      animStyle: 'slashR', trailColor: TRAIL_LIGHT, heavy: false,
      slashArc: { tilt: 0.45, sweep: 175, radius: 2.05, thick: 0.52, start: -85 },
      nextX: 'AIR_X2', nextY: 'AIR_FINISH',
    },
    AIR_X2: {
      id: 'AIR_X2', name: '空连二式',
      startup: 4, active: 5, recovery: 10,
      cancelAt: 7, shurikenCancelAt: 9, dodgeCancelAt: 99,
      damage: 16, delimbRate: 0.22, guardDamage: 18,
      hitstop: 3, range: 2.65, arcDeg: 180, lungeSpeed: 2.4, knockback: 0.6,
      airHoverVy: 3.0,
      animStyle: 'slashL', trailColor: TRAIL_LIGHT, heavy: false,
      slashArc: { tilt: -0.52, sweep: -185, radius: 2.15, thick: 0.55, start: 90 },
      nextX: 'AIR_X3', nextY: 'AIR_FINISH',
    },
    AIR_X3: {
      id: 'AIR_X3', name: '空连三式',
      startup: 4, active: 5, recovery: 12,
      cancelAt: 7, shurikenCancelAt: 10, dodgeCancelAt: 99,
      damage: 18, delimbRate: 0.28, guardDamage: 20,
      hitstop: 4, range: 2.75, arcDeg: 195, lungeSpeed: 2.4, knockback: 0.5,
      airHoverVy: 3.4,
      animStyle: 'spin360', trailColor: TRAIL_GOLD, heavy: false,
      slashArc: { tilt: 0.18, sweep: 280, radius: 2.35, thick: 0.65, start: -135 },
      nextX: null, nextY: 'IZUNA_TRIGGER',
    },
  };

  NG2.Moveset = {
    MOVES,
    TRAIL_LIGHT,
    TRAIL_HEAVY,
    TRAIL_GOLD,
    TRAIL_OT,
  };
})(window);

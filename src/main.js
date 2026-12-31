/**
 * NG2 Rebuilt - Main Engine Bootstrap, Dynamic Combat Camera, Moonlit Stone Dojo Arena & 60Hz Fixed Loop
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Mat4, clamp, lerp, lerpAngle, damp } = NG2.Math;

  const FIXED_DT = 1 / 60;

  class MoonlitDojoArena {
    constructor() {
      this._mTmp = Mat4.create();
      this._mSide = Mat4.create();
      this._mLoc = Mat4.create();
      this._mGate = Mat4.create();

      // 8 Sculpted Stone Lanterns (Tōrō) tucked near corners & walls
      this.lanterns = [
        [-19.8, -19.8], [19.8, -19.8], [-19.8, 19.8], [19.8, 19.8],
        [-11.5, -20.2], [11.5, -20.2], [-11.5, 20.2], [11.5, 20.2],
      ];

      // 8 Roaring Iron Fire Braziers (Kagaribi 篝火) flanking the 4 Torii portals (casts rich warm orange light pools!)
      this.braziers = [
        [-5.2, -19.2], [5.2, -19.2],
        [-5.2,  19.2], [5.2,  19.2],
        [-19.2, -5.2], [-19.2, 5.2],
        [ 19.2, -5.2], [ 19.2, 5.2],
      ];

      this.toriiPositions = [
        { x: 0, z: -20.8, yaw: 0 },
        { x: 0, z:  20.8, yaw: Math.PI },
        { x: -20.8, z: 0, yaw: Math.PI * 0.5 },
        { x:  20.8, z: 0, yaw: -Math.PI * 0.5 },
      ];

      // 4 Towering Corner Watchtower Pagodas (天守櫓) framing the horizon outside the fortress walls
      this.pagodas = [
        { x: -25.8, z: -25.8, yaw: 0.78 },
        { x:  25.8, z: -25.8, yaw: -0.78 },
        { x: -25.8, z:  25.8, yaw: 2.35 },
        { x:  25.8, z:  25.8, yaw: -2.35 },
      ];

      // Twisted Japanese Pines & Autumn Crimson Maples outside the walls
      this.trees = [
        { x: -13.5, z: -25.5, h: 7.5, maple: true,  seed: 1.1 },
        { x:  13.8, z: -25.2, h: 8.4, maple: false, seed: 2.4 },
        { x: -14.2, z:  25.4, h: 8.0, maple: false, seed: 3.7 },
        { x:  13.5, z:  25.8, h: 7.2, maple: true,  seed: 4.9 },
        { x: -25.6, z: -13.0, h: 8.2, maple: false, seed: 6.1 },
        { x: -25.4, z:  13.5, h: 7.6, maple: true,  seed: 7.3 },
        { x:  25.5, z: -13.2, h: 7.8, maple: true,  seed: 8.5 },
        { x:  25.8, z:  13.0, h: 8.6, maple: false, seed: 9.8 },
      ];

      // Pre-seeded floating midnight fire embers & crimson maple petals
      this.ambientMotes = [];
      for (let i = 0; i < 42; i++) {
        this.ambientMotes.push({
          x: (Math.random() - 0.5) * 40,
          y: 0.4 + Math.random() * 8.5,
          z: (Math.random() - 0.5) * 40,
          speed: 0.35 + Math.random() * 0.75,
          phase: Math.random() * Math.PI * 2,
          isEmber: i < 24,
        });
      }
    }

    render(renderer, meshes, time) {
      // 1. Rain-Slicked Dark Midnight Basalt Flagstone Courtyard (uMatMode = 1 — Rich Dark Wet Stone & Puddles!)
      Mat4.identity(this._mTmp);
      renderer.submitMesh(meshes.floor, this._mTmp, {
        color: [0.05, 0.06, 0.08],
        matMode: 1,
        metallic: 0.14,
        roughness: 0.48,
        rim: [0.18, 0.28, 0.48, 0.08],
        castShadow: false,
      });

      // 2. FOUR TOWERING KYOTO NIGHT-CASTLE FORTRESS WALLS (±22m, Dark Ishigaki Stone + Aged Dark Timber & Kawara Eaves!)
      const ishigakiMat = {
        color: [0.10, 0.11, 0.14],
        matMode: 2,
        metallic: 0.10,
        roughness: 0.76,
        rim: [0.24, 0.34, 0.54, 0.18],
      };
      const darkPlasterMat = {
        color: [0.064, 0.072, 0.104], // Deep moody slate-indigo wall (rich contrast, zero pale glare!)
        matMode: 3,
        metallic: 0.05,
        roughness: 0.88,
        rim: [0.18, 0.28, 0.52, 0.12],
      };
      const timberDarkMat = {
        color: [0.042, 0.028, 0.032], // Charred Kyoto cedar (Yakisugi 焼杉)
        metallic: 0.18,
        roughness: 0.58,
        rim: [0.30, 0.22, 0.34, 0.18],
      };
      const kawaraRoofMat = {
        color: [0.058, 0.072, 0.118], // Deep blue-black glazed clay roof tiles catching moonlight!
        matMode: 4,
        metallic: 0.38,
        roughness: 0.30,
        rim: [0.42, 0.58, 0.88, 0.32],
      };
      const goldTrimMat = {
        color: [0.84, 0.56, 0.10],
        emissive: [0.10, 0.05, 0.005],
        metallic: 0.92,
        roughness: 0.22,
        rim: [1.0, 0.80, 0.28, 0.45],
      };
      const warmWindowMat = {
        color: [1.0, 0.46, 0.08],
        emissive: [0.76, 0.28, 0.04],
        metallic: 0.04,
        roughness: 0.46,
        castShadow: false,
      };

      const W = 22.0; // Inner wall face at ±21.45m for Guillotine Throw Wall-Splats & Bird Flip!
      const wallSides = [
        { x: 0, z: -W, yaw: 0 },
        { x: 0, z:  W, yaw: Math.PI },
        { x: -W, z: 0, yaw: Math.PI * 0.5 },
        { x:  W, z: 0, yaw: -Math.PI * 0.5 },
      ];
      const mSide = this._mSide;
      const mLoc = this._mLoc;

      for (let s = 0; s < wallSides.length; s++) {
        const ws = wallSides[s];
        Mat4.fromTRSEuler(mSide, ws.x, 0, ws.z, 0, ws.yaw, 0, 1, 1, 1);

        // Chiseled Ishigaki fortress stone base (0 .. 2.4m)
        Mat4.fromTRSEuler(mLoc, 0, 1.2, 0, 0, 0, 0, 45.4, 2.4, 1.2);
        Mat4.multiply(this._mTmp, mSide, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, ishigakiMat);

        // Stone coping ledge
        Mat4.fromTRSEuler(mLoc, 0, 2.45, 0.08, 0, 0, 0, 45.6, 0.22, 1.42);
        Mat4.multiply(this._mTmp, mSide, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, timberDarkMat);

        // Upper aged dark Kyoto castle wall tier (2.5m .. 6.2m)
        Mat4.fromTRSEuler(mLoc, 0, 4.35, -0.06, 0, 0, 0, 45.0, 3.7, 0.94);
        Mat4.multiply(this._mTmp, mSide, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, darkPlasterMat);

        // Horizontal upper dark cedar cornice beam
        Mat4.fromTRSEuler(mLoc, 0, 5.95, 0.10, 0, 0, 0, 45.8, 0.26, 1.28);
        Mat4.multiply(this._mTmp, mSide, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, timberDarkMat);

        // Sweeping corrugated Kawara tiled roof overhang
        Mat4.fromTRSEuler(mLoc, 0, 6.45, 0.32, 0.24, 0, 0, 46.6, 0.42, 2.55);
        Mat4.multiply(this._mTmp, mSide, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, kawaraRoofMat);

        // Roof crest ridge beam + golden gable accents
        Mat4.fromTRSEuler(mLoc, 0, 6.82, -0.05, 0, 0, 0, 46.2, 0.34, 0.45);
        Mat4.multiply(this._mTmp, mSide, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, timberDarkMat);

        // Structural cedar pillars + warm amber-glowing castle lattice windows
        for (let px = -22; px <= 22; px += 5.5) {
          Mat4.fromTRSEuler(mLoc, px, 3.2, 0.12, 0, 0, 0, 0.56, 6.4, 1.28);
          Mat4.multiply(this._mTmp, mSide, mLoc);
          renderer.submitMesh(meshes.box, this._mTmp, timberDarkMat);

          // Warm candlelit shoji lattice window centered between outer pillars
          if (Math.abs(px + 2.75) > 5.0 && px < 20) {
            Mat4.fromTRSEuler(mLoc, px + 2.75, 4.45, 0.43, 0, 0, 0, 1.9, 1.15, 0.08);
            Mat4.multiply(this._mTmp, mSide, mLoc);
            renderer.submitMesh(meshes.box, this._mTmp, warmWindowMat);
            // Dark wooden window lattice mullions
            Mat4.fromTRSEuler(mLoc, px + 2.75, 4.45, 0.48, 0, 0, 0, 2.05, 0.12, 0.08);
            Mat4.multiply(this._mTmp, mSide, mLoc);
            renderer.submitMesh(meshes.box, this._mTmp, timberDarkMat);
            for (let mx = -0.6; mx <= 0.61; mx += 0.6) {
              Mat4.fromTRSEuler(mLoc, px + 2.75 + mx, 4.45, 0.48, 0, 0, 0, 0.09, 1.22, 0.08);
              Mat4.multiply(this._mTmp, mSide, mLoc);
              renderer.submitMesh(meshes.box, this._mTmp, timberDarkMat);
            }
          }
        }
      }

      // 3. FOUR MULTI-TIERED CORNER WATCHTOWER PAGODAS (天守櫓 rising into the moonlit night!)
      const mGate = this._mGate;
      for (let i = 0; i < this.pagodas.length; i++) {
        const pg = this.pagodas[i];
        Mat4.fromTRSEuler(mGate, pg.x, 0, pg.z, 0, pg.yaw, 0, 1, 1, 1);

        // Stone base tower
        Mat4.fromTRSEuler(mLoc, 0, 3.0, 0, 0, 0, 0, 6.2, 6.0, 6.2);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, ishigakiMat);

        // Lower pagoda body + warm lit windows
        Mat4.fromTRSEuler(mLoc, 0, 7.6, 0, 0, 0, 0, 5.2, 3.6, 5.2);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, darkPlasterMat);

        Mat4.fromTRSEuler(mLoc, 0, 7.8, 0, 0, 0, 0, 5.36, 0.9, 2.2);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, warmWindowMat);

        // Tier 1 Sweeping Pagoda Roof
        Mat4.fromTRSEuler(mLoc, 0, 9.2, 0, 0, 0, 0, 8.8, 4.8, 8.8);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.pagodaRoof, this._mTmp, kawaraRoofMat);

        // Upper pagoda spire chamber
        Mat4.fromTRSEuler(mLoc, 0, 11.4, 0, 0, 0, 0, 3.4, 2.8, 3.4);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, darkPlasterMat);

        // Tier 2 Top Sweeping Pagoda Roof + Golden Finial Spire
        Mat4.fromTRSEuler(mLoc, 0, 12.6, 0, 0, 0, 0, 6.6, 4.4, 6.6);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.pagodaRoof, this._mTmp, kawaraRoofMat);

        Mat4.fromTRSEuler(mLoc, 0, 15.1, 0, 0, 0, 0, 0.24, 1.8, 0.24);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.cylinder, this._mTmp, goldTrimMat);
      }

      // 4. FOUR GRAND VERMILION TORII SHRINE PORTALS (Cylindrical Lacquer Pillars + Gold Clan Plaque + Hanging Lanterns!)
      const toriiRed = {
        color: [0.54, 0.026, 0.026],
        emissive: [0.045, 0.002, 0.002],
        metallic: 0.18,
        roughness: 0.38,
        rim: [0.92, 0.14, 0.10, 0.34],
      };
      const toriiBlack = {
        color: [0.036, 0.042, 0.068],
        metallic: 0.42,
        roughness: 0.38,
        rim: [0.34, 0.46, 0.76, 0.26],
      };
      const paperLanternMat = {
        color: [1.0, 0.24, 0.05],
        emissive: [1.15, 0.24, 0.03],
        castShadow: false,
      };

      for (let i = 0; i < this.toriiPositions.length; i++) {
        const tp = this.toriiPositions[i];
        Mat4.fromTRSEuler(mGate, tp.x, 0, tp.z, 0, tp.yaw, 0, 1, 1, 1);

        // Smooth cylindrical tapered vermilion columns + black iron stone plinths
        for (const side of [-1, 1]) {
          Mat4.fromTRSEuler(mLoc, side * 3.2, 0.55, 0, 0, 0, 0, 0.85, 1.1, 0.85);
          Mat4.multiply(this._mTmp, mGate, mLoc);
          renderer.submitMesh(meshes.cylinder, this._mTmp, toriiBlack);

          Mat4.fromTRSEuler(mLoc, side * 3.15, 4.3, 0, 0, 0, side * -0.04, 0.64, 8.4, 0.64);
          Mat4.multiply(this._mTmp, mGate, mLoc);
          renderer.submitMesh(meshes.cylinder, this._mTmp, toriiRed);

          // Hanging glowing vermilion paper lantern (Chōchin 提灯) under crossbeam!
          const sway = Math.sin(time * 2.2 + i + side) * 0.06;
          Mat4.fromTRSEuler(mLoc, side * 2.1, 5.85, 0.35, 0, 0, sway, 0.46, 0.76, 0.46);
          Mat4.multiply(this._mTmp, mGate, mLoc);
          renderer.submitMesh(meshes.sphere, this._mTmp, paperLanternMat);
        }

        // Lower Nuki Crossbeam
        Mat4.fromTRSEuler(mLoc, 0, 6.75, 0, 0, 0, 0, 8.5, 0.46, 0.40);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, toriiRed);

        // Center Golden Shrine Crest Plaque (扁額)
        Mat4.fromTRSEuler(mLoc, 0, 7.45, 0.06, 0, 0, 0, 0.92, 1.12, 0.24);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, toriiBlack);
        Mat4.fromTRSEuler(mLoc, 0, 7.45, 0.14, 0, 0, 0, 0.52, 0.72, 0.14);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, goldTrimMat);

        // Upper Swept Kasagi Roof Beam + upturned wing tips
        Mat4.fromTRSEuler(mLoc, 0, 8.22, 0, 0, 0, 0, 9.6, 0.56, 0.88);
        Mat4.multiply(this._mTmp, mGate, mLoc);
        renderer.submitMesh(meshes.box, this._mTmp, toriiBlack);
        for (const side of [-1, 1]) {
          Mat4.fromTRSEuler(mLoc, side * 5.05, 8.42, 0, 0, 0, side * 0.22, 1.4, 0.46, 0.84);
          Mat4.multiply(this._mTmp, mGate, mLoc);
          renderer.submitMesh(meshes.box, this._mTmp, toriiBlack);
        }
      }

      // 5. EIGHT ROARING IRON FIRE BRAZIERS (篝火 — Real Warm Flickering Orange Light Pools on Dark Wet Stone!)
      const ironMat = {
        color: [0.06, 0.065, 0.08],
        metallic: 0.85,
        roughness: 0.34,
        rim: [0.95, 0.45, 0.16, 0.45],
      };
      for (let i = 0; i < this.braziers.length; i++) {
        const bx = this.braziers[i][0];
        const bz = this.braziers[i][1];
        const fl = 0.84 + 0.16 * Math.sin(time * 9.5 + i * 2.3) + 0.08 * Math.sin(time * 17.2 + i * 4.1);

        // Fluted iron brazier cauldron
        Mat4.fromTRSEuler(this._mTmp, bx, 0, bz, 0, i * 0.7, 0, 1.12, 1.08, 1.12);
        renderer.submitMesh(meshes.brazier, this._mTmp, ironMat);

        // Glowing hot coals (deep saturated fiery ember, zero white clipping!)
        Mat4.fromTRSEuler(this._mTmp, bx, 1.24, bz, 0, 0, 0, 0.86, 0.34, 0.86);
        renderer.submitMesh(meshes.sphere, this._mTmp, {
          color: [1.0, 0.26, 0.03],
          emissive: [1.55 * fl, 0.34 * fl, 0.03],
          castShadow: false,
        });

        // Animated twisting 3D fire tongues!
        Mat4.fromTRSEuler(this._mTmp, bx, 1.26, bz, 0, time * 2.8 + i, Math.sin(time * 7 + i) * 0.12, 1.15, 1.25 * fl, 1.15);
        renderer.submitMesh(meshes.flame, this._mTmp, {
          color: [1.0, 0.46, 0.06],
          emissive: [1.85 * fl, 0.58 * fl, 0.05],
          alpha: 0.84,
          castShadow: false,
        });

        // Controlled fiery amber glow billboard + localized deep orange-red point light pool!
        renderer.submitBillboard(bx, 1.72, bz, 1.45 * fl, 1.0, 0.32, 0.04, 0.22, true);
        renderer.submitBillboard(bx, 1.60, bz, 0.65 * fl, 1.0, 0.66, 0.14, 0.24, true);
        renderer.addPointLight(bx, 2.30, bz, 1.0, 0.32, 0.05, 11.5, 1.05 * fl);
      }

      // 6. EIGHT SCULPTED JAPANESE STONE LANTERNS (石灯籠 Tōrō)
      for (let i = 0; i < this.lanterns.length; i++) {
        const lx = this.lanterns[i][0];
        const lz = this.lanterns[i][1];
        const flicker = 0.88 + 0.12 * Math.sin(time * 6.8 + i * 1.9);

        // Stepped stone base & cylindrical shaft
        Mat4.fromTRSEuler(this._mTmp, lx, 0.18, lz, 0, 0, 0, 0.92, 0.36, 0.92);
        renderer.submitMesh(meshes.cylinder, this._mTmp, ishigakiMat);
        Mat4.fromTRSEuler(this._mTmp, lx, 1.10, lz, 0, 0, 0, 0.44, 1.65, 0.44);
        renderer.submitMesh(meshes.cylinder, this._mTmp, ishigakiMat);
        // Glowing candle chamber
        Mat4.fromTRSEuler(this._mTmp, lx, 2.18, lz, 0, 0, 0, 0.46, 0.56, 0.46);
        renderer.submitMesh(meshes.cylinder, this._mTmp, {
          color: [1.0, 0.56, 0.12],
          emissive: [1.22 * flicker, 0.48 * flicker, 0.07 * flicker],
          castShadow: false,
        });
        // Sculpted hexagonal stone lantern roof cap + lotus finial!
        Mat4.fromTRSEuler(this._mTmp, lx, 2.48, lz, 0, 0, 0, 1.05, 1.05, 1.05);
        renderer.submitMesh(meshes.lanternCap, this._mTmp, kawaraRoofMat);
        renderer.submitBillboard(lx, 2.22, lz, 1.02 * flicker, 1.0, 0.42, 0.08, 0.20, true);
      }

      // 7. TWISTED JAPANESE PINE & CRIMSON AUTUMN MAPLE TREES FRAMING THE SKYLINE
      const trunkMat = { color: [0.048, 0.032, 0.028], metallic: 0.06, roughness: 0.90, rim: [0.18, 0.22, 0.36, 0.15] };
      const pineMat = { color: [0.018, 0.072, 0.042], metallic: 0.04, roughness: 0.80, rim: [0.16, 0.42, 0.54, 0.26] };
      const mapleMat = {
        color: [0.34, 0.018, 0.024],
        emissive: [0.045, 0.002, 0.003],
        metallic: 0.04,
        roughness: 0.72,
        rim: [0.92, 0.18, 0.16, 0.34],
      };
      for (let i = 0; i < this.trees.length; i++) {
        const tr = this.trees[i];
        const sway = Math.sin(time * 0.9 + tr.seed) * 0.035;
        Mat4.fromTRSEuler(this._mTmp, tr.x, tr.h * 0.45, tr.z, sway, tr.seed, sway * 0.8, 0.72, tr.h, 0.72);
        renderer.submitMesh(meshes.cylinder, this._mTmp, trunkMat);

        const leafMat = tr.maple ? mapleMat : pineMat;
        for (let c = 0; c < 3; c++) {
          const ang = tr.seed + c * 2.1;
          const ox = Math.cos(ang) * (1.3 - c * 0.3);
          const oz = Math.sin(ang) * (1.3 - c * 0.3);
          const sc = (2.8 - c * 0.45);
          Mat4.fromTRSEuler(this._mTmp, tr.x + ox, tr.h * (0.68 + c * 0.14), tr.z + oz, sway, ang, -sway, sc, sc * 0.65, sc);
          renderer.submitMesh(meshes.treeCanopy, this._mTmp, leafMat);
        }
      }

      // 8. AMBIENT RISING FIRE EMBERS & DRIFTING MOONLIT CRIMSON PETALS
      for (let i = 0; i < this.ambientMotes.length; i++) {
        const m = this.ambientMotes[i];
        if (m.isEmber) {
          const y = ((m.y + time * m.speed * 1.4) % 9.5) + 0.6;
          const x = m.x + Math.sin(time * 1.4 + m.phase) * 0.8;
          const z = m.z + Math.cos(time * 1.1 + m.phase) * 0.8;
          const pulse = 0.55 + 0.45 * Math.sin(time * 8.0 + m.phase);
          renderer.submitBillboard(x, y, z, 0.095, 1.0, 0.52, 0.12, 0.75 * pulse, true);
        } else {
          const y = 9.0 - ((m.y + time * m.speed * 0.55) % 8.6);
          const x = m.x + Math.sin(time * 0.85 + m.phase) * 2.4;
          const z = m.z + Math.cos(time * 0.65 + m.phase) * 1.8;
          renderer.submitBillboard(x, y, z, 0.11, 0.82, 0.12, 0.16, 0.68, false);
        }
      }
    }
  }

  class CombatCamera {
    constructor() {
      this.yaw = 0;      // Behind Ryu looking toward -Z
      this.pitch = 0.32; // Slight downward combat angle
      this.dist = 6.8;
      this.targetPos = [0, 1.35, 4];
      this.eyePos = [0, 3.6, 10.6];
      this.fov = 52;
      this.shakeTime = 0;
      this.shakeDuration = 0.2;
      this.shakeIntensity = 0;
      this.shakePhase = 0;
      this.fovKick = 0;
      this._snapYawTarget = null;
    }

    addShake(intensity, duration = 0.18) {
      if (this.shakeTime > 0) {
        this.shakeIntensity = Math.min(1.45, Math.max(this.shakeIntensity, intensity) + Math.min(intensity, this.shakeIntensity) * 0.25);
        this.shakeDuration = Math.max(this.shakeDuration, duration);
        this.shakeTime = Math.max(this.shakeTime, duration);
      } else {
        this.shakeIntensity = Math.min(1.45, intensity);
        this.shakeDuration = duration;
        this.shakeTime = duration;
        this.shakePhase = Math.random() * 6.28;
      }
      // Subtle visceral impact FOV punch on heavy cleaves, delimbs, OT & explosions!
      if (intensity >= 0.28) {
        this.fovKick = Math.min(6.5, Math.max(this.fovKick, intensity * 5.2));
      }
    }

    snapBehind(playerYaw) {
      // Player faces (sin(yaw), cos(yaw)), so camera sits behind at yaw = playerYaw + PI
      this._snapYawTarget = playerYaw + Math.PI;
    }

    update(dt, player, input) {
      // Manual Camera Look (Mouse Pointer Lock / Right Stick / Arrow Keys)
      if (Math.abs(input.camDeltaX) > 1e-4 || Math.abs(input.camDeltaY) > 1e-4) {
        this._snapYawTarget = null;
        this.yaw -= input.camDeltaX;
        this.pitch = clamp(this.pitch + input.camDeltaY, 0.08, 1.08);
      }

      // Authentic NG2 RT / R Instant Snap-Behind-Ryu!
      if (input.consume('camReset')) {
        this.snapBehind(player.yaw);
      }
      if (this._snapYawTarget !== null) {
        this.yaw = lerpAngle(this.yaw, this._snapYawTarget, Math.min(1, dt * 16));
        if (Math.abs(NG2.Math.wrapAngle(this.yaw - this._snapYawTarget)) < 0.02) {
          this.yaw = this._snapYawTarget;
          this._snapYawTarget = null;
        }
      }

      // Dynamic Combat Zoom & Dramatic Side-Profile Close-Up during OT / Izuna Drop / UT!
      let desiredDist = 6.9;
      let desiredFov = 54;
      let focusX = player.pos[0];
      let focusY = player.pos[1] + 1.35;
      let focusZ = player.pos[2];

      if (player.cameraEvent) {
        const ev = player.cameraEvent;
        if (ev.mode === 'ot') {
          if (!this._inOtCam) {
            this._inOtCam = true;
            this._preOtPitch = this.pitch;
            // Pick the side-3/4 angle closest to player's current camera yaw so the lens glides naturally without jarring whip!
            const sideMag = Math.abs(ev.sideAngle || 0.92);
            const candPos = (ev.otYaw || 0) + sideMag;
            const candNeg = (ev.otYaw || 0) - sideMag;
            const diffPos = Math.abs(NG2.Math.wrapAngle(candPos - this.yaw));
            const diffNeg = Math.abs(NG2.Math.wrapAngle(candNeg - this.yaw));
            this._otCamDirSign = diffPos <= diffNeg ? 1 : -1;
            this._otCamBaseYaw = this._otCamDirSign > 0 ? candPos : candNeg;
          }
          const p = ev.progress || 0;
          // Smooth natural medium-close framing (~4.5m @ 48° FOV) with gentle climax pull-in,
          // easing gracefully back out toward normal combat distance during the final chiburi recovery!
          const easeOutTail = p > 0.78 ? clamp((p - 0.78) / 0.22, 0, 1) : 0;
          const climaxTighten = 1.0 - Math.sin(Math.min(1, p * 1.15) * Math.PI) * 0.06;
          const otDist = 6.9 * (ev.zoom || 0.70) * climaxTighten;
          desiredDist = lerp(otDist, 6.9, easeOutTail * 0.65);
          desiredFov = lerp(ev.fov || 48, 54, easeOutTail * 0.65);
          if (this._otCamBaseYaw !== undefined) {
            const targetCamYaw = this._otCamBaseYaw + p * (this._otCamDirSign || 1) * 0.26;
            this.yaw = lerpAngle(this.yaw, targetCamYaw, Math.min(1, dt * 4.2));
          }
          if (ev.pitch !== undefined) {
            const targetPitch = lerp(ev.pitch, this._preOtPitch || 0.32, easeOutTail * 0.55);
            this.pitch = damp(this.pitch, targetPitch, 4.5, dt);
          }
          if (ev.targetPos) {
            focusX = lerp(player.pos[0], ev.targetPos[0], 0.48);
            focusZ = lerp(player.pos[2], ev.targetPos[2], 0.48);
          }
          focusY = (ev.focusY !== undefined ? ev.focusY : 1.18) + player.pos[1] * 0.30;
        } else {
          desiredDist = 6.9 * (ev.zoom || 0.72);
          desiredFov = 58;
          if (ev.targetPos) {
            focusX = lerp(player.pos[0], ev.targetPos[0], 0.45);
            focusZ = lerp(player.pos[2], ev.targetPos[2], 0.45);
          }
        }
      } else {
        if (this._inOtCam) {
          this._inOtCam = false;
          this._restorePitchFrames = 32;
        }
        if (this._restorePitchFrames > 0) {
          this._restorePitchFrames--;
          this.pitch = damp(this.pitch, this._preOtPitch || 0.32, 5.2, dt);
        }
        if (player.state === 'FLYING_SWALLOW') {
          desiredFov = 60;
        }
      }

      this.dist = damp(this.dist, desiredDist, player.cameraEvent && player.cameraEvent.mode === 'ot' ? 5.2 : 7.5, dt);
      this.fovKick = damp(this.fovKick, 0, 16.0, dt);
      this.fov = damp(this.fov, desiredFov + this.fovKick, 10.5, dt);

      this.targetPos[0] = damp(this.targetPos[0], focusX, 16.0, dt);
      this.targetPos[1] = damp(this.targetPos[1], focusY, 14.0, dt);
      this.targetPos[2] = damp(this.targetPos[2], focusZ, 16.0, dt);

      const cp = Math.cos(this.pitch);
      const sp = Math.sin(this.pitch);
      let ex = this.targetPos[0] + Math.sin(this.yaw) * cp * this.dist;
      let ey = Math.max(0.65, this.targetPos[1] + sp * this.dist);
      let ez = this.targetPos[2] + Math.cos(this.yaw) * cp * this.dist;

      // Keep camera safely inside the 4 fortress dojo walls!
      ex = clamp(ex, -20.6, 20.6);
      ez = clamp(ez, -20.6, 20.6);

      // Punchy NG2 Multi-Axis Kinetic Impact Camera Shake (eye + look-target recoil whip!)
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
        this.shakePhase += dt * 78.0;
        const env = this.shakeTime / Math.max(0.01, this.shakeDuration);
        const s = (env * 0.45 + env * env * 0.55) * this.shakeIntensity * 1.48;
        const oscX = Math.sin(this.shakePhase * 1.13) * 0.65 + (Math.random() - 0.5) * 0.9;
        const oscY = Math.cos(this.shakePhase * 1.47) * 0.72 + (Math.random() - 0.5) * 0.9;
        const oscZ = Math.sin(this.shakePhase * 0.89 + 1.4) * 0.55 + (Math.random() - 0.5) * 0.8;
        ex += oscX * s * 0.72;
        ey = Math.max(0.45, ey + oscY * s * 0.68);
        ez += oscZ * s * 0.72;
        // Also kick look-target slightly so horizon punches viscerally!
        this.targetPos[0] += oscX * s * 0.28;
        this.targetPos[1] += oscY * s * 0.26;
        this.targetPos[2] += oscZ * s * 0.28;
      }

      this.eyePos[0] = ex;
      this.eyePos[1] = ey;
      this.eyePos[2] = ez;
    }
  }

  // ==================== GAME BOOTSTRAP ====================
  function bootstrap() {
    const canvas = document.getElementById('game-canvas');
    const renderer = new NG2.GLRenderer(canvas);
    const meshes = NG2.Geometry.createMeshLibrary(renderer);
    const arena = new MoonlitDojoArena();

    const input = new NG2.InputManager(canvas);
    const sound = new NG2.SoundEngine();
    const vfx = new NG2.VFXSystem();
    const essence = new NG2.EssenceSystem();
    const projectiles = new NG2.ProjectileSystem();
    const player = new NG2.Player();
    const director = new NG2.CombatDirector();
    const camera = new CombatCamera();

    let showHitboxes = false;
    let slowMo = false;
    let hitstopFrames = 0;
    // Immersive Fullscreen + Landscape Orientation Lock helper (Android / iPad / iPhone Safari / WeChat aware!)
    const fsToastEl = document.getElementById('fs-toast');
    let fsToastTimer = null;
    function showFsToast(msg, ms = 4200) {
      if (!fsToastEl) return;
      fsToastEl.textContent = msg;
      fsToastEl.classList.add('visible');
      if (fsToastTimer) clearTimeout(fsToastTimer);
      fsToastTimer = setTimeout(() => fsToastEl.classList.remove('visible'), ms);
    }

    const isStandalonePWA =
      (window.matchMedia && window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isWeChat = /MicroMessenger/i.test(navigator.userAgent);

    function getFullscreenElement() {
      return document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement || null;
    }

    function syncFullscreenButtons() {
      const isFs = !!getFullscreenElement() || isStandalonePWA;
      const b1 = document.getElementById('btn-mob-fullscreen');
      const b2 = document.getElementById('btn-title-fullscreen');
      if (b1) b1.textContent = getFullscreenElement() ? '✕ 退全屏' : '⛶ 全屏';
      if (b2) b2.textContent = getFullscreenElement() ? '✕ 退出全屏' : (isStandalonePWA ? '✅ 已处于全屏应用模式' : '⛶ 全屏横屏模式');
      renderer.resize();
    }

    async function lockLandscapeSafe() {
      try {
        if (screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape');
          return true;
        }
      } catch (_) {
        try {
          if (screen.orientation && typeof screen.orientation.lock === 'function') {
            await screen.orientation.lock('landscape-primary');
            return true;
          }
        } catch (_) {}
      }
      return false;
    }

    async function enterMobileImmersiveLandscape(toggle = false, userClickedFsBtn = false) {
      const curFs = getFullscreenElement();
      if (toggle && curFs) {
        try {
          if (document.exitFullscreen) await document.exitFullscreen();
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
          else if (document.mozCancelFullScreen) document.mozCancelFullScreen();
        } catch (_) {}
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
        syncFullscreenButtons();
        return;
      }

      if (isStandalonePWA) {
        await lockLandscapeSafe();
        window.scrollTo(0, 1);
        renderer.resize();
        if (userClickedFsBtn) showFsToast('已处于独立全屏应用模式，横持手机即可沉浸横屏游玩！', 2800);
        return;
      }

      const targets = [document.documentElement, document.body];
      let entered = !!curFs;
      if (!entered) {
        for (const el of targets) {
          if (!el) continue;
          try {
            if (typeof el.requestFullscreen === 'function') {
              try {
                await el.requestFullscreen({ navigationUI: 'hide' });
              } catch (_) {
                await el.requestFullscreen();
              }
              entered = !!getFullscreenElement();
              if (entered) break;
            } else if (typeof el.webkitRequestFullscreen === 'function') {
              el.webkitRequestFullscreen();
              entered = true;
              break;
            } else if (typeof el.mozRequestFullScreen === 'function') {
              el.mozRequestFullScreen();
              entered = true;
              break;
            } else if (typeof el.msRequestFullscreen === 'function') {
              el.msRequestFullscreen();
              entered = true;
              break;
            }
          } catch (_) {}
        }
      }

      if (entered) {
        await lockLandscapeSafe();
        setTimeout(() => renderer.resize(), 120);
        setTimeout(() => renderer.resize(), 360);
        syncFullscreenButtons();
        return;
      }

      // Native Fullscreen API blocked or unsupported (e.g. iPhone Safari tab or WeChat in-app browser!)
      window.scrollTo(0, 1);
      renderer.resize();
      if (userClickedFsBtn) {
        if (isWeChat) {
          showFsToast('微信内置浏览器不支持网页全屏：请点右上角「··· → 在默认浏览器打开」，即可全屏横屏或安装到桌面！', 5200);
        } else if (isIOS) {
          showFsToast('iPhone 浏览器禁止网页按钮直接隐藏地址栏：请点 Safari 底部「分享 → 添加到主屏幕」，从桌面 NG2 图标打开即可真全屏（无地址栏）！', 5800);
        } else {
          showFsToast('当前浏览器未开放网页全屏：建议用 Chrome / Edge 打开并点击「安装到手机桌面」，即可全屏横屏！', 4800);
        }
      }
    }

    document.addEventListener('fullscreenchange', () => {
      if (getFullscreenElement() && input.platformMode === 'MOBILE') lockLandscapeSafe();
      syncFullscreenButtons();
      setTimeout(() => renderer.resize(), 160);
    });
    document.addEventListener('webkitfullscreenchange', () => {
      if (getFullscreenElement() && input.platformMode === 'MOBILE') lockLandscapeSafe();
      syncFullscreenButtons();
      setTimeout(() => renderer.resize(), 160);
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => { window.scrollTo(0, 1); renderer.resize(); }, 120);
      setTimeout(() => renderer.resize(), 380);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => renderer.resize());
    }

    // Register Offline PWA Service Worker + Native Install Prompt (Android Chrome/Edge & iOS Safari guidance)
    let deferredInstallPrompt = null;
    const pwaInstallBtn = document.getElementById('btn-install-pwa');
    const pwaStatusEl = document.getElementById('pwa-status-text');

    const updatePwaStatus = (offlineReady) => {
      if (!pwaStatusEl) return;
      if (offlineReady) {
        pwaStatusEl.classList.add('ready');
        if (isStandalonePWA) {
          pwaStatusEl.textContent = '✅ 全屏应用模式 · 已完成离线缓存，断网也可随时游玩！';
        } else if (isIOS) {
          pwaStatusEl.textContent = '✅ 已支持断网离线游玩 · 🍎 iPhone 点浏览器「分享 → 添加到主屏幕」即可去地址栏全屏游玩';
        } else {
          pwaStatusEl.textContent = '✅ 已支持断网离线游玩 · 添加到手机桌面即可隐藏地址栏横屏全屏启动';
        }
      } else if (location.protocol === 'file:') {
        pwaStatusEl.textContent = '本地文件模式运行中（部署至 HTTPS 网页后自动开启手机全屏安装与断网离线游玩）';
      }
    };

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        if (reg.active) updatePwaStatus(true);
        navigator.serviceWorker.ready.then(() => updatePwaStatus(true));
      }).catch(() => {
        if (pwaStatusEl) pwaStatusEl.textContent = '离线缓存注册受限（仍可正常在线游玩）';
      });
    } else {
      updatePwaStatus(false);
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (pwaInstallBtn && !isStandalonePWA) {
        pwaInstallBtn.classList.remove('hidden');
      }
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (pwaInstallBtn) pwaInstallBtn.classList.add('hidden');
      updatePwaStatus(true);
    });

    pwaInstallBtn?.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try { await deferredInstallPrompt.userChoice; } catch (_) {}
      deferredInstallPrompt = null;
      pwaInstallBtn.classList.add('hidden');
    });

    // Mobile Fullscreen toggle buttons + Portrait landscape hint buttons
    document.getElementById('btn-mob-fullscreen')?.addEventListener('click', () => {
      enterMobileImmersiveLandscape(true, true);
    });
    document.getElementById('btn-title-fullscreen')?.addEventListener('click', () => {
      enterMobileImmersiveLandscape(true, true);
    });
    const rotateHint = document.getElementById('rotate-hint');
    document.getElementById('btn-rotate-fullscreen')?.addEventListener('click', () => {
      enterMobileImmersiveLandscape(false, true);
    });
    document.getElementById('btn-rotate-dismiss')?.addEventListener('click', () => {
      rotateHint?.classList.add('dismissed');
    });
    syncFullscreenButtons();

    let started = false;
    let gameOverTriggered = false;

    const hud = new NG2.HUDController({
      onSetDifficulty(diffId) {
        director.setDifficulty(diffId);
      },
      onSetMode(mode) {
        director.mode = mode;
        if (mode === 'TRAINING') {
          director.startTrainingMode(player, essence, vfx);
          hud._syncSandboxAI('PASSIVE');
        } else if (mode === 'WAVE') {
          director.aiMode = 'ACTIVE';
          hud._syncSandboxAI('ACTIVE');
          if (director.getAliveCount() === 0) {
            director.startWave(director.wave, player, essence, vfx);
          }
        } else {
          director.aiMode = 'ACTIVE';
          hud._syncSandboxAI('ACTIVE');
        }
      },
      onSetAIMode(aiMode) {
        director.aiMode = aiMode;
      },
      onSetPlatformMode(mode) {
        input.setPlatformMode(mode);
        hud.resetMobileControlsVisual();
        player.showTech(
          mode === 'MOBILE' ? '已切换：手机触屏模式' : '已切换：电脑模式',
          mode === 'MOBILE' ? '左摇杆移动 · 滑动屏幕转视角 · 右侧ABXY + 防御/风驱/忍法独立键' : '支持 Xbox/DualSense 手柄与键鼠切换',
          '#6ee7ff'
        );
      },
      onSetInputMode(mode) {
        input.setInputMode(mode);
        player.showTech(
          mode === 'KEYBOARD' ? '已切换：键鼠模式' : '已切换：手柄模式',
          mode === 'KEYBOARD' ? 'WASD移动 · 左右键斩击 · Shift防御/里风 · F风驱/断头摔' : '左摇杆移动 · X/Y斩击 · RT防御/里风 · X+A风驱/断头摔',
          '#6ee7ff'
        );
      },
      onStartGame(mode) {
        sound.unlock(true);
        sound.startBgmIfEnabled();
        input.suppressHeldButtons(12);
        started = true;
        gameOverTriggered = false;
        director.mode = mode;
        player.reset();
        vfx.clearAll();
        essence.clear();
        projectiles.clear();
        director.clearEnemies();
        camera.snapBehind(player.yaw);

        if (mode === 'WAVE') {
          director.aiMode = 'ACTIVE';
          director.startWave(1, player, essence, vfx);
        } else if (mode === 'TRAINING') {
          director.startTrainingMode(player, essence, vfx);
        } else {
          director.aiMode = 'ACTIVE';
          director.spawnEnemy('katana', player.pos, essence, player);
          director.spawnEnemy('katana', player.pos, essence, player);
          director.spawnEnemy('is', player.pos, essence, player);
          director.spawnEnemy('claw', player.pos, essence, player);
          essence.spawn(player.pos[0] - 2.2, 1.0, player.pos[2] - 2.2, 'yellow');
          essence.spawn(player.pos[0] + 2.2, 1.0, player.pos[2] - 2.2, 'yellow');
        }
        if (input.platformMode === 'PC' && input.inputMode === 'KEYBOARD') {
          input.requestPointerLock();
        } else {
          input.exitPointerLock();
          if (input.platformMode === 'MOBILE') {
            enterMobileImmersiveLandscape(false);
          }
        }
      },
      onRestart() {
        sound.unlock(true);
        sound.startBgmIfEnabled();
        input.suppressHeldButtons(12);
        gameOverTriggered = false;
        player.reset();
        vfx.clearAll();
        essence.clear();
        projectiles.clear();
        director.clearEnemies();
        if (director.mode === 'WAVE') {
          director.startWave(1, player, essence, vfx);
        } else if (director.mode === 'TRAINING') {
          director.startTrainingMode(player, essence, vfx);
        } else {
          director.spawnEnemy('katana', player.pos, essence, player);
          director.spawnEnemy('is', player.pos, essence, player);
        }
        if (input.platformMode === 'PC' && input.inputMode === 'KEYBOARD') {
          input.requestPointerLock();
        } else {
          input.exitPointerLock();
          if (input.platformMode === 'MOBILE') {
            enterMobileImmersiveLandscape(false);
          }
        }
      },
      onSpawn(kind) {
        sound.unlock();
        if (kind === 'squad') {
          ['katana', 'is', 'claw', 'bow'].forEach((t) => director.spawnEnemy(t, player.pos, essence, player));
        } else {
          director.spawnEnemy(kind, player.pos, essence, player);
        }
      },
      onAction(act) {
        if (act === 'clearEnemies') {
          director.clearEnemies();
          projectiles.clear();
        } else if (act === 'spawnEssence') {
          essence.spawn(player.pos[0] + 2.0, 1.2, player.pos[2] - 2.0, 'yellow');
          essence.spawn(player.pos[0] - 2.0, 1.2, player.pos[2] - 2.0, 'yellow');
          essence.spawn(player.pos[0], 1.2, player.pos[2] - 3.2, 'blue');
          player.showTech('精华魂已投放', '跳起落地瞬间按住 Y 触发落地吸魂 OLUT!', '#ffd84d');
        } else if (act === 'forceDelimb') {
          const t = player.findBestTarget(director.enemies, null, 20.0);
          if (t && !t.isDelimbed()) {
            t.takeDamage({ damage: 10, delimbRate: 2.5, knockback: 1.5, fromPos: player.pos, heavy: true }, player, vfx, sound);
          } else {
            const e = director.spawnEnemy('katana', player.pos, essence, player);
            e.pos[0] = player.pos[0] + Math.sin(player.yaw) * 3.0;
            e.pos[2] = player.pos[2] + Math.cos(player.yaw) * 3.0;
            e.takeDamage({ damage: 10, delimbRate: 2.5, knockback: 1.0, fromPos: player.pos, heavy: true }, player, vfx, sound);
          }
        } else if (act === 'fullHeal') {
          player.hp = player.maxHp;
          player.recoverableCap = player.maxHp;
          player.ki = player.maxKi;
          if (player.isDead()) {
            player.state = 'IDLE';
            gameOverTriggered = false;
            hud.setGameOver(false);
          }
        } else if (act === 'clearBlood') {
          vfx.clearBlood();
          player.clearBlood();
        }
      },
      onToggle(key, isOn) {
        if (key === 'godMode') player.godMode = isOn;
        else if (key === 'infiniteKi') player.infiniteKi = isOn;
        else if (key === 'hitboxes') showHitboxes = isOn;
        else if (key === 'slowMo') slowMo = isOn;
        else if (key === 'sfx') sound.setMuted(!isOn);
        else if (key === 'bgm') sound.setBgmEnabled(isOn);
        else if (key === 'rumble') input.rumbleEnabled = isOn;
      },
      onBgmVolume(v) {
        sound.setBgmVolume(v);
      },
      onTestRumble() {
        input.rumble(0.88, 0.72, 260);
        player.showTech('手柄震动测试', input.gamepadConnected ? '双马达已触发震动!' : '请先连接并按一下手柄任意键激活!', '#5ce1ff');
      },
      async onImportSFX(files, mode = 'auto') {
        const res = await sound.importLocalFiles(files, mode);
        const sum = sound.getLoadedSlotSummary();
        if (res.count > 0) {
          hud.setSfxImportStatus(`✅ 已挂载 ${sum.totalFiles} 个外部原版音频（含 ${sum.voices} 条隼龙怒吼语音，覆盖 ${sum.slots} 个槽位）！`);
          player.showTech(mode === 'ryu_voice' ? '原版隼龙语音已加载!' : '原版音效已加载!', `成功挂载 ${res.count} 个音频`, '#5cff9d');
        } else {
          hud.setSfxImportStatus('⚠ 未识别到音频文件，请选择 .wav / .ogg / .mp3 文件。');
        }
      },
      onReturnTitle() {
        started = false;
        gameOverTriggered = false;
        sound.stopBgm();
        input.exitPointerLock();
        player.reset();
        vfx.clearAll();
        essence.clear();
        projectiles.clear();
        director.clearEnemies();
        director.spawnEnemy('katana', [0, 0, -5], essence, player);
        director.spawnEnemy('is', [-4, 0, -7], essence, player);
        director.spawnEnemy('claw', [4, 0, -7], essence, player);
        essence.spawn(-2.5, 1.0, -3.0, 'yellow');
        essence.spawn(2.5, 1.0, -3.0, 'blue');
      },
      onModalOpen() {
        input.exitPointerLock();
        input.suppressHeldButtons(8);
      },
      onResumeCombat() {
        input.suppressHeldButtons(10);
      },
    });

    sound.onCustomLoaded = (summary) => {
      hud.setSfxImportStatus(`✅ 已自动加载原版战斗音频包（共 ${summary.totalFiles} 条，含 ${summary.voices} 条隼龙怒吼语音，覆盖 ${summary.slots} 个音效槽位）！`);
    };

    // Sync initial persisted platform ('PC' | 'MOBILE') & PC input mode ('GAMEPAD' | 'KEYBOARD') + bind Mobile Touch Controls!
    hud.syncPlatformMode(input.platformMode);
    hud.syncInputMode(input.inputMode);
    hud.bindMobileTouchControls(input);

    // Wire hotkeys & full Gamepad UI Navigation to HUD
    input.onFirstInteraction = () => sound.unlock(started);
    input.onToggleMoveList = () => {
      hud.toggleMoveList();
    };
    input.onToggleSandbox = () => {
      if (!started) return;
      hud.toggleSandbox();
    };
    input.onTogglePause = () => {
      if (hud.movelistOpen) hud.setMoveListOpen(false);
      else if (hud.sandboxOpen) hud.setSandboxOpen(false);
    };
    input.onGamepadUI = (action) => {
      sound.unlock(false);
      hud.handleGamepadUI(action, (s, w, m) => input.rumble(s, w, m));
    };

    // Clicking canvas during active combat locks pointer in PC KEYBOARD+MOUSE mode only!
    canvas.addEventListener('click', () => {
      sound.unlock(started);
      if (started && input.platformMode === 'PC' && input.inputMode === 'KEYBOARD' && !hud.isModalBlockingCombat() && !hud.sandboxOpen) {
        input.requestPointerLock();
      }
    });

    window.addEventListener('resize', () => renderer.resize());

    // Pre-populate a scenic preview pose behind the title screen!
    director.spawnEnemy('katana', [0, 0, -5], essence, player);
    director.spawnEnemy('is', [-4, 0, -7], essence, player);
    director.spawnEnemy('claw', [4, 0, -7], essence, player);
    essence.spawn(-2.5, 1.0, -3.0, 'yellow');
    essence.spawn(2.5, 1.0, -3.0, 'blue');

    // Expose handle for live inspection & automated testing
    global.__NG2_GAME__ = {
      renderer, player, director, essence, projectiles, vfx, input, sound, camera, hud,
    };

    // ==================== MAIN 60HZ FIXED-TIMESTEP LOOP ====================
    let lastTime = performance.now();
    let acc = 0;
    let simTime = 0;
    let fpsSmooth = 60;

    function tick(now) {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (rawDt > 0.0001) {
        fpsSmooth = lerp(fpsSmooth, 1 / rawDt, 0.08);
      }

      const wasModalOpen = hud.isModalBlockingCombat();
      const timeScale = slowMo ? 0.5 : 1.0;

      // Always poll native Gamepad UI Navigation on Title Screen / MoveList / Sandbox / GameOver!
      input.pollMenuNavigation(hud.isAnyUIOpen());

      // Re-evaluate modal state AFTER UI navigation so closing a UI on this frame immediately locks held buttons!
      const modalOpen = hud.isModalBlockingCombat();
      if (wasModalOpen && !modalOpen) {
        input.suppressHeldButtons(12);
        acc = 0;
      }

      if (!started) {
        // Gentle atmospheric title-screen camera orbit around Ryu & Black Spider Ninjas
        simTime += rawDt;
        camera.yaw = Math.sin(simTime * 0.22) * 0.55;
        camera.pitch = 0.26;
        camera.dist = 7.4;
        camera.targetPos = [0, 1.25, 0.8];
        camera.eyePos = [
          Math.sin(camera.yaw) * 7.4,
          3.1,
          0.8 + Math.cos(camera.yaw) * 7.4,
        ];
      } else if (!modalOpen) {
        acc += rawDt * timeScale;
        let steps = 0;
        while (acc >= FIXED_DT && steps < 4) {
          acc -= FIXED_DT;
          steps++;
          simTime += FIXED_DT;

          input.step(false);

          if (hitstopFrames > 0) {
            hitstopFrames--;
            vfx.update(FIXED_DT * 0.22);
            camera.update(FIXED_DT, player, input);
            continue;
          }

          player.step(FIXED_DT, input, camera.yaw, director.enemies, essence, projectiles, vfx, sound);
          if (player.hitstopRequest > 0) {
            hitstopFrames = Math.max(hitstopFrames, player.hitstopRequest);
            player.hitstopRequest = 0;
          }
          if (player.shakeRequest) {
            camera.addShake(player.shakeRequest.intensity, player.shakeRequest.duration);
            player.shakeRequest = null;
          }
          if (player.rumbleRequest) {
            input.rumble(player.rumbleRequest.strong, player.rumbleRequest.weak, player.rumbleRequest.ms);
            player.rumbleRequest = null;
          }

          director.update(FIXED_DT, player, essence, projectiles, vfx, sound);
          essence.update(FIXED_DT, player, vfx, sound);
          projectiles.update(FIXED_DT, player, director.enemies, vfx, sound, (i, d) => camera.addShake(i, d));
          vfx.update(FIXED_DT);
          camera.update(FIXED_DT, player, input);
          sound.updateCombatMusic(FIXED_DT, director.getAliveCount() > 0 && !player.isDead(), Math.min(1, director.getAliveCount() / 6));

          if (player.isDead() && !gameOverTriggered) {
            gameOverTriggered = true;
            setTimeout(() => {
              if (player.isDead()) hud.setGameOver(true, player);
            }, 1300);
          }
        }
      } else {
        input.step(true);
      }

      // ==================== RENDER 3D SCENE (Sub-frame 120Hz/144Hz interpolated!) ====================
      const renderAlpha = (started && !modalOpen && hitstopFrames === 0) ? clamp(acc / FIXED_DT, 0, 1) : 1.0;
      renderer.resize();
      renderer.beginFrame(camera.eyePos, camera.targetPos, camera.fov, player.pos, simTime);

      arena.render(renderer, meshes, simTime);
      player.render(renderer, meshes, rawDt, simTime, renderAlpha);
      for (let i = 0; i < director.enemies.length; i++) {
        director.enemies[i].render(renderer, meshes, rawDt, simTime, renderAlpha);
      }
      essence.render(renderer, meshes, simTime);
      projectiles.render(renderer, meshes, simTime);
      vfx.render(renderer, meshes, showHitboxes);

      renderer.endFrame();

      hud.update(player, director, essence, projectiles, input, fpsSmooth);
      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})(window);

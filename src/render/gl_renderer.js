/**
 * NG2 Rebuilt - High-Definition WebGL2 3D Action Renderer (Next-Gen Lighting & Blood Shader)
 * Features:
 * - 2048x2048 Directional 16-tap Rotated Poisson PCF Shadow Mapping
 * - ACES Filmic Tone Mapping + Rich Dark Midnight Contrast (Zero Washed-Out White!)
 * - Up to 16 Dynamic Point Lights (Fire Braziers, Lanterns, UT Aura, Blade Glints, Explosions)
 * - Procedural Material Normal Perturbation:
 *     0: Sculpted Armor/Cloth/Steel + Dynamic 3D Object-Space Wet Blood-Stain Shader!
 *     1: Rain-Slicked Dark Basalt Courtyard Flagstones with Wet Reflective Puddles & Gold Clan Seal
 *     2: Chiseled Ishigaki Fortress Stone Masonry with Moss & Recessed Mortar
 *     3: Dark Aged Kyoto Castle Charcoal-Plaster & Timber Grain
 *     4: Corrugated Kawara Clay Roof Tiles with Moonlit Specular Ribs
 * - Dramatic Harvest-Moon Night Sky with Drifting Clouds & Distant Castle Mountains
 * - Glossy Specular Floor & Wall Blood Decals + Velocity-Stretched Arterial Blood Streaks
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});
  const { Mat4, Vec3 } = NG2.Math;

  const SHADOW_SIZE = 2048;
  const MAX_LIGHTS = 16;

  // ==================== SHADERS ====================
  const SHADOW_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  uniform mat4 uLightVP;
  uniform mat4 uModel;
  void main() {
    gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
  }`;

  const SHADOW_FS = `#version 300 es
  precision highp float;
  void main() {}`;

  const LIT_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNorm;
  layout(location=2) in vec2 aUv;

  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform mat3 uNormalMat;
  uniform mat4 uLightVP;

  out vec3 vWorldPos;
  out vec3 vLocalPos;
  out vec3 vNormal;
  out vec2 vUv;
  out vec4 vLightPos;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vLocalPos = aPos;
    vNormal = normalize(uNormalMat * aNorm);
    vUv = aUv;
    vLightPos = uLightVP * wp;
    gl_Position = uViewProj * wp;
  }`;

  const LIT_FS = `#version 300 es
  precision highp float;
  precision highp int;
  precision highp sampler2DShadow;

  in vec3 vWorldPos;
  in vec3 vLocalPos;
  in vec3 vNormal;
  in vec2 vUv;
  in vec4 vLightPos;

  uniform vec3 uCamPos;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;
  uniform vec4 uBaseColor;     // rgb + alpha
  uniform vec3 uEmissive;
  uniform vec4 uRimColor;      // rgb + strength
  uniform vec2 uMetalRough;    // x = metallic, y = roughness
  uniform int uMatMode;        // 0=char/obj, 1=wet stone floor, 2=ishigaki stone, 3=dark castle wall, 4=kawara roof
  uniform vec4 uBloodStain;    // x=amount(0..1), y=seed, z=wetGloss, w=isBlade(0/1)
  uniform vec4 uTexParams;     // x=useTex(0/1), y=scaleU, z=scaleV, w=directAlbedo(0/1)
  uniform vec2 uSurfParams;    // x=normalStrength, y=subsurfaceScatter(0..1)
  uniform float uTime;

  uniform int uPointCount;
  uniform vec4 uPointPos[${MAX_LIGHTS}];   // xyz = pos, w = radius
  uniform vec4 uPointColor[${MAX_LIGHTS}]; // rgb = color, w = intensity

  uniform sampler2DShadow uShadowMap;
  uniform sampler2D uAlbedoMap;
  uniform sampler2D uNormalMap;

  out vec4 outColor;

  // Screen-space tangent-frame (TBN) for razor-sharp per-pixel normal mapping on ANY UV-mapped sculpted mesh!
  mat3 cotangentFrame(vec3 N, vec3 p, vec2 uv) {
    vec3 dp1 = dFdx(p);
    vec3 dp2 = dFdy(p);
    vec2 duv1 = dFdx(uv);
    vec2 duv2 = dFdy(uv);
    vec3 dp2perp = cross(dp2, N);
    vec3 dp1perp = cross(N, dp1);
    vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
    vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
    float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-6);
    return mat3(T * invmax, B * invmax, N);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0,0,0));
    float n100 = hash31(i + vec3(1,0,0));
    float n010 = hash31(i + vec3(0,1,0));
    float n110 = hash31(i + vec3(1,1,0));
    float n001 = hash31(i + vec3(0,0,1));
    float n101 = hash31(i + vec3(1,0,1));
    float n011 = hash31(i + vec3(0,1,1));
    float n111 = hash31(i + vec3(1,1,1));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = p * 2.07 + vec2(17.1, 31.4);
      a *= 0.5;
    }
    return v;
  }

  // Organic 3D Object-Space Blood Splatter Mask (sticks to Ryu's armor, skin, cloth & Dragon Sword!)
  float bloodSplatterMask(vec3 lp, float seed, float amount, float isBlade) {
    if (amount <= 0.005) return 0.0;
    vec3 sp = lp * (isBlade > 0.5 ? vec3(16.0, 5.5, 18.0) : vec3(11.0, 11.0, 11.0)) + vec3(seed * 7.3, seed * 3.1, seed * 5.7);
    float macro = noise3(sp * 0.72);
    float med   = noise3(sp * 2.15 + vec3(4.2, -2.1, 1.7));
    float drops = noise3(sp * 5.80 + vec3(-3.3, 6.4, 2.9));

    if (isBlade > 0.5) {
      // Blade coats from tip/cutting-edge downward with razor crimson streaks!
      float tipBias = smoothstep(0.08, 1.15, lp.y) * 0.42;
      float edgeBias = smoothstep(-0.015, 0.024, lp.z) * 0.24;
      float field = macro * 0.55 + med * 0.32 + drops * 0.13 + tipBias + edgeBias;
      float thresh = mix(1.18, 0.22, clamp(amount, 0.0, 1.0));
      return smoothstep(thresh - 0.07, thresh + 0.05, field);
    }

    // Body/Armor/Mask: organic clustered arterial splashes + fine spatter mist
    float splashField = macro * 0.58 + med * 0.30 + drops * 0.12;
    float fineMist = smoothstep(0.76 - amount * 0.26, 0.84 - amount * 0.24, drops) * 0.75;
    float thresh = mix(0.92, 0.28, clamp(amount, 0.0, 1.0));
    float mainMask = smoothstep(thresh - 0.06, thresh + 0.04, splashField);
    return clamp(max(mainMask, fineMist * smoothstep(0.08, 0.35, amount)), 0.0, 1.0);
  }

  // Smooth 12-tap Poisson-disk PCF Shadow Mapping
  float calcShadow(vec4 lp, vec3 N, vec3 L) {
    vec3 proj = lp.xyz / lp.w * 0.5 + 0.5;
    if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.999) {
      return 1.0;
    }
    float bias = max(0.0014 * (1.0 - dot(N, L)), 0.00055);
    float texel = 1.0 / ${SHADOW_SIZE}.0;
    vec2 disk[12] = vec2[12](
      vec2(-0.326, -0.406), vec2(-0.840, -0.074), vec2(-0.696,  0.457),
      vec2(-0.203,  0.621), vec2( 0.962, -0.195), vec2( 0.473, -0.480),
      vec2( 0.519,  0.767), vec2( 0.185, -0.893), vec2( 0.507,  0.064),
      vec2( 0.896,  0.412), vec2(-0.322, -0.933), vec2(-0.792, -0.598)
    );
    float sum = 0.0;
    float spread = 1.65 * texel;
    for (int i = 0; i < 12; i++) {
      sum += texture(uShadowMap, vec3(proj.xy + disk[i] * spread, proj.z - bias));
    }
    return sum / 12.0;
  }

  vec3 acesToneMap(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(uLightDir);

    vec3 albedo = uBaseColor.rgb;
    vec3 emissive = uEmissive;
    float metallic = uMetalRough.x;
    float rough = clamp(uMetalRough.y, 0.06, 0.98);
    vec4 rimCol = uRimColor;
    float wetPuddle = 0.0;

    // ==================== MATERIAL MODE 1: RAIN-SLICKED DARK BASALT DOJO FLOOR ====================
    if (uMatMode == 1) {
      vec2 p = vWorldPos.xz;
      float r = length(p);
      // Staggered ashlar Japanese slate flagstones
      vec2 grid = p * 0.58;
      float rowId = floor(grid.y);
      grid.x += mod(rowId, 2.0) * 0.5;
      vec2 tileId = floor(grid);
      vec2 tileUv = fract(grid);

      float edgeX = min(tileUv.x, 1.0 - tileUv.x);
      float edgeY = min(tileUv.y, 1.0 - tileUv.y);
      float minEdge = min(edgeX, edgeY);
      float seam = smoothstep(0.018, 0.052, minEdge);

      float tileVar = hash21(tileId);
      float micro = fbm2(p * 2.8);
      float fine = noise2(p * 14.0);

      // Deep wet midnight basalt stone (high-contrast obsidian slate, zero pale washout!)
      vec3 darkSlate = vec3(0.013, 0.017, 0.028);
      vec3 midSlate  = vec3(0.032, 0.040, 0.058);
      vec3 stone = mix(darkSlate, midSlate, tileVar * 0.65 + micro * 0.35);
      stone += (fine - 0.5) * 0.010;
      // Subtle deep moss & moisture in mortar crevices
      vec3 mortarCol = vec3(0.005, 0.011, 0.009);
      stone = mix(mortarCol, stone, seam);

      // Carved sacred Dragon Shrine battle circles & cardinal inlays
      float ringOuter = 1.0 - smoothstep(0.05, 0.14, abs(r - 15.5));
      float ringMid   = 1.0 - smoothstep(0.04, 0.11, abs(r - 7.8));
      float ringInner = 1.0 - smoothstep(0.03, 0.09, abs(r - 2.6));
      float ringBound = 1.0 - smoothstep(0.08, 0.24, abs(r - 20.6));
      float crossLines = (1.0 - smoothstep(0.03, 0.09, min(abs(p.x), abs(p.y)))) * step(2.6, r) * step(r, 20.6);
      float diagLines  = (1.0 - smoothstep(0.03, 0.09, min(abs(p.x - p.y), abs(p.x + p.y)) * 0.707)) * step(7.8, r) * step(r, 15.5);

      float goldMarks = max(max(ringOuter * 0.75, ringMid * 0.65), max(ringInner * 0.85, max(crossLines * 0.45, diagLines * 0.35)));
      vec3 antiqueGold = vec3(0.36, 0.21, 0.028);
      vec3 shrineRed   = vec3(0.42, 0.016, 0.020);
      albedo = mix(stone, antiqueGold, goldMarks * 0.76 * seam);
      albedo = mix(albedo, shrineRed, ringBound * 0.84);
      metallic = mix(0.06, 0.68, goldMarks * 0.70);

      // Rain-slicked puddles gleaming darkly with moonlight & orange brazier firelight!
      float puddleField = fbm2(p * 0.18 + vec2(3.7, -2.1));
      wetPuddle = smoothstep(0.57, 0.73, puddleField) * seam;
      albedo *= mix(1.0, 0.56, wetPuddle);
      rough = mix(mix(0.74, 0.42, micro), 0.09, wetPuddle);

      // Procedural flagstone bevel & micro-grain normal perturbation
      float bx = (smoothstep(0.0, 0.08, tileUv.x) - smoothstep(0.92, 1.0, tileUv.x));
      float bz = (smoothstep(0.0, 0.08, tileUv.y) - smoothstep(0.92, 1.0, tileUv.y));
      vec2 grad = vec2(
        (tileUv.x < 0.08 ? -1.0 : (tileUv.x > 0.92 ? 1.0 : 0.0)) * (1.0 - bx),
        (tileUv.y < 0.08 ? -1.0 : (tileUv.y > 0.92 ? 1.0 : 0.0)) * (1.0 - bz)
      ) * 0.24;
      vec2 ripple = vec2(noise2(p * 9.0) - 0.5, noise2(p * 9.0 + vec2(5.2, 1.3)) - 0.5) * mix(0.14, 0.02, wetPuddle);
      N = normalize(vec3(grad.x + ripple.x, 1.0, grad.y + ripple.y));
    }
    // ==================== MATERIAL MODE 2: ISHIGAKI CASTLE STONE FOUNDATION ====================
    else if (uMatMode == 2) {
      vec2 wp = abs(N.x) > 0.5 ? vWorldPos.zy : vWorldPos.xy;
      vec2 st = vec2(wp.x * 0.72, wp.y * 1.15);
      st.x += mod(floor(st.y), 2.0) * 0.45;
      vec2 id = floor(st);
      vec2 uv = fract(st);
      float seam = smoothstep(0.03, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
      float v = hash21(id);
      float gr = fbm2(wp * 2.5);
      vec3 cStone = mix(vec3(0.028, 0.034, 0.048), vec3(0.068, 0.076, 0.098), v * 0.6 + gr * 0.4);
      // Damp moss gradient near ground base
      float moss = smoothstep(1.1, 0.05, vWorldPos.y) * smoothstep(0.35, 0.75, fbm2(wp * 1.4));
      cStone = mix(cStone, vec3(0.016, 0.062, 0.024), moss * 0.72);
      albedo = mix(vec3(0.007, 0.009, 0.013), cStone, seam);
      rough = mix(0.90, 0.64, gr);
      vec3 bump = vec3((noise2(wp * 6.0) - 0.5) * 0.22, (noise2(wp * 6.0 + 4.1) - 0.5) * 0.22, 0.0);
      N = normalize(N + bump);
    }
    // ==================== MATERIAL MODE 3: DARK AGED KYOTO CASTLE WALL ====================
    else if (uMatMode == 3) {
      vec2 wp = abs(N.x) > 0.5 ? vWorldPos.zy : vWorldPos.xy;
      float plaster = fbm2(wp * 1.6);
      float streaks = fbm2(vec2(wp.x * 2.8, wp.y * 0.35));
      // Deep moody dark charcoal-slate plaster (dramatic contrast, zero bright white glare!)
      vec3 baseWall = albedo * mix(0.72, 1.15, plaster);
      // Weathering & damp rain streaks from roof eaves
      baseWall *= mix(0.68, 1.0, smoothstep(0.15, 0.85, streaks));
      baseWall *= mix(0.75, 1.0, smoothstep(2.2, 5.2, vWorldPos.y));
      albedo = baseWall;
      rough = mix(0.86, 0.66, plaster);
      N = normalize(N + vec3((plaster - 0.5) * 0.12, (streaks - 0.5) * 0.10, 0.0));
    }
    // ==================== MATERIAL MODE 4: CORRUGATED KAWARA CLAY ROOF TILES ====================
    else if (uMatMode == 4) {
      vec2 wp = abs(N.x) > 0.45 ? vWorldPos.zy : vWorldPos.xy;
      float rib = sin(wp.x * 16.0);
      float course = fract(wp.y * 2.6);
      float ribMask = rib * 0.5 + 0.5;
      albedo = albedo * mix(0.62, 1.22, ribMask) * mix(0.72, 1.05, smoothstep(0.0, 0.18, course));
      rough = mix(0.42, 0.22, ribMask);
      metallic = 0.32;
      N = normalize(N + vec3(cos(wp.x * 16.0) * 0.28, 0.0, 0.0));
    }
    // ==================== MATERIAL MODE 0: HIGH-DEF TEXTURED CHARACTER / ARMOR / SKIN + DYNAMIC WET BLOOD ====================
    else {
      if (uTexParams.x > 0.5) {
        vec2 tuv = vUv * uTexParams.yz;
        vec3 texLin = pow(max(texture(uAlbedoMap, tuv).rgb, vec3(0.001)), vec3(2.2));
        if (uTexParams.w > 0.5) {
          // Direct multi-color albedo texture (Ryu Face, Enemy Face, Human Skin, Crimson Silk Katana Hilt!)
          albedo = texLin * albedo;
        } else {
          // High-contrast material detail map (Carbon Kevlar Weave, Brushed Steel, Ribbed Bodysuit, Twill Cloth!)
          float texLum = dot(texLin, vec3(0.299, 0.587, 0.114));
          albedo = albedo * mix(0.45, 1.85, clamp(texLum * 2.2, 0.0, 1.0));
        }
        // True Tangent-Space Normal Map perturbation!
        vec3 mapN = texture(uNormalMap, tuv).xyz * 2.0 - 1.0;
        mapN.xy *= uSurfParams.x;
        mat3 TBN = cotangentFrame(N, vWorldPos, tuv);
        N = normalize(TBN * normalize(mapN));
      } else {
        float microGrain = noise3(vLocalPos * 28.0);
        rough = clamp(rough + (microGrain - 0.5) * 0.08, 0.05, 0.96);
        albedo *= (0.94 + microGrain * 0.12);
      }

      // Dynamic 3D Object-Space Blood Stain Coating (Ryu's bare arms, suit, gauntlets, mask & Dragon Sword!)
      if (uBloodStain.x > 0.005) {
        float stain = bloodSplatterMask(vLocalPos, uBloodStain.y, uBloodStain.x, uBloodStain.w);
        if (stain > 0.01) {
          float core = smoothstep(0.25, 0.85, stain);
          vec3 darkClot = vec3(0.11, 0.002, 0.004);
          vec3 freshRed = vec3(0.50, 0.008, 0.012);
          vec3 bloodCol = mix(darkClot, freshRed, core);
          albedo = mix(albedo, bloodCol, stain * 0.95);
          rough = mix(rough, 0.08, stain * clamp(uBloodStain.z, 0.6, 1.0));
          metallic = mix(metallic, 0.10, stain * 0.75);
          emissive += vec3(0.065, 0.002, 0.003) * stain * uBloodStain.x;
          rimCol = mix(rimCol, vec4(0.98, 0.05, 0.08, max(rimCol.a, 0.62)), stain * 0.72);
        }
      }
    }

    // ==================== LIGHTING EQUATION (TRUE PBR F0 + HIGH-CONTRAST CINEMATIC SHADING) ====================
    // Deep midnight hemisphere ambient (rich obsidian shadows, ZERO washed-out grey lift!)
    float hemi = N.y * 0.5 + 0.5;
    vec3 ambient = mix(vec3(0.016, 0.012, 0.024), vec3(0.044, 0.066, 0.132), hemi) * albedo;

    // Physically-based Schlick-Fresnel F0 (dielectrics = 0.04, metals = albedo -> kills all white plastic glare!)
    float NdotV = max(dot(N, V), 0.001);
    vec3 F0 = mix(vec3(0.04), albedo, metallic);
    float smoothness = 1.0 - rough;
    float specPow = mix(10.0, 220.0, smoothness * smoothness);
    float specNorm = (specPow + 8.0) / 25.13274; // Energy-conserving specular normalization

    // Directional Harvest Moonlight + Crisp 12-tap PCF Shadows
    float NdotL = max(dot(N, L), 0.0);
    float shadow = calcShadow(vLightPos, N, L);
    vec3 H = normalize(L + V);
    float HdotV = max(dot(H, V), 0.0);
    vec3 F = F0 + (vec3(1.0) - F0) * pow(max(0.0, 1.0 - HdotV), 5.0);
    float specLobe = pow(max(dot(N, H), 0.0), specPow) * specNorm * 0.24;
    vec3 specTerm = F * min(specLobe, 2.2) * NdotL;
    vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);

    vec3 direct = (kD * albedo * NdotL + specTerm) * uLightColor * (0.06 + 0.94 * shadow);

    // Living Human Skin Subsurface Scattering Wrap (warm fleshy translucency on bare arms & face!)
    if (uSurfParams.y > 0.01) {
      float wrapDiff = max(0.0, (dot(N, L) + 0.45) / 1.45);
      float sssBand = pow(max(0.0, wrapDiff - NdotL), 1.40);
      direct += albedo * vec3(0.95, 0.28, 0.14) * sssBand * uSurfParams.y * uLightColor * (0.28 + 0.72 * shadow);
      ambient += albedo * vec3(0.09, 0.032, 0.020) * uSurfParams.y;
    }

    // Controlled dark-mirror moon reflection in rain-slicked courtyard puddles (NEVER blown-out white!)
    if (wetPuddle > 0.01) {
      vec3 R = reflect(-V, N);
      float moonRefl = pow(max(dot(R, L), 0.0), 64.0) * 0.42 + pow(max(dot(R, L), 0.0), 10.0) * 0.05;
      vec3 skyRefl = mix(vec3(0.02, 0.04, 0.11), vec3(0.16, 0.025, 0.04), clamp(1.0 - R.y * 2.5, 0.0, 1.0));
      float fresW = pow(max(0.0, 1.0 - NdotV), 4.0);
      direct += (skyRefl * (0.25 + 0.75 * fresW) + uLightColor * moonRefl * shadow) * wetPuddle * 0.42;
    }

    // Subtle deep indigo-crimson opposite bounce so character silhouettes separate crisply from dark stone
    vec3 fillDir = normalize(vec3(-L.x, 0.28, -L.z));
    float fillNdotL = max(dot(N, fillDir), 0.0);
    vec3 fill = albedo * vec3(0.06, 0.04, 0.12) * fillNdotL * 0.30;

    // Up to 16 Dynamic Point Lights (Rich Warm Fire Pools — Properly F0-Weighted & NdotL-Gated, Zero Whiteout!)
    vec3 pointAccum = vec3(0.0);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (i >= uPointCount) break;
      vec3 toL = uPointPos[i].xyz - vWorldPos;
      float d = length(toL);
      float rad = uPointPos[i].w;
      if (d < rad) {
        vec3 pL = toL / max(d, 0.001);
        float att = 1.0 - d / rad;
        att = att * att * att * uPointColor[i].w; // Crisp localized cubic falloff (prevents arena flooding!)
        float pNdotL = max(dot(N, pL), 0.0);
        if (pNdotL > 0.0) {
          vec3 pH = normalize(pL + V);
          float pHdotV = max(dot(pH, V), 0.0);
          vec3 pF = F0 + (vec3(1.0) - F0) * pow(max(0.0, 1.0 - pHdotV), 5.0);
          float pSpecLobe = pow(max(dot(N, pH), 0.0), max(specPow * 0.80, 14.0)) * specNorm * 0.18;
          vec3 pSpec = pF * min(pSpecLobe, 1.5) * pNdotL;
          vec3 pKd = (vec3(1.0) - pF) * (1.0 - metallic);
          pointAccum += (pKd * albedo * pNdotL + pSpec) * uPointColor[i].rgb * att;
        }
      }
    }

    // Crisp Controlled Ninja Gaiden Fresnel Rim Lighting (keeps shadows velvet-deep!)
    float fresnel = pow(max(0.0, 1.0 - NdotV), 3.4);
    vec3 rim = rimCol.rgb * fresnel * rimCol.a * (0.28 + 0.34 * shadow);

    vec3 col = ambient + direct + fill + pointAccum + rim + emissive;

    // Deep Midnight Prussian-Indigo Atmospheric Fog (rich depth, ZERO pale haze!)
    float dist = length(uCamPos - vWorldPos);
    float fog = 1.0 - exp(-pow(max(0.0, dist - 22.0) * 0.016, 1.8));
    vec3 fogCol = vec3(0.007, 0.012, 0.032);
    col = mix(col, fogCol, clamp(fog, 0.0, 0.78));

    // ACES Filmic Tone Mapping + sRGB Gamma + Cinematic High-Contrast S-Curve & Saturation Boost!
    col = acesToneMap(col * 0.94);
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
    vec3 sCurve = col * col * (3.0 - 2.0 * col);
    col = mix(col, sCurve, 0.34);
    col = pow(max(col, vec3(0.0)), vec3(1.06));
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = clamp(mix(vec3(luma), col, 1.38), 0.0, 1.0);

    outColor = vec4(col, uBaseColor.a);
  }`;

  // Sky Dome Shader (Dramatic Blood-Rimmed Harvest Moon, Swirling Storm Clouds & Distant Mountains)
  const SKY_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  uniform mat4 uViewProj;
  uniform vec3 uCamPos;
  out vec3 vDir;
  void main() {
    vDir = normalize(aPos);
    vec4 wp = vec4(aPos * 160.0 + uCamPos, 1.0);
    vec4 p = uViewProj * wp;
    gl_Position = p.xyww;
  }`;

  const SKY_FS = `#version 300 es
  precision highp float;
  in vec3 vDir;
  uniform vec3 uLightDir;
  uniform float uTime;
  out vec4 outColor;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x),
               mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = p * 2.04 + vec2(11.3, 23.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 horizon = vec3(0.032, 0.048, 0.140);
    vec3 zenith  = vec3(0.004, 0.008, 0.028);
    vec3 col = mix(horizon, zenith, pow(h, 0.50));

    // Iconic NG2 deep crimson-violet horizon fire-mist glow
    float mistBand = exp(-abs(d.y - 0.025) * 14.0);
    col += vec3(0.24, 0.025, 0.052) * mistBand;

    // Crisp Full Harvest Moon with controlled cobalt-silver atmospheric corona (zero sky whiteout!)
    vec3 moonDir = normalize(uLightDir);
    float mDot = dot(d, moonDir);
    float moonDisc = smoothstep(0.9945, 0.9960, mDot);
    float moonCraters = 0.84 + 0.16 * fbm(d.xz * 48.0);
    float moonHalo = pow(max(mDot, 0.0), 64.0) * 0.36 + pow(max(mDot, 0.0), 12.0) * 0.07;
    col += vec3(0.36, 0.54, 0.96) * moonHalo + vec3(0.98, 0.92, 0.78) * moonDisc * moonCraters;

    // Drifting Midnight Storm Clouds backlit by the Moon!
    if (d.y > 0.04) {
      vec2 cuv = d.xz / (d.y + 0.24) * 1.45 + vec2(uTime * 0.012, -uTime * 0.006);
      float c = fbm(cuv);
      float cloudMask = smoothstep(0.46, 0.78, c) * smoothstep(0.04, 0.22, d.y);
      float moonLit = pow(max(mDot, 0.0), 10.0);
      vec3 cloudCol = mix(vec3(0.012, 0.020, 0.054), vec3(0.24, 0.35, 0.62), moonLit * 0.78);
      col = mix(col, cloudCol, cloudMask * 0.62);
    }

    // Distant Layered Japanese Mountain Ridges
    float az = atan(d.z, d.x);
    float ridgeFar = 0.075 + 0.042 * sin(az * 4.0 + 0.5) + 0.022 * sin(az * 11.0 + 1.4) + 0.012 * cos(az * 23.0);
    float ridgeNear = 0.042 + 0.026 * sin(az * 7.0 - 1.1) + 0.014 * cos(az * 19.0);
    if (d.y < ridgeFar) {
      col = mix(vec3(0.014, 0.020, 0.048), col, smoothstep(ridgeFar - 0.008, ridgeFar, d.y));
    }
    if (d.y < ridgeNear) {
      col = mix(vec3(0.006, 0.009, 0.022), col, smoothstep(ridgeNear - 0.006, ridgeNear, d.y));
    }

    // Twinkling stars in clear upper night sky
    if (d.y > 0.16) {
      vec2 sc = floor(vec2(az * 85.0, d.y * 160.0));
      float st = hash21(sc);
      if (st > 0.993) {
        float tw = 0.55 + 0.45 * sin(uTime * 2.8 + st * 95.0);
        col += vec3(0.65, 0.80, 1.0) * tw * smoothstep(0.16, 0.42, d.y);
      }
    }

    // Cohesive cinematic sky saturation boost
    float skyLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = clamp(mix(vec3(skyLuma), col, 1.24), 0.0, 1.0);

    outColor = vec4(col, 1.0);
  }`;

  // Dynamic FX Shader (Sword Ribbons, Glow Particles, Glossy Wet Blood Decals, Velocity Blood Streaks)
  const FX_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec4 aCol;
  layout(location=2) in vec2 aUv;
  uniform mat4 uViewProj;
  out vec3 vWorldPos;
  out vec4 vCol;
  out vec2 vUv;
  void main() {
    vWorldPos = aPos;
    vCol = aCol;
    vUv = aUv;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }`;

  const FX_FS = `#version 300 es
  precision highp float;
  precision highp int;
  in vec3 vWorldPos;
  in vec4 vCol;
  in vec2 vUv;
  uniform int uMode; // 0=ribbon, 1=soft radial glow, 2=glossy wet blood pool decal, 3=velocity blood streak
  uniform vec3 uCamPos;
  uniform vec3 uLightDir;
  out vec4 outColor;

  void main() {
    vec4 c = vCol;
    if (uMode == 1) {
      vec2 d = vUv * 2.0 - 1.0;
      float r2 = dot(d, d);
      if (r2 > 1.0) discard;
      float falloff = pow(1.0 - r2, 1.75);
      c.a *= falloff;
    } else if (uMode == 2) {
      // Glossy Wet Arterial Blood Splatter Pool (jagged organic fingers + dark thick core + moonlight glint!)
      vec2 d = vUv * 2.0 - 1.0;
      float ang = atan(d.y, d.x);
      float rad = length(d);
      float fingers = 0.66 + 0.18 * sin(ang * 5.0 + 1.1) + 0.13 * cos(ang * 9.0 - 0.8) + 0.08 * sin(ang * 14.0 + 2.4);
      // Satellite droplet spots around main pool
      float dropRing = smoothstep(0.84, 0.94, sin(ang * 11.0 + 0.5) * 0.5 + 0.5) *
                       (1.0 - smoothstep(0.05, 0.11, abs(rad - (fingers + 0.12))));
      float body = 1.0 - smoothstep(fingers * 0.72, fingers, rad);
      float mask = max(body, dropRing * 0.85);
      if (mask < 0.04) discard;

      // Dark thick coagulated rim + deep glossy arterial center
      float depth = smoothstep(fingers, fingers * 0.18, rad);
      vec3 bloodCol = mix(c.rgb * 0.42, c.rgb * 1.15, depth);

      // Wet liquid moonlight specular sheen on the blood puddle!
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uLightDir);
      vec3 rippleN = normalize(vec3(sin(d.x * 9.0) * 0.14, 1.0, cos(d.y * 9.0) * 0.14));
      vec3 H = normalize(L + V);
      float wetGlint = pow(max(dot(rippleN, H), 0.0), 42.0) * 0.34 * depth;
      bloodCol += vec3(0.95, 0.38, 0.42) * wetGlint;

      c.rgb = bloodCol;
      c.a *= mask;
    } else if (uMode == 3) {
      // Tapered Ballistic Arterial Blood Streak / Ribbon!
      vec2 d = vUv * 2.0 - 1.0; // x = along streak (-1..1), y = across width (-1..1)
      float taper = sqrt(max(0.0, 1.0 - d.x * d.x));
      float across = abs(d.y) / max(0.08, taper);
      if (across > 1.0) discard;
      float alpha = pow(1.0 - across * across, 1.2) * (0.45 + 0.55 * smoothstep(-1.0, 0.4, d.x));
      // Bright fresh arterial core with darker crimson edges
      c.rgb = mix(c.rgb * 0.55, c.rgb * 1.35 + vec3(0.18, 0.01, 0.01), 1.0 - across);
      c.a *= alpha;
    }
    outColor = c;
  }`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      console.error('Shader compile error:', log, src);
      throw new Error('Shader compile failed: ' + log);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const prog = gl.createProgram();
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      console.error('Program link error:', log);
      throw new Error('Program link failed: ' + log);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  class GLRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        powerPreference: 'high-performance',
      });
      if (!gl) {
        throw new Error('WebGL2 is required to run NG2 Rebuilt.');
      }
      this.gl = gl;
      this.width = 1280;
      this.height = 720;

      // Dramatic Harvest Moonlight key direction (saturated midnight cobalt-silver contrast against fiery orange braziers!)
      this.lightDir = Vec3.normalize([0, 0, 0], [0.48, 0.68, -0.55]);
      this.lightColor = [0.64, 0.75, 1.04];

      // Matrices
      this.viewMat = Mat4.create();
      this.projMat = Mat4.create();
      this.viewProjMat = Mat4.create();
      this.lightViewMat = Mat4.create();
      this.lightProjMat = Mat4.create();
      this.lightVPMat = Mat4.create();
      this._normMat = new Float32Array(9);
      this._camPos = [0, 5, 10];
      this._camRight = [1, 0, 0];
      this._camUp = [0, 1, 0];
      this._time = 0;

      // Draw queues reset every frame
      this.opaqueQueue = [];
      this.transQueue = [];
      this.pointLights = [];
      this.decals = [];
      this.wallDecals = [];
      this.additiveVerts = [];
      this.alphaVerts = [];
      this.bloodStreakVerts = [];
      this.ribbonVerts = [];

      this._initShaders();
      this._initShadowFBO();
      this._initDynamicFXBuffer();
      this._initSkyMesh();
      this.textures = NG2.Textures ? NG2.Textures.createTextureLibrary(gl) : null;
      this.resize();
    }

    _initShaders() {
      const gl = this.gl;

      this.shadowProg = createProgram(gl, SHADOW_VS, SHADOW_FS);
      this.shadowLoc = {
        uLightVP: gl.getUniformLocation(this.shadowProg, 'uLightVP'),
        uModel: gl.getUniformLocation(this.shadowProg, 'uModel'),
      };

      this.litProg = createProgram(gl, LIT_VS, LIT_FS);
      this.litLoc = {
        uViewProj: gl.getUniformLocation(this.litProg, 'uViewProj'),
        uModel: gl.getUniformLocation(this.litProg, 'uModel'),
        uNormalMat: gl.getUniformLocation(this.litProg, 'uNormalMat'),
        uLightVP: gl.getUniformLocation(this.litProg, 'uLightVP'),
        uCamPos: gl.getUniformLocation(this.litProg, 'uCamPos'),
        uLightDir: gl.getUniformLocation(this.litProg, 'uLightDir'),
        uLightColor: gl.getUniformLocation(this.litProg, 'uLightColor'),
        uBaseColor: gl.getUniformLocation(this.litProg, 'uBaseColor'),
        uEmissive: gl.getUniformLocation(this.litProg, 'uEmissive'),
        uRimColor: gl.getUniformLocation(this.litProg, 'uRimColor'),
        uMetalRough: gl.getUniformLocation(this.litProg, 'uMetalRough'),
        uMatMode: gl.getUniformLocation(this.litProg, 'uMatMode'),
        uBloodStain: gl.getUniformLocation(this.litProg, 'uBloodStain'),
        uTexParams: gl.getUniformLocation(this.litProg, 'uTexParams'),
        uSurfParams: gl.getUniformLocation(this.litProg, 'uSurfParams'),
        uTime: gl.getUniformLocation(this.litProg, 'uTime'),
        uPointCount: gl.getUniformLocation(this.litProg, 'uPointCount'),
        uPointPos: gl.getUniformLocation(this.litProg, 'uPointPos[0]'),
        uPointColor: gl.getUniformLocation(this.litProg, 'uPointColor[0]'),
        uShadowMap: gl.getUniformLocation(this.litProg, 'uShadowMap'),
        uAlbedoMap: gl.getUniformLocation(this.litProg, 'uAlbedoMap'),
        uNormalMap: gl.getUniformLocation(this.litProg, 'uNormalMap'),
      };

      this.skyProg = createProgram(gl, SKY_VS, SKY_FS);
      this.skyLoc = {
        uViewProj: gl.getUniformLocation(this.skyProg, 'uViewProj'),
        uCamPos: gl.getUniformLocation(this.skyProg, 'uCamPos'),
        uLightDir: gl.getUniformLocation(this.skyProg, 'uLightDir'),
        uTime: gl.getUniformLocation(this.skyProg, 'uTime'),
      };

      this.fxProg = createProgram(gl, FX_VS, FX_FS);
      this.fxLoc = {
        uViewProj: gl.getUniformLocation(this.fxProg, 'uViewProj'),
        uMode: gl.getUniformLocation(this.fxProg, 'uMode'),
        uCamPos: gl.getUniformLocation(this.fxProg, 'uCamPos'),
        uLightDir: gl.getUniformLocation(this.fxProg, 'uLightDir'),
      };

      this._ptPosFlat = new Float32Array(MAX_LIGHTS * 4);
      this._ptColFlat = new Float32Array(MAX_LIGHTS * 4);
    }

    _initShadowFBO() {
      const gl = this.gl;
      this.shadowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        SHADOW_SIZE,
        SHADOW_SIZE,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

      this.shadowFBO = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _initDynamicFXBuffer() {
      const gl = this.gl;
      this.fxVao = gl.createVertexArray();
      this.fxVbo = gl.createBuffer();
      this._fxScratch = new Float32Array(9 * 36000);
      gl.bindVertexArray(this.fxVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this._fxScratch.byteLength, gl.DYNAMIC_DRAW);
      const stride = 9 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 7 * 4);
      gl.bindVertexArray(null);
    }

    _initSkyMesh() {
      const v = new Float32Array([
        -1,-1,-1,  1,-1,-1,  1, 1,-1, -1, 1,-1,
        -1,-1, 1,  1,-1, 1,  1, 1, 1, -1, 1, 1,
      ]);
      const idx = new Uint16Array([
        0,1,2, 0,2,3,  5,4,7, 5,7,6,
        4,0,3, 4,3,7,  1,5,6, 1,6,2,
        3,2,6, 3,6,7,  4,5,1, 4,1,0,
      ]);
      const gl = this.gl;
      this.skyVao = gl.createVertexArray();
      gl.bindVertexArray(this.skyVao);
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.skyIndexCount = idx.length;
    }

    createMesh(geo) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.uvs, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

      const idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);

      gl.bindVertexArray(null);
      return {
        vao,
        posBuf,
        normBuf,
        uvBuf,
        idxBuf,
        count: geo.indices.length,
        indexType: geo.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      };
    }

    /**
     * Create a dynamic GPU mesh buffer (e.g. for smooth billowing real-time 3D cloth scarves!).
     */
    createDynamicMesh(maxVerts, indices) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, maxVerts * 3 * 4, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, maxVerts * 3 * 4, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, maxVerts * 2 * 4, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

      const idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

      gl.bindVertexArray(null);
      return {
        vao, posBuf, normBuf, uvBuf, idxBuf,
        count: indices.length,
        indexType: indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      };
    }

    updateDynamicMesh(mesh, positions, normals, uvs) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, normals);
      if (uvs) {
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, uvs);
      }
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vv = window.visualViewport;
      const cssW = this.canvas.clientWidth || (vv ? vv.width : window.innerWidth);
      const cssH = this.canvas.clientHeight || (vv ? vv.height : window.innerHeight);
      const w = Math.max(320, Math.floor(cssW * dpr));
      const h = Math.max(240, Math.floor(cssH * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.width = w;
      this.height = h;
    }

    beginFrame(eye, target, fovDeg, shadowFocus, time) {
      this._time = time;
      this._camPos[0] = eye[0];
      this._camPos[1] = eye[1];
      this._camPos[2] = eye[2];

      const aspect = this.width / Math.max(1, this.height);
      Mat4.perspective(this.projMat, fovDeg * Math.PI / 180, aspect, 0.15, 240.0);
      Mat4.lookAt(this.viewMat, eye, target, [0, 1, 0]);
      Mat4.multiply(this.viewProjMat, this.projMat, this.viewMat);

      this._camRight[0] = this.viewMat[0];
      this._camRight[1] = this.viewMat[4];
      this._camRight[2] = this.viewMat[8];
      this._camUp[0] = this.viewMat[1];
      this._camUp[1] = this.viewMat[5];
      this._camUp[2] = this.viewMat[9];

      // Tight high-res shadow frustum around combat focus
      const fx = shadowFocus[0], fz = shadowFocus[2];
      const lightEye = [
        fx + this.lightDir[0] * 38,
        this.lightDir[1] * 38,
        fz + this.lightDir[2] * 38,
      ];
      Mat4.lookAt(this.lightViewMat, lightEye, [fx, 0, fz], [0, 1, 0]);
      Mat4.ortho(this.lightProjMat, -22, 22, -22, 22, 4, 88);
      Mat4.multiply(this.lightVPMat, this.lightProjMat, this.lightViewMat);

      this.opaqueQueue.length = 0;
      this.transQueue.length = 0;
      this.pointLights.length = 0;
      this.decals.length = 0;
      this.wallDecals.length = 0;
      this.additiveVerts.length = 0;
      this.alphaVerts.length = 0;
      this.bloodStreakVerts.length = 0;
      this.ribbonVerts.length = 0;
    }

    addPointLight(x, y, z, r, g, b, radius, intensity = 1.6) {
      if (this.pointLights.length >= MAX_LIGHTS) return;
      this.pointLights.push({ x, y, z, r, g, b, radius, intensity });
    }

    submitMesh(mesh, modelMat, opts) {
      const m = new Float32Array(modelMat);
      let blood = [0, 0, 1, 0];
      if (opts.bloodStain) {
        if (typeof opts.bloodStain === 'number') {
          blood = [opts.bloodStain, 0.5, 1.0, 0.0];
        } else {
          blood = opts.bloodStain;
        }
      }
      const item = {
        mesh,
        model: m,
        color: opts.color || [0.8, 0.8, 0.8],
        alpha: opts.alpha !== undefined ? opts.alpha : 1.0,
        emissive: opts.emissive || [0, 0, 0],
        rim: opts.rim || [0.35, 0.52, 0.85, 0.25],
        metallic: opts.metallic !== undefined ? opts.metallic : 0.15,
        roughness: opts.roughness !== undefined ? opts.roughness : 0.55,
        matMode: opts.matMode !== undefined ? opts.matMode : (opts.floorMode || 0),
        bloodStain: blood,
        tex: opts.tex || null,
        texScale: opts.texScale || [1, 1],
        texDirect: opts.texDirect ? 1.0 : 0.0,
        normalStrength: opts.normalStrength !== undefined ? opts.normalStrength : 1.0,
        subsurface: opts.subsurface || 0.0,
        doubleSided: !!opts.doubleSided,
        castShadow: opts.castShadow !== false,
      };
      if (item.alpha < 0.99) {
        this.transQueue.push(item);
      } else {
        this.opaqueQueue.push(item);
      }
    }

    submitDecal(x, z, radius, rotY, r, g, b, a) {
      this.decals.push({ x, z, radius, rotY, r, g, b, a });
    }

    submitWallDecal(x, y, z, nx, nz, radius, rot, r, g, b, a) {
      this.wallDecals.push({ x, y, z, nx, nz, radius, rot, r, g, b, a });
    }

    submitBillboard(x, y, z, size, r, g, b, a, additive = true) {
      const rx = this._camRight[0] * size;
      const ry = this._camRight[1] * size;
      const rz = this._camRight[2] * size;
      const ux = this._camUp[0] * size;
      const uy = this._camUp[1] * size;
      const uz = this._camUp[2] * size;

      const x0 = x - rx - ux, y0 = y - ry - uy, z0 = z - rz - uz;
      const x1 = x + rx - ux, y1 = y + ry - uy, z1 = z + rz - uz;
      const x2 = x + rx + ux, y2 = y + ry + uy, z2 = z + rz + uz;
      const x3 = x - rx + ux, y3 = y - ry + uy, z3 = z - rz + uz;

      const arr = additive ? this.additiveVerts : this.alphaVerts;
      arr.push(
        x0, y0, z0, r, g, b, a, 0, 0,
        x1, y1, z1, r, g, b, a, 1, 0,
        x2, y2, z2, r, g, b, a, 1, 1,
        x0, y0, z0, r, g, b, a, 0, 0,
        x2, y2, z2, r, g, b, a, 1, 1,
        x3, y3, z3, r, g, b, a, 0, 1
      );
    }

    /**
     * Submit a camera-facing velocity-stretched blood streak / arterial spray ribbon!
     */
    submitBloodStreak(x0, y0, z0, x1, y1, z1, halfW, r, g, b, a) {
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, mz = (z0 + z1) * 0.5;
      const vx = this._camPos[0] - mx, vy = this._camPos[1] - my, vz = this._camPos[2] - mz;
      // Cross product: dir x viewDir = perpendicular billboard width axis
      let sx = dy * vz - dz * vy;
      let sy = dz * vx - dx * vz;
      let sz = dx * vy - dy * vx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx = (sx / sl) * halfW;
      sy = (sy / sl) * halfW;
      sz = (sz / sl) * halfW;

      this.bloodStreakVerts.push(
        x0 - sx, y0 - sy, z0 - sz, r, g, b, a, 0, 0,
        x1 - sx, y1 - sy, z1 - sz, r, g, b, a, 1, 0,
        x1 + sx, y1 + sy, z1 + sz, r, g, b, a, 1, 1,
        x0 - sx, y0 - sy, z0 - sz, r, g, b, a, 0, 0,
        x1 + sx, y1 + sy, z1 + sz, r, g, b, a, 1, 1,
        x0 + sx, y0 + sy, z0 + sz, r, g, b, a, 0, 1
      );
    }

    submitQuad3D(p0, p1, p2, p3, c0, c1, c2, c3, targetArr) {
      const arr = targetArr || this.ribbonVerts;
      arr.push(
        p0[0], p0[1], p0[2], c0[0], c0[1], c0[2], c0[3], 0, 0,
        p1[0], p1[1], p1[2], c1[0], c1[1], c1[2], c1[3], 1, 0,
        p2[0], p2[1], p2[2], c2[0], c2[1], c2[2], c2[3], 1, 1,
        p0[0], p0[1], p0[2], c0[0], c0[1], c0[2], c0[3], 0, 0,
        p2[0], p2[1], p2[2], c2[0], c2[1], c2[2], c2[3], 1, 1,
        p3[0], p3[1], p3[2], c3[0], c3[1], c3[2], c3[3], 0, 1
      );
    }

    _drawFXArray(arr, mode, additive) {
      if (arr.length === 0) return;
      const gl = this.gl;
      const vertCount = Math.min(Math.floor(arr.length / 9), Math.floor(this._fxScratch.length / 9));
      if (vertCount <= 0) return;
      const floatCount = vertCount * 9;
      for (let i = 0; i < floatCount; i++) {
        this._fxScratch[i] = arr[i];
      }

      gl.useProgram(this.fxProg);
      gl.uniformMatrix4fv(this.fxLoc.uViewProj, false, this.viewProjMat);
      gl.uniform1i(this.fxLoc.uMode, mode);
      gl.uniform3fv(this.fxLoc.uCamPos, this._camPos);
      gl.uniform3fv(this.fxLoc.uLightDir, this.lightDir);

      gl.enable(gl.BLEND);
      if (additive) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      gl.bindVertexArray(this.fxVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._fxScratch.subarray(0, floatCount));
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);

      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
    }

    endFrame() {
      const gl = this.gl;

      // ---------- 1. Shadow Pass ----------
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);

      gl.useProgram(this.shadowProg);
      gl.uniformMatrix4fv(this.shadowLoc.uLightVP, false, this.lightVPMat);

      for (let i = 0; i < this.opaqueQueue.length; i++) {
        const it = this.opaqueQueue[i];
        if (!it.castShadow) continue;
        gl.uniformMatrix4fv(this.shadowLoc.uModel, false, it.model);
        gl.bindVertexArray(it.mesh.vao);
        gl.drawElements(gl.TRIANGLES, it.mesh.count, it.mesh.indexType, 0);
      }
      gl.cullFace(gl.BACK);

      // ---------- 2. Main Scene Pass ----------
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.width, this.height);
      gl.clearColor(0.012, 0.018, 0.042, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.useProgram(this.litProg);
      gl.uniformMatrix4fv(this.litLoc.uViewProj, false, this.viewProjMat);
      gl.uniformMatrix4fv(this.litLoc.uLightVP, false, this.lightVPMat);
      gl.uniform3fv(this.litLoc.uCamPos, this._camPos);
      gl.uniform3fv(this.litLoc.uLightDir, this.lightDir);
      gl.uniform3fv(this.litLoc.uLightColor, this.lightColor);
      gl.uniform1f(this.litLoc.uTime, this._time);

      const ptCount = Math.min(this.pointLights.length, MAX_LIGHTS);
      gl.uniform1i(this.litLoc.uPointCount, ptCount);
      for (let i = 0; i < ptCount; i++) {
        const l = this.pointLights[i];
        this._ptPosFlat[i * 4] = l.x;
        this._ptPosFlat[i * 4 + 1] = l.y;
        this._ptPosFlat[i * 4 + 2] = l.z;
        this._ptPosFlat[i * 4 + 3] = l.radius;
        this._ptColFlat[i * 4] = l.r;
        this._ptColFlat[i * 4 + 1] = l.g;
        this._ptColFlat[i * 4 + 2] = l.b;
        this._ptColFlat[i * 4 + 3] = l.intensity;
      }
      if (ptCount > 0) {
        gl.uniform4fv(this.litLoc.uPointPos, this._ptPosFlat);
        gl.uniform4fv(this.litLoc.uPointColor, this._ptColFlat);
      }

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(this.litLoc.uShadowMap, 0);
      gl.uniform1i(this.litLoc.uAlbedoMap, 1);
      gl.uniform1i(this.litLoc.uNormalMap, 2);
      this._boundTexKey = '__NONE__';

      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);

      for (let i = 0; i < this.opaqueQueue.length; i++) {
        this._drawLitItem(this.opaqueQueue[i]);
      }

      // ---------- 3. Dramatic Night Sky Dome ----------
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.skyProg);
      gl.uniformMatrix4fv(this.skyLoc.uViewProj, false, this.viewProjMat);
      gl.uniform3fv(this.skyLoc.uCamPos, this._camPos);
      gl.uniform3fv(this.skyLoc.uLightDir, this.lightDir);
      gl.uniform1f(this.skyLoc.uTime, this._time);
      gl.bindVertexArray(this.skyVao);
      gl.drawElements(gl.TRIANGLES, this.skyIndexCount, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);

      // ---------- 4. Persistent Glossy Floor & Wall Blood Pools ----------
      if (this.decals.length > 0 || this.wallDecals.length > 0) {
        const dVerts = [];
        for (let i = 0; i < this.decals.length; i++) {
          const d = this.decals[i];
          const c = Math.cos(d.rotY) * d.radius;
          const s = Math.sin(d.rotY) * d.radius;
          const y = 0.015 + (i % 24) * 0.00045;
          const x0 = d.x - c - s, z0 = d.z - s + c;
          const x1 = d.x + c - s, z1 = d.z + s + c;
          const x2 = d.x + c + s, z2 = d.z + s - c;
          const x3 = d.x - c + s, z3 = d.z - s - c;
          dVerts.push(
            x0, y, z0, d.r, d.g, d.b, d.a, 0, 0,
            x1, y, z1, d.r, d.g, d.b, d.a, 1, 0,
            x2, y, z2, d.r, d.g, d.b, d.a, 1, 1,
            x0, y, z0, d.r, d.g, d.b, d.a, 0, 0,
            x2, y, z2, d.r, d.g, d.b, d.a, 1, 1,
            x3, y, z3, d.r, d.g, d.b, d.a, 0, 1
          );
        }
        for (let i = 0; i < this.wallDecals.length; i++) {
          const w = this.wallDecals[i];
          // Tangent along wall horizontally = (-nz, 0, nx), up = (0, 1, 0)
          const tx = -w.nz, tz = w.nx;
          const cr = Math.cos(w.rot) * w.radius;
          const sr = Math.sin(w.rot) * w.radius;
          const ux = tx * cr, uy = sr, uz = tz * cr;
          const vx = -tx * sr, vy = cr, vz = -tz * sr;
          const ox = w.x + w.nx * (0.04 + (i % 12) * 0.002);
          const oz = w.z + w.nz * (0.04 + (i % 12) * 0.002);
          const p0x = ox - ux - vx, p0y = w.y - uy - vy, p0z = oz - uz - vz;
          const p1x = ox + ux - vx, p1y = w.y + uy - vy, p1z = oz + uz - vz;
          const p2x = ox + ux + vx, p2y = w.y + uy + vy, p2z = oz + uz + vz;
          const p3x = ox - ux + vx, p3y = w.y - uy + vy, p3z = oz - uz + vz;
          dVerts.push(
            p0x, p0y, p0z, w.r, w.g, w.b, w.a, 0, 0,
            p1x, p1y, p1z, w.r, w.g, w.b, w.a, 1, 0,
            p2x, p2y, p2z, w.r, w.g, w.b, w.a, 1, 1,
            p0x, p0y, p0z, w.r, w.g, w.b, w.a, 0, 0,
            p2x, p2y, p2z, w.r, w.g, w.b, w.a, 1, 1,
            p3x, p3y, p3z, w.r, w.g, w.b, w.a, 0, 1
          );
        }
        this._drawFXArray(dVerts, 2, false);
      }

      // ---------- 5. Transparent Lit Meshes (Afterimage Ghosts & Rings) ----------
      if (this.transQueue.length > 0) {
        gl.useProgram(this.litProg);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        for (let i = 0; i < this.transQueue.length; i++) {
          this._drawLitItem(this.transQueue[i]);
        }
        gl.depthMask(true);
      }

      // ---------- 6. Blood Mist, Ballistic Blood Streaks, Sword Ribbons & Glowing Sparks ----------
      this._drawFXArray(this.alphaVerts, 1, false);
      this._drawFXArray(this.bloodStreakVerts, 3, false);
      this._drawFXArray(this.ribbonVerts, 0, true);
      this._drawFXArray(this.additiveVerts, 1, true);

      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }

    _drawLitItem(it) {
      const gl = this.gl;
      gl.uniformMatrix4fv(this.litLoc.uModel, false, it.model);
      Mat4.normalMat3(this._normMat, it.model);
      gl.uniformMatrix3fv(this.litLoc.uNormalMat, false, this._normMat);
      gl.uniform4f(this.litLoc.uBaseColor, it.color[0], it.color[1], it.color[2], it.alpha);
      gl.uniform3f(this.litLoc.uEmissive, it.emissive[0], it.emissive[1], it.emissive[2]);
      gl.uniform4f(this.litLoc.uRimColor, it.rim[0], it.rim[1], it.rim[2], it.rim[3]);
      gl.uniform2f(this.litLoc.uMetalRough, it.metallic, it.roughness);
      gl.uniform1i(this.litLoc.uMatMode, it.matMode);
      gl.uniform4f(this.litLoc.uBloodStain, it.bloodStain[0], it.bloodStain[1], it.bloodStain[2], it.bloodStain[3]);

      const texObj = (it.tex && this.textures && this.textures[it.tex]) ? this.textures[it.tex] : null;
      const texKey = texObj ? it.tex : '__FLAT__';
      if (this._boundTexKey !== texKey && this.textures) {
        this._boundTexKey = texKey;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texObj ? texObj.albedo : this.textures.flatWhite);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, texObj ? texObj.normal : this.textures.flatNormal);
      }
      gl.uniform4f(this.litLoc.uTexParams, texObj ? 1.0 : 0.0, it.texScale[0], it.texScale[1], it.texDirect);
      gl.uniform2f(this.litLoc.uSurfParams, it.normalStrength, it.subsurface);

      if (it.doubleSided) gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(it.mesh.vao);
      gl.drawElements(gl.TRIANGLES, it.mesh.count, it.mesh.indexType, 0);
      if (it.doubleSided) gl.enable(gl.CULL_FACE);
    }
  }

  NG2.GLRenderer = GLRenderer;
})(window);

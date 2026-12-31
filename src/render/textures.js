/**
 * NG2 Rebuilt - High-Definition Procedural PBR Albedo & Normal Texture Library
 * Generates crisp mipmapped, anisotropically filtered WebGL2 textures at startup (<60ms):
 * - ryuFace (1024x512): Detailed black balaclava knit + warm skin eye opening + crisp realistic irises, brows & mask seams
 * - enemyFace (512x512): Black Spider Clan hood knit + fierce shadowed glowing ninja eyes
 * - skin (512x512): Realistic athletic warm human skin + micro-pore & muscle-grain normal map
 * - carbonLeather (512x512): Crisp hexagonal kevlar-carbon weave + tactical stitched leather normal map
 * - glossySuit (512x512): Sleek micro-ribbed athletic neoprene/latex bodysuit + seam normal map
 * - engravedSteel (512x512): Brushed forged steel + Japanese falcon/dragon engraved relief normal map
 * - wovenCloth (512x512): Heavy diagonal matte ninja twill weave + cloth fold normal map
 * - redHilt (256x256): Authentic crimson silk diamond-braided tsuka-ito katana wrap over ray-skin (samegawa)
 */
(function (global) {
  'use strict';
  const NG2 = (global.NG2 = global.NG2 || {});

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { c, ctx: c.getContext('2d') };
  }

  /**
   * Convert a grayscale heightmap canvas into a crisp tangent-space RGB normal map canvas.
   */
  function heightCanvasToNormalCanvas(heightCanvas, strength = 2.4) {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const { c, ctx } = makeCanvas(w, h);
    const outImg = ctx.createImageData(w, h);
    const dst = outImg.data;

    const sample = (x, y) => {
      const wx = ((x % w) + w) % w;
      const wy = ((y % h) + h) % h;
      return src[(wy * w + wx) * 4] / 255.0;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = sample(x - 1, y - 1);
        const t  = sample(x,     y - 1);
        const tr = sample(x + 1, y - 1);
        const l  = sample(x - 1, y);
        const r  = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const b  = sample(x,     y + 1);
        const br = sample(x + 1, y + 1);

        const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
        let nx = -dX * strength;
        let ny =  dY * strength; // Flip Y to match WebGL UNPACK_FLIP_Y
        let nz = 1.0;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;

        const idx = (y * w + x) * 4;
        dst[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    ctx.putImageData(outImg, 0, 0);
    return c;
  }

  function uploadTexture(gl, sourceCanvas, srgb = false, repeat = true) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);

    const aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (aniso) {
      const maxA = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, maxA));
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  function seededRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // ==================== 1. CARBON-FIBER KEVLAR & TACTICAL LEATHER ====================
  function buildCarbonLeather(gl) {
    const w = 512, h = 512;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    a.fillStyle = '#1b1d22';
    a.fillRect(0, 0, w, h);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);

    // Crisp micro hexagonal / diamond tactical kevlar weave
    const cell = 12;
    for (let y = 0; y < h; y += cell) {
      const rowOff = ((y / cell) % 2) * (cell * 0.5);
      for (let x = -cell; x < w + cell; x += cell) {
        const cx = x + rowOff;
        // Raised diamond weave cell
        a.fillStyle = '#252932';
        a.beginPath();
        a.moveTo(cx + cell * 0.5, y + 1);
        a.lineTo(cx + cell - 1, y + cell * 0.5);
        a.lineTo(cx + cell * 0.5, y + cell - 1);
        a.lineTo(cx + 1, y + cell * 0.5);
        a.closePath();
        a.fill();

        a.fillStyle = '#121418';
        a.fillRect(cx + cell * 0.45, y + cell * 0.45, 2, 2);

        g.fillStyle = '#c8c8c8';
        g.beginPath();
        g.moveTo(cx + cell * 0.5, y + 1.5);
        g.lineTo(cx + cell - 1.5, y + cell * 0.5);
        g.lineTo(cx + cell * 0.5, y + cell - 1.5);
        g.lineTo(cx + 1.5, y + cell * 0.5);
        g.closePath();
        g.fill();
      }
    }

    // Subtle leather micro-grain variation + reinforced tactical panel seam lines
    const rnd = seededRand(101);
    for (let i = 0; i < 4200; i++) {
      const x = rnd() * w, y = rnd() * h;
      const v = rnd() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      a.fillStyle = v;
      a.fillRect(x, y, 2, 2);
    }

    // Double-stitched leather panel border
    a.strokeStyle = '#0c0d10';
    a.lineWidth = 4;
    a.strokeRect(4, 4, w - 8, h - 8);
    g.strokeStyle = '#262626';
    g.lineWidth = 5;
    g.strokeRect(4, 4, w - 8, h - 8);

    a.strokeStyle = '#3c4250';
    a.setLineDash([7, 5]);
    a.lineWidth = 1.6;
    a.strokeRect(12, 12, w - 24, h - 24);
    g.strokeStyle = '#f0f0f0';
    g.setLineDash([7, 5]);
    g.lineWidth = 2;
    g.strokeRect(12, 12, w - 24, h - 24);

    return {
      albedo: uploadTexture(gl, alb.c, true, true),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 2.8), false, true),
    };
  }

  // ==================== 2. GLOSSY ATHLETIC BLACK NEOPRENE BODYSUIT ====================
  function buildGlossySuit(gl) {
    const w = 512, h = 512;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    a.fillStyle = '#181a20';
    a.fillRect(0, 0, w, h);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);

    // Fine vertical & cross micro-ribbed tactical athletic fabric
    for (let x = 0; x < w; x += 6) {
      a.fillStyle = (x % 12 === 0) ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      a.fillRect(x, 0, 2, h);
      g.fillStyle = (x % 12 === 0) ? '#9a9a9a' : '#6c6c6c';
      g.fillRect(x, 0, 2, h);
    }
    for (let y = 0; y < h; y += 8) {
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(0, y, w, 1);
    }
    // Sleek anatomical muscle-contour seam stripes
    a.strokeStyle = '#2d323e';
    a.lineWidth = 2;
    a.beginPath();
    a.moveTo(w * 0.25, 0); a.lineTo(w * 0.25, h);
    a.moveTo(w * 0.75, 0); a.lineTo(w * 0.75, h);
    a.stroke();
    g.strokeStyle = '#404040';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(w * 0.25, 0); g.lineTo(w * 0.25, h);
    g.moveTo(w * 0.75, 0); g.lineTo(w * 0.75, h);
    g.stroke();

    return {
      albedo: uploadTexture(gl, alb.c, true, true),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 1.4), false, true),
    };
  }

  // ==================== 3. REALISTIC ATHLETIC HUMAN SKIN ====================
  function buildHumanSkin(gl) {
    const w = 512, h = 512;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    // Warm living athletic bronze skin base (multiplied by shader uBaseColor ~1.0)
    const grd = a.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0.0, '#d8a282');
    grd.addColorStop(0.5, '#cf9676');
    grd.addColorStop(1.0, '#c08465');
    a.fillStyle = grd;
    a.fillRect(0, 0, w, h);

    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);

    const rnd = seededRand(202);
    // Subtle organic skin mottling (warm capillary tint & fine skin tone variation)
    for (let i = 0; i < 650; i++) {
      const x = rnd() * w, y = rnd() * h, r = 6 + rnd() * 24;
      a.fillStyle = rnd() > 0.48 ? 'rgba(195, 110, 82, 0.045)' : 'rgba(245, 205, 175, 0.04)';
      a.beginPath();
      a.arc(x, y, r, 0, Math.PI * 2);
      a.fill();
    }
    // Fine skin micro-pores & delicate muscle-tendon shading for normal map
    for (let i = 0; i < 7000; i++) {
      const x = rnd() * w, y = rnd() * h;
      const dark = rnd() > 0.5;
      g.fillStyle = dark ? 'rgba(90,90,90,0.45)' : 'rgba(165,165,165,0.45)';
      g.fillRect(x, y, 2, 2);
    }

    return {
      albedo: uploadTexture(gl, alb.c, true, true),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 0.85), false, true),
    };
  }

  // ==================== 4. BRUSHED & ENGRAVED CHROME STEEL ====================
  function buildEngravedSteel(gl) {
    const w = 512, h = 512;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    a.fillStyle = '#dce2ec';
    a.fillRect(0, 0, w, h);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);

    const rnd = seededRand(303);
    // Fine horizontal brushed-metal polish lines
    for (let y = 0; y < h; y += 2) {
      const v = 205 + Math.floor(rnd() * 44);
      a.fillStyle = `rgb(${v},${v + 3},${Math.min(255, v + 8)})`;
      a.fillRect(0, y, w, 2);
      const hv = 112 + Math.floor(rnd() * 32);
      g.fillStyle = `rgb(${hv},${hv},${hv})`;
      g.fillRect(0, y, w, 2);
    }
    // Subtle engraved falcon/feathered relief lines
    a.strokeStyle = 'rgba(40, 48, 62, 0.24)';
    g.strokeStyle = '#383838';
    a.lineWidth = 2.5;
    g.lineWidth = 3.2;
    for (let i = 0; i < 16; i++) {
      const y0 = (i / 16) * h;
      a.beginPath();
      a.moveTo(0, y0);
      a.bezierCurveTo(w * 0.25, y0 - 24, w * 0.75, y0 + 24, w, y0);
      a.stroke();
      g.beginPath();
      g.moveTo(0, y0);
      g.bezierCurveTo(w * 0.25, y0 - 24, w * 0.75, y0 + 24, w, y0);
      g.stroke();
    }

    return {
      albedo: uploadTexture(gl, alb.c, true, true),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 1.9), false, true),
    };
  }

  // ==================== 5. HEAVY WOVEN MATTE NINJA CLOTH (SCARF) ====================
  function buildWovenCloth(gl) {
    const w = 512, h = 512;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    a.fillStyle = '#191b22';
    a.fillRect(0, 0, w, h);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);

    // Crisp diagonal twill weave
    a.strokeStyle = 'rgba(255,255,255,0.05)';
    g.strokeStyle = '#b4b4b4';
    a.lineWidth = 2;
    g.lineWidth = 2;
    for (let i = -h; i < w + h; i += 6) {
      a.beginPath(); a.moveTo(i, 0); a.lineTo(i + h, h); a.stroke();
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
    }
    // Draped cloth fold ridges
    for (let y = 0; y < h; y += 44) {
      const fGrd = g.createLinearGradient(0, y, 0, y + 44);
      fGrd.addColorStop(0.0, 'rgba(230,230,230,0.45)');
      fGrd.addColorStop(0.5, 'rgba(50,50,50,0.45)');
      fGrd.addColorStop(1.0, 'rgba(230,230,230,0.45)');
      g.fillStyle = fGrd;
      g.fillRect(0, y, w, 44);
    }

    return {
      albedo: uploadTexture(gl, alb.c, true, true),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 2.5), false, true),
    };
  }

  // ==================== 6. CRIMSON SILK DIAMOND-BRAIDED KATANA HILT (TSUKA-ITO) ====================
  function buildRedHilt(gl) {
    const w = 256, h = 256;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    // Ivory ray-skin (samegawa) peeking between diamond wraps!
    a.fillStyle = '#ddd6c8';
    a.fillRect(0, 0, w, h);
    g.fillStyle = '#404040';
    g.fillRect(0, 0, w, h);

    // Rich crimson-red silk crossed tsuka-ito braids
    a.strokeStyle = '#a81216';
    g.strokeStyle = '#e5e5e5';
    a.lineWidth = 18;
    g.lineWidth = 18;
    const step = 42;
    for (let y = -w; y < h + w; y += step) {
      a.beginPath(); a.moveTo(0, y); a.lineTo(w, y + w * 0.65); a.stroke();
      a.beginPath(); a.moveTo(w, y); a.lineTo(0, y + w * 0.65); a.stroke();
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + w * 0.65); g.stroke();
      g.beginPath(); g.moveTo(w, y); g.lineTo(0, y + w * 0.65); g.stroke();
    }

    return {
      albedo: uploadTexture(gl, alb.c, true, true),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 3.0), false, true),
    };
  }

  // ==================== 7. RYU HAYABUSA 1024x512 REALISTIC FACE & BALACLAVA TEXTURE ====================
  // Head loft UV: u=0.25 is exact +Z nose/face center! v=0 neck base -> v=1 crown!
  // With UNPACK_FLIP_Y_WEBGL=true, Canvas y = (1 - v) * h. Eye band sits at v = 0.56 (y = 0.44 * 512 = 225px)!
  function buildRyuFace(gl) {
    const w = 1024, h = 512;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    // Fine charcoal-black tactical knit ninja balaclava across entire head
    a.fillStyle = '#14161c';
    a.fillRect(0, 0, w, h);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);

    // Fine knitted fabric ribs across hood & face mask
    for (let y = 0; y < h; y += 4) {
      a.fillStyle = (y % 8 === 0) ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.06)';
      a.fillRect(0, y, w, 2);
      g.fillStyle = (y % 8 === 0) ? '#9e9e9e' : '#646464';
      g.fillRect(0, y, w, 2);
    }
    for (let x = 0; x < w; x += 6) {
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x, 0, 1, h);
    }

    const cx = w * 0.25;  // Exact +Z face center = 256px
    const cy = h * 0.44;  // Exact eye-recess vertical center = 225px

    // Recessed exposed warm human skin eye-opening (curved mask cutout hugging nose bridge & brow!)
    a.save();
    a.beginPath();
    a.moveTo(cx - 102, cy - 10);
    a.quadraticCurveTo(cx - 50, cy - 34, cx, cy - 22);
    a.quadraticCurveTo(cx + 50, cy - 34, cx + 102, cy - 10);
    a.quadraticCurveTo(cx + 106, cy + 16, cx + 52, cy + 28);
    a.quadraticCurveTo(cx, cy + 14, cx - 52, cy + 28);
    a.quadraticCurveTo(cx - 106, cy + 16, cx - 102, cy - 10);
    a.closePath();

    // Realistic shadowed athletic skin tone inside eye slit
    const skinG = a.createRadialGradient(cx, cy, 12, cx, cy, 115);
    skinG.addColorStop(0.0, '#dca584');
    skinG.addColorStop(0.65, '#c48a6a');
    skinG.addColorStop(1.0, '#6a4434');
    a.fillStyle = skinG;
    a.fill();

    // Recessed mask border rim in heightmap so balaclava cloth overlaps skin in 3D!
    g.save();
    g.beginPath();
    g.moveTo(cx - 102, cy - 10);
    g.quadraticCurveTo(cx - 50, cy - 34, cx, cy - 22);
    g.quadraticCurveTo(cx + 50, cy - 34, cx + 102, cy - 10);
    g.quadraticCurveTo(cx + 106, cy + 16, cx + 52, cy + 28);
    g.quadraticCurveTo(cx, cy + 14, cx - 52, cy + 28);
    g.quadraticCurveTo(cx - 106, cy + 16, cx - 102, cy - 10);
    g.closePath();
    g.fillStyle = '#484848';
    g.fill();
    g.strokeStyle = '#ececec';
    g.lineWidth = 8;
    g.stroke();
    g.restore();

    // Subtle nose-bridge shadow between eyes
    const noseSh = a.createLinearGradient(cx - 16, cy, cx + 16, cy);
    noseSh.addColorStop(0, 'rgba(60,30,20,0.32)');
    noseSh.addColorStop(0.5, 'rgba(255,220,195,0.22)');
    noseSh.addColorStop(1, 'rgba(60,30,20,0.32)');
    a.fillStyle = noseSh;
    a.fillRect(cx - 16, cy - 24, 32, 48);

    // Draw BOTH hyper-detailed realistic eyes (sclera, dark limbal ring, emerald-hazel iris, pupil, catchlight, fierce brows!)
    for (const side of [-1, 1]) {
      const ex = cx + side * 46;
      const ey = cy + 2;

      // Deep orbital eye-socket shadow
      const orbG = a.createRadialGradient(ex, ey - 3, 6, ex, ey, 34);
      orbG.addColorStop(0, 'rgba(42, 22, 16, 0.55)');
      orbG.addColorStop(1, 'rgba(42, 22, 16, 0.0)');
      a.fillStyle = orbG;
      a.beginPath();
      a.ellipse(ex, ey, 34, 20, 0, 0, Math.PI * 2);
      a.fill();

      // Almond eye sclera (slightly angled fiercely inward!)
      a.save();
      a.beginPath();
      a.moveTo(ex - side * 24, ey + 2);
      a.quadraticCurveTo(ex, ey - 14, ex + side * 25, ey - 2);
      a.quadraticCurveTo(ex, ey + 12, ex - side * 24, ey + 2);
      a.closePath();
      const sclG = a.createLinearGradient(ex, ey - 12, ex, ey + 10);
      sclG.addColorStop(0.0, '#9a9690'); // Upper lid shadow
      sclG.addColorStop(0.45, '#e8e4dc');
      sclG.addColorStop(1.0, '#ccc6be');
      a.fillStyle = sclG;
      a.fill();
      a.clip();

      // Emerald-Hazel Shinobi Iris (authentic Ryu Hayabusa fierce green-hazel eyes!)
      const irisG = a.createRadialGradient(ex, ey, 2, ex, ey, 11.5);
      irisG.addColorStop(0.0, '#2a4a24');
      irisG.addColorStop(0.48, '#5f9a4b');
      irisG.addColorStop(0.82, '#3a6632');
      irisG.addColorStop(1.0, '#142212'); // Crisp dark limbal ring!
      a.fillStyle = irisG;
      a.beginPath();
      a.arc(ex, ey, 11.5, 0, Math.PI * 2);
      a.fill();

      // Jet-black pupil
      a.fillStyle = '#070809';
      a.beginPath();
      a.arc(ex, ey, 5.2, 0, Math.PI * 2);
      a.fill();

      // Crisp specular catchlight reflection (brings the human eye ALIVE!)
      a.fillStyle = '#ffffff';
      a.beginPath();
      a.arc(ex - 3.5, ey - 3.2, 2.5, 0, Math.PI * 2);
      a.fill();
      a.fillStyle = 'rgba(220,240,255,0.65)';
      a.beginPath();
      a.arc(ex + 4.2, ey + 3.0, 1.3, 0, Math.PI * 2);
      a.fill();
      a.restore();

      // Thick dark upper lash line & crisp lower lid edge
      a.strokeStyle = '#120d0c';
      a.lineWidth = 3.2;
      a.beginPath();
      a.moveTo(ex - side * 25, ey + 2);
      a.quadraticCurveTo(ex, ey - 15, ex + side * 26, ey - 2);
      a.stroke();

      a.strokeStyle = 'rgba(65,36,28,0.65)';
      a.lineWidth = 1.4;
      a.beginPath();
      a.moveTo(ex - side * 22, ey + 3);
      a.quadraticCurveTo(ex, ey + 12, ex + side * 24, ey - 1);
      a.stroke();

      // Fierce furrowed dark eyebrow angled down toward nose bridge!
      a.fillStyle = '#141112';
      a.beginPath();
      a.moveTo(ex - side * 28, ey - 10);
      a.quadraticCurveTo(ex, ey - 25, ex + side * 30, ey - 18);
      a.lineTo(ex + side * 28, ey - 12);
      a.quadraticCurveTo(ex, ey - 18, ex - side * 26, ey - 5);
      a.closePath();
      a.fill();
    }
    a.restore();

    // Balaclava stitched mask seam down the center nose/chin & along the cheek
    a.strokeStyle = '#252932';
    a.lineWidth = 2.5;
    a.beginPath();
    a.moveTo(cx, cy + 20);
    a.lineTo(cx, h * 0.92);
    a.stroke();
    g.strokeStyle = '#c8c8c8';
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(cx, cy + 20);
    g.lineTo(cx, h * 0.92);
    g.stroke();

    return {
      albedo: uploadTexture(gl, alb.c, true, false),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 2.2), false, false),
    };
  }

  // ==================== 8. BLACK SPIDER CLAN ENEMY FACE & MASK TEXTURE ====================
  function buildEnemyFace(gl) {
    const w = 512, h = 512;
    const alb = makeCanvas(w, h);
    const hgt = makeCanvas(w, h);
    const a = alb.ctx, g = hgt.ctx;

    a.fillStyle = '#22242d';
    a.fillRect(0, 0, w, h);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 5) {
      a.fillStyle = (y % 10 === 0) ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
      a.fillRect(0, y, w, 2);
      g.fillStyle = (y % 10 === 0) ? '#9a9a9a' : '#646464';
      g.fillRect(0, y, w, 2);
    }

    const cx = w * 0.25;
    const cy = h * 0.44;

    // Dark recessed battle-visor slit + menacing crimson-amber glowing ninja eyes!
    a.fillStyle = '#09070a';
    a.beginPath();
    a.moveTo(cx - 56, cy - 6);
    a.quadraticCurveTo(cx, cy - 22, cx + 56, cy - 6);
    a.quadraticCurveTo(cx + 58, cy + 16, cx, cy + 12);
    a.quadraticCurveTo(cx - 58, cy + 16, cx - 56, cy - 6);
    a.closePath();
    a.fill();

    for (const side of [-1, 1]) {
      const ex = cx + side * 24;
      const ey = cy + 2;
      const eg = a.createRadialGradient(ex, ey, 2, ex, ey, 16);
      eg.addColorStop(0.0, '#fff4b0');
      eg.addColorStop(0.35, '#ff4818');
      eg.addColorStop(0.75, '#aa0e12');
      eg.addColorStop(1.0, 'rgba(0,0,0,0)');
      a.fillStyle = eg;
      a.beginPath();
      a.ellipse(ex, ey, 15, 7, side * -0.18, 0, Math.PI * 2);
      a.fill();
    }

    // Crimson Spider Clan stitched face-mask seam
    a.strokeStyle = '#6a1418';
    a.lineWidth = 3;
    a.beginPath();
    a.moveTo(cx, cy + 14);
    a.lineTo(cx, h * 0.90);
    a.stroke();

    return {
      albedo: uploadTexture(gl, alb.c, true, false),
      normal: uploadTexture(gl, heightCanvasToNormalCanvas(hgt.c, 2.0), false, false),
    };
  }

  function createTextureLibrary(gl) {
    // 1x1 white albedo & flat normal fallback so untextured meshes stay fast & clean
    const wCan = makeCanvas(4, 4);
    wCan.ctx.fillStyle = '#ffffff';
    wCan.ctx.fillRect(0, 0, 4, 4);
    const nCan = makeCanvas(4, 4);
    nCan.ctx.fillStyle = 'rgb(128,128,255)';
    nCan.ctx.fillRect(0, 0, 4, 4);

    return {
      flatWhite: uploadTexture(gl, wCan.c, false, true),
      flatNormal: uploadTexture(gl, nCan.c, false, true),
      carbonLeather: buildCarbonLeather(gl),
      glossySuit: buildGlossySuit(gl),
      skin: buildHumanSkin(gl),
      engravedSteel: buildEngravedSteel(gl),
      wovenCloth: buildWovenCloth(gl),
      redHilt: buildRedHilt(gl),
      ryuFace: buildRyuFace(gl),
      enemyFace: buildEnemyFace(gl),
    };
  }

  NG2.Textures = { createTextureLibrary };
})(window);

// 1080x1920 60fps Motion B-Roll Renderer (10 E:\Style Engines + BG + B&W/White/Black/Blur)

import { drawRichLine, drawRoundBox, buildPhotoFilterCSS, applyPhotoColorOverlay } from "./textRenderer.js?v=12";

function clamp(v, a = 0, b = 1) { return Math.max(a, Math.min(b, v)); }
function prog(t, s, d) { return clamp((t - s) / Math.max(0.001, d)); }
function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
function easeOutBack(x, s = 1.35) {
  const c3 = s + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
}
function easeInOut(x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }

// Deterministic ambient particles so seeking any timestamp t is 100% smooth
const PARTICLES = Array.from({ length: 34 }, (_, i) => ({
  x: ((i * 197 + 83) % 980) + 50,
  y: ((i * 311 + 120) % 1820) + 50,
  r: 14 + ((i * 47) % 58),
  speed: 18 + (i % 5) * 9,
  phase: (i * 1.37) % (Math.PI * 2),
  sparkle: i % 3 === 0
}));

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function archPath(ctx, x, y, w, h, bottomR = 24) {
  const rTop = w / 2;
  const br = Math.min(bottomR, w / 4);
  ctx.beginPath();
  ctx.arc(x + rTop, y + rTop, rTop, Math.PI, 0, false);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + br, y + h);
  ctx.arcTo(x, y + h, x, y + h - br, br);
  ctx.closePath();
}

function buildFilterCSS(filterState) {
  const { mode = "color", blur = 0, brightness = 100 } = filterState;
  const parts = [];
  if (mode === "bw") {
    parts.push("grayscale(100%) contrast(108%)");
  } else if (mode === "white") {
    parts.push("brightness(132%) contrast(92%) saturate(85%)");
  } else if (mode === "black") {
    parts.push("grayscale(100%) brightness(68%) contrast(125%)");
  }
  if (brightness !== 100) {
    parts.push(`brightness(${brightness}%)`);
  }
  if (blur > 0) {
    parts.push(`blur(${blur}px)`);
  }
  return parts.length ? parts.join(" ") : "none";
}

function drawFilteredImage(ctx, item, x, y, w, h, filterState, extraZoom = 1, extraPanX = 0, extraPanY = 0) {
  const img = item?.img || item;
  if (!img) return;
  const userScale = item?.scale ?? 1;
  const userPanX = (item?.panX ?? 0) * (w / 640);
  const userPanY = (item?.panY ?? 0) * (h / 640);
  const totalZoom = extraZoom * userScale;

  const iw = img.naturalWidth || img.width || 800;
  const ih = img.naturalHeight || img.height || 800;
  const pad = (filterState.blur || 0) * 2.4;
  const tx = x - pad, ty = y - pad, tw = w + pad * 2, th = h + pad * 2;

  // Soft neutral backdrop when user scales image < 1.0 (zoom-out fit)
  ctx.fillStyle = filterState.mode === "black" ? "#111318" : "#F8FAFC";
  ctx.fillRect(x, y, w, h);

  const ir = iw / ih;
  const br = tw / th;
  let dw, dh;
  if (ir > br) {
    dh = th * totalZoom;
    dw = dh * ir;
  } else {
    dw = tw * totalZoom;
    dh = dw / ir;
  }
  const dx = tx + (tw - dw) / 2 + userPanX + extraPanX;
  const dy = ty + (th - dh) / 2 + userPanY + extraPanY;

  ctx.save();
  ctx.filter = buildPhotoFilterCSS(filterState);
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.filter = "none";

  applyPhotoColorOverlay(ctx, x, y, w, h, filterState.mode);
  ctx.restore();
}

function drawGlassSheen(ctx, x, y, w, h, sheenProg) {
  if (sheenProg <= 0 || sheenProg >= 1) return;
  ctx.save();
  const sx = x - w * 0.6 + sheenProg * (w * 2.2);
  const grad = ctx.createLinearGradient(sx, y, sx + w * 0.38, y + h * 0.35);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.28)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawWaterRipple(ctx, cx, cy, rx, ry, p, color) {
  if (p <= 0 || p >= 1) return;
  ctx.save();
  const alpha = (1 - p) * 0.85;
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * (0.55 + p * 0.65), ry * (0.55 + p * 0.65), 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = alpha * 0.65;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * (0.35 + p * 0.5), ry * (0.35 + p * 0.5), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBackground(ctx, W, H, bgState, t, options = {}) {
  const { top, bottom, particles = "bubbles", showParticles = true, transparent = false } = bgState;
  const isTransparent = transparent || options.forceTransparent;

  if (isTransparent) {
    if (!options.exportMode) {
      const s = 36;
      for (let y = 0; y < H; y += s) {
        for (let x = 0; x < W; x += s) {
          ctx.fillStyle = ((x / s + y / s) % 2 === 0) ? "#161922" : "#1E222E";
          ctx.fillRect(x, y, s, s);
        }
      }
    }
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  if (!showParticles) return;

  ctx.save();
  if (particles === "bubbles") {
    for (const p of PARTICLES) {
      const py = ((p.y - t * p.speed) % (H + 140) + (H + 140)) % (H + 140) - 70;
      const px = p.x + Math.sin(t * 1.2 + p.phase) * 16;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny highlight arc inside bubble
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.beginPath();
      ctx.arc(px, py, p.r * 0.76, -2.4, -1.6);
      ctx.stroke();

      if (p.sparkle) {
        const sx = px + p.r + 18, sy = py - p.r * 0.4;
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.fillRect(sx - 6, sy - 1.2, 12, 2.4);
        ctx.fillRect(sx - 1.2, sy - 6, 2.4, 12);
      }
    }
  } else if (particles === "sparkles") {
    // Soft decorative arcs + sparkles
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(540, 560, 440, 0, Math.PI * 2); ctx.stroke();
    for (const p of PARTICLES) {
      const py = ((p.y - t * (p.speed * 0.6)) % H + H) % H;
      const alpha = 0.25 + 0.35 * Math.abs(Math.sin(t * 2 + p.phase));
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, py, (p.r % 16) + 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (particles === "stars") {
    // Bokeh + crisp tiny dust stars (Plum Zoom / Mono Film)
    for (const p of PARTICLES) {
      const py = ((p.y - t * 10) % H + H) % H;
      const tw = 0.3 + 0.55 * Math.abs(Math.sin(t * 1.8 + p.phase));
      ctx.fillStyle = `rgba(255,255,255,${(tw * 0.7).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, py, p.sparkle ? 2.6 : 1.6, 0, Math.PI * 2);
      ctx.fill();
      if (p.sparkle) {
        ctx.fillStyle = "rgba(255,255,255,0.04)";
        ctx.beginPath();
        ctx.arc(p.x, py, p.r * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (particles === "hud") {
    // Concentric sonar rings + tech dots
    const glow = ctx.createRadialGradient(540, 560, 40, 540, 560, 520);
    glow.addColorStop(0, "rgba(56, 189, 248, 0.20)");
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 1.8;
    [240, 360, 480].forEach((rad, k) => {
      ctx.beginPath();
      ctx.arc(540, 560, rad + Math.sin(t * 1.5 + k) * 6, 0, Math.PI * 2);
      ctx.stroke();
    });
    for (let i = 0; i < 20; i++) {
      const p = PARTICLES[i];
      ctx.fillStyle = "rgba(125, 211, 252, 0.5)";
      ctx.beginPath(); ctx.arc(p.x, p.y * 0.65, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// Helper: draw one circular bubble card
function drawBubbleCard(ctx, img, cx, cy, r, accent, filterState, t, zoom = 1.03, showOuterDash = true) {
  ctx.save();
  if (showOuterDash) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.22);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([22, 16]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Soft shadow + white outer shell
  ctx.shadowColor = "rgba(0,0,0,0.22)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Clipped image
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  drawFilteredImage(ctx, img, cx - r, cy - r, r * 2, r * 2, filterState, zoom);
  ctx.restore();

  // Soap-bubble specular gloss arc (top-left)
  ctx.strokeStyle = "rgba(255,255,255,0.82)";
  ctx.lineWidth = Math.max(5, r * 0.032);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.87, -2.55, -1.78);
  ctx.stroke();
  ctx.restore();
}

// Helper: draw one rounded square card
function drawSquareCard(ctx, img, cx, cy, size, accent, filterState, {
  rotDeg = 0, skewX = 0, dashedOuter = false, sheen = 0, radius = 34, borderW = 9
} = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
  if (skewX) ctx.transform(1, 0, skewX, 1, 0, 0);

  const half = size / 2;
  if (dashedOuter) {
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 12]);
    roundRectPath(ctx, -half - 18, -half - 18, size + 36, size + 36, radius + 12);
    ctx.stroke();
    ctx.restore();
  }

  ctx.shadowColor = "rgba(0,0,0,0.24)";
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#FFFFFF";
  roundRectPath(ctx, -half - borderW, -half - borderW, size + borderW * 2, size + borderW * 2, radius + 4);
  ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.save();
  roundRectPath(ctx, -half, -half, size, size, radius);
  ctx.clip();
  drawFilteredImage(ctx, img, -half, -half, size, size, filterState, 1.03);
  drawGlassSheen(ctx, -half, -half, size, size, sheen);
  ctx.restore();
  ctx.restore();
}

// Helper: draw 35mm film strip card
function drawFilmCard(ctx, img, cx, cy, w, h, filterState, rotDeg = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  const hw = w / 2, hh = h / 2;
  const rail = Math.round(h * 0.115);

  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = "#0A0A0C";
  roundRectPath(ctx, -hw, -hh, w, h, 10);
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Sprocket holes top & bottom
  const holes = 11;
  const padX = w * 0.05;
  const step = (w - padX * 2) / holes;
  const holeW = step * 0.54, holeH = rail * 0.44;
  ctx.fillStyle = "#F1F5F9";
  for (let i = 0; i < holes; i++) {
    const hx = -hw + padX + i * step + (step - holeW) / 2;
    roundRectPath(ctx, hx, -hh + (rail - holeH) / 2, holeW, holeH, 4);
    ctx.fill();
    roundRectPath(ctx, hx, hh - rail + (rail - holeH) / 2, holeW, holeH, 4);
    ctx.fill();
  }

  // Photo viewport
  const px = -hw + 16, py = -hh + rail, pw = w - 32, ph = h - rail * 2;
  ctx.save();
  ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
  drawFilteredImage(ctx, img, px, py, pw, ph, filterState, 1.04);
  ctx.restore();
  ctx.restore();
}

// Helper: draw Arch Magnifier card
function drawArchCard(ctx, img, cx, cy, w, h, accent, filterState, lensT = 0.5, showLens = true, scaleX = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scaleX, 1);
  const hw = w / 2, hh = h / 2;

  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  archPath(ctx, -hw, -hh, w, h, 24);
  ctx.fillStyle = "#1E1420";
  ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.save();
  archPath(ctx, -hw, -hh, w, h, 24);
  ctx.clip();
  drawFilteredImage(ctx, img, -hw, -hh, w, h, filterState, 1.04);

  if (showLens) {
    const lx = Math.sin(lensT * Math.PI * 1.4 - 0.6) * (w * 0.16);
    const ly = Math.cos(lensT * Math.PI * 1.1) * (h * 0.12) + 20;
    const lr = w * 0.24;

    // Magnified inside lens
    ctx.save();
    ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.clip();
    drawFilteredImage(ctx, img, -hw, -hh, w, h, filterState, 1.65, -lx * 0.55, -ly * 0.55);
    ctx.restore();

    // Outer HUD / Clinical ring around lens
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.arc(lx, ly, lr + 14, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // Arch border
  archPath(ctx, -hw, -hh, w, h, 24);
  ctx.lineWidth = 5;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.restore();
}

// Helper: draw Cyber HUD card
function drawHudCard(ctx, img, cx, cy, w, h, accent, filterState, scanP = -1) {
  ctx.save();
  ctx.translate(cx, cy);
  const hw = w / 2, hh = h / 2;

  ctx.shadowColor = "rgba(56, 189, 248, 0.28)";
  ctx.shadowBlur = 36;
  ctx.fillStyle = "#0F172A";
  roundRectPath(ctx, -hw, -hh, w, h, 22);
  ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.save();
  roundRectPath(ctx, -hw, -hh, w, h, 22);
  ctx.clip();
  drawFilteredImage(ctx, img, -hw, -hh, w, h, filterState, 1.03);

  // Horizontal laser scanline
  if (scanP >= 0 && scanP <= 1) {
    const sy = -hh + scanP * h;
    const g = ctx.createLinearGradient(0, sy - 36, 0, sy + 12);
    g.addColorStop(0, "rgba(56, 189, 248, 0)");
    g.addColorStop(0.8, "rgba(56, 189, 248, 0.32)");
    g.addColorStop(1, "rgba(186, 230, 253, 0.85)");
    ctx.fillStyle = g;
    ctx.fillRect(-hw, sy - 36, w, 48);
  }
  ctx.restore();

  // Thin border + L-corners
  roundRectPath(ctx, -hw, -hh, w, h, 22);
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 3;
  ctx.stroke();

  const cl = 26, pad = 14;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([ sx, sy ]) => {
    const x0 = sx * (hw - pad), y0 = sy * (hh - pad);
    ctx.beginPath();
    ctx.moveTo(x0 - sx * cl, y0);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0, y0 - sy * cl);
    ctx.stroke();
  });
  ctx.restore();
}

// Compute grid/cluster positions for Finale (supports 1..6 images cleanly!)
function getFinaleSlots(count, cx, cy, spreadX = 230, spreadY = 230) {
  if (count === 1) return [{ x: cx, y: cy, s: 0.92, rot: 0 }];
  if (count === 2) return [
    { x: cx - spreadX * 0.95, y: cy + 10, s: 0.62, rot: -4 },
    { x: cx + spreadX * 0.95, y: cy + 10, s: 0.62, rot: 4 }
  ];
  if (count === 3) return [
    { x: cx - spreadX * 0.92, y: cy + spreadY * 0.72, s: 0.56, rot: -4 },
    { x: cx + spreadX * 0.92, y: cy + spreadY * 0.72, s: 0.56, rot: 4 },
    { x: cx, y: cy - spreadY * 0.55, s: 0.62, rot: 0 }
  ];
  if (count === 4) return [
    { x: cx - spreadX * 0.9, y: cy - spreadY * 0.72, s: 0.54, rot: -2 },
    { x: cx + spreadX * 0.9, y: cy - spreadY * 0.72, s: 0.54, rot: 2 },
    { x: cx - spreadX * 0.9, y: cy + spreadY * 0.78, s: 0.54, rot: -2 },
    { x: cx + spreadX * 0.9, y: cy + spreadY * 0.78, s: 0.54, rot: 2 }
  ];
  // 5 or 6: 3x2 grid
  const out = [];
  for (let i = 0; i < count; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    out.push({
      x: cx + (col - 1) * 285,
      y: cy + (row - 0.5) * 305,
      s: 0.42,
      rot: 0
    });
  }
  return out;
}

export function renderMotionFrame(ctx, state, t, options = {}) {
  const W = 1080, H = 1920;
  const {
    styleId = "mint-bubble",
    images = [],
    bg,
    filter,
    duration = 10.8,
    stageY = 520,
    frameScale = 1,
    videoText
  } = state;

  ctx.clearRect(0, 0, W, H);
  drawBackground(ctx, W, H, bg, t, options);

  const count = Math.max(1, images.length);
  const finaleDur = Math.min(2.2, duration * 0.22);
  const showDur = duration - finaleDur;
  const segLen = showDur / count;
  const isFinale = t >= showDur;

  const cx = 540;
  const cy = stageY;
  const accent = bg.accent || "#2D9C8A";

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(frameScale, frameScale);
  ctx.translate(-cx, -cy);

  if (!isFinale) {
    const idx = Math.min(count - 1, Math.floor(t / segLen));
    const localT = t - idx * segLen;
    const enter = easeOutBack(prog(localT, 0, 0.42), 1.32);
    const bob = Math.sin(t * 2.2) * 8;
    const img = images[idx];
    const prevImg = idx > 0 ? images[idx - 1] : null;

    if (styleId === "mint-bubble") {
      if (prevImg && localT < 0.45) {
        const outP = prog(localT, 0, 0.45);
        ctx.save();
        ctx.globalAlpha = 1 - outP;
        drawBubbleCard(ctx, prevImg, cx, cy - outP * 180, 330 * (1 - outP * 0.35), accent, filter, t, 1.02, false);
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = clamp(prog(localT, 0, 0.22));
      const sc = 0.72 + 0.28 * enter;
      drawBubbleCard(ctx, img, cx, cy + bob, 335 * sc, accent, filter, t, 1 + (localT / segLen) * 0.07, true);
      ctx.restore();
    }

    else if (styleId === "mint-square") {
      if (prevImg && localT < 0.4) {
        const outP = prog(localT, 0, 0.4);
        ctx.save();
        ctx.globalAlpha = 1 - outP;
        drawSquareCard(ctx, prevImg, cx, cy - outP * 220, 660 * (1 - outP * 0.35), accent, filter, { radius: 38 });
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = clamp(prog(localT, 0, 0.22));
      const yOff = (1 - easeOutCubic(prog(localT, 0, 0.38))) * 140;
      const sheen = prog(localT, 0.3, 0.95);
      drawSquareCard(ctx, img, cx, cy + yOff + bob, 660, accent, filter, {
        dashedOuter: true, sheen, radius: 38
      });
      ctx.restore();
    }

    else if (styleId === "mint-cascade") {
      // Previously shown cards stay stacked smaller top-left!
      for (let p = 0; p < idx; p++) {
        drawSquareCard(ctx, images[p], 280 + p * 34, cy - 115 + p * 28, 300, accent, filter, {
          rotDeg: -6 + p * 3, radius: 22, borderW: 6
        });
      }
      const drop = easeOutBack(prog(localT, 0, 0.44), 1.18);
      const yPos = -360 + (cy + 360) * drop + bob * 0.6;
      const rip = prog(localT, 0.22, 0.72);
      drawWaterRipple(ctx, cx + 24, cy + 345, 340, 56, rip, accent);
      drawSquareCard(ctx, img, cx + 24, yPos, 640, accent, filter, {
        rotDeg: (1 - drop) * -8 + 1.5, sheen: prog(localT, 0.35, 1.0), radius: 32
      });
    }

    else if (styleId === "mint-domino") {
      if (prevImg) {
        drawSquareCard(ctx, prevImg, cx - 190, cy + 20, 420, accent, filter, {
          rotDeg: -10, radius: 24, borderW: 6
        });
      }
      const lean = easeOutBack(prog(localT, 0, 0.48), 1.25);
      const skew = (1 - lean) * -0.35 + Math.sin(localT * 1.6) * 0.03;
      // Soft contact shadow
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.14)";
      ctx.beginPath(); ctx.ellipse(cx + 30, cy + 355, 270, 32, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawWaterRipple(ctx, cx + 30, cy + 345, 330, 52, prog(localT, 0.2, 0.75), accent);
      ctx.save();
      ctx.globalAlpha = clamp(prog(localT, 0, 0.22));
      drawSquareCard(ctx, img, cx + 25, cy + bob * 0.5, 640, accent, filter, {
        rotDeg: (1 - lean) * 14 - 1.5, skewX: skew, sheen: prog(localT, 0.35, 1.0), radius: 32
      });
      ctx.restore();
    }

    else if (styleId === "plum-zoom") {
      // 3D Y-flip entrance & exit
      let sx = 1;
      if (localT < 0.26) sx = Math.max(0.06, easeOutCubic(prog(localT, 0, 0.26)));
      else if (localT > segLen - 0.22 && idx < count - 1) sx = Math.max(0.06, 1 - prog(localT, segLen - 0.22, 0.22));
      drawArchCard(ctx, img, cx, cy + 35 + bob * 0.5, 580, 720, accent, filter, localT / segLen, sx > 0.45, sx);
    }

    else if (styleId === "mono-film") {
      const slide = easeOutBack(prog(localT, 0, 0.42), 1.2);
      const xPos = cx + (1 - slide) * (idx % 2 === 0 ? -360 : 360);
      const rot = (idx % 2 === 0 ? -3.2 : 2.8) + Math.sin(t * 1.5) * 0.8;
      drawFilmCard(ctx, img, xPos, cy + bob * 0.5, 760, 590, filter, rot);
    }

    else if (styleId === "pink-card") {
      const slide = easeOutCubic(prog(localT, 0, 0.38));
      ctx.save();
      ctx.globalAlpha = clamp(prog(localT, 0, 0.22));
      const w = 760, h = 550, r = 30, bw = 10;
      const yPos = cy + (1 - slide) * 90 + bob;
      ctx.shadowColor = "rgba(0,0,0,0.2)"; ctx.shadowBlur = 38; ctx.shadowOffsetY = 16;
      ctx.fillStyle = "#FFFFFF";
      roundRectPath(ctx, cx - w / 2 - bw, yPos - h / 2 - bw, w + bw * 2, h + bw * 2, r + 5);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.save();
      roundRectPath(ctx, cx - w / 2, yPos - h / 2, w, h, r);
      ctx.clip();
      drawFilteredImage(ctx, img, cx - w / 2, yPos - h / 2, w, h, filter, 1.04);
      drawGlassSheen(ctx, cx - w / 2, yPos - h / 2, w, h, prog(localT, 0.25, 0.9));
      ctx.restore();
      ctx.restore();
    }

    else if (styleId === "pink-split") {
      // Split left & right halves sliding together to meet in the middle!
      const join = easeOutBack(prog(localT, 0, 0.5), 1.15);
      const offset = (1 - join) * 240;
      const w = 740, h = 560, gap = 14, halfW = (w - gap) / 2;
      const nextImg = images[(idx + 1) % count] || img;

      // Left Panel
      ctx.save();
      const lx = cx - gap / 2 - halfW - offset;
      const ly = cy - h / 2 + bob * 0.5;
      ctx.shadowColor = "rgba(0,0,0,0.2)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#FFFFFF";
      roundRectPath(ctx, lx - 8, ly - 8, halfW + 16, h + 16, 24);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.save(); roundRectPath(ctx, lx, ly, halfW, h, 18); ctx.clip();
      if (count > 1) drawFilteredImage(ctx, img, lx, ly, halfW, h, filter, 1.04);
      else drawFilteredImage(ctx, img, lx, ly, w, h, filter, 1.04);
      ctx.restore();
      ctx.restore();

      // Right Panel
      ctx.save();
      const rx = cx + gap / 2 + offset;
      const ry = cy - h / 2 - bob * 0.5;
      ctx.shadowColor = "rgba(0,0,0,0.2)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#FFFFFF";
      roundRectPath(ctx, rx - 8, ry - 8, halfW + 16, h + 16, 24);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.save(); roundRectPath(ctx, rx, ry, halfW, h, 18); ctx.clip();
      if (count > 1) drawFilteredImage(ctx, nextImg, rx, ry, halfW, h, filter, 1.04);
      else drawFilteredImage(ctx, img, rx - halfW - gap, ry, w, h, filter, 1.04);
      ctx.restore();
      ctx.restore();
    }

    else if (styleId === "cyber-hud") {
      const p = easeOutCubic(prog(localT, 0, 0.35));
      ctx.save();
      ctx.globalAlpha = p;
      const sc = 0.88 + 0.12 * p;
      ctx.translate(cx, cy + bob * 0.5);
      ctx.scale(sc, sc);
      const scanP = prog(localT, 0.25, 1.15);
      drawHudCard(ctx, img, 0, 0, 740, 530, accent, filter, scanP < 1 ? scanP : -1);
      ctx.restore();
    }

    else if (styleId === "green-float") {
      // Rotating soft light rays behind floating hero frame
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.18);
      for (let r = 0; r < 8; r++) {
        ctx.rotate(Math.PI / 4);
        const rg = ctx.createLinearGradient(0, 0, 0, -480);
        rg.addColorStop(0, "rgba(255,255,255,0.24)");
        rg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(-36, 0); ctx.lineTo(36, 0); ctx.lineTo(95, -480); ctx.lineTo(-95, -480);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const pop = easeOutBack(prog(localT, 0, 0.44), 1.3);
      ctx.save();
      ctx.globalAlpha = clamp(prog(localT, 0, 0.22));
      drawSquareCard(ctx, img, cx, cy + Math.sin(t * 2.6) * 16, 620 * (0.75 + 0.25 * pop), accent, filter, {
        rotDeg: Math.sin(t * 1.6) * 1.8, sheen: prog(localT, 0.3, 0.95), radius: 42, borderW: 10
      });
      ctx.restore();
    }
  }

  // ==================== FINALE COMPOSITE (Last ~2.0s) ====================
  else {
    const fp = easeOutBack(prog(t, showDur, 0.48), 1.25);

    if (styleId === "mint-cascade") {
      // Diagonal staircase cascade (Top-Left -> Center -> Bottom-Right)
      images.forEach((im, i) => {
        const stepP = easeOutBack(prog(t, showDur + i * 0.08, 0.42), 1.2);
        const span = Math.max(1, count - 1);
        const u = count === 1 ? 0.5 : i / span;
        const x = 270 + u * 540;
        const y = (cy - 175) + u * 350;
        const sz = count <= 3 ? 350 : 280;
        ctx.save();
        ctx.globalAlpha = clamp(stepP);
        drawSquareCard(ctx, im, x, y, sz * (0.7 + 0.3 * stepP), accent, filter, {
          rotDeg: -4 + u * 7, radius: 24, borderW: 7
        });
        ctx.restore();
      });
    }

    else if (styleId === "mint-domino") {
      // Fanned horizontal domino row left-to-right
      images.forEach((im, i) => {
        const stepP = easeOutBack(prog(t, showDur + i * 0.08, 0.42), 1.2);
        const span = Math.max(1, count - 1);
        const u = count === 1 ? 0.5 : i / span;
        const x = 240 + u * 600;
        const y = cy + (u - 0.5) * 44;
        const sz = count <= 3 ? 370 : 290;
        ctx.save();
        ctx.globalAlpha = clamp(stepP);
        drawSquareCard(ctx, im, x, y, sz * (0.7 + 0.3 * stepP), accent, filter, {
          rotDeg: -8 + u * 12, skewX: -0.06, radius: 24, borderW: 7
        });
        ctx.restore();
      });
    }

    else if (styleId === "plum-zoom") {
      // Side-by-side arches
      images.forEach((im, i) => {
        const span = Math.max(1, count - 1);
        const u = count === 1 ? 0.5 : i / span;
        const w = count <= 2 ? 390 : 300;
        const h = w * 1.26;
        const x = count === 1 ? cx : (count === 2 ? 315 + i * 450 : 205 + u * 670);
        ctx.save();
        ctx.translate(x, cy + 40);
        ctx.scale(0.75 + 0.25 * fp, 0.75 + 0.25 * fp);
        ctx.rotate(((u - 0.5) * 6 * Math.PI) / 180);
        drawArchCard(ctx, im, 0, 0, w, h, accent, filter, 0.5, true, 1);
        ctx.restore();
      });
    }

    else if (styleId === "mono-film") {
      const slots = getFinaleSlots(count, cx, cy, 220, 175);
      images.forEach((im, i) => {
        const sl = slots[i];
        ctx.save();
        ctx.globalAlpha = clamp(fp);
        drawFilmCard(ctx, im, sl.x, sl.y, 700 * sl.s * (0.8 + 0.2 * fp), 540 * sl.s * (0.8 + 0.2 * fp), filter, (i - 1) * 6);
        ctx.restore();
      });
    }

    else if (styleId === "cyber-hud") {
      // Zig-zag vertical HUD stack (exact s_cyber.jpg frame 10!)
      images.forEach((im, i) => {
        const span = Math.max(1, count - 1);
        const u = count === 1 ? 0.5 : i / span;
        const x = i % 2 === 0 ? cx - 145 : cx + 155;
        const y = (cy - 210) + u * 440;
        ctx.save();
        ctx.globalAlpha = clamp(fp);
        drawHudCard(ctx, im, count === 1 ? cx : x, y, 420 * (0.8 + 0.2 * fp), 310 * (0.8 + 0.2 * fp), accent, filter, -1);
        ctx.restore();
      });
    }

    else if (styleId === "mint-bubble") {
      const slots = getFinaleSlots(count, cx, cy, 235, 225);
      images.forEach((im, i) => {
        const sl = slots[i];
        ctx.save();
        ctx.globalAlpha = clamp(fp);
        drawBubbleCard(ctx, im, sl.x, sl.y, 345 * sl.s * (0.78 + 0.22 * fp), accent, filter, t, 1.03, i === count - 1);
        ctx.restore();
      });
    }

    else {
      // mint-square, pink-card, pink-split, green-float clean grid/cluster finale
      const slots = getFinaleSlots(count, cx, cy, 235, 220);
      images.forEach((im, i) => {
        const sl = slots[i];
        ctx.save();
        ctx.globalAlpha = clamp(fp);
        drawSquareCard(ctx, im, sl.x, sl.y, 620 * sl.s * (0.8 + 0.2 * fp), accent, filter, {
          rotDeg: sl.rot, dashedOuter: styleId === "mint-square", radius: 28, borderW: 7
        });
        ctx.restore();
      });
    }
  }
  ctx.restore();

  // Optional Text Overlay on Video Style
  if (videoText && videoText.enabled && (videoText.headline || videoText.subtext)) {
    const ty = Number(videoText.y) || 1060;
    const fs = Number(videoText.size) || 44;
    const font = videoText.fontFamily || "Koh Santepheap";
    const pillColor = videoText.pillColor || "#F5B800";
    const txtColor = videoText.textColor || "#FFFFFF";
    const isDarkHex = (hex) => {
      const h = (hex || "").replace("#", "");
      if (h.length !== 6) return false;
      const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
    };
    const hlTextCol = isDarkHex(pillColor) ? "#FFFFFF" : "#111111";
    const pop = easeOutBack(prog(t, 0.05, 0.34), 1.35);
    ctx.save();
    ctx.translate(540, ty);
    ctx.scale(0.88 + 0.12 * pop, 0.88 + 0.12 * pop);
    ctx.translate(-540, -ty);

    if (videoText.cardBg) {
      drawRoundBox(ctx, 130, ty - fs - 16, 820, videoText.subtext ? fs * 2.8 + 34 : fs * 1.8 + 20, 26, {
        fill: "rgba(13, 15, 22, 0.86)",
        stroke: pillColor,
        lineWidth: 3,
        shadow: { blur: 32, y: 12 }
      });
    }

    if (videoText.headline) {
      drawRichLine(ctx, videoText.headline, 540, ty, {
        fontFamily: font,
        fontSize: fs,
        fontWeight: "900",
        color: txtColor,
        hlBg: pillColor,
        hlColor: hlTextCol,
        maxWidth: 780,
        strokeOutline: !videoText.cardBg
      });
    }
    if (videoText.subtext) {
      drawRichLine(ctx, videoText.subtext, 540, ty + fs * 1.42, {
        fontFamily: font,
        fontSize: Math.round(fs * 0.76),
        fontWeight: "700",
        color: txtColor,
        hlBg: pillColor,
        hlColor: hlTextCol,
        maxWidth: 780,
        strokeOutline: !videoText.cardBg
      });
    }
    ctx.restore();
  }
}

// Create 3 clean colorful built-in demo images so first load looks rich immediately
export function createDemoImages() {
  const palettes = [
    ["#FF9A9E", "#FECFEF", "#1E293B", "01"],
    ["#84FAB0", "#8FD3F4", "#0F172A", "02"],
    ["#F6D365", "#FDA085", "#1E293B", "03"]
  ];
  return palettes.map(([c1, c2, dark, num], idx) => {
    const c = document.createElement("canvas");
    c.width = 720; c.height = 720;
    const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 0, 720, 720);
    grd.addColorStop(0, c1);
    grd.addColorStop(1, c2);
    g.fillStyle = grd;
    g.fillRect(0, 0, 720, 720);

    // Decorative editorial shapes so B&W / Blur / Magnifier clearly show detail
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.beginPath(); g.arc(220 + idx * 90, 250, 170, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(15,23,42,0.14)";
    g.beginPath(); g.arc(490 - idx * 60, 470, 210, 0, Math.PI * 2); g.fill();

    g.strokeStyle = "rgba(255,255,255,0.6)";
    g.lineWidth = 6;
    g.strokeRect(48, 48, 624, 624);

    g.fillStyle = dark;
    g.font = '900 120px "Montserrat", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(`IMG ${num}`, 360, 340);
    g.font = '700 32px "Montserrat", sans-serif';
    g.fillText("Drop or Ctrl+V Photo", 360, 440);
    return c;
  });
}

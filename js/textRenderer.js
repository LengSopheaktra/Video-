// Pure Clean Minimalist Text Renderer + 8 Broadcast Text Animations + Full-Frame X/Y/Scale

const khmerSegmenter = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter("km", { granularity: "grapheme" })
  : null;

function splitGraphemes(str) {
  const s = String(str || "");
  if (khmerSegmenter) {
    return Array.from(khmerSegmenter.segment(s), (x) => x.segment);
  }
  return Array.from(s);
}

function clamp(v, min = 0, max = 1) { return Math.max(min, Math.min(max, v)); }
function prog(t, s, d) { return clamp((t - s) / Math.max(0.001, d)); }
function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
function easeOutQuart(x) { return 1 - Math.pow(1 - x, 4); }
function easeOutExpo(x) { return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); }

// Smooth damped spring (damping ratio ~0.68 — silky After Effects pop!)
function springOut(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 1 - Math.exp(-6.5 * x) * Math.cos(11 * x);
}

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

export function drawRoundBox(ctx, x, y, w, h, r, { fill, stroke, lineWidth = 0, shadow } = {}) {
  ctx.save();
  if (shadow) {
    ctx.shadowColor = shadow.color || "rgba(15, 23, 42, 0.22)";
    ctx.shadowBlur = shadow.blur ?? 28;
    ctx.shadowOffsetX = shadow.x ?? 0;
    ctx.shadowOffsetY = shadow.y ?? 10;
  }
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.shadowColor = "transparent";
  if (stroke && lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  ctx.restore();
}

export function parseSegments(text) {
  const str = String(text || "");
  const out = [];
  const regex = /\[([^\]]+)\]/g;
  let last = 0, m;
  while ((m = regex.exec(str)) !== null) {
    if (m.index > last) out.push({ text: str.slice(last, m.index), hl: false });
    out.push({ text: m[1], hl: true });
    last = regex.lastIndex;
  }
  if (last < str.length) out.push({ text: str.slice(last), hl: false });
  return out.length ? out : [{ text: "", hl: false }];
}

// Truncate parsed segments cleanly by Khmer grapheme count for Typewriter animation!
function sliceSegmentsByGraphemes(segs, ratio) {
  if (ratio >= 0.999) return { segs, done: true };
  const allGraphs = segs.map((s) => splitGraphemes(s.text));
  const total = allGraphs.reduce((acc, g) => acc + g.length, 0);
  let budget = Math.max(0, Math.round(total * ratio));
  const out = [];
  for (let i = 0; i < segs.length; i++) {
    if (budget <= 0) break;
    const g = allGraphs[i];
    const take = Math.min(budget, g.length);
    out.push({ text: g.slice(0, take).join(""), hl: segs[i].hl });
    budget -= take;
  }
  return { segs: out, done: false };
}

// Split segments into word-level tokens so "word-wave" animates each word smoothly!
function tokenizeWords(segs) {
  const tokens = [];
  for (const s of segs) {
    if (s.hl) {
      tokens.push({ text: s.text, hl: true });
    } else {
      const parts = s.text.split(/(\s+)/);
      for (const p of parts) {
        if (p) tokens.push({ text: p, hl: false, isSpace: /^\s+$/.test(p) });
      }
    }
  }
  return tokens;
}

export function drawRichLine(ctx, text, cx, cy, {
  fontFamily = "Kantumruy Pro",
  fontSize = 34,
  fontWeight = "700",
  color = "#0F172A",
  hlBg = "#2563EB",
  hlSoftBg = "rgba(37, 99, 235, 0.14)",
  hlMarkerBg = "rgba(59, 130, 246, 0.30)",
  hlColor = "#FFFFFF",
  hlMode = "pill",
  maxWidth = 680,
  align = "center",
  strokeOutline = false,
  softShadow = false,
  typeRatio = 1,
  showCursor = false,
  cursorColor = "#2563EB",
  wordWaveP = -1 // 0..1 when word-wave animation is active
} = {}) {
  const fullSegs = parseSegments(text);
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const padPill = (hlMode === "pill" || hlMode === "soft-pill") ? 20 : 0;
  const measureSegList = (list, fs) => {
    ctx.font = `${fontWeight} ${fs}px "${fontFamily}", "Montserrat", sans-serif`;
    let total = 0;
    for (const s of list) {
      total += ctx.measureText(s.text).width + (s.hl ? padPill : 0);
    }
    return total;
  };

  let fs = fontSize;
  let fullW = measureSegList(fullSegs, fs);
  while (fullW > maxWidth && fs > 20) {
    fs -= 2;
    fullW = measureSegList(fullSegs, fs);
  }
  ctx.font = `${fontWeight} ${fs}px "${fontFamily}", "Montserrat", sans-serif`;

  const startX = align === "center" ? cx - fullW / 2 : cx;
  let x = startX;
  const pillH = fs * 1.34;

  // Word-Wave mode: animate each word rising individually!
  if (wordWaveP >= 0 && wordWaveP < 0.999) {
    const tokens = tokenizeWords(fullSegs);
    const wordTokens = tokens.filter((tk) => !tk.isSpace);
    const nWords = Math.max(1, wordTokens.length);
    let wIdx = 0;

    for (const tk of tokens) {
      const w = ctx.measureText(tk.text).width;
      if (tk.isSpace) {
        x += w;
        continue;
      }
      const delay = (wIdx / nWords) * 0.55;
      const wp = easeOutQuart(clamp((wordWaveP - delay) / 0.45));
      wIdx++;

      ctx.save();
      ctx.globalAlpha *= wp;
      const wy = cy + (1 - wp) * 24;

      if (tk.hl && (hlMode === "pill" || hlMode === "soft-pill")) {
        drawRoundBox(ctx, x + 2, wy - pillH / 2, w + 16, pillH, 9, {
          fill: hlMode === "soft-pill" ? hlSoftBg : hlBg
        });
        ctx.fillStyle = hlMode === "soft-pill" ? hlBg : hlColor;
        ctx.fillText(tk.text, x + 10, wy + 1);
        x += w + 20;
      } else {
        if (tk.hl && hlMode === "marker") {
          drawRoundBox(ctx, x - 3, wy + fs * 0.08, w + 6, fs * 0.42, 6, { fill: hlMarkerBg });
        }
        if (softShadow) {
          ctx.shadowColor = "rgba(0,0,0,0.35)";
          ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
        }
        ctx.fillStyle = (tk.hl && hlMode === "text") ? hlBg : color;
        ctx.fillText(tk.text, x, wy + 1);
        x += w;
      }
      ctx.restore();
    }
    ctx.restore();
    return fullW;
  }

  // Standard or Typewriter mode
  const { segs, done } = typeRatio < 0.999
    ? sliceSegmentsByGraphemes(fullSegs, typeRatio)
    : { segs: fullSegs, done: true };

  for (const s of segs) {
    const w = ctx.measureText(s.text).width;
    if (s.hl && hlMode === "pill") {
      drawRoundBox(ctx, x + 2, cy - pillH / 2, w + 16, pillH, 10, { fill: hlBg });
      ctx.fillStyle = hlColor;
      ctx.fillText(s.text, x + 10, cy + 1);
      x += w + 20;
    } else if (s.hl && hlMode === "soft-pill") {
      drawRoundBox(ctx, x + 2, cy - pillH / 2, w + 16, pillH, 9, { fill: hlSoftBg });
      ctx.fillStyle = hlBg;
      ctx.fillText(s.text, x + 10, cy + 1);
      x += w + 20;
    } else if (s.hl && hlMode === "marker") {
      drawRoundBox(ctx, x - 3, cy + fs * 0.08, w + 6, fs * 0.42, 6, { fill: hlMarkerBg });
      if (softShadow) {
        ctx.shadowColor = "rgba(0,0,0,0.32)";
        ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
      }
      ctx.fillStyle = color;
      ctx.fillText(s.text, x, cy + 1);
      ctx.shadowColor = "transparent";
      x += w;
    } else {
      if (strokeOutline) {
        ctx.lineWidth = Math.max(5, fs * 0.15);
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#0B0D12";
        ctx.strokeText(s.text, x, cy + 1);
      } else if (softShadow) {
        ctx.shadowColor = "rgba(0,0,0,0.35)";
        ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
      }
      ctx.fillStyle = s.hl ? hlBg : color;
      ctx.fillText(s.text, x, cy + 1);
      ctx.shadowColor = "transparent";
      x += w;
    }
  }

  if (showCursor && !done) {
    drawRoundBox(ctx, x + 4, cy - fs * 0.48, 4, fs * 0.96, 2, { fill: cursorColor });
  }

  ctx.restore();
  return fullW;
}

function measureRichWidth(ctx, text, fontFamily, fontSize, fontWeight, hasPillPad = true) {
  const segs = parseSegments(text);
  ctx.save();
  ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", "Montserrat", sans-serif`;
  let total = 0;
  for (const s of segs) {
    total += ctx.measureText(s.text).width + (s.hl && hasPillPad ? 20 : 0);
  }
  ctx.restore();
  return total;
}

export function buildPhotoFilterCSS(filterState = {}) {
  const { mode = "color", blur = 0, brightness = 100 } = filterState;
  const parts = [];
  if (mode === "bw") {
    parts.push("grayscale(100%) contrast(108%)");
  } else if (mode === "white") {
    parts.push("brightness(132%) contrast(92%) saturate(85%)");
  } else if (mode === "black") {
    parts.push("grayscale(100%) brightness(68%) contrast(125%)");
  } else if (mode === "blue") {
    parts.push("contrast(106%) saturate(110%)");
  }
  if (brightness !== 100) {
    parts.push(`brightness(${brightness}%)`);
  }
  if (blur > 0) {
    parts.push(`blur(${blur}px)`);
  }
  return parts.length ? parts.join(" ") : "none";
}

export function applyPhotoColorOverlay(ctx, x, y, w, h, mode) {
  if (mode === "white") {
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(x, y, w, h);
  } else if (mode === "black") {
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(x, y, w, h);
  } else if (mode === "blue") {
    ctx.save();
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = "rgba(37, 99, 235, 0.58)";
    ctx.fillRect(x, y, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }
}

function drawScaledImage(ctx, img, x, y, w, h, zoom = 1, panX = 0, panY = 0, filterState = {}) {
  const mode = filterState?.mode || "color";
  const blur = Number(filterState?.blur) || 0;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 0);
  ctx.clip();
  ctx.fillStyle = mode === "black" ? "#111318" : "#F1F5F9";
  ctx.fillRect(x, y, w, h);
  if (img) {
    const iw = img.naturalWidth || img.width || 720;
    const ih = img.naturalHeight || img.height || 720;
    const pad = blur * 2.4;
    const tx = x - pad, ty = y - pad, tw = w + pad * 2, th = h + pad * 2;
    const ir = iw / ih;
    const br = tw / th;
    let dw, dh;
    if (ir > br) { dh = th * zoom; dw = dh * ir; }
    else { dw = tw * zoom; dh = dw / ir; }
    const dx = tx + (tw - dw) / 2 + panX;
    const dy = ty + (th - dh) / 2 + panY;
    ctx.filter = buildPhotoFilterCSS(filterState);
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.filter = "none";
    applyPhotoColorOverlay(ctx, x, y, w, h, mode);
  }
  ctx.restore();
}

function drawMinimalCheck(ctx, cx, cy, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 9, cy + 1);
  ctx.lineTo(cx - 2, cy + 8);
  ctx.lineTo(cx + 10, cy - 7);
  ctx.stroke();
  ctx.restore();
}

function drawShimmerOverlay(ctx, x, y, w, h, radius, p) {
  if (p <= 0 || p >= 1) return;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  const sx = x - w * 0.5 + p * (w * 2.0);
  const g = ctx.createLinearGradient(sx, y, sx + w * 0.35, y + h * 0.5);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.5, "rgba(255,255,255,0.32)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export function renderTextFrame(ctx, state, t, options = {}) {
  const W = 1080, H = 1920;
  const {
    template, theme, values, img,
    fontFamily = "Kantumruy Pro",
    accentOverride = "",
    textColorOverride = "",
    animId = "blur-focus",
    animSpeed = 1,
    exitAnim = true,
    cardScale = 1,
    posX = 540,
    posY = 460,
    imgScale = 1,
    imgPanX = 0,
    imgPanY = 0,
    imgFilter = { mode: "color", blur: 0 },
    previewBg = "checker"
  } = state;
  const { exportMode = false, greenScreen = false } = options;

  ctx.clearRect(0, 0, W, H);

  if (exportMode && greenScreen) {
    ctx.fillStyle = "#00FF00";
    ctx.fillRect(0, 0, W, H);
  } else if (!exportMode) {
    if (previewBg === "checker") {
      const s = 36;
      for (let y = 0; y < H; y += s) {
        for (let x = 0; x < W; x += s) {
          ctx.fillStyle = ((x / s + y / s) % 2 === 0) ? "#161922" : "#1E222E";
          ctx.fillRect(x, y, s, s);
        }
      }
    } else if (previewBg === "green") {
      ctx.fillStyle = "#00FF00";
      ctx.fillRect(0, 0, W, H);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#151924");
      g.addColorStop(1, "#0B0D13");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
  }

  const accent = accentOverride || theme.accent;
  const effTheme = textColorOverride ? { ...theme, textPrimary: textColorOverride } : theme;
  const softBg = accentOverride ? `${accentOverride}24` : (theme.accentSoft || "rgba(37,99,235,0.14)");
  const markerBg = accentOverride ? `${accentOverride}55` : (theme.marker || "rgba(59,130,246,0.32)");
  const muted = theme.textMuted || "#64748B";
  const borderSubtle = theme.borderSubtle || "rgba(15,23,42,0.08)";
  const cleanShadow = { blur: 32, y: 12, color: "rgba(15, 23, 42, 0.18)" };

  const id = template.id;
  const dur = Number(state.duration) || template.duration || 3.2;
  const st = t * animSpeed;

  // Exit envelope
  const exitP = (exitAnim && t > dur - 0.25)
    ? 1 - easeOutCubic(prog(t, dur - 0.25, 0.25))
    : 1;

  // Compute Animation Modifiers across the 8 Text Animation engines!
  let alpha = 1;
  let scaleX = 1, scaleY = 1;
  let offsetY = 0;
  let blurPx = 0;
  let typeRatio = 1;
  let showCursor = false;
  let wordWaveP = -1;
  let wipeP = 1;
  let slideClip = false;
  let shimmerP = -1;

  if (animId === "blur-focus") {
    const p = easeOutExpo(prog(st, 0, 0.65));
    alpha = clamp(prog(st, 0, 0.35));
    blurPx = (1 - p) * 14;
    const sc = 0.92 + 0.08 * p;
    scaleX = sc; scaleY = sc;
    offsetY = (1 - p) * 14;
  } else if (animId === "spring-pop") {
    const p = springOut(prog(st, 0, 0.72));
    alpha = clamp(prog(st, 0, 0.16));
    const sc = 0.55 + 0.45 * p;
    scaleX = sc; scaleY = sc;
  } else if (animId === "typewriter") {
    const boxP = easeOutQuart(prog(st, 0, 0.32));
    alpha = clamp(prog(st, 0, 0.18));
    offsetY = (1 - boxP) * 12;
    typeRatio = prog(st, 0.15, 1.25);
    showCursor = st < 1.65 && Math.floor(t * 8) % 2 === 0;
  } else if (animId === "word-wave") {
    const boxP = easeOutQuart(prog(st, 0, 0.35));
    alpha = clamp(prog(st, 0, 0.2));
    offsetY = (1 - boxP) * 14;
    wordWaveP = prog(st, 0.08, 0.95);
  } else if (animId === "mask-wipe") {
    wipeP = easeOutQuart(prog(st, 0, 0.68));
    alpha = clamp(prog(st, 0, 0.1));
  } else if (animId === "slide-mask") {
    const p = easeOutExpo(prog(st, 0, 0.62));
    slideClip = true;
    offsetY = (1 - p) * 150;
    alpha = clamp(prog(st, 0, 0.18));
  } else if (animId === "flip-3d") {
    const p = springOut(prog(st, 0, 0.75));
    alpha = clamp(prog(st, 0, 0.2));
    scaleY = Math.max(0.06, p);
    scaleX = 0.94 + 0.06 * Math.min(1, p);
    shimmerP = prog(st, 0.15, 0.65);
  } else if (animId === "float-shimmer") {
    const p = easeOutQuart(prog(st, 0, 0.45));
    alpha = p;
    offsetY = (1 - p) * 18 + Math.sin(t * 2.6) * 7;
    shimmerP = prog(st, 0.35, 1.1);
  }

  // Transform to arbitrary (posX, posY) across the FULL 1080x1920 frame + arbitrary cardScale!
  ctx.save();
  ctx.globalAlpha = clamp(alpha * exitP);
  if (blurPx > 0.25) {
    ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
  }

  ctx.translate(posX, posY);
  ctx.scale(cardScale, cardScale);

  // Optional Baseline Clip Window for Slide-Mask animation
  if (slideClip) {
    ctx.beginPath();
    ctx.rect(-490, -420, 980, 840);
    ctx.clip();
  }

  ctx.translate(0, offsetY);
  ctx.scale(scaleX, scaleY);

  const textAnimOpts = {
    typeRatio,
    showCursor,
    cursorColor: accent,
    wordWaveP
  };

  // Bounding box estimate for wipe & shimmer effects (centered at 0, 0)
  let boxW = 680, boxH = 120, boxR = 26;

  // Compute Laser Wipe horizontal clip if active (exact match between clip edge & laser bar)
  const wipeSpan = (template.baseW || 680) + 60;
  const wipeLeft = -wipeSpan / 2;
  if (wipeP < 0.999) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(wipeLeft, -450, wipeSpan * wipeP, 900);
    ctx.clip();
  }

  // ==================== DRAW ALL 12 CLEAN STYLES CENTERED AT (0, 0) ====================
  if (id === "clean-pill") {
    const textW = Math.min(680, measureRichWidth(ctx, values.text, fontFamily, 32, "700", true));
    const hasDot = Boolean((values.showDot || "").trim());
    boxW = Math.max(240, textW + (hasDot ? 98 : 68));
    boxH = 84; boxR = 42;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    if (hasDot) {
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(bx + 36, 0, 8, 0, Math.PI * 2); ctx.fill();
    }
    drawRichLine(ctx, values.text, bx + (hasDot ? 58 : 34) + textW / 2, 0, {
      fontFamily, fontSize: 32, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg, hlColor: theme.pillText,
      hlMode: theme.isLight ? "soft-pill" : "pill", maxWidth: 680, ...textAnimOpts
    });
  }

  else if (id === "clean-marker") {
    boxW = 820; boxH = values.line2 ? 150 : 84; boxR = 16;
    const txtCol = textColorOverride || (theme.isLight ? "#FFFFFF" : theme.textPrimary);
    const mCol = accentOverride ? `${accentOverride}80` : "rgba(245, 184, 0, 0.58)";
    drawRichLine(ctx, values.line1, 0, values.line2 ? -34 : 0, {
      fontFamily, fontSize: 46, fontWeight: "800",
      color: txtCol, hlBg: accent, hlMarkerBg: mCol, hlMode: "marker",
      maxWidth: 860, softShadow: true, ...textAnimOpts
    });
    if (values.line2) {
      drawRichLine(ctx, values.line2, 0, 38, {
        fontFamily, fontSize: 38, fontWeight: "600",
        color: txtCol, hlBg: accent, hlMarkerBg: mCol, hlMode: "marker",
        maxWidth: 860, softShadow: true,
        typeRatio: animId === "typewriter" ? prog(st, 0.75, 0.9) : 1,
        wordWaveP: animId === "word-wave" ? prog(st, 0.35, 0.85) : -1
      });
    }
  }

  else if (id === "clean-accent-line") {
    const hasSub = Boolean((values.sub || "").trim());
    const tw = measureRichWidth(ctx, values.title, fontFamily, 32, "700", true);
    ctx.save();
    ctx.font = `500 23px "${fontFamily}", "Montserrat", sans-serif`;
    const sw = hasSub ? ctx.measureText(values.sub).width : 0;
    ctx.restore();
    boxW = Math.min(780, Math.max(320, Math.max(tw, sw) + 96));
    boxH = hasSub ? 144 : 104; boxR = 22;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    drawRoundBox(ctx, bx + 22, by + 24, 7, boxH - 48, 4, { fill: accent });
    drawRichLine(ctx, values.title, bx + 50, hasSub ? by + 52 : 0, {
      fontFamily, fontSize: 32, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg, hlColor: theme.pillText,
      hlMode: theme.isLight ? "soft-pill" : "text", maxWidth: boxW - 76, align: "left", ...textAnimOpts
    });
    if (hasSub) {
      ctx.fillStyle = muted;
      ctx.font = `500 23px "${fontFamily}", "Montserrat", sans-serif`;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(values.sub, bx + 50, by + 102);
    }
  }

  else if (id === "clean-number-chip") {
    const textW = Math.min(580, measureRichWidth(ctx, values.text, fontFamily, 31, "700", true));
    boxW = Math.max(300, textW + 128);
    boxH = 88; boxR = 44;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    drawRoundBox(ctx, bx + 14, by + 14, 60, 60, 30, { fill: softBg });
    ctx.fillStyle = accent;
    ctx.font = '800 25px "Montserrat", sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(values.num || "01", bx + 44, 1);
    drawRichLine(ctx, values.text, bx + 94, 0, {
      fontFamily, fontSize: 31, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg, hlColor: theme.pillText,
      hlMode: theme.isLight ? "soft-pill" : "text", maxWidth: 580, align: "left", ...textAnimOpts
    });
  }

  else if (id === "clean-lower-third") {
    ctx.save();
    ctx.font = `700 32px "${fontFamily}", "Montserrat", sans-serif`;
    const nw = ctx.measureText(values.name || "").width;
    ctx.font = `500 23px "${fontFamily}", "Montserrat", sans-serif`;
    const rw = ctx.measureText(values.role || "").width;
    ctx.restore();
    boxW = Math.min(720, Math.max(260, Math.max(nw, rw) + 104));
    boxH = 128; boxR = 24;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(bx + 40, by + 48, 8, 0, Math.PI * 2); ctx.fill();
    drawRichLine(ctx, values.name || "", bx + 64, by + 48, {
      fontFamily, fontSize: 32, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg,
      hlMode: "soft-pill", maxWidth: boxW - 84, align: "left", ...textAnimOpts
    });
    ctx.fillStyle = muted;
    ctx.font = `500 23px "${fontFamily}", "Montserrat", sans-serif`;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(values.role || "", bx + 64, by + 90);
  }

  else if (id === "clean-caption-box") {
    const textW = Math.min(760, measureRichWidth(ctx, values.text, fontFamily, 34, "700", true));
    boxW = Math.max(280, textW + 74);
    boxH = 88; boxR = 22;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    drawRichLine(ctx, values.text, 0, 0, {
      fontFamily, fontSize: 34, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg, hlMarkerBg: markerBg,
      hlMode: "marker", maxWidth: 760, ...textAnimOpts
    });
  }

  else if (id === "clean-quote") {
    const hasFoot = Boolean((values.foot || "").trim());
    boxW = 720; boxH = hasFoot ? 246 : 206; boxR = 28;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    if (values.tag) {
      ctx.fillStyle = accent;
      ctx.font = `700 21px "${fontFamily}", "Montserrat", sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(values.tag, 0, by + 48);
    }
    drawRichLine(ctx, values.body, 0, by + 116, {
      fontFamily, fontSize: 35, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg, hlMarkerBg: markerBg,
      hlMode: "marker", maxWidth: boxW - 84, ...textAnimOpts
    });
    if (hasFoot) {
      ctx.fillStyle = muted;
      ctx.font = `500 22px "${fontFamily}", "Montserrat", sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(values.foot, 0, by + 186);
    }
  }

  else if (id === "clean-duo-pill") {
    ctx.save();
    ctx.font = `700 22px "${fontFamily}", "Montserrat", sans-serif`;
    const tagW = ctx.measureText(values.tag || "").width + 36;
    ctx.restore();
    const txtW = Math.min(560, measureRichWidth(ctx, values.text, fontFamily, 30, "700", true));
    boxW = Math.max(340, tagW + txtW + 64);
    boxH = 84; boxR = 42;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    drawRoundBox(ctx, bx + 12, by + 12, tagW, 60, 30, { fill: accent });
    ctx.fillStyle = theme.pillText;
    ctx.font = `700 22px "${fontFamily}", "Montserrat", sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(values.tag || "", bx + 12 + tagW / 2, 1);

    drawRichLine(ctx, values.text, bx + tagW + 32, 0, {
      fontFamily, fontSize: 30, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg,
      hlMode: theme.isLight ? "soft-pill" : "text", maxWidth: 560, align: "left", ...textAnimOpts
    });
  }

  else if (id === "clean-social-tag") {
    ctx.save();
    ctx.font = `700 27px "Montserrat", "${fontFamily}", sans-serif`;
    const hw = ctx.measureText(values.handle || "").width;
    ctx.restore();
    boxW = hw + 118; boxH = 78; boxR = 39;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    drawRoundBox(ctx, bx + 12, by + 12, 54, 54, 27, { fill: accent });
    ctx.fillStyle = theme.pillText;
    ctx.font = '800 20px "Montserrat", sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText((values.icon || "FB").slice(0, 3), bx + 39, 1);
    drawRichLine(ctx, values.handle || "", bx + 82, 1, {
      fontFamily: "Montserrat", fontSize: 27, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, maxWidth: 560, align: "left", ...textAnimOpts
    });
  }

  else if (id === "clean-list") {
    boxW = 710; boxH = 330; boxR = 28;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    ctx.fillStyle = muted;
    ctx.font = `700 22px "${fontFamily}", "Montserrat", sans-serif`;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(values.header || "", bx + 40, by + 48);

    [values.s1, values.s2, values.s3].forEach((txt, i) => {
      const sp = easeOutCubic(prog(st, 0.14 + i * 0.22, 0.34));
      if (sp <= 0.01) return;
      const ry = by + 114 + i * 74;
      ctx.save();
      ctx.globalAlpha *= sp;
      drawRoundBox(ctx, bx + 38, ry - 18, 36, 36, 18, { fill: softBg });
      drawMinimalCheck(ctx, bx + 56, ry, accent);
      drawRichLine(ctx, txt, bx + 94, ry, {
        fontFamily, fontSize: 29, fontWeight: "600",
        color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg,
        hlMode: theme.isLight ? "soft-pill" : "text", maxWidth: boxW - 130, align: "left",
        typeRatio: animId === "typewriter" ? prog(st, 0.2 + i * 0.35, 0.5) : 1
      });
      ctx.restore();
    });
  }

  else if (id === "clean-split-stat") {
    boxW = 720; boxH = 156; boxR = 26;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    ctx.fillStyle = accent;
    ctx.font = '800 62px "Montserrat", sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(values.num || "95%", bx + 130, 2);

    ctx.fillStyle = borderSubtle;
    ctx.fillRect(bx + 246, by + 32, 2, boxH - 64);

    drawRichLine(ctx, values.line1 || "", bx + 278, by + 58, {
      fontFamily, fontSize: 30, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg,
      hlMode: "soft-pill", maxWidth: 410, align: "left", ...textAnimOpts
    });
    ctx.fillStyle = muted;
    ctx.font = `500 23px "${fontFamily}", "Montserrat", sans-serif`;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(values.line2 || "", bx + 278, by + 104);
  }

  else if (id === "clean-photo-card") {
    boxW = 620; boxH = 710; boxR = 28;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.cardBgSolid, stroke: borderSubtle, lineWidth: 1.5,
      shadow: { blur: 40, y: 16, color: "rgba(15,23,42,0.22)" }
    });
    ctx.save();
    roundRectPath(ctx, bx + 20, by + 20, boxW - 40, 580, 18);
    ctx.clip();
    drawScaledImage(ctx, img, bx + 20, by + 20, boxW - 40, 580, imgScale, imgPanX, imgPanY, imgFilter);
    ctx.restore();
    drawRichLine(ctx, values.caption, 0, by + 654, {
      fontFamily, fontSize: 29, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg,
      hlMode: theme.isLight ? "soft-pill" : "text", maxWidth: boxW - 56, ...textAnimOpts
    });
  }

  else if (id === "viral-stroke") {
    const txtCol = textColorOverride || "#FFFFFF";
    const textW = Math.min(860, measureRichWidth(ctx, values.text, fontFamily, 50, "900", false));
    boxW = Math.max(300, textW + 40); boxH = 92; boxR = 0;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    drawRichLine(ctx, values.text, 0, 0, {
      fontFamily, fontSize: 50, fontWeight: "900",
      color: txtCol, hlBg: accent, hlColor: accent,
      hlMode: "text", strokeOutline: true, maxWidth: 860, ...textAnimOpts
    });
    ctx.restore();
  }

  else if (id === "highlight-strip") {
    const textW = Math.min(800, measureRichWidth(ctx, values.text, fontFamily, 38, "800", true));
    boxW = Math.max(260, textW + 68); boxH = 82; boxR = 16;
    const stripFill = accent;
    const mainCol = textColorOverride || theme.pillText || "#FFFFFF";
    drawRoundBox(ctx, -boxW / 2, -boxH / 2, boxW, boxH, boxR, {
      fill: stripFill, shadow: { blur: 26, y: 10, color: "rgba(0,0,0,0.28)" }
    });
    drawRichLine(ctx, values.text, 0, 0, {
      fontFamily, fontSize: 38, fontWeight: "800",
      color: mainCol, hlBg: "rgba(0,0,0,0.26)", hlColor: "#FFFFFF",
      hlMode: "pill", maxWidth: 800, ...textAnimOpts
    });
  }

  else if (id === "glass-banner") {
    boxW = 860; boxH = 104; boxR = 20;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: theme.isLight ? "rgba(255,255,255,0.88)" : "rgba(12,16,26,0.82)",
      stroke: theme.isLight ? "rgba(15,23,42,0.10)" : "rgba(255,255,255,0.14)",
      lineWidth: 1.5, shadow: cleanShadow
    });
    drawRoundBox(ctx, bx + 48, by, boxW - 96, 5, 3, { fill: accent });
    drawRichLine(ctx, values.text, 0, 2, {
      fontFamily, fontSize: 36, fontWeight: "800",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg,
      hlColor: theme.pillText, hlMode: "soft-pill", maxWidth: boxW - 76, ...textAnimOpts
    });
  }

  else if (id === "grad-pill") {
    const textW = Math.min(780, measureRichWidth(ctx, values.text, fontFamily, 36, "800", true));
    boxW = Math.max(300, textW + 84); boxH = 88; boxR = 44;
    const bx = -boxW / 2, by = -boxH / 2;
    const grd = ctx.createLinearGradient(bx, by, bx + boxW, by + boxH);
    grd.addColorStop(0, accent);
    grd.addColorStop(1, theme.isLight ? "#0F172A" : "#6366F1");
    drawRoundBox(ctx, bx, by, boxW, boxH, boxR, {
      fill: grd, stroke: "rgba(255,255,255,0.28)", lineWidth: 2,
      shadow: { blur: 28, y: 12, color: "rgba(0,0,0,0.34)" }
    });
    const mainCol = textColorOverride || "#FFFFFF";
    drawRichLine(ctx, values.text, 0, 0, {
      fontFamily, fontSize: 36, fontWeight: "800",
      color: mainCol, hlBg: "rgba(255,255,255,0.22)", hlColor: "#FEF08A",
      hlMode: "pill", maxWidth: 780, ...textAnimOpts
    });
  }

  else if (id === "neon-glow") {
    const txtCol = textColorOverride || "#FFFFFF";
    const textW = Math.min(860, measureRichWidth(ctx, values.text, fontFamily, 46, "900", false));
    boxW = Math.max(300, textW + 48); boxH = 92; boxR = 0;
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 0;
    drawRichLine(ctx, values.text, 0, 0, {
      fontFamily, fontSize: 46, fontWeight: "900",
      color: txtCol, hlBg: accent, hlColor: accent,
      hlMode: "text", maxWidth: 860, ...textAnimOpts
    });
    ctx.restore();
  }

  else if (id === "split-tag") {
    const textW = Math.min(780, measureRichWidth(ctx, values.text, fontFamily, 34, "700", true));
    boxW = Math.max(320, textW + 76); boxH = 122; boxR = 24;
    const bx = -boxW / 2, by = -boxH / 2;
    drawRoundBox(ctx, bx, by + 22, boxW, 92, boxR, {
      fill: theme.cardBg, stroke: borderSubtle, lineWidth: 1.5, shadow: cleanShadow
    });
    const tagTxt = values.tag || "TIP";
    ctx.save();
    ctx.font = `800 20px "Montserrat", "${fontFamily}", sans-serif`;
    const tw = Math.max(90, ctx.measureText(tagTxt).width + 34);
    ctx.restore();
    drawRoundBox(ctx, -tw / 2, by + 2, tw, 36, 18, { fill: accent, shadow: { blur: 12, y: 4, color: "rgba(0,0,0,0.25)" } });
    ctx.fillStyle = theme.pillText || "#FFFFFF";
    ctx.font = `800 20px "Montserrat", "${fontFamily}", sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(tagTxt, 0, by + 21);
    drawRichLine(ctx, values.text, 0, by + 70, {
      fontFamily, fontSize: 34, fontWeight: "700",
      color: effTheme.textPrimary, hlBg: accent, hlSoftBg: softBg,
      hlColor: theme.pillText, hlMode: "soft-pill", maxWidth: 780, ...textAnimOpts
    });
  }

  // Shimmer sheen pass (for 3D Flip & Float Shimmer)
  if (shimmerP > 0 && shimmerP < 1 && id !== "clean-marker" && id !== "viral-stroke" && id !== "neon-glow") {
    drawShimmerOverlay(ctx, -boxW / 2, -boxH / 2, boxW, boxH, boxR, shimmerP);
  }

  if (wipeP < 0.999) {
    ctx.restore();
    // Glowing leading laser bar locked to exact clip edge!
    if (wipeP > 0.02) {
      const lx = wipeLeft + wipeSpan * wipeP;
      drawRoundBox(ctx, lx - 2, -boxH / 2 - 6, 5, boxH + 12, 3, {
        fill: accent,
        shadow: { color: accent, blur: 18, y: 0 }
      });
    }
  }

  ctx.restore();
}

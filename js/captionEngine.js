// Free Caption Studio Engine: SRT Import/Export + Client-side Audio Extract + Gemini Free API (BYOK) + Project JSON + 9:16 Composite Renderer

import { TEXT_TEMPLATES, TEXT_THEMES } from "./textStyles.js?v=13";
import { renderTextFrame } from "./textRenderer.js?v=13";

export function formatTimeShort(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(1)}`;
}

function toSrtTimestamp(sec) {
  const msTotal = Math.max(0, Math.round((Number(sec) || 0) * 1000));
  const h = Math.floor(msTotal / 3600000);
  const m = Math.floor((msTotal % 3600000) / 60000);
  const s = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  const p = (n, len = 2) => String(n).padStart(len, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

const KH_DIGITS = { "០": "0", "១": "1", "២": "2", "៣": "3", "៤": "4", "៥": "5", "៦": "6", "៧": "7", "៨": "8", "៩": "9" };
function normalizeDigits(str) {
  return String(str || "").replace(/[០-៩]/g, (ch) => KH_DIGITS[ch] || ch);
}

function parseSrtTimestamp(str) {
  const clean = normalizeDigits(str)
    .trim()
    .replace(/[,\u060C]/g, ".")
    .replace(/[^\d:.]/g, "");
  const parts = clean.split(":").map((x) => parseFloat(x) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

// Auto-decode UTF-8 / UTF-16LE / UTF-16BE subtitle files cleanly (handles Windows Notepad & CapCut!)
export async function readSubtitleFileText(file) {
  const buf = await file.arrayBuffer();
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) {
    return new TextDecoder("utf-16le").decode(u8.subarray(2));
  }
  if (u8.length >= 2 && u8[0] === 0xFE && u8[1] === 0xFF) {
    return new TextDecoder("utf-16be").decode(u8.subarray(2));
  }
  if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) {
    return new TextDecoder("utf-8").decode(u8.subarray(3));
  }
  // Heuristic: many null bytes means UTF-16 without BOM
  let nulls = 0;
  const sample = Math.min(u8.length, 200);
  for (let i = 0; i < sample; i++) if (u8[i] === 0) nulls++;
  if (sample > 10 && nulls / sample > 0.25) {
    return new TextDecoder("utf-16le").decode(u8);
  }
  return new TextDecoder("utf-8").decode(u8);
}

const TIME_LINE_RE = /((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[,.]\d{1,3})?)\s*(?:-->|->|–>|—>|→)\s*((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[,.]\d{1,3})?)(.*)$/;

export function parseSRT(rawText) {
  const text = String(rawText || "")
    .replace(/^\uFEFF/, "")
    .replace(/\u200B/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\uFF1A/g, ":")
    .replace(/\uFF0C/g, ",")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const lines = text.split("\n");
  const cues = [];

  let i = 0;
  while (i < lines.length) {
    const m = normalizeDigits(lines[i]).match(TIME_LINE_RE);
    if (!m) { i++; continue; }

    const start = Number(Math.max(0, parseSrtTimestamp(m[1])).toFixed(2));
    const end = Number(Math.max(start + 0.3, parseSrtTimestamp(m[2])).toFixed(2));
    const trailing = String(m[3] || "")
      .replace(/\b(?:align|position|line|size|vertical):[^\s]+/gi, "")
      .trim();
    i++;

    const bodyLines = [];
    if (trailing) {
      // Preserve original line substring after the second timestamp (keeps Khmer digits intact!)
      const arrowIdx = lines[i - 1].search(/(?:-->|->|–>|—>|→)/);
      if (arrowIdx >= 0) {
        const afterArrow = lines[i - 1].slice(arrowIdx).replace(/^(?:-->|->|–>|—>|→)\s*/, "");
        const origRest = afterArrow.replace(/^(?:[\d០-៩]{1,2}:)?[\d០-៩]{1,2}:[\d០-៩]{2}(?:[,.][\d០-៩]{1,3})?\s*/, "")
          .replace(/\b(?:align|position|line|size|vertical):[^\s]+/gi, "")
          .trim();
        if (origRest) bodyLines.push(origRest.replace(/<[^>]+>/g, "").replace(/\{[^}]*\}/g, ""));
      }
    }

    while (i < lines.length) {
      const cur = lines[i];
      const trimmed = cur.trim();
      if (!trimmed) { i++; break; }
      if (TIME_LINE_RE.test(normalizeDigits(trimmed))) break;
      if (/^\d+$/.test(normalizeDigits(trimmed)) && i + 1 < lines.length && TIME_LINE_RE.test(normalizeDigits(lines[i + 1].trim()))) {
        break;
      }
      bodyLines.push(trimmed.replace(/<[^>]+>/g, "").replace(/\{[^}]*\}/g, ""));
      i++;
    }

    const body = bodyLines.join(" ").replace(/\s+/g, " ").trim();
    if (body) {
      cues.push({
        id: `c_${Date.now()}_${cues.length}`,
        start,
        end,
        text: body,
        override: null
      });
    }
  }

  // Fallback for plain .txt script files with no timestamps: auto-time each line
  if (!cues.length && !text.includes("-->")) {
    const plainLines = lines
      .map((l) => l.trim())
      .filter((l) => l && !/^WEBVTT/i.test(l) && !/^\d+$/.test(l));
    let cursor = 0;
    plainLines.forEach((line, idx) => {
      const dur = Math.max(1.8, Math.min(4.0, line.length * 0.085));
      cues.push({
        id: `t_${Date.now()}_${idx}`,
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        text: line,
        override: null
      });
      cursor += dur;
    });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function formatSRT(cues) {
  return (cues || [])
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((c, i) => `${i + 1}\n${toSrtTimestamp(c.start)} --> ${toSrtTimestamp(c.end)}\n${c.text.trim()}`)
    .join("\n\n") + "\n";
}

// Convert a single cue string cleanly into the fields expected by any of the 12 Clean Text templates
export function mapTextToTemplateValues(tpl, cueText, cueIndex = 0) {
  const txt = String(cueText || "").trim();
  const id = tpl?.id || "clean-caption-box";
  if (id === "clean-pill") return { text: txt, showDot: "●" };
  if (id === "clean-caption-box") return { text: txt };
  if (id === "clean-marker") {
    const words = txt.split(/\s+/);
    if (words.length <= 5 || txt.length <= 26) return { line1: txt, line2: "" };
    const mid = Math.ceil(words.length / 2);
    return { line1: words.slice(0, mid).join(" "), line2: words.slice(mid).join(" ") };
  }
  if (id === "clean-accent-line") return { title: txt, sub: "" };
  if (id === "clean-number-chip") return { num: String(cueIndex + 1).padStart(2, "0"), text: txt };
  if (id === "clean-lower-third") return { name: txt, role: "" };
  if (id === "clean-quote") return { tag: "", body: txt, foot: "" };
  if (id === "clean-duo-pill") return { tag: String(cueIndex + 1).padStart(2, "0"), text: txt };
  if (id === "clean-social-tag") return { icon: "CC", handle: txt };
  if (id === "clean-list") return { header: "", s1: txt, s2: "", s3: "" };
  if (id === "clean-split-stat") return { num: String(cueIndex + 1).padStart(2, "0"), line1: txt, line2: "" };
  if (id === "clean-photo-card") return { caption: txt };
  if (id === "viral-stroke" || id === "highlight-strip" || id === "glass-banner" || id === "grad-pill" || id === "neon-glow") {
    return { text: txt };
  }
  if (id === "split-tag") return { tag: `#${String(cueIndex + 1).padStart(2, "0")}`, text: txt };
  return { text: txt };
}

export function buildCaptionProjectJSON(capState) {
  return JSON.stringify({
    version: 1,
    app: "KhmerStudioCaptionProject",
    videoName: capState.videoName || "",
    duration: capState.duration || 0,
    fitMode: capState.fitMode || "contain-blur",
    globalStyle: { ...capState.globalStyle },
    cues: capState.cues.map((c) => ({
      id: c.id,
      start: Number(c.start),
      end: Number(c.end),
      text: c.text,
      override: c.override ? { ...c.override } : null
    }))
  }, null, 2);
}

export function parseCaptionProjectJSON(raw) {
  const data = JSON.parse(raw);
  if (!data || !Array.isArray(data.cues)) {
    throw new Error("Invalid project file format");
  }
  return data;
}

// Encode Float32 PCM mono samples to 16-bit WAV Uint8Array
function encodeWavMono16(samples, sampleRate) {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);
  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    off += 2;
  }
  return new Uint8Array(buffer);
}

function bytesToBase64(u8) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

// Extract compact 12kHz/16kHz mono WAV audio right in the browser (works 100% free on Vercel!)
export async function extractAudioWavBase64(file, targetRate = 12000, maxSec = 240) {
  const arrBuf = await file.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const decodeCtx = new AC();
  let decoded;
  try {
    decoded = await decodeCtx.decodeAudioData(arrBuf);
  } finally {
    try { await decodeCtx.close(); } catch {}
  }

  const dur = Math.min(decoded.duration, maxSec);
  const frameCount = Math.max(1, Math.ceil(dur * targetRate));
  const offCtx = new OfflineAudioContext(1, frameCount, targetRate);
  const src = offCtx.createBufferSource();
  src.buffer = decoded;
  src.connect(offCtx.destination);
  src.start(0, 0, dur);
  const rendered = await offCtx.startRendering();
  const wav = encodeWavMono16(rendered.getChannelData(0), targetRate);
  return {
    base64: bytesToBase64(wav),
    mimeType: "audio/wav",
    duration: decoded.duration,
    truncated: decoded.duration > maxSec,
    bytes: wav.byteLength
  };
}

export async function transcribeWithGemini({ apiKey, audioBase64, mimeType = "audio/wav", duration = 0, language = "km", autoHighlight = true }) {
  const key = (apiKey || "").trim();
  if (!key) throw new Error("សូមបញ្ចូល Google AI Studio (Gemini) Free API Key ជាមុន!");

  const langHint = language === "km"
    ? "Transcribe spoken audio in accurate, natural Khmer script (ភាសាខ្មែរ). Keep brand names or English terms in English."
    : language === "en"
    ? "Transcribe spoken audio in accurate English."
    : "Transcribe in the exact language spoken (Khmer/English mix preserved naturally).";

  const hlHint = autoHighlight
    ? "Wrap the 1 or 2 most impactful words or numbers in each caption inside [square brackets] for visual highlighting (example: 'ញ៉ាំទឹក [២ លីត្រ] រាល់ថ្ងៃ')."
    : "Do not add square brackets.";

  const prompt = [
    "You are a precision short-form video subtitle editor for 9:16 Reels/TikTok.",
    langHint,
    `The audio duration is approximately ${duration.toFixed(1)} seconds.`,
    "Split speech into short, punchy readable captions (about 1.2 to 3.2 seconds each, max ~40 characters per cue).",
    "Every caption MUST have accurate start and end timestamps in seconds (numbers, e.g. 0.4, 2.6), strictly non-overlapping and sorted chronologically.",
    hlHint,
    "Return ONLY valid JSON array with no markdown or extra text: [{\"start\":0.0,\"end\":2.1,\"text\":\"...\"}]"
  ].join("\n");

  const models = ["gemini-3.8-flash", "gemini-flash-latest", "gemini-2.5-flash"];
  let lastErr = null;
  let quotaOrAuthErr = null;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: audioBase64 } }
            ]
          }],
          generationConfig: {
            temperature: 0.15,
            responseMimeType: "application/json"
          }
        })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.error?.message || `HTTP ${res.status}`;
        // Don't retry other models for auth/key errors — show the real error right away!
        if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 429) {
          if (!/no longer available|not found|deprecated/i.test(msg)) {
            quotaOrAuthErr = new Error(msg);
            break;
          }
        }
        lastErr = new Error(msg);
        continue;
      }
      const data = await res.json();
      const rawTxt = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const cleaned = rawTxt.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      const arr = JSON.parse(cleaned);
      if (!Array.isArray(arr)) throw new Error("Gemini returned non-array JSON");
      const cues = arr
        .filter((it) => it && String(it.text || "").trim())
        .map((it, idx) => {
          const start = Number(Math.max(0, Number(it.start) || 0).toFixed(2));
          const end = Number(Math.max(start + 0.4, Number(it.end) || start + 2.0).toFixed(2));
          return {
            id: `ai_${Date.now()}_${idx}`,
            start,
            end,
            text: String(it.text).trim(),
            override: null
          };
        })
        .sort((a, b) => a.start - b.start);
      if (!cues.length) throw new Error("រកមិនឃើញពាក្យនិយាយក្នុងវីដេអូនេះទេ");
      return { cues, model };
    } catch (err) {
      lastErr = err;
    }
  }
  throw quotaOrAuthErr || lastErr || new Error("Gemini transcription failed");
}

// Reusable tiny offscreen canvas for ultra-fast GPU-free video background blur (~30x faster than full-res 1080x1920 blur!)
let bgBlurCanvas = null;
function getBgBlurCanvas() {
  if (!bgBlurCanvas) {
    bgBlurCanvas = document.createElement("canvas");
    bgBlurCanvas.width = 180;
    bgBlurCanvas.height = 320;
  }
  return bgBlurCanvas;
}

let overlayCanvas = null;
function getOverlayCanvas() {
  if (!overlayCanvas) {
    overlayCanvas = document.createElement("canvas");
    overlayCanvas.width = 1080;
    overlayCanvas.height = 1920;
  }
  return overlayCanvas;
}

export function getActiveCue(cues, t) {
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (t >= c.start && t <= c.end) return { cue: c, index: i };
  }
  return null;
}

export const SNAP_GUIDES = {
  x: [540],
  y: [
    { val: 320, label: "UP (លើ)" },
    { val: 960, label: "MID (កណ្តាល)" },
    { val: 1420, label: "DOWN (ក្រោម)" }
  ]
};

function drawAlignmentGuides(ctx, posX, posY, isDragging = false) {
  const W = 1080, H = 1920;
  ctx.save();

  // Subtle 9:16 Reels / TikTok safe-zone rectangle
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.strokeRect(90, 180, W - 180, 1440);
  ctx.setLineDash([]);

  // Vertical Center Guide (X = 540)
  const hitX = Math.abs(posX - 540) <= 14;
  ctx.strokeStyle = hitX ? "#38bdf8" : (isDragging ? "rgba(56,189,248,0.45)" : "rgba(255,255,255,0.22)");
  ctx.lineWidth = hitX ? 3.5 : 2;
  ctx.setLineDash(hitX ? [] : [12, 10]);
  ctx.beginPath();
  ctx.moveTo(540, 0);
  ctx.lineTo(540, H);
  ctx.stroke();

  // Horizontal Guides: UP (320), MID (960), DOWN (1420)
  for (const g of SNAP_GUIDES.y) {
    const hitY = Math.abs(posY - g.val) <= 14;
    ctx.strokeStyle = hitY ? "#38bdf8" : (isDragging ? "rgba(56,189,248,0.42)" : "rgba(255,255,255,0.22)");
    ctx.lineWidth = hitY ? 3.5 : 2;
    ctx.setLineDash(hitY ? [] : [12, 10]);
    ctx.beginPath();
    ctx.moveTo(0, g.val);
    ctx.lineTo(W, g.val);
    ctx.stroke();

    // Small readable pill badge on left edge
    ctx.setLineDash([]);
    ctx.fillStyle = hitY ? "#38bdf8" : "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(18, g.val - 20, 152, 32);
    ctx.fillStyle = hitY ? "#041a2b" : "rgba(226, 232, 240, 0.88)";
    ctx.font = '700 18px "Inter", "Kantumruy Pro", sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(g.label, 28, g.val - 3);
  }

  // Center X pill tag at top
  ctx.setLineDash([]);
  ctx.fillStyle = hitX ? "#38bdf8" : "rgba(15, 23, 42, 0.72)";
  ctx.fillRect(540 - 62, 18, 124, 30);
  ctx.fillStyle = hitX ? "#041a2b" : "rgba(226, 232, 240, 0.88)";
  ctx.font = '700 16px "Inter", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("CENTER X", 540, 33);

  ctx.restore();
}

export function renderCaptionCompositeFrame(ctx, videoEl, capState, t, opts = {}) {
  const { exportMode = false } = opts;
  const W = 1080, H = 1920;
  ctx.clearRect(0, 0, W, H);

  // Background & Video Layer
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#10141F");
  grad.addColorStop(1, "#07090F");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const hasVideo = videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0;
  if (hasVideo) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const vr = vw / vh;
    const br = W / H;
    const fitMode = capState.fitMode || "contain-blur";

    if (fitMode === "cover" || Math.abs(vr - br) < 0.08) {
      let dw, dh;
      if (vr > br) { dh = H; dw = dh * vr; }
      else { dw = W; dh = dw / vr; }
      ctx.drawImage(videoEl, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      // Fast creamy blurred video fill backdrop (drawn at 180x320 then scaled up — zero lag during drag!)
      if (fitMode === "contain-blur") {
        const bc = getBgBlurCanvas();
        const bctx = bc.getContext("2d");
        const bw = bc.width, bh = bc.height;
        bctx.clearRect(0, 0, bw, bh);
        const bdh = bh * 1.08, bdw = bdh * vr;
        bctx.save();
        bctx.filter = "blur(8px) brightness(55%)";
        bctx.drawImage(videoEl, (bw - bdw) / 2, (bh - bdh) / 2, bdw, bdh);
        bctx.filter = "none";
        bctx.restore();
        ctx.drawImage(bc, 0, 0, W, H);
      }
      const dw = W;
      const dh = dw / vr;
      ctx.drawImage(videoEl, 0, (H - dh) / 2, dw, dh);
    }
  } else if (!capState.cues || !capState.cues.length) {
    // Clean empty-state guide on canvas (only shown when no cues exist yet)
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.setLineDash([14, 14]);
    ctx.lineWidth = 4;
    ctx.strokeRect(80, 260, W - 160, H - 520);
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = '800 44px "Kantumruy Pro", "Montserrat", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("🎙 AI Caption Studio", W / 2, H / 2 - 48);
    ctx.fillStyle = "rgba(148,163,184,0.9)";
    ctx.font = '600 28px "Kantumruy Pro", "Montserrat", sans-serif';
    ctx.fillText("ទម្លាក់ Video (.MP4) នៅខាងស្តាំដើម្បីចាប់ផ្តើម", W / 2, H / 2 + 22);
    ctx.restore();
  }

  // Active Caption Cue rendered via our exact Clean Text Renderer!
  const hit = getActiveCue(capState.cues, t);
  const g = capState.globalStyle;
  let activeX = g.posX ?? 540;
  let activeY = g.posY ?? 1420;
  if (hit) {
    activeX = hit.cue.override?.posX ?? g.posX ?? 540;
    activeY = hit.cue.override?.posY ?? g.posY ?? 1420;
  }

  // Draw preview-only alignment guides BEHIND the caption text (NEVER rendered during video export!)
  if (!exportMode && (capState.showGuides || capState.isDraggingGuide)) {
    drawAlignmentGuides(ctx, activeX, activeY, Boolean(capState.isDraggingGuide));
  }

  if (hit) {
    const { cue, index } = hit;
    const ov = cue.override || {};
    const tplId = ov.templateId || g.templateId || "clean-caption-box";
    const themeId = ov.themeId || g.themeId || "matte-dark";
    const template = TEXT_TEMPLATES.find((x) => x.id === tplId) || TEXT_TEMPLATES[5] || TEXT_TEMPLATES[0];
    const theme = TEXT_THEMES.find((x) => x.id === themeId) || TEXT_THEMES[1] || TEXT_THEMES[0];
    const cueDur = Math.max(0.4, cue.end - cue.start);
    const localT = Math.max(0, t - cue.start);

    const oc = getOverlayCanvas();
    const octx = oc.getContext("2d");
    renderTextFrame(octx, {
      template,
      theme,
      values: mapTextToTemplateValues(template, cue.text, index),
      duration: cueDur,
      fontFamily: ov.fontFamily || g.fontFamily || "Kantumruy Pro",
      accentOverride: ov.accentOverride !== undefined ? ov.accentOverride : (g.accentOverride || ""),
      textColorOverride: ov.textColorOverride !== undefined ? ov.textColorOverride : (g.textColorOverride || ""),
      animId: ov.animId || g.animId || "spring-pop",
      animSpeed: ov.animSpeed ?? g.animSpeed ?? 1.1,
      exitAnim: g.exitAnim ?? true,
      cardScale: ov.cardScale ?? g.cardScale ?? 1.0,
      posX: activeX,
      posY: activeY,
      img: capState.logoImg || null,
      imgScale: 1,
      imgPanX: 0,
      imgPanY: 0,
      imgFilter: { mode: "color", blur: 0 },
      previewBg: "checker"
    }, localT, { exportMode: true, greenScreen: false });

    ctx.drawImage(oc, 0, 0);

    // Pro CapCut/Premiere selection bounding box + corner resize dots (preview only!)
    if (!exportMode && (capState.showGuides || capState.isDraggingGuide)) {
      const sc = ov.cardScale ?? g.cardScale ?? 1.0;
      const hw = Math.min(490, ((template.baseW || 680) * sc) / 2 + 16);
      const hh = Math.min(260, (template.hasImage ? 360 : 62) * sc + 16);
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(activeX - hw, activeY - hh, hw * 2, hh * 2);
      ctx.fillStyle = "#FFFFFF";
      for (const [cx, cy] of [
        [activeX - hw, activeY - hh],
        [activeX + hw, activeY - hh],
        [activeX - hw, activeY + hh],
        [activeX + hw, activeY + hh]
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

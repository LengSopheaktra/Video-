// Free Caption Studio Engine: SRT Import/Export + Client-side Audio Extract + Gemini Free API (BYOK) + Project JSON + 9:16 Composite Renderer

import { TEXT_TEMPLATES, TEXT_THEMES } from "./textStyles.js?v=7";
import { renderTextFrame } from "./textRenderer.js?v=7";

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

function parseSrtTimestamp(str) {
  const clean = str.trim().replace(",", ".");
  const parts = clean.split(":");
  if (parts.length !== 3) return 0;
  return (parseFloat(parts[0]) || 0) * 3600 + (parseFloat(parts[1]) || 0) * 60 + (parseFloat(parts[2]) || 0);
}

export function parseSRT(rawText) {
  const text = (rawText || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const cues = [];
  for (const blk of blocks) {
    const lines = blk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx === -1) continue;
    const [sStr, eStr] = lines[timeIdx].split("-->").map((x) => x.trim().split(" ")[0]);
    const start = Number(parseSrtTimestamp(sStr).toFixed(2));
    const end = Number(Math.max(start + 0.3, parseSrtTimestamp(eStr)).toFixed(2));
    const body = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    if (!body) continue;
    cues.push({
      id: `c_${Date.now()}_${cues.length}`,
      start,
      end,
      text: body,
      override: null // null = use global caption style; object = per-cue style override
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

  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastErr = null;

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
        if (res.status === 404 && model !== models[models.length - 1]) {
          lastErr = new Error(msg);
          continue;
        }
        throw new Error(msg);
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
  throw lastErr || new Error("Gemini transcription failed");
}

// Reusable offscreen canvas for clean transparent caption overlay compositing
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

export function renderCaptionCompositeFrame(ctx, videoEl, capState, t) {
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
      // Optional blurred video fill backdrop for horizontal videos
      if (fitMode === "contain-blur") {
        ctx.save();
        ctx.filter = "blur(28px) brightness(55%)";
        const bdh = H * 1.06, bdw = bdh * vr;
        ctx.drawImage(videoEl, (W - bdw) / 2, (H - bdh) / 2, bdw, bdh);
        ctx.filter = "none";
        ctx.restore();
      }
      const dw = W;
      const dh = dw / vr;
      ctx.drawImage(videoEl, 0, (H - dh) / 2, dw, dh);
    }
  } else {
    // Clean empty-state guide on canvas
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
  if (!hit) return;

  const { cue, index } = hit;
  const g = capState.globalStyle;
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
    posX: ov.posX ?? g.posX ?? 540,
    posY: ov.posY ?? g.posY ?? 1380,
    img: capState.logoImg || null,
    imgScale: 1,
    imgPanX: 0,
    imgPanY: 0,
    imgFilter: { mode: "color", blur: 0 },
    previewBg: "checker"
  }, localT, { exportMode: true, greenScreen: false });

  ctx.drawImage(oc, 0, 0);
}

import { BG_PRESETS, MOTION_STYLES } from "./styles.js?v=14";
import { renderMotionFrame, createDemoImages } from "./motionRenderer.js?v=14";
import { TEXT_THEMES, FONTS, TEXT_ANIMATIONS, TEXT_TEMPLATES } from "./textStyles.js?v=14";
import { renderTextFrame } from "./textRenderer.js?v=14";
import { sfx, SFX_PRESETS, buildChoreographedSfx } from "./sfx.js?v=14";
import {
  loadUserSettings,
  saveUserSettings,
  savePhotosToDB,
  loadPhotosFromDB,
  clearPhotosInDB
} from "./storage.js?v=14";
import {
  formatTimeShort,
  readSubtitleFileText,
  parseSRT,
  formatSRT,
  extractAudioWavBase64,
  transcribeWithGemini,
  buildCaptionProjectJSON,
  parseCaptionProjectJSON,
  renderCaptionCompositeFrame,
  getActiveCue,
  SNAP_GUIDES
} from "./captionEngine.js?v=14";

const STORAGE_GEMINI_KEY = "khmer_studio_gemini_key";
const DEFAULT_CAPTION_CUES = [
  { id: "c_demo_1", start: 0.0, end: 2.5, text: "សួស្តី! នេះជា [AI Caption Studio]", override: null },
  { id: "c_demo_2", start: 2.5, end: 5.2, text: "ដាក់ Video ឬ [Import .SRT] ឥតគិតថ្លៃ", override: null },
  { id: "c_demo_3", start: 5.2, end: 8.0, text: "កែអក្សរ & ដូរ Style បាន [1 Click]", override: null }
];

const STORAGE_SAVED = "khmer_studio_saved_styles_v3";
const demoBitmaps = createDemoImages();

function makeImgItem(img, dataUrl = "") {
  return { img, dataUrl, scale: 1, panX: 0, panY: 0 };
}

function loadSavedStyles() {
  try { return JSON.parse(localStorage.getItem(STORAGE_SAVED) || "[]"); }
  catch { return []; }
}

// Build initial per-template dictionary so editing any template keeps its own saved text!
const defaultValuesByTpl = {};
for (const tpl of TEXT_TEMPLATES) {
  defaultValuesByTpl[tpl.id] = {};
  for (const f of tpl.fields) defaultValuesByTpl[tpl.id][f.key] = f.default;
}

const state = {
  appMode: "video", // "video" | "text"
  saved: loadSavedStyles(),
  playing: true,
  recording: false,
  time: 0,
  textValuesById: JSON.parse(JSON.stringify(defaultValuesByTpl)),

  // Video Motion Mode State
  video: {
    styleId: MOTION_STYLES[0].id,
    images: demoBitmaps.map((c) => makeImgItem(c)),
    selectedIdx: 0,
    hasUserImages: false,
    duration: 10.8,
    stageY: 520,
    frameScale: 1,
    bgPresetId: "mint-cream",
    bgLocked: false,
    bg: { ...BG_PRESETS[0], showParticles: true, transparent: false },
    filter: { mode: "color", blur: 0, brightness: 100 },
    videoText: {
      enabled: false,
      cardBg: false,
      headline: "បញ្ហា [សំខាន់] ដែលត្រូវដឹង!",
      subtext: "",
      fontFamily: "Kantumruy Pro",
      size: 44,
      y: 1060,
      textColor: "#FFFFFF",
      pillColor: "#F5B800"
    }
  },

  // Clean Text Mode State
  text: {
    template: TEXT_TEMPLATES[0],
    theme: TEXT_THEMES[0],
    values: { ...defaultValuesByTpl[TEXT_TEMPLATES[0].id] },
    duration: TEXT_TEMPLATES[0].duration || 3.5,
    fontFamily: "Kantumruy Pro",
    accentOverride: "",
    textColorOverride: "",
    animId: "blur-focus",
    animSpeed: 1,
    exitAnim: true,
    cardScale: 1,
    posX: 540,
    posY: TEXT_TEMPLATES[0].defaultY || 420,
    pngFullFrame: false,
    img: demoBitmaps[0],
    imgDataUrl: "",
    imgScale: 1,
    imgPanX: 0,
    imgPanY: 0,
    imgFilter: { mode: "color", blur: 0 },
    previewBg: "checker"
  },

  // Free AI Caption Studio State
  caption: {
    videoName: "",
    videoUrl: "",
    videoFile: null,
    duration: 8.0,
    fitMode: "contain-blur",
    language: "km",
    autoHighlight: true,
    selectedCueIdx: 0,
    styleScope: "all", // "all" | "one"
    showGuides: true,
    isDraggingGuide: false,
    tlZoom: 90, // pixels per second on CapCut timeline
    tlHeight: 168, // resizable Premiere-style timeline height
    tlVHeight: 30, // inner V1 track height
    logoImg: demoBitmaps[0],
    globalStyle: {
      templateId: "clean-caption-box",
      themeId: "matte-dark",
      fontFamily: "Kantumruy Pro",
      animId: "spring-pop",
      animSpeed: 1.1,
      exitAnim: true,
      textColorOverride: "",
      accentOverride: "",
      cardScale: 1.0,
      posX: 540,
      posY: 1420
    },
    cues: DEFAULT_CAPTION_CUES.map((c) => ({ ...c }))
  }
};

const capVideoEl = document.createElement("video");
capVideoEl.playsInline = true;
capVideoEl.preload = "auto";
capVideoEl.crossOrigin = "anonymous";

// ==================== RESTORE AUTO-SAVED USER SETTINGS ====================
function restoreSavedSession() {
  const saved = loadUserSettings();
  if (!saved) return;

  if (saved.appMode === "video" || saved.appMode === "text" || saved.appMode === "caption") {
    state.appMode = saved.appMode;
  }
  if (saved.sfx) {
    sfx.enabled = saved.sfx.enabled ?? true;
    sfx.volume = saved.sfx.volume ?? 0.85;
    sfx.preset = saved.sfx.preset || "auto";
  }
  if (saved.textValuesById && typeof saved.textValuesById === "object") {
    for (const [tid, vals] of Object.entries(saved.textValuesById)) {
      if (state.textValuesById[tid]) {
        state.textValuesById[tid] = { ...state.textValuesById[tid], ...vals };
      }
    }
  }
  if (saved.video) {
    const v = saved.video;
    if (MOTION_STYLES.some((s) => s.id === v.styleId)) state.video.styleId = v.styleId;
    state.video.duration = Math.max(1.5, Number(v.duration) || 10.8);
    state.video.stageY = Number(v.stageY) || 520;
    state.video.frameScale = Number(v.frameScale) || 1;
    state.video.bgPresetId = v.bgPresetId ?? "mint-cream";
    state.video.bgLocked = Boolean(v.bgLocked);
    if (v.bg) state.video.bg = { ...state.video.bg, ...v.bg };
    if (v.filter) state.video.filter = { ...state.video.filter, ...v.filter };
    if (v.videoText) state.video.videoText = { ...state.video.videoText, ...v.videoText };
  }
  if (saved.text) {
    const t = saved.text;
    const tpl = TEXT_TEMPLATES.find((x) => x.id === t.templateId) || TEXT_TEMPLATES[0];
    const th = TEXT_THEMES.find((x) => x.id === t.themeId) || TEXT_THEMES[0];
    state.text.template = tpl;
    state.text.theme = th;
    state.text.values = { ...state.textValuesById[tpl.id] };
    state.text.duration = Math.max(1.5, Number(t.duration) || tpl.duration || 3.5);
    state.text.fontFamily = t.fontFamily || "Kantumruy Pro";
    state.text.accentOverride = t.accentOverride || "";
    state.text.textColorOverride = t.textColorOverride || "";
    state.text.animId = t.animId || "blur-focus";
    state.text.animSpeed = Number(t.animSpeed) || 1;
    state.text.exitAnim = t.exitAnim ?? true;
    state.text.cardScale = Number(t.cardScale) || 1;
    state.text.posX = Number(t.posX) || 540;
    state.text.posY = Number(t.posY) || tpl.defaultY || 420;
    state.text.pngFullFrame = Boolean(t.pngFullFrame);
    state.text.imgScale = Number(t.imgScale) || 1;
    state.text.imgPanX = Number(t.imgPanX) || 0;
    state.text.imgPanY = Number(t.imgPanY) || 0;
    if (t.imgFilter && typeof t.imgFilter === "object") {
      state.text.imgFilter = {
        mode: t.imgFilter.mode || "color",
        blur: Number(t.imgFilter.blur) || 0
      };
    }
    state.text.previewBg = t.previewBg || "checker";
  }
  if (saved.caption && typeof saved.caption === "object") {
    const c = saved.caption;
    state.caption.fitMode = c.fitMode || "contain-blur";
    state.caption.language = c.language || "km";
    state.caption.autoHighlight = c.autoHighlight ?? true;
    state.caption.showGuides = c.showGuides ?? true;
    state.caption.tlZoom = Math.min(360, Math.max(15, Number(c.tlZoom) || 90));
    state.caption.tlHeight = Math.min(380, Math.max(132, Number(c.tlHeight) || 168));
    state.caption.tlVHeight = Math.min(110, Math.max(22, Number(c.tlVHeight) || 30));
    if (c.globalStyle && typeof c.globalStyle === "object") {
      state.caption.globalStyle = { ...state.caption.globalStyle, ...c.globalStyle };
    }
    if (Array.isArray(c.cues) && c.cues.length) {
      state.caption.cues = c.cues.map((x, i) => ({
        id: x.id || `c_${i}`,
        start: Number(x.start) || 0,
        end: Math.max((Number(x.start) || 0) + 0.3, Number(x.end) || 2.0),
        text: String(x.text || ""),
        override: x.override ? { ...x.override } : null
      }));
      const lastEnd = state.caption.cues[state.caption.cues.length - 1]?.end || 8.0;
      state.caption.duration = Math.max(4.0, lastEnd);
    }
  }
}
try { restoreSavedSession(); } catch (e) { console.warn("Settings restore skipped:", e); }

let saveTimer = null;
let photoSaveTimer = null;

function flashAutoSaveBadge() {
  const badge = document.getElementById("autosave-badge");
  if (!badge) return;
  badge.textContent = "✓ បានរក្សាទុក (Saved)";
  badge.style.background = "rgba(52, 211, 153, 0.28)";
  clearTimeout(window.__asBadge);
  window.__asBadge = setTimeout(() => {
    badge.style.background = "rgba(52, 211, 153, 0.12)";
  }, 700);
}

function scheduleAutoSave(savePhotos = false) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    state.textValuesById[state.text.template.id] = { ...state.text.values };
    saveUserSettings({
      appMode: state.appMode,
      sfx: { enabled: sfx.enabled, volume: sfx.volume, preset: sfx.preset },
      textValuesById: state.textValuesById,
      video: {
        styleId: state.video.styleId,
        duration: state.video.duration,
        stageY: state.video.stageY,
        frameScale: state.video.frameScale,
        bgPresetId: state.video.bgPresetId,
        bgLocked: state.video.bgLocked,
        bg: state.video.bg,
        filter: state.video.filter,
        videoText: state.video.videoText
      },
      text: {
        templateId: state.text.template.id,
        themeId: state.text.theme.id,
        duration: state.text.duration,
        fontFamily: state.text.fontFamily,
        accentOverride: state.text.accentOverride,
        textColorOverride: state.text.textColorOverride,
        animId: state.text.animId,
        animSpeed: state.text.animSpeed,
        exitAnim: state.text.exitAnim,
        cardScale: state.text.cardScale,
        posX: state.text.posX,
        posY: state.text.posY,
        pngFullFrame: state.text.pngFullFrame,
        imgScale: state.text.imgScale,
        imgPanX: state.text.imgPanX,
        imgPanY: state.text.imgPanY,
        imgFilter: state.text.imgFilter,
        previewBg: state.text.previewBg
      },
      caption: {
        fitMode: state.caption.fitMode,
        language: state.caption.language,
        autoHighlight: state.caption.autoHighlight,
        showGuides: state.caption.showGuides,
        tlZoom: state.caption.tlZoom,
        tlHeight: state.caption.tlHeight,
        tlVHeight: state.caption.tlVHeight,
        globalStyle: state.caption.globalStyle,
        cues: state.caption.cues
      }
    });
    flashAutoSaveBadge();
  }, 220);

  if (savePhotos) {
    clearTimeout(photoSaveTimer);
    photoSaveTimer = setTimeout(() => {
      if (state.video.hasUserImages) {
        savePhotosToDB("video_photos", state.video.images);
      }
      if (state.text.imgDataUrl) {
        savePhotosToDB("text_photo", [{
          dataUrl: state.text.imgDataUrl,
          scale: state.text.imgScale,
          panX: state.text.imgPanX,
          panY: state.text.imgPanY
        }]);
      }
    }, 350);
  }
}

const canvas = document.getElementById("stage-canvas");
const ctx = canvas.getContext("2d");

window.addEventListener("pointerdown", () => { sfx.init(); }, { once: true });

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__toastT);
  window.__toastT = setTimeout(() => el.classList.remove("show"), 2400);
}

function activeDuration() {
  if (state.appMode === "video") return state.video.duration;
  if (state.appMode === "caption") {
    const maxCue = state.caption.cues.reduce((m, c) => Math.max(m, Number(c.end) || 0), 0);
    return Math.max(1.5, capVideoEl.duration && isFinite(capVideoEl.duration) ? capVideoEl.duration : (state.caption.duration || maxCue || 8));
  }
  return state.text.duration;
}

function setActiveDuration(newSec) {
  const clamped = Math.min(600, Math.max(1.5, Number(Number(newSec).toFixed(1)) || 3.5));
  if (state.appMode === "video") state.video.duration = clamped;
  else if (state.appMode === "caption") state.caption.duration = clamped;
  else state.text.duration = clamped;
  document.getElementById("dur-input").value = clamped;
  if (state.time > clamped) state.time = 0;
  resetLiveSfxSchedule();
  scheduleAutoSave();
  draw();
}

function draw() {
  const dur = activeDuration();
  if (state.appMode === "video") {
    renderMotionFrame(ctx, state.video, state.time);
  } else if (state.appMode === "caption") {
    renderCaptionCompositeFrame(ctx, capVideoEl, state.caption, state.time, { exportMode: false });
    highlightActiveCueInList();
    updateTimelinePlayhead();
  } else {
    renderTextFrame(ctx, state.text, state.time, { exportMode: false });
  }
  document.getElementById("time-label").textContent = `${state.time.toFixed(1)}s / ${dur.toFixed(1)}s`;
  const scrub = document.getElementById("scrub");
  scrub.max = dur;
  scrub.value = state.time;
}

// ==================== LIVE CHOREOGRAPHED SFX SCHEDULER ====================
let liveSfxSchedule = [];
let firedSfxIndices = new Set();

function resetLiveSfxSchedule() {
  liveSfxSchedule = buildChoreographedSfx(state.appMode, state.video, state.text, sfx.volume, sfx.preset);
  firedSfxIndices = new Set();
}

function checkLiveSfxTriggers(prevT, currT) {
  if (!sfx.enabled) return;
  if (!liveSfxSchedule.length) resetLiveSfxSchedule();
  for (let i = 0; i < liveSfxSchedule.length; i++) {
    if (firedSfxIndices.has(i)) continue;
    const ev = liveSfxSchedule[i];
    if (currT >= ev.time && ev.time >= prevT - 0.08) {
      firedSfxIndices.add(i);
      sfx.play(ev.key, ev.vol, 0);
    }
  }
}

// ==================== MODE SWITCHER ====================
function applyModeUI(mode) {
  state.appMode = mode;
  document.getElementById("tab-video").classList.toggle("active", mode === "video");
  document.getElementById("tab-text").classList.toggle("active", mode === "text");
  document.getElementById("tab-caption").classList.toggle("active", mode === "caption");
  document.getElementById("panel-video").classList.toggle("hidden", mode !== "video");
  document.getElementById("panel-text").classList.toggle("hidden", mode !== "text");
  document.getElementById("panel-caption").classList.toggle("hidden", mode !== "caption");
  document.getElementById("text-bg-select").classList.toggle("hidden", mode !== "text");
  document.getElementById("btn-cap-add").classList.toggle("hidden", mode !== "caption");
  document.getElementById("saved-styles-wrap").classList.toggle("hidden", mode === "caption");
  document.getElementById("cap-timeline-wrap").classList.toggle("hidden", mode !== "caption");
  const stageCanvasEl = document.getElementById("stage-canvas");
  if (stageCanvasEl) {
    stageCanvasEl.style.maxHeight = mode === "caption"
      ? `calc(100vh - ${145 + (state.caption.tlHeight || 150)}px)`
      : "calc(100vh - 160px)";
  }
  const tlWrap = document.getElementById("cap-timeline-wrap");
  if (tlWrap && mode === "caption") {
    tlWrap.style.height = `${state.caption.tlHeight || 168}px`;
    applyVTrackHeight(state.caption.tlVHeight || 30);
  }
  document.getElementById("left-title").textContent =
    mode === "video" ? "VIDEO MOTION STYLES (10)" : mode === "text" ? "CLEAN TEXT STYLES (18)" : `CAPTIONS (${state.caption.cues.length})`;
  document.getElementById("dur-input").value = Number(activeDuration().toFixed(1));

  if (mode !== "caption" && !capVideoEl.paused) {
    try { capVideoEl.pause(); } catch {}
  }

  state.time = 0;
  if (mode === "caption" && state.caption.videoUrl) {
    try { capVideoEl.currentTime = 0; } catch {}
  }
  state.playing = mode !== "caption" || !state.caption.videoUrl;
  document.getElementById("btn-play").textContent = state.playing ? "⏸ Pause" : "▶ Play";
  resetLiveSfxSchedule();
  renderLeftList();
  if (mode === "text") renderTextInspector();
  else if (mode === "caption") renderCaptionInspector();
  else syncVideoControlsFromState();
  draw();
}

document.getElementById("tab-video").onclick = () => { applyModeUI("video"); scheduleAutoSave(); };
document.getElementById("tab-text").onclick = () => { applyModeUI("text"); scheduleAutoSave(); };
document.getElementById("tab-caption").onclick = () => { applyModeUI("caption"); scheduleAutoSave(); };

// ==================== LEFT LIST & SAVED PRESETS ====================
function renderLeftList() {
  const list = document.getElementById("style-list");
  list.innerHTML = "";

  if (state.appMode === "video") {
    for (const st of MOTION_STYLES) {
      const btn = document.createElement("button");
      btn.className = `style-btn ${state.video.styleId === st.id ? "active" : ""}`;
      btn.innerHTML = `
        <div class="style-num">${st.num}</div>
        <div>
          <div class="style-name">${st.name}</div>
          <div class="style-desc">${st.descKm}</div>
        </div>
      `;
      btn.onclick = () => {
        sfx.init();
        state.video.styleId = st.id;
        if (!state.video.bgLocked) applyBgPreset(st.defaultBg);
        state.time = 0;
        resetLiveSfxSchedule();
        renderLeftList();
        scheduleAutoSave();
        draw();
      };
      list.appendChild(btn);
    }
  } else if (state.appMode === "caption") {
    document.getElementById("left-title").textContent = `CAPTIONS (${state.caption.cues.length})`;
    if (!state.caption.cues.length) {
      list.innerHTML = `<div style="font-size:12px;color:var(--muted);padding:6px;">មិនទាន់មាន Caption ទេ — ចុច <b>+ បន្ថែម</b>, <b>Import .SRT</b> ឬ <b>Auto-Caption AI</b>!</div>`;
    }
    state.caption.cues.forEach((cue, idx) => {
      const card = document.createElement("div");
      card.className = `cue-card ${state.caption.selectedCueIdx === idx ? "active" : ""}`;
      card.dataset.cueIdx = String(idx);
      const ovBadge = cue.override ? " • ★" : "";
      card.innerHTML = `
        <div class="cue-head">
          <span>#${idx + 1} • ${formatTimeShort(cue.start)} → ${formatTimeShort(cue.end)}${ovBadge}</span>
          <button class="cue-del-x" title="លុប">✕</button>
        </div>
        <input type="text" class="cue-inline-inp" />
      `;
      const inp = card.querySelector(".cue-inline-inp");
      inp.value = cue.text || "";
      inp.onfocus = () => {
        state.caption.selectedCueIdx = idx;
        state.time = Number((cue.start + Math.min(0.6, Math.max(0.2, cue.end - cue.start) * 0.45)).toFixed(2));
        if (state.caption.videoUrl) try { capVideoEl.currentTime = state.time; } catch {}
        document.querySelectorAll("#style-list .cue-card").forEach((el, i) => el.classList.toggle("active", i === idx));
        renderCaptionInspector();
        draw();
      };
      inp.oninput = (e) => {
        cue.text = e.target.value;
        const rightBox = document.getElementById("cap-cue-text");
        if (state.caption.selectedCueIdx === idx && rightBox) rightBox.value = cue.text;
        scheduleAutoSave();
        draw();
      };
      inp.onclick = (e) => e.stopPropagation();
      card.querySelector(".cue-del-x").onclick = (e) => {
        e.stopPropagation();
        state.caption.cues.splice(idx, 1);
        state.caption.selectedCueIdx = Math.max(0, Math.min(state.caption.selectedCueIdx, state.caption.cues.length - 1));
        renderLeftList();
        renderCaptionInspector();
        scheduleAutoSave();
        draw();
      };
      card.onclick = () => {
        state.caption.selectedCueIdx = idx;
        state.time = Number((cue.start + Math.min(0.6, Math.max(0.2, cue.end - cue.start) * 0.45)).toFixed(2));
        if (state.caption.videoUrl) {
          try { capVideoEl.currentTime = state.time; } catch {}
        }
        renderLeftList();
        renderCaptionInspector();
        draw();
      };
      list.appendChild(card);
    });
  } else {
    for (const tpl of TEXT_TEMPLATES) {
      const btn = document.createElement("button");
      btn.className = `style-btn ${state.text.template.id === tpl.id ? "text-active" : ""}`;
      btn.innerHTML = `
        <div class="style-num">${tpl.num}</div>
        <div>
          <div class="style-name">${tpl.name}</div>
          <div class="style-desc">${tpl.descKm}</div>
        </div>
      `;
      btn.onclick = () => {
        sfx.init();
        // Save edits on current template before switching!
        state.textValuesById[state.text.template.id] = { ...state.text.values };
        state.text.template = tpl;
        state.text.values = { ...state.textValuesById[tpl.id] };
        state.text.posY = tpl.defaultY || 540;
        state.text.posX = 540;
        state.time = 0;
        state.playing = true;
        document.getElementById("btn-play").textContent = "⏸ Pause";
        resetLiveSfxSchedule();
        renderLeftList();
        renderTextInspector();
        scheduleAutoSave();
        draw();
      };
      list.appendChild(btn);
    }
  }
  renderSavedList();
}

function renderSavedList() {
  const wrap = document.getElementById("saved-list");
  wrap.innerHTML = "";
  if (!state.saved.length) {
    wrap.innerHTML = `<div style="font-size:11.5px;color:var(--muted);">រាល់ការកែត្រូវបាន <b>Auto-Save</b> អូតូ • ចុច Save Preset បើចង់ទុកជាម៉ូដថ្មី។</div>`;
    return;
  }
  state.saved.forEach((sv, idx) => {
    const row = document.createElement("div");
    row.className = "saved-row";
    const badge = sv.mode === "video" ? "🎬" : "✨";
    row.innerHTML = `
      <button class="saved-load">${badge} ${sv.label}</button>
      <button class="saved-del" title="Delete">✕</button>
    `;
    row.querySelector(".saved-load").onclick = () => {
      if (sv.mode === "video") {
        state.video.styleId = sv.styleId;
        state.video.bg = { ...sv.bg };
        state.video.bgPresetId = sv.bgPresetId || "";
        state.video.bgLocked = true;
        state.video.filter = { ...sv.filter };
        state.video.frameScale = sv.frameScale ?? 1;
        state.video.stageY = sv.stageY ?? 520;
        if (sv.duration) state.video.duration = sv.duration;
        if (sv.videoText) state.video.videoText = { ...sv.videoText };
        applyModeUI("video");
      } else {
        const tpl = TEXT_TEMPLATES.find((t) => t.id === sv.templateId) || TEXT_TEMPLATES[0];
        const th = TEXT_THEMES.find((x) => x.id === sv.themeId) || TEXT_THEMES[0];
        state.text.template = tpl;
        state.text.theme = th;
        state.text.values = { ...sv.values };
        state.textValuesById[tpl.id] = { ...sv.values };
        state.text.fontFamily = sv.fontFamily || "Kantumruy Pro";
        state.text.accentOverride = sv.accentOverride || "";
        state.text.textColorOverride = sv.textColorOverride || "";
        state.text.animId = sv.animId || "blur-focus";
        state.text.animSpeed = sv.animSpeed ?? 1;
        if (sv.duration) state.text.duration = sv.duration;
        state.text.cardScale = sv.cardScale ?? 1;
        state.text.posX = sv.posX ?? 540;
        state.text.posY = sv.posY ?? 460;
        applyModeUI("text");
      }
      scheduleAutoSave();
      showToast(`បានបើក Preset "${sv.label}"!`);
    };
    row.querySelector(".saved-del").onclick = () => {
      state.saved.splice(idx, 1);
      localStorage.setItem(STORAGE_SAVED, JSON.stringify(state.saved));
      renderSavedList();
    };
    wrap.appendChild(row);
  });
}

document.getElementById("btn-save-style").onclick = () => {
  const defaultName = state.appMode === "video"
    ? `${state.video.styleId} (${state.video.duration}s)`
    : `${state.text.template.name} (${state.text.duration}s)`;
  const label = prompt("ដាក់ឈ្មោះ Preset ផ្ទាល់ខ្លួន:", defaultName);
  if (!label) return;
  if (state.appMode === "video") {
    state.saved.unshift({
      mode: "video",
      label,
      styleId: state.video.styleId,
      duration: state.video.duration,
      bgPresetId: state.video.bgPresetId,
      bg: { ...state.video.bg },
      filter: { ...state.video.filter },
      frameScale: state.video.frameScale,
      stageY: state.video.stageY,
      videoText: { ...state.video.videoText }
    });
  } else {
    state.saved.unshift({
      mode: "text",
      label,
      templateId: state.text.template.id,
      themeId: state.text.theme.id,
      duration: state.text.duration,
      values: { ...state.text.values },
      fontFamily: state.text.fontFamily,
      accentOverride: state.text.accentOverride,
      textColorOverride: state.text.textColorOverride,
      animId: state.text.animId,
      animSpeed: state.text.animSpeed,
      cardScale: state.text.cardScale,
      posX: state.text.posX,
      posY: state.text.posY
    });
  }
  localStorage.setItem(STORAGE_SAVED, JSON.stringify(state.saved));
  renderSavedList();
  showToast("បានរក្សាទុកក្នុង My Saved Styles!");
};

// ==================== SFX POPOVER CONTROLS ====================
function syncSfxMenuUI() {
  const sel = document.getElementById("sfx-preset-select");
  sel.innerHTML = "";
  for (const p of SFX_PRESETS) {
    const o = document.createElement("option");
    o.value = p.id; o.textContent = p.label;
    if (sfx.preset === p.id) o.selected = true;
    sel.appendChild(o);
  }
  document.getElementById("sfx-enable-chk").checked = sfx.enabled;
  document.getElementById("sfx-vol-slider").value = sfx.volume;
  document.getElementById("sfx-vol-val").textContent = `${Math.round(sfx.volume * 100)}%`;
  document.getElementById("btn-sfx-menu").textContent = sfx.enabled ? "🔊 សំឡេង SFX ▾" : "🔇 SFX: OFF ▾";
}
syncSfxMenuUI();

const sfxPopover = document.getElementById("sfx-popover");
document.getElementById("btn-sfx-menu").onclick = (e) => {
  e.stopPropagation();
  sfxPopover.classList.toggle("hidden");
  sfx.init();
};
window.addEventListener("pointerdown", (e) => {
  if (!sfxPopover.classList.contains("hidden") && !sfxPopover.contains(e.target) && e.target.id !== "btn-sfx-menu") {
    sfxPopover.classList.add("hidden");
  }
});
document.getElementById("sfx-enable-chk").onchange = (e) => {
  sfx.enabled = e.target.checked;
  syncSfxMenuUI();
  scheduleAutoSave();
};
  document.getElementById("sfx-preset-select").onchange = (e) => {
  sfx.preset = e.target.value;
  resetLiveSfxSchedule();
  state.time = 0;
  state.playing = true;
  document.getElementById("btn-play").textContent = "⏸ Pause";
  scheduleAutoSave();
  sfx.init();
};
document.getElementById("sfx-vol-slider").oninput = (e) => {
  sfx.volume = parseFloat(e.target.value);
  document.getElementById("sfx-vol-val").textContent = `${Math.round(sfx.volume * 100)}%`;
  resetLiveSfxSchedule();
  scheduleAutoSave();
};
document.getElementById("btn-sfx-test").onclick = () => {
  state.time = 0;
  state.playing = true;
  document.getElementById("btn-play").textContent = "⏸ Pause";
  resetLiveSfxSchedule();
  sfx.init();
};

// ==================== UNIVERSAL +s / -s DURATION CONTROLS ====================
document.getElementById("btn-dur-minus").onclick = () => {
  const step = activeDuration() <= 4 ? 0.5 : 1;
  setActiveDuration(activeDuration() - step);
};
document.getElementById("btn-dur-plus").onclick = () => {
  setActiveDuration(activeDuration() + 1);
};
document.getElementById("dur-input").onchange = (e) => {
  setActiveDuration(parseFloat(e.target.value));
};

// ==================== VIDEO MODE CONTROLS ====================
function applyBgPreset(presetId) {
  const p = BG_PRESETS.find((x) => x.id === presetId) || BG_PRESETS[0];
  state.video.bgPresetId = p.id;
  state.video.bg = { ...p, showParticles: state.video.bg.showParticles, transparent: false };
  document.getElementById("bg-nobg-toggle").checked = false;
  document.getElementById("bg-top").value = p.top;
  document.getElementById("bg-bot").value = p.bottom;
  renderBgSwatches();
}

function renderBgSwatches() {
  const wrap = document.getElementById("bg-swatches");
  wrap.innerHTML = "";
  for (const p of BG_PRESETS) {
    const b = document.createElement("button");
    b.className = `bg-dot ${state.video.bgPresetId === p.id && !state.video.bg.transparent ? "active" : ""}`;
    b.title = p.name;
    b.style.background = `linear-gradient(180deg, ${p.top} 0%, ${p.bottom} 100%)`;
    b.onclick = () => {
      state.video.bgLocked = true;
      applyBgPreset(p.id);
      scheduleAutoSave();
      draw();
    };
    wrap.appendChild(b);
  }
}

function updateSelectedThumbScaleUI() {
  const idx = Math.min(state.video.images.length - 1, Math.max(0, state.video.selectedIdx));
  state.video.selectedIdx = idx;
  const item = state.video.images[idx];
  document.getElementById("sel-img-idx").textContent = `#${idx + 1}`;
  const sc = item?.scale ?? 1;
  document.getElementById("img-scale-slider").value = sc;
  document.getElementById("img-scale-val").textContent = `${sc.toFixed(2)}x`;
}

function renderThumbs() {
  const grid = document.getElementById("thumb-grid");
  grid.innerHTML = "";
  state.video.images.forEach((item, idx) => {
    const box = document.createElement("div");
    box.className = `thumb-item ${state.video.selectedIdx === idx ? "selected" : ""}`;
    const im = item.img;
    if (im instanceof HTMLCanvasElement) {
      const clone = document.createElement("canvas");
      clone.width = 120; clone.height = 120;
      clone.getContext("2d").drawImage(im, 0, 0, 120, 120);
      box.appendChild(clone);
    } else {
      const tag = document.createElement("img");
      tag.src = im.src;
      box.appendChild(tag);
    }
    box.onclick = () => {
      state.video.selectedIdx = idx;
      const count = state.video.images.length;
      const showDur = state.video.duration - Math.min(2.2, state.video.duration * 0.22);
      state.time = (idx + 0.45) * (showDur / count);
      updateSelectedThumbScaleUI();
      renderThumbs();
      draw();
    };

    if (state.video.images.length > 1) {
      const del = document.createElement("button");
      del.className = "thumb-del";
      del.textContent = "✕";
      del.onclick = (ev) => {
        ev.stopPropagation();
        state.video.images.splice(idx, 1);
        if (state.video.selectedIdx >= state.video.images.length) {
          state.video.selectedIdx = state.video.images.length - 1;
        }
        resetLiveSfxSchedule();
        updateSelectedThumbScaleUI();
        renderThumbs();
        scheduleAutoSave(true);
        draw();
      };
      box.appendChild(del);
    }
    grid.appendChild(box);
  });
  updateSelectedThumbScaleUI();
}

function addImages(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;

  if (state.appMode === "text") {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const img = new Image();
      img.onload = () => {
        state.text.img = img;
        state.text.imgDataUrl = dataUrl;
        state.text.imgScale = 1;
        state.text.imgPanX = 0;
        state.text.imgPanY = 0;
        document.getElementById("timg-scale").value = 1;
        document.getElementById("timg-scale-val").textContent = "1.00x";
        scheduleAutoSave(true);
        draw();
        showToast("បានដាក់ និងរក្សាទុករូបភាពអូតូ!");
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(files[0]);
    return;
  }

  if (!state.video.hasUserImages) {
    state.video.images = [];
    state.video.hasUserImages = true;
  }
  let doneCount = 0;
  files.forEach((f) => {
    if (state.video.images.length >= 6) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const img = new Image();
      img.onload = () => {
        if (state.video.images.length < 6) {
          state.video.images.push(makeImgItem(img, dataUrl));
          state.video.selectedIdx = state.video.images.length - 1;
        }
        doneCount++;
        if (doneCount === files.length || state.video.images.length === 6) {
          state.time = 0;
          resetLiveSfxSchedule();
          renderThumbs();
          scheduleAutoSave(true);
          draw();
          showToast(`បានដាក់ និងរក្សាទុករូបភាព (${state.video.images.length} សន្លឹក)!`);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(f);
  });
}

function syncVideoControlsFromState() {
  document.getElementById("frame-scale-slider").value = state.video.frameScale;
  document.getElementById("frame-scale-val").textContent = `${Math.round(state.video.frameScale * 100)}%`;
  document.getElementById("pos-slider").value = state.video.stageY;
  document.getElementById("pos-val").textContent = state.video.stageY < 580 ? "លើ" : state.video.stageY < 740 ? "កណ្តាល" : "ក្រោម";
  document.getElementById("blur-slider").value = state.video.filter.blur;
  document.getElementById("blur-val").textContent = `${state.video.filter.blur}px`;
  document.querySelectorAll("#mode-grid .mode-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === state.video.filter.mode);
  });
  document.getElementById("bg-top").value = state.video.bg.top;
  document.getElementById("bg-bot").value = state.video.bg.bottom;
  document.getElementById("bg-nobg-toggle").checked = Boolean(state.video.bg.transparent);
  document.getElementById("particles-toggle").checked = Boolean(state.video.bg.showParticles);
  document.getElementById("vtext-toggle").checked = state.video.videoText.enabled;
  document.getElementById("vtext-card").checked = state.video.videoText.cardBg;
  document.getElementById("vtext-controls").classList.toggle("hidden", !state.video.videoText.enabled);
  document.getElementById("vtext-head").value = state.video.videoText.headline;
  document.getElementById("vtext-sub").value = state.video.videoText.subtext;
  document.getElementById("vtext-size").value = state.video.videoText.size;
  document.getElementById("vtext-y").value = state.video.videoText.y;
  document.getElementById("vtext-color").value = state.video.videoText.textColor || "#FFFFFF";
  document.getElementById("vtext-pill-color").value = state.video.videoText.pillColor || "#F5B800";
  renderBgSwatches();
}

// ==================== DIRECT CANVAS WHEEL SCALE & FULL-FRAME DRAG ====================
let dragging = false;
let dragStartX = 0, dragStartY = 0;

function syncTextPosScaleUI() {
  document.getElementById("tcard-scale").value = state.text.cardScale;
  document.getElementById("tcard-scale-val").textContent = `${Math.round(state.text.cardScale * 100)}%`;
  document.getElementById("tcard-y").value = Math.round(state.text.posY);
  document.getElementById("tcard-y-val").textContent = `${Math.round(state.text.posY)}px`;
  document.getElementById("tcard-x").value = Math.round(state.text.posX);
}

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const delta = e.deltaY < 0 ? 0.06 : -0.06;
  if (state.appMode === "video") {
    const item = state.video.images[state.video.selectedIdx];
    if (!item) return;
    item.scale = Math.min(2.5, Math.max(0.4, Number((item.scale + delta).toFixed(2))));
    updateSelectedThumbScaleUI();
    scheduleAutoSave(true);
  } else if (state.appMode === "caption") {
    const tgt = getCaptionStyleTarget();
    tgt.cardScale = Math.min(2.0, Math.max(0.4, Number(((tgt.cardScale ?? state.caption.globalStyle.cardScale) + delta).toFixed(2))));
    syncCaptionStyleUI();
    scheduleAutoSave();
  } else {
    state.text.cardScale = Math.min(2.3, Math.max(0.35, Number((state.text.cardScale + delta).toFixed(2))));
    syncTextPosScaleUI();
    scheduleAutoSave();
  }
  draw();
}, { passive: false });

canvas.addEventListener("pointerdown", (e) => {
  dragging = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const rect = canvas.getBoundingClientRect();
  const factor = 1080 / Math.max(1, rect.width);
  const dx = (e.clientX - dragStartX) * factor;
  const dy = (e.clientY - dragStartY) * factor;
  dragStartX = e.clientX;
  dragStartY = e.clientY;

  if (state.appMode === "video") {
    const item = state.video.images[state.video.selectedIdx];
    if (item) { item.panX += dx; item.panY += dy; }
  } else if (state.appMode === "caption") {
    state.caption.isDraggingGuide = true;
    const tgt = getCaptionStyleTarget();
    const curX = tgt.posX ?? state.caption.globalStyle.posX;
    const curY = tgt.posY ?? state.caption.globalStyle.posY;
    let nx = Math.max(80, Math.min(1000, curX + dx));
    let ny = Math.max(120, Math.min(1800, curY + dy));
    // Magnetic snap to UP / MID / DOWN / Center X!
    if (Math.abs(nx - 540) <= 18) nx = 540;
    for (const g of SNAP_GUIDES.y) {
      if (Math.abs(ny - g.val) <= 18) ny = g.val;
    }
    tgt.posX = nx;
    tgt.posY = ny;
    syncCaptionStyleUI();
  } else {
    state.text.posX = Math.max(60, Math.min(1020, state.text.posX + dx));
    state.text.posY = Math.max(80, Math.min(1840, state.text.posY + dy));
    syncTextPosScaleUI();
  }
  draw();
});
canvas.addEventListener("pointerup", () => {
  if (dragging) {
    dragging = false;
    if (state.caption.isDraggingGuide) {
      state.caption.isDraggingGuide = false;
      draw();
    }
    scheduleAutoSave(state.appMode === "video");
  }
});

// ==================== CLEAN TEXT MODE INSPECTOR ====================
function renderAnimGrid() {
  const grid = document.getElementById("anim-grid");
  grid.innerHTML = "";
  for (const an of TEXT_ANIMATIONS) {
    const b = document.createElement("button");
    b.className = `anim-btn ${state.text.animId === an.id ? "active" : ""}`;
    b.title = an.descKm;
    b.innerHTML = `<span>${an.icon}</span><span>${an.name}</span>`;
    b.onclick = () => {
      state.text.animId = an.id;
      state.time = 0;
      state.playing = true;
      document.getElementById("btn-play").textContent = "⏸ Pause";
      resetLiveSfxSchedule();
      renderAnimGrid();
      scheduleAutoSave();
      draw();
      sfx.init();
    };
    grid.appendChild(b);
  }
}

function renderTextInspector() {
  renderAnimGrid();
  document.getElementById("tanim-speed").value = state.text.animSpeed;
  document.getElementById("tanim-speed-val").textContent = `${state.text.animSpeed.toFixed(1)}x`;
  document.getElementById("tanim-exit").checked = state.text.exitAnim;
  document.getElementById("png-fullframe").checked = state.text.pngFullFrame;
  document.getElementById("text-bg-select").value = state.text.previewBg;

  const dotsWrap = document.getElementById("text-theme-dots");
  dotsWrap.innerHTML = "";
  for (const th of TEXT_THEMES) {
    const d = document.createElement("button");
    d.className = `t-dot ${state.text.theme.id === th.id && !state.text.accentOverride ? "active" : ""}`;
    d.style.background = th.isLight
      ? `linear-gradient(135deg, #ffffff 48%, ${th.accent} 52%)`
      : `linear-gradient(135deg, #141720 48%, ${th.accent} 52%)`;
    d.title = th.name;
    d.onclick = () => {
      state.text.theme = th;
      state.text.accentOverride = "";
      state.text.textColorOverride = "";
      renderTextInspector();
      scheduleAutoSave();
      draw();
    };
    dotsWrap.appendChild(d);
  }
  const tTextCol = document.getElementById("ttext-color");
  const tAccCol = document.getElementById("taccent-color");
  if (tTextCol) tTextCol.value = state.text.textColorOverride || state.text.theme.textPrimary;
  if (tAccCol) tAccCol.value = state.text.accentOverride || state.text.theme.accent;

  const fontSel = document.getElementById("text-font-select");
  fontSel.innerHTML = "";
  for (const fn of FONTS) {
    const o = document.createElement("option");
    o.value = fn.id; o.textContent = fn.label;
    if (state.text.fontFamily === fn.id) o.selected = true;
    fontSel.appendChild(o);
  }

  document.getElementById("text-img-group").classList.toggle("hidden", !state.text.template.hasImage);
  document.getElementById("timg-scale").value = state.text.imgScale;
  document.getElementById("timg-scale-val").textContent = `${state.text.imgScale.toFixed(2)}x`;
  document.querySelectorAll("#tmode-grid .mode-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === state.text.imgFilter.mode);
  });
  document.getElementById("tblur-slider").value = state.text.imgFilter.blur;
  document.getElementById("tblur-val").textContent = `${state.text.imgFilter.blur}px`;
  syncTextPosScaleUI();

  const fieldsWrap = document.getElementById("text-fields");
  fieldsWrap.innerHTML = "";
  for (const f of state.text.template.fields) {
    const row = document.createElement("div");
    row.className = "field-item";
    const lbl = document.createElement("label");
    lbl.textContent = f.label;
    row.appendChild(lbl);
    const inp = document.createElement("input");
    inp.type = f.type === "range" ? "range" : "text";
    if (f.type === "range") { inp.min = f.min; inp.max = f.max; }
    inp.value = state.text.values[f.key] ?? "";
    inp.oninput = (e) => {
      state.text.values[f.key] = e.target.value;
      state.textValuesById[state.text.template.id] = { ...state.text.values };
      scheduleAutoSave();
      draw();
    };
    row.appendChild(inp);
    fieldsWrap.appendChild(row);
  }
}

document.getElementById("btn-reset-text-tpl").onclick = () => {
  const tpl = state.text.template;
  const fresh = {};
  for (const f of tpl.fields) fresh[f.key] = f.default;
  state.text.values = fresh;
  state.textValuesById[tpl.id] = { ...fresh };
  renderTextInspector();
  scheduleAutoSave();
  draw();
  showToast("បានកំណត់អក្សរដើមឡើងវិញ!");
};

const vFontSel = document.getElementById("vtext-font");
for (const fn of FONTS) {
  const o = document.createElement("option");
  o.value = fn.id; o.textContent = fn.label;
  if (state.video.videoText.fontFamily === fn.id) o.selected = true;
  vFontSel.appendChild(o);
}

// ==================== WIRE ALL CONTROLS WITH AUTO-SAVE ====================
const dropBox = document.getElementById("drop-box");
const fileInput = document.getElementById("file-input");
dropBox.onclick = () => fileInput.click();
fileInput.onchange = (e) => addImages(e.target.files);
dropBox.ondragover = (e) => { e.preventDefault(); dropBox.classList.add("drag"); };
dropBox.ondragleave = () => dropBox.classList.remove("drag");
dropBox.ondrop = (e) => { e.preventDefault(); dropBox.classList.remove("drag"); addImages(e.dataTransfer.files); };

const tdropBox = document.getElementById("tdrop-box");
const tfileInput = document.getElementById("tfile-input");
tdropBox.onclick = () => tfileInput.click();
tfileInput.onchange = (e) => addImages(e.target.files);
tdropBox.ondragover = (e) => { e.preventDefault(); tdropBox.classList.add("drag"); };
tdropBox.ondragleave = () => tdropBox.classList.remove("drag");
tdropBox.ondrop = (e) => { e.preventDefault(); tdropBox.classList.remove("drag"); addImages(e.dataTransfer.files); };

window.addEventListener("paste", (e) => {
  const files = [];
  for (const it of e.clipboardData?.items || []) {
    if (it.type.startsWith("image/")) files.push(it.getAsFile());
  }
  if (files.length) addImages(files);
});

document.getElementById("img-scale-slider").oninput = (e) => {
  const item = state.video.images[state.video.selectedIdx];
  if (item) {
    item.scale = parseFloat(e.target.value);
    document.getElementById("img-scale-val").textContent = `${item.scale.toFixed(2)}x`;
    scheduleAutoSave(true);
    draw();
  }
};
document.getElementById("btn-reset-scale").onclick = () => {
  const item = state.video.images[state.video.selectedIdx];
  if (item) { item.scale = 1; item.panX = 0; item.panY = 0; }
  state.video.frameScale = 1;
  document.getElementById("frame-scale-slider").value = 1;
  document.getElementById("frame-scale-val").textContent = "100%";
  updateSelectedThumbScaleUI();
  scheduleAutoSave(true);
  draw();
};
document.getElementById("frame-scale-slider").oninput = (e) => {
  state.video.frameScale = parseFloat(e.target.value);
  document.getElementById("frame-scale-val").textContent = `${Math.round(state.video.frameScale * 100)}%`;
  scheduleAutoSave();
  draw();
};
document.getElementById("btn-clear-imgs").onclick = async () => {
  state.video.images = demoBitmaps.map((c) => makeImgItem(c));
  state.video.hasUserImages = false;
  state.video.selectedIdx = 0;
  await clearPhotosInDB("video_photos");
  resetLiveSfxSchedule();
  renderThumbs();
  scheduleAutoSave();
  draw();
};
document.getElementById("pos-slider").oninput = (e) => {
  state.video.stageY = Number(e.target.value);
  document.getElementById("pos-val").textContent = state.video.stageY < 580 ? "លើ" : state.video.stageY < 740 ? "កណ្តាល" : "ក្រោម";
  scheduleAutoSave();
  draw();
};

document.querySelectorAll("#mode-grid .mode-btn").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll("#mode-grid .mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.video.filter.mode = btn.dataset.mode;
    scheduleAutoSave();
    draw();
  };
});
const blurSlider = document.getElementById("blur-slider");
blurSlider.oninput = (e) => {
  state.video.filter.blur = Number(e.target.value);
  document.getElementById("blur-val").textContent = `${state.video.filter.blur}px`;
  scheduleAutoSave();
  draw();
};
document.querySelectorAll("[data-blur]").forEach((chip) => {
  chip.onclick = () => {
    const v = Number(chip.dataset.blur);
    state.video.filter.blur = v;
    blurSlider.value = v;
    document.getElementById("blur-val").textContent = `${v}px`;
    scheduleAutoSave();
    draw();
  };
});

document.getElementById("bg-top").oninput = (e) => {
  state.video.bgLocked = true; state.video.bgPresetId = "";
  state.video.bg.transparent = false;
  document.getElementById("bg-nobg-toggle").checked = false;
  state.video.bg.top = e.target.value; renderBgSwatches(); scheduleAutoSave(); draw();
};
document.getElementById("bg-bot").oninput = (e) => {
  state.video.bgLocked = true; state.video.bgPresetId = "";
  state.video.bg.transparent = false;
  document.getElementById("bg-nobg-toggle").checked = false;
  state.video.bg.bottom = e.target.value; renderBgSwatches(); scheduleAutoSave(); draw();
};
document.getElementById("bg-nobg-toggle").onchange = (e) => {
  state.video.bgLocked = true;
  state.video.bg.transparent = e.target.checked;
  renderBgSwatches();
  scheduleAutoSave();
  draw();
};
document.getElementById("particles-toggle").onchange = (e) => {
  state.video.bg.showParticles = e.target.checked; scheduleAutoSave(); draw();
};

// Video Text Overlay
document.getElementById("vtext-toggle").onchange = (e) => {
  state.video.videoText.enabled = e.target.checked;
  document.getElementById("vtext-controls").classList.toggle("hidden", !e.target.checked);
  scheduleAutoSave(); draw();
};
document.getElementById("vtext-card").onchange = (e) => { state.video.videoText.cardBg = e.target.checked; scheduleAutoSave(); draw(); };
document.getElementById("vtext-head").oninput = (e) => { state.video.videoText.headline = e.target.value; scheduleAutoSave(); draw(); };
document.getElementById("vtext-sub").oninput = (e) => { state.video.videoText.subtext = e.target.value; scheduleAutoSave(); draw(); };
document.getElementById("vtext-font").onchange = (e) => { state.video.videoText.fontFamily = e.target.value; scheduleAutoSave(); draw(); };
document.getElementById("vtext-size").oninput = (e) => { state.video.videoText.size = Number(e.target.value); scheduleAutoSave(); draw(); };
document.getElementById("vtext-y").oninput = (e) => { state.video.videoText.y = Number(e.target.value); scheduleAutoSave(); draw(); };
document.getElementById("vtext-color").oninput = (e) => { state.video.videoText.textColor = e.target.value; scheduleAutoSave(); draw(); };
document.getElementById("vtext-pill-color").oninput = (e) => { state.video.videoText.pillColor = e.target.value; scheduleAutoSave(); draw(); };

document.getElementById("ttext-color").oninput = (e) => {
  state.text.textColorOverride = e.target.value;
  scheduleAutoSave(); draw();
};
document.getElementById("taccent-color").oninput = (e) => {
  state.text.accentOverride = e.target.value;
  scheduleAutoSave(); draw();
};
document.querySelectorAll("[data-tcol]").forEach((chip) => {
  chip.onclick = () => {
    state.text.textColorOverride = chip.dataset.tcol;
    const inp = document.getElementById("ttext-color");
    if (inp) inp.value = chip.dataset.tcol || state.text.theme.textPrimary;
    scheduleAutoSave(); draw();
  };
});

// Clean Text Mode Animation, Scale & Full-Frame Y/X Controls
document.getElementById("tanim-speed").oninput = (e) => {
  state.text.animSpeed = parseFloat(e.target.value);
  document.getElementById("tanim-speed-val").textContent = `${state.text.animSpeed.toFixed(1)}x`;
  resetLiveSfxSchedule();
  scheduleAutoSave();
  draw();
};
document.getElementById("tanim-exit").onchange = (e) => {
  state.text.exitAnim = e.target.checked;
  resetLiveSfxSchedule();
  scheduleAutoSave();
  draw();
};

document.getElementById("text-font-select").onchange = (e) => { state.text.fontFamily = e.target.value; scheduleAutoSave(); draw(); };
document.getElementById("tcard-scale").oninput = (e) => {
  state.text.cardScale = parseFloat(e.target.value);
  syncTextPosScaleUI(); scheduleAutoSave(); draw();
};
document.getElementById("btn-tscale-100").onclick = () => {
  state.text.cardScale = 1;
  syncTextPosScaleUI(); scheduleAutoSave(); draw();
};
document.getElementById("btn-tscale-full").onclick = () => {
  const baseW = state.text.template.baseW || 680;
  state.text.cardScale = Math.min(2.2, Number((980 / baseW).toFixed(2)));
  state.text.posX = 540;
  syncTextPosScaleUI(); scheduleAutoSave(); draw();
  showToast(`ពង្រីកពេញទទឹងអេក្រង់ (${Math.round(state.text.cardScale * 100)}%)!`);
};

document.getElementById("tcard-y").oninput = (e) => {
  state.text.posY = Number(e.target.value);
  syncTextPosScaleUI(); scheduleAutoSave(); draw();
};
document.querySelectorAll("[data-ty]").forEach((btn) => {
  btn.onclick = () => {
    state.text.posY = Number(btn.dataset.ty);
    syncTextPosScaleUI(); scheduleAutoSave(); draw();
  };
});
document.getElementById("tcard-x").oninput = (e) => {
  state.text.posX = Number(e.target.value);
  scheduleAutoSave(); draw();
};
document.getElementById("btn-tx-center").onclick = () => {
  state.text.posX = 540;
  syncTextPosScaleUI(); scheduleAutoSave(); draw();
};

document.getElementById("timg-scale").oninput = (e) => {
  state.text.imgScale = parseFloat(e.target.value);
  document.getElementById("timg-scale-val").textContent = `${state.text.imgScale.toFixed(2)}x`;
  scheduleAutoSave(true); draw();
};
document.getElementById("timg-reset").onclick = () => {
  state.text.imgScale = 1; state.text.imgPanX = 0; state.text.imgPanY = 0;
  document.getElementById("timg-scale").value = 1;
  document.getElementById("timg-scale-val").textContent = "1.00x";
  scheduleAutoSave(true); draw();
};
document.querySelectorAll("#tmode-grid .mode-btn").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll("#tmode-grid .mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.text.imgFilter.mode = btn.dataset.mode;
    scheduleAutoSave();
    draw();
  };
});
const tblurSlider = document.getElementById("tblur-slider");
tblurSlider.oninput = (e) => {
  state.text.imgFilter.blur = Number(e.target.value);
  document.getElementById("tblur-val").textContent = `${state.text.imgFilter.blur}px`;
  scheduleAutoSave();
  draw();
};
document.querySelectorAll("[data-tblur]").forEach((chip) => {
  chip.onclick = () => {
    const v = Number(chip.dataset.tblur);
    state.text.imgFilter.blur = v;
    tblurSlider.value = v;
    document.getElementById("tblur-val").textContent = `${v}px`;
    scheduleAutoSave();
    draw();
  };
});
document.getElementById("text-bg-select").onchange = (e) => {
  state.text.previewBg = e.target.value; scheduleAutoSave(); draw();
};
document.getElementById("png-fullframe").onchange = (e) => {
  state.text.pngFullFrame = e.target.checked; scheduleAutoSave();
};

// ==================== PLAYBACK LOOP ====================
let lastTs = 0;

function loop(ts) {
  if (state.playing && !state.recording) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    const dur = activeDuration();
    if (state.appMode === "caption" && state.caption.videoUrl && capVideoEl.readyState >= 2) {
      if (capVideoEl.ended) {
        capVideoEl.currentTime = 0;
        capVideoEl.play().catch(() => {});
      }
      state.time = capVideoEl.currentTime;
    } else {
      const prevT = state.time;
      state.time += dt;
      if (state.time >= dur) {
        state.time = 0;
        if (state.appMode !== "caption") {
          resetLiveSfxSchedule();
          checkLiveSfxTriggers(0, 0.01);
        }
      } else if (state.appMode !== "caption") {
        checkLiveSfxTriggers(prevT, state.time);
      }
    }
    draw();
  } else {
    lastTs = 0;
  }
  requestAnimationFrame(loop);
}

document.getElementById("btn-play").onclick = () => {
  state.playing = !state.playing;
  document.getElementById("btn-play").textContent = state.playing ? "⏸ Pause" : "▶ Play";
  if (state.appMode === "caption" && state.caption.videoUrl) {
    if (state.playing) capVideoEl.play().catch(() => {});
    else capVideoEl.pause();
  }
  sfx.init();
};
document.getElementById("scrub").oninput = (e) => {
  state.playing = false;
  document.getElementById("btn-play").textContent = "▶ Play";
  state.time = parseFloat(e.target.value);
  if (state.appMode === "caption" && state.caption.videoUrl) {
    try { capVideoEl.pause(); capVideoEl.currentTime = state.time; } catch {}
  }
  draw();
};

// ==================== EXPORTS ====================
function trimTransparentCanvas(sourceCanvas, pad = 14) {
  const w = sourceCanvas.width, h = sourceCanvas.height;
  const data = sourceCanvas.getContext("2d").getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    const ro = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[ro + x * 4 + 3] > 3) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return sourceCanvas;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);
  const cw = maxX - minX + 1, ch = maxY - minY + 1;
  const cropped = document.createElement("canvas");
  cropped.width = cw; cropped.height = ch;
  cropped.getContext("2d").drawImage(sourceCanvas, minX, minY, cw, ch, 0, 0, cw, ch);
  return cropped;
}

function downloadPNG() {
  const off = document.createElement("canvas");
  off.width = 1080; off.height = 1920;
  const octx = off.getContext("2d");

  if (state.appMode === "video") {
    renderMotionFrame(octx, state.video, state.time, { exportMode: true });
    off.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${state.video.styleId}-${state.video.bg.transparent ? "nobg" : "1080x1920"}.png`;
      a.click();
      showToast("ទាញយករូបភាព PNG រួចរាល់!");
    }, "image/png");
  } else {
    const dur = activeDuration();
    const snapT = Math.min(dur - 0.3, Math.max(1.4, dur * 0.65));
    renderTextFrame(octx, state.text, snapT, { exportMode: true, greenScreen: false });
    const outCanvas = state.text.pngFullFrame ? off : trimTransparentCanvas(off, 14);
    outCanvas.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${state.text.template.id}-${state.text.pngFullFrame ? "9x16" : "fit"}.png`;
      a.click();
      showToast(`ទាញយក PNG ថ្លា (${outCanvas.width}×${outCanvas.height}px) រួចរាល់!`);
    }, "image/png");
  }
}

async function detectMovApiBase() {
  const host = window.location.hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1";
  const bases = isLocal
    ? [window.location.origin, "http://localhost:8766", "http://localhost:8765"]
    : ["http://localhost:8765"];
  for (const base of bases) {
    try {
      const r = await fetch(`${base}/api/ping`, { method: "GET" });
      if (r.ok) {
        const d = await r.json();
        if (d && d.ok && d.ffmpeg) return base;
      }
    } catch {}
  }
  return null;
}

function computeTextAnimCropBox(dur) {
  const probe = document.createElement("canvas");
  probe.width = 1080; probe.height = 1920;
  const pctx = probe.getContext("2d");
  let minX = 1080, minY = 1920, maxX = -1, maxY = -1;

  for (const tSample of [Math.min(dur * 0.25, 0.5), Math.min(dur * 0.55, 1.5), Math.max(0.8, dur - 0.4)]) {
    renderTextFrame(pctx, state.text, tSample, { exportMode: true, greenScreen: false });
    const d = pctx.getImageData(0, 0, 1080, 1920).data;
    for (let y = 0; y < 1920; y += 2) {
      const ro = y * 1080 * 4;
      for (let x = 0; x < 1080; x += 2) {
        if (d[ro + x * 4 + 3] > 3) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  if (maxX < minX || maxY < minY) return { x: 0, y: 0, w: 1080, h: 1920 };
  const pad = 48;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(1080, maxX + pad);
  maxY = Math.min(1920, maxY + pad);
  if (minX % 2 === 1) minX--;
  if (minY % 2 === 1) minY--;
  let cw = maxX - minX;
  let ch = maxY - minY;
  if (cw % 2 === 1) cw = Math.min(1080 - minX, cw + 1);
  if (ch % 2 === 1) ch = Math.min(1920 - minY, ch + 1);
  return { x: minX, y: minY, w: Math.max(32, cw), h: Math.max(32, ch) };
}

async function exportTransparentMOV() {
  if (state.recording) return;
  const apiBase = await detectMovApiBase();
  if (!apiBase) {
    return exportVideoFile({ transparentText: true });
  }

  state.recording = true;
  state.playing = false;
  const dur = activeDuration();
  const fps = 30;
  const totalFrames = Math.max(1, Math.round(dur * fps));
  const sfxEvents = sfx.enabled
    ? buildChoreographedSfx(state.appMode, state.video, state.text, sfx.volume, sfx.preset)
    : [];

  const crop = (state.appMode === "text" && !state.text.pngFullFrame)
    ? computeTextAnimCropBox(dur)
    : { x: 0, y: 0, w: 1080, h: 1920 };

  const btnNoBgV = document.getElementById("btn-export-video-nobg");
  const btnAlphaT = document.getElementById("btn-dl-alpha");
  btnNoBgV.disabled = true;
  btnAlphaT.disabled = true;

  try {
    const startRes = await fetch(`${apiBase}/api/render/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        width: crop.w,
        height: crop.h,
        fps,
        duration: dur,
        sfxEvents
      })
    });
    const startData = await startRes.json();
    if (!startData.ok) throw new Error(startData.error || "Render start failed");
    const jobId = startData.jobId;

    const fullCanvas = document.createElement("canvas");
    fullCanvas.width = 1080; fullCanvas.height = 1920;
    const fctx = fullCanvas.getContext("2d", { willReadFrequently: true });

    const cropCanvas = (crop.w === 1080 && crop.h === 1920) ? fullCanvas : document.createElement("canvas");
    if (cropCanvas !== fullCanvas) {
      cropCanvas.width = crop.w;
      cropCanvas.height = crop.h;
    }
    const cctx = cropCanvas.getContext("2d", { willReadFrequently: true });

    const BATCH = 3;
    const frameByteLen = crop.w * crop.h * 4;
    const batchBuf = new Uint8Array(frameByteLen * BATCH);
    let batchCount = 0;

    for (let f = 0; f < totalFrames; f++) {
      const t = f / fps;
      state.time = t;
      if (state.appMode === "video") {
        renderMotionFrame(fctx, state.video, t, { exportMode: true, forceTransparent: true });
        renderMotionFrame(ctx, state.video, t, { exportMode: false, forceTransparent: true });
      } else {
        renderTextFrame(fctx, state.text, t, { exportMode: true, greenScreen: false });
        renderTextFrame(ctx, state.text, t, { exportMode: false });
      }

      if (cropCanvas !== fullCanvas) {
        cctx.clearRect(0, 0, crop.w, crop.h);
        cctx.drawImage(fullCanvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
      }

      const rgba = cctx.getImageData(0, 0, crop.w, crop.h).data;
      batchBuf.set(rgba, batchCount * frameByteLen);
      batchCount++;

      if (batchCount === BATCH || f === totalFrames - 1) {
        const slice = batchCount === BATCH ? batchBuf : batchBuf.subarray(0, batchCount * frameByteLen);
        const fr = await fetch(`${apiBase}/api/render/frame?jobId=${jobId}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: slice
        });
        if (!fr.ok) throw new Error("Frame write failed");
        batchCount = 0;

        const pct = Math.round(((f + 1) / totalFrames) * 100);
        btnNoBgV.textContent = `⏺ កំពុងផលិត .MOV ថ្លា... ${pct}%`;
        btnAlphaT.textContent = `⏺ កំពុងផលិត .MOV ថ្លា... ${pct}%`;
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    btnNoBgV.textContent = "⏺ កំពុងបញ្ចូលសំឡេង...";
    btnAlphaT.textContent = "⏺ កំពុងបញ្ចូលសំឡេង...";
    const finRes = await fetch(`${apiBase}/api/render/finish?jobId=${jobId}`, { method: "POST" });
    if (!finRes.ok) throw new Error("Finish failed");
    const movBlob = await finRes.blob();

    const a = document.createElement("a");
    a.href = URL.createObjectURL(movBlob);
    const baseName = state.appMode === "video"
      ? `${state.video.styleId}-${dur}s-nobg`
      : `${state.text.template.id}-${state.text.animId}-${dur}s-nobg`;
    a.download = `${baseName}.mov`;
    a.click();
    showToast(`ទាញយក .MOV គ្មាន BG (${dur}s • ${crop.w}×${crop.h}) រួចរាល់!`);
  } catch (err) {
    console.error(err);
    showToast("កំពុងប្តូរទៅ WebM Alpha...");
    state.recording = false;
    await exportVideoFile({ transparentText: true });
    return;
  } finally {
    btnNoBgV.disabled = false;
    btnAlphaT.disabled = false;
    btnNoBgV.textContent = "🎞 Download Video គ្មាន BG (.MOV ថ្លា)";
    btnAlphaT.textContent = "🎞 Download Video គ្មាន BG (.MOV ថ្លា)";
    state.recording = false;
    state.playing = true;
  }
}

async function exportVideoFile({ transparentText = false, greenScreenText = false } = {}) {
  if (state.recording) return;
  await sfx.init();
  state.recording = true;
  state.playing = false;

  const off = document.createElement("canvas");
  off.width = 1080; off.height = 1920;
  const octx = off.getContext("2d");
  const vStream = off.captureStream(60);
  const tracks = [...vStream.getVideoTracks()];
  if (sfx.enabled) {
    const aTrack = sfx.getStreamTrack();
    if (aTrack) tracks.push(aTrack);
  }
  const combined = new MediaStream(tracks);

  const candidates = transparentText
    ? [
        { mime: "video/webm;codecs=vp9", ext: "webm" },
        { mime: "video/webm", ext: "webm" }
      ]
    : [
        { mime: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
        { mime: "video/mp4", ext: "mp4" },
        { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
        { mime: "video/webm", ext: "webm" }
      ];
  const chosen = candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || candidates[candidates.length - 1];
  const rec = new MediaRecorder(combined, { mimeType: chosen.mime, videoBitsPerSecond: 10000000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  const finished = new Promise((res) => { rec.onstop = () => res(new Blob(chunks, { type: chosen.mime })); });

  const dur = activeDuration();
  state.time = 0;
  resetLiveSfxSchedule();
  rec.start();

  const btnV = document.getElementById("btn-export-video");
  const btnG = document.getElementById("btn-dl-green");
  btnV.disabled = true; btnG.disabled = true;

  let prevElapsed = 0;
  const startPerf = performance.now();
  await new Promise((resolve) => {
    function step() {
      const elapsed = (performance.now() - startPerf) / 1000;
      state.time = Math.min(dur, elapsed);
      checkLiveSfxTriggers(prevElapsed, state.time);
      prevElapsed = state.time;

      if (state.appMode === "video") {
        renderMotionFrame(octx, state.video, state.time);
        renderMotionFrame(ctx, state.video, state.time);
      } else {
        renderTextFrame(octx, state.text, state.time, { exportMode: true, greenScreen: greenScreenText });
        renderTextFrame(ctx, state.text, state.time, { exportMode: false });
      }
      const pct = Math.round((state.time / dur) * 100);
      btnV.textContent = `⏺ កំពុងផលិតវីដេអូ... ${pct}%`;
      if (greenScreenText) btnG.textContent = `⏺ ${pct}%`;
      if (elapsed < dur) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });

  rec.stop();
  const blob = await finished;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const baseName = state.appMode === "video"
    ? `${state.video.styleId}-${dur}s`
    : `${state.text.template.id}-${state.text.animId}-${dur}s`;
  const suffix = greenScreenText ? "-greenscreen" : transparentText ? "-alpha" : "-9x16";
  a.download = `${baseName}${suffix}.${chosen.ext}`;
  a.click();

  btnV.disabled = false; btnG.disabled = false;
  btnV.textContent = "⬇ Download Video មាន BG (.MP4/.WebM)";
  btnG.textContent = "🟩 Green Video";
  state.recording = false;
  state.playing = true;
  showToast(`ទាញយកវីដេអូ (${dur}s .${chosen.ext}) រួចរាល់!`);
}

document.getElementById("btn-png").onclick = downloadPNG;
document.getElementById("btn-dl-png-main").onclick = downloadPNG;
document.getElementById("btn-export-video").onclick = () => {
  if (state.video.bg.transparent) return exportTransparentMOV();
  return exportVideoFile();
};
document.getElementById("btn-export-video-nobg").onclick = exportTransparentMOV;
document.getElementById("btn-dl-alpha").onclick = exportTransparentMOV;
document.getElementById("btn-dl-green").onclick = () => exportVideoFile({ greenScreenText: true });

// ==================== CAPTION STUDIO (FREE GEMINI BYOK + SRT + PROJECT JSON) ====================
function getCaptionStyleTarget() {
  if (state.caption.styleScope === "one") {
    const cue = state.caption.cues[state.caption.selectedCueIdx];
    if (cue) {
      if (!cue.override) cue.override = {};
      return cue.override;
    }
  }
  return state.caption.globalStyle;
}

function getEffectiveCaptionStyle() {
  const g = state.caption.globalStyle;
  if (state.caption.styleScope === "one") {
    const cue = state.caption.cues[state.caption.selectedCueIdx];
    if (cue?.override) return { ...g, ...cue.override };
  }
  return g;
}

let lastHighlightedCueIdx = -1;
function highlightActiveCueInList() {
  const hit = getActiveCue(state.caption.cues, state.time);
  const activeIdx = hit ? hit.index : -1;
  if (activeIdx === lastHighlightedCueIdx) return;
  lastHighlightedCueIdx = activeIdx;
  if (!state.playing) return;
  document.querySelectorAll("#style-list .cue-card").forEach((el) => {
    el.classList.toggle("active", Number(el.dataset.cueIdx) === activeIdx);
  });
}

function syncCaptionStyleUI() {
  const eff = getEffectiveCaptionStyle();
  const tplSel = document.getElementById("cap-tpl-select");
  if (!tplSel.options.length) {
    for (const tpl of TEXT_TEMPLATES) {
      const o = document.createElement("option");
      o.value = tpl.id; o.textContent = `${tpl.num}. ${tpl.name}`;
      tplSel.appendChild(o);
    }
  }
  tplSel.value = eff.templateId || "clean-caption-box";

  const animSel = document.getElementById("cap-anim-select");
  if (!animSel.options.length) {
    for (const an of TEXT_ANIMATIONS) {
      const o = document.createElement("option");
      o.value = an.id; o.textContent = `${an.icon} ${an.name}`;
      animSel.appendChild(o);
    }
  }
  animSel.value = eff.animId || "spring-pop";

  const fontSel = document.getElementById("cap-font-select");
  if (!fontSel.options.length) {
    for (const fn of FONTS) {
      const o = document.createElement("option");
      o.value = fn.id; o.textContent = fn.label;
      fontSel.appendChild(o);
    }
  }
  fontSel.value = eff.fontFamily || "Kantumruy Pro";

  const dots = document.getElementById("cap-theme-dots");
  dots.innerHTML = "";
  const activeTheme = TEXT_THEMES.find((t) => t.id === eff.themeId) || TEXT_THEMES[1];
  for (const th of TEXT_THEMES) {
    const d = document.createElement("button");
    d.className = `t-dot ${activeTheme.id === th.id ? "active" : ""}`;
    d.style.background = th.isLight
      ? `linear-gradient(135deg, #ffffff 48%, ${th.accent} 52%)`
      : `linear-gradient(135deg, #141720 48%, ${th.accent} 52%)`;
    d.title = th.name;
    d.onclick = () => {
      const tgt = getCaptionStyleTarget();
      tgt.themeId = th.id;
      tgt.textColorOverride = "";
      tgt.accentOverride = "";
      syncCaptionStyleUI();
      renderLeftList();
      scheduleAutoSave();
      draw();
    };
    dots.appendChild(d);
  }

  document.getElementById("cap-text-color").value = eff.textColorOverride || activeTheme.textPrimary;
  document.getElementById("cap-accent-color").value = eff.accentOverride || activeTheme.accent;
  const sc = eff.cardScale ?? 1;
  document.getElementById("cap-scale-slider").value = sc;
  document.getElementById("cap-scale-val").textContent = `${Math.round(sc * 100)}%`;
  const py = Math.round(eff.posY ?? 1420);
  document.getElementById("cap-y-slider").value = py;
  document.getElementById("cap-y-val").textContent = `${py}px`;
  const px = Math.round(eff.posX ?? 540);
  document.getElementById("cap-x-slider").value = px;
  document.getElementById("cap-x-val").textContent = `${px}px`;
  const gChk = document.getElementById("cap-guides-chk");
  if (gChk) gChk.checked = Boolean(state.caption.showGuides);
  const gBtn = document.getElementById("btn-tl-guides");
  if (gBtn) gBtn.classList.toggle("active", Boolean(state.caption.showGuides));
  document.getElementById("btn-scope-all").classList.toggle("active", state.caption.styleScope === "all");
  document.getElementById("btn-scope-one").classList.toggle("active", state.caption.styleScope === "one");
}

// ==================== PREMIERE / CAPCUT RESIZABLE MULTI-TRACK TIMELINE ====================
const capUndoStack = [];
function pushCapUndo() {
  capUndoStack.push(JSON.stringify({
    cues: state.caption.cues,
    selectedCueIdx: state.caption.selectedCueIdx,
    globalStyle: state.caption.globalStyle
  }));
  if (capUndoStack.length > 30) capUndoStack.shift();
}
function performCapUndo() {
  if (!capUndoStack.length) { showToast("គ្មានអ្វីសម្រាប់ Undo ទេ"); return; }
  const snap = JSON.parse(capUndoStack.pop());
  state.caption.cues = snap.cues || [];
  state.caption.selectedCueIdx = Math.max(0, Math.min(snap.selectedCueIdx || 0, Math.max(0, state.caption.cues.length - 1)));
  if (snap.globalStyle) state.caption.globalStyle = snap.globalStyle;
  renderLeftList();
  renderCaptionInspector();
  scheduleAutoSave();
  draw();
  showToast("↶ បាន Undo!");
}

function applyTimelineHeight(px) {
  const h = Math.min(380, Math.max(118, Math.round(px)));
  state.caption.tlHeight = h;
  const wrap = document.getElementById("cap-timeline-wrap");
  if (wrap) wrap.style.height = `${h}px`;
  const sc = document.getElementById("stage-canvas");
  if (sc && state.appMode === "caption") {
    sc.style.maxHeight = `calc(100vh - ${145 + h}px)`;
  }
}

// Drag the top splitter bar up/down like Premiere Pro!
const tlSplitter = document.getElementById("tl-splitter");
tlSplitter.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  tlSplitter.classList.add("dragging");
  const startY = e.clientY;
  const startH = state.caption.tlHeight || 150;
  const onMove = (me) => applyTimelineHeight(startH + (startY - me.clientY));
  const onUp = () => {
    tlSplitter.classList.remove("dragging");
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    scheduleAutoSave();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
});
tlSplitter.addEventListener("dblclick", () => {
  applyTimelineHeight(150);
  scheduleAutoSave();
  showToast("Reset ទំហំ Timeline!");
});

function snapTimelineTime(rawT, ignoreCueIdx, pxPerSec) {
  const tolSec = 10 / Math.max(20, pxPerSec);
  const targets = [0, state.time];
  state.caption.cues.forEach((c, i) => {
    if (i === ignoreCueIdx) return;
    targets.push(c.start, c.end);
  });
  let best = rawT;
  let bestDiff = tolSec;
  let snappedTo = null;
  for (const tg of targets) {
    const d = Math.abs(rawT - tg);
    if (d <= bestDiff) {
      bestDiff = d;
      best = tg;
      snappedTo = tg;
    }
  }
  return { t: Number(Math.max(0, best).toFixed(2)), snappedTo };
}

function showSnapLine(tSec) {
  const sl = document.getElementById("tl-snapline");
  if (!sl) return;
  if (tSec === null || tSec === undefined) {
    sl.classList.add("hidden");
    return;
  }
  sl.classList.remove("hidden");
  sl.style.left = `${tSec * (state.caption.tlZoom || 90)}px`;
}

function updateTimelinePlayhead() {
  const ph = document.getElementById("tl-playhead");
  if (!ph || state.appMode !== "caption") return;
  const pxPerSec = state.caption.tlZoom || 90;
  ph.style.left = `${Math.max(0, state.time * pxPerSec)}px`;
}

function renderCaptionTimeline() {
  if (state.appMode !== "caption") return;
  const inner = document.getElementById("tl-inner");
  const ruler = document.getElementById("tl-ruler");
  const track = document.getElementById("tl-track");
  const vbar = document.getElementById("tl-vbar");
  if (!inner || !ruler || !track) return;

  const pxPerSec = state.caption.tlZoom || 90;
  const dur = Math.max(activeDuration(), 6);
  const totalW = Math.max(760, Math.ceil((dur + 1.5) * pxPerSec));
  inner.style.width = `${totalW}px`;

  if (vbar) {
    vbar.style.width = `${Math.max(80, activeDuration() * pxPerSec)}px`;
    vbar.textContent = state.caption.videoName
      ? `🎬 ${state.caption.videoName} (${activeDuration().toFixed(1)}s)`
      : `🎬 Stage 9:16 (${activeDuration().toFixed(1)}s)`;
  }

  // Time Ruler Ticks + Sub-second ticks when zoomed in!
  ruler.innerHTML = "";
  const stepSec = pxPerSec < 50 ? 2 : 1;
  for (let s = 0; s <= Math.ceil(dur); s += stepSec) {
    const tk = document.createElement("div");
    tk.className = "tl-tick";
    tk.style.left = `${s * pxPerSec}px`;
    tk.textContent = `${s}s`;
    ruler.appendChild(tk);
    if (pxPerSec >= 100 && s < Math.ceil(dur)) {
      const sub = document.createElement("div");
      sub.className = "tl-subtick";
      sub.style.left = `${(s + 0.5) * pxPerSec}px`;
      ruler.appendChild(sub);
    }
  }

  // Draggable & Trimmable Caption Clip Blocks (with Magnetic Snap!)
  track.innerHTML = "";
  state.caption.cues.forEach((cue, idx) => {
    const clip = document.createElement("div");
    clip.className = `tl-clip ${state.caption.selectedCueIdx === idx ? "active" : ""} ${cue.override ? "custom" : ""}`;
    clip.dataset.cueIdx = String(idx);
    clip.style.left = `${cue.start * pxPerSec}px`;
    clip.style.width = `${Math.max(22, (cue.end - cue.start) * pxPerSec)}px`;
    clip.title = `#${idx + 1}: ${cue.text}`;

    const hL = document.createElement("div");
    hL.className = "tl-h tl-h-l";
    const hR = document.createElement("div");
    hR.className = "tl-h tl-h-r";
    const txt = document.createElement("div");
    txt.className = "tl-clip-txt";
    txt.textContent = `${cue.override ? "★ " : ""}${cue.text}`;
    clip.appendChild(hL);
    clip.appendChild(txt);
    clip.appendChild(hR);

    const startDrag = (ev, mode) => {
      ev.stopPropagation();
      ev.preventDefault();
      pushCapUndo();
      state.caption.selectedCueIdx = idx;
      const startX = ev.clientX;
      const origStart = cue.start;
      const origEnd = cue.end;
      const span = origEnd - origStart;
      // Update active highlight & right-panel inputs ONLY — do NOT rebuild timeline DOM while dragging!
      document.querySelectorAll("#tl-track .tl-clip").forEach((c, i) => c.classList.toggle("active", i === idx));
      document.getElementById("cap-cue-label").textContent = `#${idx + 1}`;
      document.getElementById("cap-cue-start").value = cue.start;
      document.getElementById("cap-cue-end").value = cue.end;
      document.getElementById("cap-cue-text").value = cue.text || "";
      syncCaptionStyleUI();
      try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch {}

      let dragRaf = 0;
      const scheduleDragDraw = () => {
        if (dragRaf) return;
        dragRaf = requestAnimationFrame(() => {
          dragRaf = 0;
          draw();
        });
      };

      const onMove = (me) => {
        const dt = (me.clientX - startX) / pxPerSec;
        let snapMark = null;
        if (mode === "move") {
          const rawS = Math.max(0, origStart + dt);
          const sSnap = snapTimelineTime(rawS, idx, pxPerSec);
          const eSnap = snapTimelineTime(rawS + span, idx, pxPerSec);
          if (sSnap.snappedTo !== null) {
            cue.start = sSnap.t;
            cue.end = Number((sSnap.t + span).toFixed(2));
            snapMark = sSnap.snappedTo;
          } else if (eSnap.snappedTo !== null) {
            cue.end = eSnap.t;
            cue.start = Math.max(0, Number((eSnap.t - span).toFixed(2)));
            snapMark = eSnap.snappedTo;
          } else {
            cue.start = Number(rawS.toFixed(2));
            cue.end = Number((rawS + span).toFixed(2));
          }
        } else if (mode === "left") {
          const sSnap = snapTimelineTime(Math.max(0, Math.min(origEnd - 0.35, origStart + dt)), idx, pxPerSec);
          cue.start = Math.min(origEnd - 0.35, sSnap.t);
          snapMark = sSnap.snappedTo;
        } else if (mode === "right") {
          const eSnap = snapTimelineTime(Math.max(origStart + 0.35, origEnd + dt), idx, pxPerSec);
          cue.end = Math.max(origStart + 0.35, eSnap.t);
          snapMark = eSnap.snappedTo;
        }
        showSnapLine(snapMark);
        clip.style.left = `${cue.start * pxPerSec}px`;
        clip.style.width = `${Math.max(22, (cue.end - cue.start) * pxPerSec)}px`;
        document.getElementById("cap-cue-start").value = cue.start;
        document.getElementById("cap-cue-end").value = cue.end;
        scheduleDragDraw();
      };
      const onUp = () => {
        if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
        showSnapLine(null);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        try { ev.currentTarget.releasePointerCapture(ev.pointerId); } catch {}
        state.time = Number((cue.start + Math.min(0.45, (cue.end - cue.start) * 0.4)).toFixed(2));
        if (state.caption.videoUrl) try { capVideoEl.currentTime = state.time; } catch {}
        renderLeftList();
        renderCaptionTimeline();
        scheduleAutoSave();
        draw();
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };

    hL.addEventListener("pointerdown", (e) => startDrag(e, "left"));
    hR.addEventListener("pointerdown", (e) => startDrag(e, "right"));
    clip.addEventListener("pointerdown", (e) => startDrag(e, "move"));
    track.appendChild(clip);
  });

  updateTimelinePlayhead();
  syncTimelineZoomUI();
}

// Sync Premiere Pro zoom slider, % label & bottom zoom range thumb
function syncTimelineZoomUI() {
  const scroll = document.getElementById("tl-scroll");
  const inner = document.getElementById("tl-inner");
  const thumb = document.getElementById("tl-zoom-thumb");
  const slider = document.getElementById("tl-zoom-slider");
  const pct = document.getElementById("tl-zoom-pct");
  const z = state.caption.tlZoom || 90;
  if (slider) slider.value = z;
  if (pct) pct.textContent = `${Math.round((z / 90) * 100)}%`;
  if (!scroll || !inner || !thumb) return;
  const totalW = Math.max(1, inner.scrollWidth || parseFloat(inner.style.width) || scroll.clientWidth);
  const viewW = Math.max(1, scroll.clientWidth || 600);
  const ratio = Math.min(1, viewW / totalW);
  const maxScroll = Math.max(0, totalW - viewW);
  const leftFrac = maxScroll > 0 ? (scroll.scrollLeft / totalW) : 0;
  thumb.style.left = `${(leftFrac * 100).toFixed(2)}%`;
  thumb.style.width = `${Math.max(6, ratio * 100).toFixed(2)}%`;
}

function fitTimelineToView() {
  const scroll = document.getElementById("tl-scroll");
  const viewW = Math.max(200, (scroll?.clientWidth || 720) - 24);
  const dur = Math.max(2, activeDuration() + 0.5);
  state.caption.tlZoom = Math.min(360, Math.max(15, Math.round(viewW / dur)));
  renderCaptionTimeline();
  if (scroll) scroll.scrollLeft = 0;
  syncTimelineZoomUI();
  scheduleAutoSave();
}

// Inner Track Height Divider (drag between T1 and V1 like Premiere Pro!)
const tlTrackDiv = document.getElementById("tl-track-div");
function applyVTrackHeight(px) {
  const h = Math.min(110, Math.max(22, Math.round(px)));
  state.caption.tlVHeight = h;
  const vt = document.getElementById("tl-vtrack");
  const vl = document.getElementById("tl-v1-lbl");
  if (vt) vt.style.height = `${h}px`;
  if (vl) vl.style.height = `${h}px`;
}
tlTrackDiv.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  tlTrackDiv.classList.add("dragging");
  const startY = e.clientY;
  const startVH = state.caption.tlVHeight || 30;
  const onMove = (me) => applyVTrackHeight(startVH + (startY - me.clientY));
  const onUp = () => {
    tlTrackDiv.classList.remove("dragging");
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    scheduleAutoSave();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
});

// Premiere Pro Iconic Bottom Zoom Range Scrollbar (Drag middle = Pan, Drag edges = Zoom!)
const tlZoomBar = document.getElementById("tl-zoombar");
const tlZoomThumb = document.getElementById("tl-zoom-thumb");
const tlScrollForSync = document.getElementById("tl-scroll");
tlScrollForSync.addEventListener("scroll", syncTimelineZoomUI);

function startZoomBarDrag(ev, mode) {
  ev.stopPropagation();
  ev.preventDefault();
  const barW = Math.max(100, tlZoomBar.getBoundingClientRect().width);
  const startX = ev.clientX;
  const dur = Math.max(activeDuration() + 1.5, 6);
  const viewW = Math.max(200, tlScrollForSync.clientWidth || 600);
  const startZoom = state.caption.tlZoom || 90;
  const startTotalW = Math.max(viewW, dur * startZoom);
  const startLFrac = tlScrollForSync.scrollLeft / startTotalW;
  const startWFrac = Math.min(1, viewW / startTotalW);

  const onMove = (me) => {
    const df = (me.clientX - startX) / barW;
    if (mode === "pan") {
      const nextL = Math.max(0, Math.min(1 - startWFrac, startLFrac + df));
      tlScrollForSync.scrollLeft = nextL * startTotalW;
      syncTimelineZoomUI();
    } else if (mode === "right") {
      const nextW = Math.max(0.08, Math.min(1 - startLFrac, startWFrac + df));
      const newZoom = Math.min(360, Math.max(15, Math.round(viewW / (nextW * dur))));
      state.caption.tlZoom = newZoom;
      renderCaptionTimeline();
      tlScrollForSync.scrollLeft = startLFrac * Math.max(viewW, dur * newZoom);
      syncTimelineZoomUI();
    } else if (mode === "left") {
      const rightEdge = startLFrac + startWFrac;
      const nextL = Math.max(0, Math.min(rightEdge - 0.08, startLFrac + df));
      const nextW = rightEdge - nextL;
      const newZoom = Math.min(360, Math.max(15, Math.round(viewW / (nextW * dur))));
      state.caption.tlZoom = newZoom;
      renderCaptionTimeline();
      tlScrollForSync.scrollLeft = nextL * Math.max(viewW, dur * newZoom);
      syncTimelineZoomUI();
    }
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    scheduleAutoSave();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}
tlZoomThumb.addEventListener("pointerdown", (e) => startZoomBarDrag(e, "pan"));
document.getElementById("tl-zh-l").addEventListener("pointerdown", (e) => startZoomBarDrag(e, "left"));
document.getElementById("tl-zh-r").addEventListener("pointerdown", (e) => startZoomBarDrag(e, "right"));

document.getElementById("btn-tl-fit").onclick = fitTimelineToView;
document.getElementById("tl-zoom-slider").oninput = (e) => {
  const newZoom = Number(e.target.value);
  const scroll = document.getElementById("tl-scroll");
  const focusT = scroll ? (scroll.scrollLeft + scroll.clientWidth / 2) / (state.caption.tlZoom || 90) : state.time;
  state.caption.tlZoom = newZoom;
  renderCaptionTimeline();
  if (scroll) scroll.scrollLeft = Math.max(0, focusT * newZoom - scroll.clientWidth / 2);
  syncTimelineZoomUI();
  scheduleAutoSave();
};

// Ctrl + Mouse Wheel zooms timeline centered around cursor (just like Premiere Pro!)
const tlScrollEl = document.getElementById("tl-scroll");
tlScrollEl.addEventListener("wheel", (e) => {
  if (state.appMode !== "caption") return;
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    const rect = tlScrollEl.getBoundingClientRect();
    const mouseX = e.clientX - rect.left + tlScrollEl.scrollLeft;
    const oldZoom = state.caption.tlZoom || 90;
    const focusTime = mouseX / oldZoom;
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    state.caption.tlZoom = Math.min(260, Math.max(30, Math.round(oldZoom * factor)));
    renderCaptionTimeline();
    tlScrollEl.scrollLeft = Math.max(0, focusTime * state.caption.tlZoom - (e.clientX - rect.left));
    scheduleAutoSave();
  } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
    e.preventDefault();
    tlScrollEl.scrollLeft += e.deltaY;
  }
}, { passive: false });

function splitAtPlayhead() {
  const hit = getActiveCue(state.caption.cues, state.time);
  const idx = hit ? hit.index : state.caption.selectedCueIdx;
  const cue = state.caption.cues[idx];
  if (!cue) return;
  pushCapUndo();
  const usePlayhead = hit && state.time > cue.start + 0.35 && state.time < cue.end - 0.35;
  const midT = usePlayhead ? Number(state.time.toFixed(2)) : Number(((cue.start + cue.end) / 2).toFixed(2));
  const words = cue.text.trim().split(/\s+/);
  const midW = Math.max(1, Math.ceil(words.length / 2));
  const part1 = words.length > 1 ? words.slice(0, midW).join(" ") : cue.text;
  const part2 = words.length > 1 ? words.slice(midW).join(" ") : cue.text;
  const oldEnd = cue.end;
  cue.end = midT;
  cue.text = part1;
  state.caption.cues.splice(idx + 1, 0, {
    id: `c_${Date.now()}`,
    start: midT,
    end: Math.max(midT + 0.4, oldEnd),
    text: part2,
    override: cue.override ? { ...cue.override } : null
  });
  state.caption.selectedCueIdx = idx + 1;
  renderLeftList();
  renderCaptionInspector();
  scheduleAutoSave();
  draw();
  showToast("✂ បាន Split ជា 2 Captions!");
}

function scrubTimelineAtEvent(e) {
  const ruler = document.getElementById("tl-ruler");
  if (!ruler) return;
  const rect = ruler.getBoundingClientRect();
  const pxPerSec = state.caption.tlZoom || 90;
  const sec = Math.max(0, Math.min(activeDuration(), (e.clientX - rect.left) / pxPerSec));
  state.playing = false;
  document.getElementById("btn-play").textContent = "▶ Play";
  state.time = Number(sec.toFixed(2));
  if (state.caption.videoUrl) try { capVideoEl.pause(); capVideoEl.currentTime = state.time; } catch {}
  draw();
}
document.getElementById("tl-ruler").addEventListener("pointerdown", (e) => {
  scrubTimelineAtEvent(e);
  const onMove = (me) => scrubTimelineAtEvent(me);
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
});

document.getElementById("btn-tl-add").onclick = () => { pushCapUndo(); document.getElementById("btn-cap-add").click(); };
document.getElementById("btn-tl-del").onclick = () => { pushCapUndo(); document.getElementById("btn-cap-del").click(); };
document.getElementById("btn-tl-split").onclick = splitAtPlayhead;
document.getElementById("btn-tl-undo").onclick = performCapUndo;

// Keyboard shortcuts (CapCut / Premiere Pro style!)
window.addEventListener("keydown", (e) => {
  const tag = (document.activeElement?.tagName || "").toLowerCase();
  const isTyping = tag === "input" || tag === "textarea" || tag === "select";
  if (state.appMode !== "caption") return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !isTyping) {
    e.preventDefault(); performCapUndo(); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
    e.preventDefault(); splitAtPlayhead(); return;
  }
  if (isTyping) return;
  if (e.code === "Space") {
    e.preventDefault(); document.getElementById("btn-play").click();
  } else if (e.key.toLowerCase() === "s") {
    e.preventDefault(); splitAtPlayhead();
  } else if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault(); pushCapUndo(); document.getElementById("btn-cap-del").click();
  } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const step = e.shiftKey ? 1.0 : 0.1;
    state.playing = false;
    document.getElementById("btn-play").textContent = "▶ Play";
    state.time = Math.max(0, Math.min(activeDuration(), Number((state.time + (e.key === "ArrowRight" ? step : -step)).toFixed(2))));
    if (state.caption.videoUrl) try { capVideoEl.pause(); capVideoEl.currentTime = state.time; } catch {}
    draw();
  }
});
document.getElementById("btn-tl-guides").onclick = () => {
  state.caption.showGuides = !state.caption.showGuides;
  syncCaptionStyleUI();
  scheduleAutoSave();
  draw();
};
document.getElementById("cap-guides-chk").onchange = (e) => {
  state.caption.showGuides = e.target.checked;
  syncCaptionStyleUI();
  scheduleAutoSave();
  draw();
};
document.getElementById("btn-tl-zin").onclick = () => {
  state.caption.tlZoom = Math.min(360, Math.round(state.caption.tlZoom * 1.25));
  renderCaptionTimeline(); scheduleAutoSave();
};
document.getElementById("btn-tl-zout").onclick = () => {
  state.caption.tlZoom = Math.max(15, Math.round(state.caption.tlZoom / 1.25));
  renderCaptionTimeline(); scheduleAutoSave();
};

function renderCaptionInspector() {
  const keyInp = document.getElementById("cap-gemini-key");
  try { keyInp.value = localStorage.getItem(STORAGE_GEMINI_KEY) || ""; } catch {}
  document.getElementById("cap-lang").value = state.caption.language;
  document.getElementById("cap-auto-hl").checked = state.caption.autoHighlight;
  document.querySelectorAll("#cap-fit-grid .mode-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.fit === state.caption.fitMode);
  });
  document.getElementById("cap-video-badge").textContent = state.caption.videoName
    ? state.caption.videoName.slice(0, 18)
    : "គ្មានវីដេអូ";

  const idx = Math.min(Math.max(0, state.caption.selectedCueIdx), Math.max(0, state.caption.cues.length - 1));
  state.caption.selectedCueIdx = idx;
  const cue = state.caption.cues[idx];
  document.getElementById("cap-cue-label").textContent = cue ? `#${idx + 1}` : "-";
  document.getElementById("cap-cue-start").value = cue ? cue.start : 0;
  document.getElementById("cap-cue-end").value = cue ? cue.end : 2;
  document.getElementById("cap-cue-text").value = cue ? cue.text : "";
  syncCaptionStyleUI();
  renderCaptionTimeline();
}

function loadCaptionVideoFile(file) {
  if (!file || !file.type.startsWith("video/")) {
    showToast("សូមជ្រើសឯកសារវីដេអូ (.MP4 / .MOV / .WebM)!");
    return;
  }
  if (state.caption.videoUrl) {
    try { URL.revokeObjectURL(state.caption.videoUrl); } catch {}
  }
  state.caption.videoFile = file;
  state.caption.videoName = file.name;
  state.caption.videoUrl = URL.createObjectURL(file);
  capVideoEl.src = state.caption.videoUrl;
  capVideoEl.onloadedmetadata = () => {
    state.caption.duration = Math.max(1.5, capVideoEl.duration || 8);
    state.time = 0;
    capVideoEl.currentTime = 0;
    document.getElementById("dur-input").value = Number(state.caption.duration.toFixed(1));
    document.getElementById("cap-video-badge").textContent = file.name.slice(0, 18);
    showToast(`បានដាក់វីដេអូ (${state.caption.duration.toFixed(1)}s) រួចរាល់!`);
    draw();
  };
  capVideoEl.onloadeddata = () => draw();
  capVideoEl.onseeked = () => draw();
}

// Sub-tab switcher for clean zero-scroll Caption Studio inspector
function setCaptionSubTab(tabName) {
  document.querySelectorAll(".cap-subtab").forEach((b) => b.classList.toggle("active", b.dataset.ctab === tabName));
  ["media", "edit", "style"].forEach((t) => {
    document.getElementById(`ctab-${t}`).classList.toggle("hidden", t !== tabName);
  });
}
document.querySelectorAll(".cap-subtab").forEach((b) => {
  b.onclick = () => setCaptionSubTab(b.dataset.ctab);
});

function setCapStatus(msg, isError = false) {
  const el = document.getElementById("cap-ai-status");
  if (!el) return;
  if (!msg) { el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  el.textContent = msg;
  el.style.color = isError ? "#f87171" : "var(--accent)";
  el.style.background = isError ? "rgba(248,113,113,0.1)" : "rgba(52,211,153,0.1)";
  el.style.borderColor = isError ? "rgba(248,113,113,0.35)" : "rgba(52,211,153,0.3)";
}

async function importSubtitleFile(file) {
  if (!file) return;
  try {
    const raw = await readSubtitleFileText(file);
    const cues = parseSRT(raw);
    if (!cues.length) {
      setCapStatus(`✕ ឯកសារ "${file.name}" មិនមាន Caption ត្រឹមត្រូវទេ`, true);
      showToast("ឯកសារ .SRT មិនមាន Caption ត្រឹមត្រូវ!");
      return;
    }
    state.caption.cues = cues;
    state.caption.selectedCueIdx = 0;
    const firstDur = Math.max(0.2, cues[0].end - cues[0].start);
    state.time = Number((cues[0].start + Math.min(0.6, firstDur * 0.45)).toFixed(2));
    if (!state.caption.videoUrl) {
      state.caption.duration = Math.max(2, cues[cues.length - 1].end);
      document.getElementById("dur-input").value = Number(state.caption.duration.toFixed(1));
    } else {
      try { capVideoEl.currentTime = state.time; } catch {}
    }
    state.playing = false;
    document.getElementById("btn-play").textContent = "▶ Play";
    renderLeftList();
    renderCaptionInspector();
    scheduleAutoSave();
    draw();
    setCaptionSubTab("edit");
    setCapStatus(`✓ បាន Import ${cues.length} Captions ពី "${file.name}"!`);
    showToast(`✓ បាន Import ${cues.length} Captions ពី ${file.name}!`);
  } catch (err) {
    setCapStatus(`✕ មិនអាចអាន File "${file.name}" បានទេ: ${err.message || err}`, true);
    showToast("Import .SRT បរាជ័យ!");
  }
}

async function handleCaptionDroppedFile(file) {
  if (!file) return;
  const name = (file.name || "").toLowerCase();
  if (name.endsWith(".srt") || name.endsWith(".vtt") || name.endsWith(".txt")) {
    return importSubtitleFile(file);
  }
  if (name.endsWith(".json")) {
    try {
      const proj = parseCaptionProjectJSON(await file.text());
      if (proj.fitMode) state.caption.fitMode = proj.fitMode;
      if (proj.globalStyle) state.caption.globalStyle = { ...state.caption.globalStyle, ...proj.globalStyle };
      state.caption.cues = proj.cues;
      state.caption.selectedCueIdx = 0;
      if (!state.caption.videoUrl && proj.duration) state.caption.duration = proj.duration;
      renderLeftList(); renderCaptionInspector(); scheduleAutoSave(); draw();
      showToast(`បានបើក Project (${proj.cues.length} Captions)!`);
    } catch { showToast("ឯកសារ Project មិនត្រឹមត្រូវ!"); }
    return;
  }
  if (file.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|m4v)$/.test(name)) {
    return loadCaptionVideoFile(file);
  }
  showToast("សូមដាក់ Video (.MP4) ឬ Subtitle (.SRT / .VTT / .TXT)!");
}

const capDropVideo = document.getElementById("cap-drop-video");
const capVideoInput = document.getElementById("cap-video-input");
capVideoInput.onchange = (e) => { if (e.target.files?.[0]) handleCaptionDroppedFile(e.target.files[0]); e.target.value = ""; };
capDropVideo.ondragover = (e) => { e.preventDefault(); capDropVideo.classList.add("drag"); };
capDropVideo.ondragleave = () => capDropVideo.classList.remove("drag");
capDropVideo.ondrop = (e) => {
  e.preventDefault();
  capDropVideo.classList.remove("drag");
  for (const f of Array.from(e.dataTransfer.files || [])) handleCaptionDroppedFile(f);
};

const capDropSrt = document.getElementById("cap-drop-srt");
capDropSrt.ondragover = (e) => { e.preventDefault(); capDropSrt.classList.add("drag"); };
capDropSrt.ondragleave = () => capDropSrt.classList.remove("drag");
capDropSrt.ondrop = (e) => {
  e.preventDefault();
  capDropSrt.classList.remove("drag");
  for (const f of Array.from(e.dataTransfer.files || [])) handleCaptionDroppedFile(f);
};

document.getElementById("btn-cap-paste-srt").onclick = () => {
  document.getElementById("cap-paste-wrap").classList.toggle("hidden");
};
document.getElementById("btn-cap-apply-paste").onclick = () => {
  const txt = document.getElementById("cap-paste-area").value;
  const cues = parseSRT(txt);
  if (!cues.length) {
    setCapStatus("⚠ មិនមាន Caption ត្រឹមត្រូវក្នុងអត្ថបទដែល Paste ទេ", true);
    return;
  }
  state.caption.cues = cues;
  state.caption.selectedCueIdx = 0;
  const firstDur = Math.max(0.2, cues[0].end - cues[0].start);
  state.time = Number((cues[0].start + Math.min(0.6, firstDur * 0.45)).toFixed(2));
  if (!state.caption.videoUrl) {
    state.caption.duration = Math.max(2, cues[cues.length - 1].end);
    document.getElementById("dur-input").value = Number(state.caption.duration.toFixed(1));
  } else {
    try { capVideoEl.currentTime = state.time; } catch {}
  }
  state.playing = false;
  document.getElementById("btn-play").textContent = "▶ Play";
  document.getElementById("cap-paste-wrap").classList.add("hidden");
  renderLeftList(); renderCaptionInspector(); scheduleAutoSave(); draw();
  setCapStatus(`✓ បានបញ្ចូល ${cues.length} Captions ជោគជ័យ!`);
  showToast(`✓ បានបញ្ចូល ${cues.length} Captions!`);
};

// Allow dropping .SRT or Video anywhere in Caption Studio mode
window.addEventListener("dragover", (e) => { if (state.appMode === "caption") e.preventDefault(); });
window.addEventListener("drop", (e) => {
  if (state.appMode !== "caption") return;
  if (capDropVideo.contains(e.target) || capDropSrt.contains(e.target)) return;
  e.preventDefault();
  for (const f of Array.from(e.dataTransfer.files || [])) handleCaptionDroppedFile(f);
});

document.querySelectorAll("#cap-fit-grid .mode-btn").forEach((b) => {
  b.onclick = () => {
    state.caption.fitMode = b.dataset.fit;
    document.querySelectorAll("#cap-fit-grid .mode-btn").forEach((x) => x.classList.toggle("active", x === b));
    scheduleAutoSave();
    draw();
  };
});

document.getElementById("cap-gemini-key").oninput = (e) => {
  try { localStorage.setItem(STORAGE_GEMINI_KEY, e.target.value.trim()); } catch {}
};
document.getElementById("cap-lang").onchange = (e) => { state.caption.language = e.target.value; scheduleAutoSave(); };
document.getElementById("cap-auto-hl").onchange = (e) => { state.caption.autoHighlight = e.target.checked; scheduleAutoSave(); };

document.getElementById("btn-cap-ai").onclick = async () => {
  const statusEl = document.getElementById("cap-ai-status");
  const btn = document.getElementById("btn-cap-ai");
  const apiKey = document.getElementById("cap-gemini-key").value.trim();
  if (!state.caption.videoFile) {
    setCapStatus("⚠ សូមដាក់ Video (.MP4) ជាមុន!", true);
    showToast("សូមដាក់ Video ជាមុន!");
    return;
  }
  if (!apiKey) {
    setCapStatus("⚠ សូមបញ្ចូល Google AI Studio Free API Key (ចុច 'យក Key Free ↗')!", true);
    showToast("ត្រូវការ Gemini Free API Key!");
    return;
  }
  try { localStorage.setItem(STORAGE_GEMINI_KEY, apiKey); } catch {}
  btn.disabled = true;
  btn.textContent = "⏳ កំពុងទាញសំឡេង...";
  setCapStatus("កំពុងស្រង់ Audio តូចៗពីវីដេអូ (ក្នុង Browser ផ្ទាល់)...");
  try {
    const audio = await extractAudioWavBase64(state.caption.videoFile);
    btn.textContent = "✨ AI កំពុងស្តាប់ & សរសេរ Caption...";
    setCapStatus(`បានស្រង់សំឡេង ${(audio.bytes / 1024 / 1024).toFixed(2)} MB — កំពុងវិភាគ...${audio.truncated ? " (4 នាទីដំបូង)" : ""}`);
    const res = await transcribeWithGemini({
      apiKey,
      audioBase64: audio.base64,
      mimeType: audio.mimeType,
      duration: Math.min(audio.duration, 240),
      language: state.caption.language,
      autoHighlight: state.caption.autoHighlight
    });
    state.caption.cues = res.cues;
    state.caption.selectedCueIdx = 0;
    const firstDur = Math.max(0.2, res.cues[0].end - res.cues[0].start);
    state.time = Number((res.cues[0].start + Math.min(0.6, firstDur * 0.45)).toFixed(2));
    if (state.caption.videoUrl) {
      try { capVideoEl.currentTime = state.time; } catch {}
    }
    state.playing = false;
    document.getElementById("btn-play").textContent = "▶ Play";
    renderLeftList();
    renderCaptionInspector();
    scheduleAutoSave();
    draw();
    setCaptionSubTab("edit");
    setCapStatus(`✓ បានបង្កើត ${res.cues.length} Captions (${res.model})!`);
    showToast(`✓ AI បង្កើតបាន ${res.cues.length} Captions!`);
  } catch (err) {
    setCapStatus(`✕ Error: ${err.message || err}`, true);
    showToast("AI Auto-Caption មិនជោគជ័យ!");
  } finally {
    btn.disabled = false;
    btn.textContent = "✨ បង្កើត Caption ដោយ AI";
  }
};

// Free SRT / VTT / TXT Import & Export
document.getElementById("cap-srt-input").onchange = async (e) => {
  const f = e.target.files?.[0];
  e.target.value = "";
  if (f) await importSubtitleFile(f);
};
document.getElementById("btn-cap-export-srt").onclick = () => {
  if (!state.caption.cues.length) { showToast("មិនមាន Caption សម្រាប់ Export!"); return; }
  const blob = new Blob([formatSRT(state.caption.cues)], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const base = (state.caption.videoName || "khmer-captions").replace(/\.[^.]+$/, "");
  a.download = `${base}.srt`;
  a.click();
  showToast("បានទាញយក .SRT!");
};

// Caption Cue Editing
document.getElementById("btn-cap-add").onclick = () => {
  const last = state.caption.cues[state.caption.cues.length - 1];
  const start = last ? Number(last.end.toFixed(1)) : Number(state.time.toFixed(1));
  const end = Number((start + 2.2).toFixed(1));
  state.caption.cues.push({ id: `c_${Date.now()}`, start, end, text: "អត្ថបទ Caption [ថ្មី]", override: null });
  state.caption.selectedCueIdx = state.caption.cues.length - 1;
  state.time = start + 0.4;
  renderLeftList();
  renderCaptionInspector();
  scheduleAutoSave();
  draw();
};
document.getElementById("btn-cap-del").onclick = () => {
  if (!state.caption.cues.length) return;
  state.caption.cues.splice(state.caption.selectedCueIdx, 1);
  state.caption.selectedCueIdx = Math.max(0, state.caption.selectedCueIdx - 1);
  renderLeftList();
  renderCaptionInspector();
  scheduleAutoSave();
  draw();
};
document.getElementById("btn-cap-split").onclick = () => {
  const cue = state.caption.cues[state.caption.selectedCueIdx];
  if (!cue) return;
  const midT = Number(((cue.start + cue.end) / 2).toFixed(2));
  const words = cue.text.trim().split(/\s+/);
  const midW = Math.max(1, Math.ceil(words.length / 2));
  const part1 = words.length > 1 ? words.slice(0, midW).join(" ") : cue.text;
  const part2 = words.length > 1 ? words.slice(midW).join(" ") : cue.text;
  const oldEnd = cue.end;
  cue.end = midT;
  cue.text = part1;
  state.caption.cues.splice(state.caption.selectedCueIdx + 1, 0, {
    id: `c_${Date.now()}`,
    start: midT,
    end: Math.max(midT + 0.4, oldEnd),
    text: part2,
    override: cue.override ? { ...cue.override } : null
  });
  renderLeftList();
  renderCaptionInspector();
  scheduleAutoSave();
  draw();
  showToast("បានបំបែកជា 2 Captions!");
};
document.getElementById("cap-cue-start").oninput = (e) => {
  const cue = state.caption.cues[state.caption.selectedCueIdx];
  if (!cue) return;
  cue.start = Math.max(0, Number(e.target.value) || 0);
  if (cue.end < cue.start + 0.3) cue.end = Number((cue.start + 0.3).toFixed(1));
  renderLeftList();
  scheduleAutoSave();
  draw();
};
document.getElementById("cap-cue-end").oninput = (e) => {
  const cue = state.caption.cues[state.caption.selectedCueIdx];
  if (!cue) return;
  cue.end = Math.max(cue.start + 0.3, Number(e.target.value) || 0.4);
  renderLeftList();
  scheduleAutoSave();
  draw();
};
document.getElementById("cap-cue-text").oninput = (e) => {
  const cue = state.caption.cues[state.caption.selectedCueIdx];
  if (!cue) return;
  cue.text = e.target.value;
  renderLeftList();
  scheduleAutoSave();
  draw();
};

// Scope & 1-Click Style Pickers
document.getElementById("btn-scope-all").onclick = () => {
  state.caption.styleScope = "all";
  syncCaptionStyleUI();
};
document.getElementById("btn-scope-one").onclick = () => {
  state.caption.styleScope = "one";
  syncCaptionStyleUI();
};
document.getElementById("btn-cap-clear-ov").onclick = () => {
  const cue = state.caption.cues[state.caption.selectedCueIdx];
  if (!cue) return;
  cue.override = null;
  state.caption.styleScope = "all";
  syncCaptionStyleUI();
  renderLeftList();
  scheduleAutoSave();
  draw();
  showToast("បានត្រឡប់ទៅប្រើ Style រួមវិញ!");
};
document.getElementById("cap-tpl-select").onchange = (e) => {
  getCaptionStyleTarget().templateId = e.target.value;
  renderLeftList(); scheduleAutoSave(); draw();
};
document.getElementById("cap-anim-select").onchange = (e) => {
  getCaptionStyleTarget().animId = e.target.value;
  const cue = state.caption.cues[state.caption.selectedCueIdx];
  if (cue) {
    state.time = cue.start + 0.12;
    if (state.caption.videoUrl) try { capVideoEl.currentTime = state.time; } catch {}
  }
  renderLeftList(); scheduleAutoSave(); draw();
};
document.getElementById("cap-font-select").onchange = (e) => {
  getCaptionStyleTarget().fontFamily = e.target.value;
  renderLeftList(); scheduleAutoSave(); draw();
};
document.getElementById("cap-text-color").oninput = (e) => {
  getCaptionStyleTarget().textColorOverride = e.target.value;
  scheduleAutoSave(); draw();
};
document.getElementById("cap-accent-color").oninput = (e) => {
  getCaptionStyleTarget().accentOverride = e.target.value;
  scheduleAutoSave(); draw();
};
document.getElementById("cap-scale-slider").oninput = (e) => {
  getCaptionStyleTarget().cardScale = parseFloat(e.target.value);
  document.getElementById("cap-scale-val").textContent = `${Math.round(parseFloat(e.target.value) * 100)}%`;
  scheduleAutoSave(); draw();
};
document.getElementById("cap-y-slider").oninput = (e) => {
  getCaptionStyleTarget().posY = Number(e.target.value);
  document.getElementById("cap-y-val").textContent = `${Number(e.target.value)}px`;
  scheduleAutoSave(); draw();
};
document.querySelectorAll("[data-cy]").forEach((btn) => {
  btn.onclick = () => {
    const y = Number(btn.dataset.cy);
    getCaptionStyleTarget().posY = y;
    syncCaptionStyleUI();
    scheduleAutoSave(); draw();
  };
});
document.getElementById("cap-x-slider").oninput = (e) => {
  getCaptionStyleTarget().posX = Number(e.target.value);
  document.getElementById("cap-x-val").textContent = `${Number(e.target.value)}px`;
  scheduleAutoSave(); draw();
};
document.querySelectorAll("[data-cx]").forEach((btn) => {
  btn.onclick = () => {
    const x = Number(btn.dataset.cx);
    getCaptionStyleTarget().posX = x;
    syncCaptionStyleUI();
    scheduleAutoSave(); draw();
  };
});

// Save / Open Editable Project JSON (No API Key inside!)
document.getElementById("btn-cap-save-proj").onclick = () => {
  const json = buildCaptionProjectJSON(state.caption);
  const blob = new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const base = (state.caption.videoName || "khmer-studio").replace(/\.[^.]+$/, "");
  a.download = `${base}-project.json`;
  a.click();
  showToast("បានរក្សាទុក Project (.json) សម្រាប់កែពេលក្រោយ!");
};
document.getElementById("btn-cap-open-proj").onclick = () => document.getElementById("cap-proj-input").click();
document.getElementById("cap-proj-input").onchange = async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  try {
    const proj = parseCaptionProjectJSON(await f.text());
    if (proj.fitMode) state.caption.fitMode = proj.fitMode;
    if (proj.globalStyle) state.caption.globalStyle = { ...state.caption.globalStyle, ...proj.globalStyle };
    state.caption.cues = proj.cues;
    state.caption.selectedCueIdx = 0;
    if (!state.caption.videoUrl && proj.duration) state.caption.duration = proj.duration;
    renderLeftList();
    renderCaptionInspector();
    scheduleAutoSave();
    draw();
    showToast(`បានបើក Project (${proj.cues.length} Captions)!`);
  } catch (err) {
    showToast("ឯកសារ Project មិនត្រឹមត្រូវ!");
  } finally {
    e.target.value = "";
  }
};

// Export Video + Burned-in Captions + Original Audio!
document.getElementById("btn-cap-export-video").onclick = async () => {
  if (state.recording) return;
  if (!state.caption.videoUrl) {
    showToast("សូមដាក់ Video (.MP4) ជាមុនទើប Export បាន!");
    return;
  }
  state.recording = true;
  state.playing = false;
  const btn = document.getElementById("btn-cap-export-video");
  btn.disabled = true;

  const dur = activeDuration();
  const vStream = canvas.captureStream(30);
  const tracks = [...vStream.getVideoTracks()];
  try {
    const capVidStream = capVideoEl.captureStream ? capVideoEl.captureStream() : (capVideoEl.mozCaptureStream ? capVideoEl.mozCaptureStream() : null);
    if (capVidStream) {
      const aTracks = capVidStream.getAudioTracks();
      if (aTracks.length) tracks.push(aTracks[0]);
    }
  } catch {}
  const combined = new MediaStream(tracks);
  const candidates = [
    { mime: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
    { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
    { mime: "video/webm", ext: "webm" }
  ];
  const chosen = candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || candidates[candidates.length - 1];
  const rec = new MediaRecorder(combined, { mimeType: chosen.mime, videoBitsPerSecond: 10000000 });
  const chunks = [];
  rec.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
  const finished = new Promise((res) => { rec.onstop = () => res(new Blob(chunks, { type: chosen.mime })); });

  capVideoEl.currentTime = 0;
  capVideoEl.muted = false;
  await new Promise((res) => { capVideoEl.onseeked = res; setTimeout(res, 250); });
  rec.start();
  await capVideoEl.play().catch(() => {});

  await new Promise((resolve) => {
    function step() {
      state.time = capVideoEl.currentTime;
      renderCaptionCompositeFrame(ctx, capVideoEl, state.caption, state.time, { exportMode: true });
      const pct = Math.min(100, Math.round((state.time / Math.max(0.1, dur)) * 100));
      btn.textContent = `⏺ កំពុង Export Video... ${pct}%`;
      if (!capVideoEl.ended && state.time < dur - 0.03) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });

  capVideoEl.pause();
  rec.stop();
  const blob = await finished;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const base = (state.caption.videoName || "khmer-captioned").replace(/\.[^.]+$/, "");
  a.download = `${base}-captioned.${chosen.ext}`;
  a.click();

  btn.disabled = false;
  btn.textContent = "⬇ Export Video + Caption (.MP4/.WebM)";
  state.recording = false;
  showToast(`បាន Export វីដេអូ (.${chosen.ext}) រួចរាល់!`);
};

// ==================== BOOT INSTANTLY & RESTORE SAVED PHOTOS FROM INDEXEDDB ====================
renderThumbs();
applyModeUI(state.appMode);
requestAnimationFrame(loop);

(async () => {
  try {
    await document.fonts.ready;
    draw();
  } catch {}
  try {
    const savedVideoPhotos = await loadPhotosFromDB("video_photos");
    if (savedVideoPhotos.length > 0) {
      state.video.images = savedVideoPhotos;
      state.video.hasUserImages = true;
      state.video.selectedIdx = 0;
    }
    const savedTextPhoto = await loadPhotosFromDB("text_photo");
    if (savedTextPhoto.length > 0) {
      state.text.img = savedTextPhoto[0].img;
      state.text.imgDataUrl = savedTextPhoto[0].dataUrl;
      state.text.imgScale = savedTextPhoto[0].scale ?? state.text.imgScale;
      state.text.imgPanX = savedTextPhoto[0].panX ?? state.text.imgPanX;
      state.text.imgPanY = savedTextPhoto[0].panY ?? state.text.imgPanY;
    }
    renderThumbs();
    if (state.appMode === "text") renderTextInspector();
    resetLiveSfxSchedule();
    draw();
  } catch {}
})();

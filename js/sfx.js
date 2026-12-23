// Studio SFX Engine — Zero-latency trimmed WAVs, choreographed per style & animation

export const SFX_PRESETS = [
  { id: "auto", label: "✨ អូតូតាមចលនា (Auto Match)" },
  { id: "soft", label: "🍃 ស្រទន់ Clean (Soft UI)" },
  { id: "bubble", label: "🫧 ពពុះ (Bubble Pop)" },
  { id: "typing", label: "⌨️ វាយអក្សរ (Keyboard)" },
  { id: "shutter", label: "📷 កាមេរ៉ា (Shutter)" },
  { id: "swoosh", label: "💨 ខ្យល់រត់ (Swoosh)" }
];

const SFX_FILES = {
  airyWhoosh: "assets/sfx/airy_whoosh.wav",
  fastSwish: "assets/sfx/fast_swish.wav",
  swoosh1: "assets/sfx/swoosh_1.wav",
  swoosh2: "assets/sfx/swoosh_2.wav",
  slide: "assets/sfx/slide_soft.wav",
  bubblePop: "assets/sfx/bubble_pop.wav",
  multiPop: "assets/sfx/multi_pop.wav",
  popHollow: "assets/sfx/pop_hollow.wav",
  popSmall: "assets/sfx/pop_small.wav",
  keyboard: "assets/sfx/keyboard_type.wav",
  uiClick: "assets/sfx/ui_click.wav",
  techBlip: "assets/sfx/tech_blip.wav",
  camShutter: "assets/sfx/cam_shutter.wav",
  clink: "assets/sfx/clink.wav"
};

// Build exact deterministic SFX timeline [{ key, file, time, vol }] used by BOTH live player & FFmpeg .MOV!
export function buildChoreographedSfx(appMode, videoState, textState, masterVol = 0.8, preset = "auto") {
  const scaleVol = (v) => Math.min(1.5, Math.max(0, Number((v * masterVol).toFixed(3))));
  const raw = [];
  const add = (key, time, vol) => {
    if (!SFX_FILES[key] || time < 0) return;
    raw.push({ key, file: SFX_FILES[key], time: Number(time.toFixed(3)), vol: scaleVol(vol) });
  };

  if (appMode === "text") {
    const dur = Number(textState.duration) || 3.2;
    const speed = Number(textState.animSpeed) || 1;
    const inv = 1 / Math.max(0.4, speed);
    const mode = preset !== "auto" ? preset : textState.animId;

    if (mode === "typing" || mode === "typewriter") {
      add("uiClick", 0.01, 0.45);
      add("keyboard", 0.12 * inv, 0.72);
      add("popHollow", Math.min(dur - 0.35, 1.28 * inv), 0.42);
    } else if (mode === "bubble" || mode === "spring-pop") {
      add("slide", 0.01, 0.35);
      add("bubblePop", 0.11 * inv, 0.62);
    } else if (mode === "word-wave") {
      add("airyWhoosh", 0.02, 0.40);
      add("multiPop", 0.13 * inv, 0.58);
      add("popHollow", 0.46 * inv, 0.38);
    } else if (mode === "mask-wipe") {
      add("fastSwish", 0.01, 0.52);
      add("techBlip", 0.18 * inv, 0.35);
    } else if (mode === "slide-mask") {
      add("swoosh1", 0.01, 0.48);
      add("popSmall", 0.22 * inv, 0.35);
    } else if (mode === "flip-3d") {
      add("fastSwish", 0.01, 0.50);
      add("uiClick", 0.24 * inv, 0.44);
    } else if (mode === "float-shimmer") {
      add("airyWhoosh", 0.02, 0.42);
      add("clink", 0.36 * inv, 0.34);
    } else if (mode === "shutter") {
      add("fastSwish", 0.01, 0.45);
      add("camShutter", 0.14 * inv, 0.60);
    } else if (mode === "swoosh") {
      add("airyWhoosh", 0.01, 0.58);
    } else {
      // blur-focus or soft UI
      add("airyWhoosh", 0.01, 0.45);
      add("popSmall", 0.22 * inv, 0.30);
    }

    if (textState.exitAnim && dur >= 1.2) {
      add("slide", Math.max(0.4, dur - 0.25), 0.30);
    }
    return raw;
  }

  // ==================== VIDEO MOTION MODE (10 E:\Style Engines) ====================
  const dur = Number(videoState.duration) || 10.8;
  const count = Math.max(1, videoState.images.length);
  const finaleDur = Math.min(2.2, dur * 0.22);
  const showDur = dur - finaleDur;
  const segLen = showDur / count;
  const stId = videoState.styleId;

  for (let i = 0; i < count; i++) {
    const t0 = i * segLen;
    const sw = i % 2 === 0 ? "swoosh1" : "swoosh2";

    if (preset === "soft") {
      add("slide", t0, 0.48);
      add("popSmall", t0 + 0.18, 0.38);
    } else if (preset === "bubble") {
      add("airyWhoosh", t0, 0.48);
      add("bubblePop", t0 + 0.15, 0.62);
    } else if (preset === "typing") {
      add("uiClick", t0, 0.45);
      add("keyboard", t0 + 0.1, 0.55);
    } else if (preset === "shutter") {
      add("slide", t0, 0.45);
      add("camShutter", t0 + 0.15, 0.62);
    } else if (preset === "swoosh") {
      add(i % 2 === 0 ? "airyWhoosh" : "fastSwish", t0, 0.58);
    } else {
      // Auto-matched per exact E:\Style physics!
      if (stId === "mint-bubble") {
        add("airyWhoosh", t0, 0.50);
        add("bubblePop", t0 + 0.14, 0.64);
        add("popHollow", t0 + 0.27, 0.34);
      } else if (stId === "mint-square") {
        add(sw, t0, 0.52);
        add("popHollow", t0 + 0.16, 0.48);
        add("clink", t0 + 0.34, 0.30);
      } else if (stId === "mint-cascade") {
        add("fastSwish", t0, 0.56);
        add("bubblePop", t0 + 0.22, 0.62); // Exact water-ripple landing!
      } else if (stId === "mint-domino") {
        add(sw, t0, 0.54);
        add("uiClick", t0 + 0.18, 0.48);
        add("popSmall", t0 + 0.25, 0.44);
      } else if (stId === "plum-zoom") {
        add("fastSwish", t0, 0.50);
        add("techBlip", t0 + 0.28, 0.40); // Magnifier lens lock!
      } else if (stId === "mono-film") {
        add("slide", t0, 0.50);
        add("camShutter", t0 + 0.15, 0.65); // 35mm film advance + shutter!
      } else if (stId === "pink-card") {
        add("airyWhoosh", t0, 0.50);
        add("popHollow", t0 + 0.18, 0.50);
      } else if (stId === "pink-split") {
        add("swoosh1", t0, 0.52);
        add("uiClick", t0 + 0.25, 0.52); // Magnetic center snap!
      } else if (stId === "cyber-hud") {
        add("fastSwish", t0, 0.50);
        add("techBlip", t0 + 0.26, 0.46); // Cyan laser scan!
      } else {
        // green-float
        add("airyWhoosh", t0, 0.50);
        add("bubblePop", t0 + 0.16, 0.56);
        add("clink", t0 + 0.32, 0.32);
      }
    }
  }

  // Finale multi-card assembly sound
  add("airyWhoosh", showDur, 0.54);
  add("multiPop", showDur + 0.12, 0.58);
  add("clink", showDur + 0.26, 0.42);
  return raw;
}

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.dest = null;
    this.buffers = {};
    this.enabled = true;
    this.volume = 0.85;
    this.preset = "auto";
    this.loaded = false;
  }

  async init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.dest = this.ctx.createMediaStreamDestination();
    }
    if (this.ctx.state === "suspended") {
      try { await this.ctx.resume(); } catch {}
    }
    if (!this.loaded) {
      this.loaded = true;
      await Promise.all(
        Object.entries(SFX_FILES).map(async ([key, url]) => {
          try {
            const res = await fetch(url);
            const arr = await res.arrayBuffer();
            this.buffers[key] = await this.ctx.decodeAudioData(arr);
          } catch {}
        })
      );
    }
  }

  play(key, volume = 0.6, delaySec = 0) {
    if (!this.enabled || !this.ctx || !this.buffers[key] || volume <= 0.001) return;
    if (this.ctx.state === "suspended") this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[key];
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(1.5, volume);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    if (this.dest) gain.connect(this.dest);
    src.start(this.ctx.currentTime + Math.max(0, delaySec));
  }

  getStreamTrack() {
    return this.dest?.stream?.getAudioTracks?.()[0] || null;
  }
}

export const sfx = new SoundEngine();

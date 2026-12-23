export const TEXT_THEMES = [
  {
    id: "clean-white",
    name: "Clean White (ស-ស្អាត)",
    isLight: true,
    accent: "#2563EB",
    accentSoft: "rgba(37, 99, 235, 0.14)",
    marker: "rgba(59, 130, 246, 0.30)",
    cardBg: "rgba(255, 255, 255, 0.96)",
    cardBgSolid: "#FFFFFF",
    textPrimary: "#0F172A",
    textMuted: "#64748B",
    pillText: "#FFFFFF",
    borderSubtle: "rgba(15, 23, 42, 0.08)"
  },
  {
    id: "matte-dark",
    name: "Matte Dark & Gold (ខ្មៅស្រាល)",
    isLight: false,
    accent: "#F5B800",
    accentSoft: "rgba(245, 184, 0, 0.18)",
    marker: "rgba(245, 184, 0, 0.45)",
    cardBg: "rgba(18, 21, 29, 0.90)",
    cardBgSolid: "#141720",
    textPrimary: "#FFFFFF",
    textMuted: "#94A3B8",
    pillText: "#111111",
    borderSubtle: "rgba(255, 255, 255, 0.12)"
  },
  {
    id: "mint-clean",
    name: "Mint White (ស-បៃតងស្រាល)",
    isLight: true,
    accent: "#0D9488",
    accentSoft: "rgba(13, 148, 136, 0.14)",
    marker: "rgba(20, 184, 166, 0.30)",
    cardBg: "rgba(255, 255, 255, 0.96)",
    cardBgSolid: "#FFFFFF",
    textPrimary: "#0F172A",
    textMuted: "#64748B",
    pillText: "#FFFFFF",
    borderSubtle: "rgba(13, 148, 136, 0.15)"
  },
  {
    id: "warm-cream",
    name: "Warm Cream (ពណ៌ក្រែមស្រាល)",
    isLight: true,
    accent: "#D97706",
    accentSoft: "rgba(217, 119, 6, 0.14)",
    marker: "rgba(245, 158, 11, 0.32)",
    cardBg: "rgba(251, 249, 244, 0.97)",
    cardBgSolid: "#FBF9F4",
    textPrimary: "#1C1917",
    textMuted: "#78716C",
    pillText: "#FFFFFF",
    borderSubtle: "rgba(28, 25, 23, 0.09)"
  },
  {
    id: "rose-clean",
    name: "Soft Rose (ស-ផ្កាឈូក)",
    isLight: true,
    accent: "#E11D48",
    accentSoft: "rgba(225, 29, 72, 0.12)",
    marker: "rgba(244, 63, 94, 0.28)",
    cardBg: "rgba(255, 255, 255, 0.96)",
    cardBgSolid: "#FFFFFF",
    textPrimary: "#1E1B24",
    textMuted: "#6B7280",
    pillText: "#FFFFFF",
    borderSubtle: "rgba(225, 29, 72, 0.14)"
  },
  {
    id: "slate-cyan",
    name: "Dark Slate Cyan (ងងឹត-ខៀវ)",
    isLight: false,
    accent: "#38BDF8",
    accentSoft: "rgba(56, 189, 248, 0.18)",
    marker: "rgba(56, 189, 248, 0.40)",
    cardBg: "rgba(15, 23, 42, 0.90)",
    cardBgSolid: "#0F172A",
    textPrimary: "#F8FAFC",
    textMuted: "#94A3B8",
    pillText: "#082F49",
    borderSubtle: "rgba(255, 255, 255, 0.12)"
  }
];

export const FONTS = [
  { id: "Kantumruy Pro", label: "Kantumruy Pro (កន្ទុមរុយ - Clean Modern)" },
  { id: "Koh Santepheap", label: "Koh Santepheap (កោះសន្តិភាព)" },
  { id: "Koulen", label: "Koulen (គូលែន - ចំណងជើងធំ)" },
  { id: "Montserrat", label: "Montserrat (English UI)" }
];

export const TEXT_ANIMATIONS = [
  { id: "blur-focus", icon: "✨", name: "Blur Focus", descKm: "ព្រាលមកច្បាស់បែប Apple" },
  { id: "spring-pop", icon: "🫧", name: "Spring Pop", descKm: "លោតទន់ៗបែប After Effects" },
  { id: "typewriter", icon: "⌨️", name: "Typewriter", descKm: "វាយអក្សរខ្មែរម្តងមួយៗ + |" },
  { id: "word-wave", icon: "🌊", name: "Word Wave", descKm: "រលកពាក្យហោះឡើងម្តងមួយៗ" },
  { id: "mask-wipe", icon: "🎬", name: "Laser Wipe", descKm: "បើកវាំងនន + ខ្សែពន្លឺរត់" },
  { id: "slide-mask", icon: "⬆️", name: "Slide Up", descKm: "ហោះឡើងពីបន្ទាត់បែបទំនើប" },
  { id: "flip-3d", icon: "🔄", name: "3D Flip", descKm: "បង្វិលកាត 3D ស្រទន់" },
  { id: "float-shimmer", icon: "💎", name: "Float & Shine", descKm: "អណ្តែតតិចៗ + ពន្លឺកញ្ចក់" }
];

// 12 Pure Clean Minimalist Text Styles (Old cluttered UI 8 removed!)
export const TEXT_TEMPLATES = [
  {
    id: "clean-pill",
    num: "01",
    name: "Clean Floating Pill",
    descKm: "ប្រអប់មូលស្អាត សាមញ្ញ អត់ស៊ុមក្រាស់",
    duration: 3.2,
    baseW: 620,
    defaultY: 360,
    hasImage: false,
    fields: [
      { key: "text", label: "អត្ថបទ (ដាក់ [ពាក្យ] ដើម្បី Highlight)", type: "text", default: "៣ ចំណុចសំខាន់ [គួរយល់ដឹង]" },
      { key: "showDot", label: "ចំណុចពណ៌ខាងមុខ (● ឬ ទុកទទេ)", type: "text", default: "●" }
    ]
  },
  {
    id: "clean-marker",
    num: "02",
    name: "Clean Marker Title",
    descKm: "អក្សរសុទ្ធ + គូសបន្ទាត់ពណ៌ស្រាលពីក្រោម",
    duration: 3.2,
    baseW: 720,
    defaultY: 960,
    hasImage: false,
    fields: [
      { key: "line1", label: "បន្ទាត់ទី ១", type: "text", default: "វិធីថែរក្សា [សុខភាពស្បែក]" },
      { key: "line2", label: "បន្ទាត់ទី ២ (ទុកទទេក៏បាន)", type: "text", default: "ឱ្យភ្លឺរលោងបែបធម្មជាតិ" }
    ]
  },
  {
    id: "clean-accent-line",
    num: "03",
    name: "Minimal Left-Line Card",
    descKm: "កាតស្អាត + បន្ទាត់ពណ៌តូចខាងឆ្វេង",
    duration: 3.4,
    baseW: 680,
    defaultY: 420,
    hasImage: false,
    fields: [
      { key: "title", label: "ចំណងជើង", type: "text", default: "ចំណុចដែលមនុស្សភាគច្រើន [មើលរំលង]" },
      { key: "sub", label: "អក្សរតូចខាងក្រោម", type: "text", default: "សូមស្តាប់ការពន្យល់ខាងក្រោម" }
    ]
  },
  {
    id: "clean-number-chip",
    num: "04",
    name: "Clean Number Point",
    descKm: "លេខរៀង 01 + ចំណុចខ្លីស្អាត",
    duration: 3.2,
    baseW: 640,
    defaultY: 420,
    hasImage: false,
    fields: [
      { key: "num", label: "លេខ", type: "text", default: "01" },
      { key: "text", label: "ចំណុចសំខាន់", type: "text", default: "ញ៉ាំទឹកឱ្យបាន [២ លីត្រ] ក្នុងមួយថ្ងៃ" }
    ]
  },
  {
    id: "clean-lower-third",
    num: "05",
    name: "Clean Speaker Tag",
    descKm: "ឈ្មោះអ្នកនិយាយបែប Minimal ស្អាត",
    duration: 3.4,
    baseW: 520,
    defaultY: 1280,
    hasImage: false,
    fields: [
      { key: "name", label: "ឈ្មោះ", type: "text", default: "វេជ្ជបណ្ឌិត សុខា" },
      { key: "role", label: "តួនាទី / ឯកទេស", type: "text", default: "អ្នកជំនាញប្រឹក្សាសុខភាព" }
    ]
  },
  {
    id: "clean-caption-box",
    num: "06",
    name: "Frosted Subtitle Pill",
    descKm: "ប្រអប់ Subtitle កញ្ចក់ថ្លាស្អាត",
    duration: 3.0,
    baseW: 640,
    defaultY: 1320,
    hasImage: false,
    fields: [
      { key: "text", label: "អក្សរ Subtitle", type: "text", default: "ការខំមិនរបស់អ្នក [ជួយគាត់បានច្រើនណាស់]" }
    ]
  },
  {
    id: "clean-quote",
    num: "07",
    name: "Clean Note / Quote",
    descKm: "ប្រអប់កំណត់ចំណាំទូលាយ ស្រឡះភ្នែក",
    duration: 3.6,
    baseW: 720,
    defaultY: 640,
    hasImage: false,
    fields: [
      { key: "tag", label: "ចំណងជើងតូចលើ", type: "text", default: "ចំណាំសំខាន់" },
      { key: "body", label: "ខ្លឹមសារ", type: "text", default: "ការការពារ [ប្រសើរជាង] ការព្យាបាល" },
      { key: "foot", label: "អក្សរតូចក្រោម (ទុកទទេបាន)", type: "text", default: "" }
    ]
  },
  {
    id: "clean-duo-pill",
    num: "08",
    name: "Clean Tag + Headline Bar",
    descKm: "ស្លាកពណ៌តូច + អត្ថបទមួយជួរស្អាត",
    duration: 3.2,
    baseW: 700,
    defaultY: 360,
    hasImage: false,
    fields: [
      { key: "tag", label: "ស្លាកឆ្វេង", type: "text", default: "គន្លឹះថ្មី" },
      { key: "text", label: "អត្ថបទ", type: "text", default: "ធ្វើបែបនេះត្រឹម [៥ នាទី] រាល់ព្រឹក" }
    ]
  },
  {
    id: "clean-social-tag",
    num: "09",
    name: "Minimal @Page Pill",
    descKm: "ស្លាកឈ្មោះ Page តូចស្អាត",
    duration: 3.0,
    baseW: 520,
    defaultY: 1360,
    hasImage: false,
    fields: [
      { key: "icon", label: "អក្សរកាត់ (FB / TG / TT / IG)", type: "text", default: "FB" },
      { key: "handle", label: "ឈ្មោះ Page ឬ @Handle", type: "text", default: "Camel Cement Cambodia" }
    ]
  },
  {
    id: "clean-list",
    num: "10",
    name: "Clean 3-Line Checklist",
    descKm: "តារាង ៣ ចំណុចស្រឡះ អត់រញ៉េរញ៉ៃ",
    duration: 4.0,
    baseW: 710,
    defaultY: 660,
    hasImage: false,
    fields: [
      { key: "header", label: "ចំណងជើងតូច", type: "text", default: "សង្ខេបខ្លីៗ" },
      { key: "s1", label: "ទី ១", type: "text", default: "គេងឱ្យបានគ្រប់គ្រាន់ [៧-៨ ម៉ោង]" },
      { key: "s2", label: "ទី ២", type: "text", default: "កាត់បន្ថយអាហារផ្អែមខ្លាំង" },
      { key: "s3", label: "ទី ៣", type: "text", default: "ហាត់ប្រាណយ៉ាងតិច [១៥ នាទី]" }
    ]
  },
  {
    id: "clean-split-stat",
    num: "11",
    name: "Clean Number / Price Card",
    descKm: "លេខធំ / តម្លៃ + ការពន្យល់ខ្លីស្អាត",
    duration: 3.4,
    baseW: 720,
    defaultY: 540,
    hasImage: false,
    fields: [
      { key: "num", label: "លេខ ឬ តម្លៃ", type: "text", default: "95%" },
      { key: "line1", label: "បន្ទាត់ទី ១", type: "text", default: "អតិថិជនពេញចិត្ត" },
      { key: "line2", label: "បន្ទាត់ទី ២", type: "text", default: "បន្ទាប់ពីសាកល្បងប្រើពិតប្រាកដ" }
    ]
  },
  {
    id: "clean-photo-card",
    num: "12",
    name: "Clean White Photo Card",
    descKm: "ស៊ុមរូបពណ៌សស្អាត + អក្សរ ១ បន្ទាត់",
    duration: 3.6,
    baseW: 620,
    defaultY: 780,
    hasImage: true,
    fields: [
      { key: "caption", label: "អក្សរក្រោមរូប", type: "text", default: "រូបភាពមុន និងក្រោយប្រើប្រាស់ [៧ ថ្ងៃ]" }
    ]
  },
  {
    id: "viral-stroke",
    num: "13",
    name: "Viral Bold Stroke (CapCut)",
    descKm: "អក្សរធំស៊ុមខ្មៅច្បាស់ គ្មានប្រអប់ បែប TikTok",
    duration: 3.0,
    baseW: 780,
    defaultY: 1320,
    hasImage: false,
    fields: [
      { key: "text", label: "អត្ថបទ (ដាក់ [ពាក្យ] ដើម្បី Highlight)", type: "text", default: "គន្លឹះសំខាន់ [ត្រូវដឹង!]" }
    ]
  },
  {
    id: "highlight-strip",
    num: "14",
    name: "Color Strip Banner (TikTok)",
    descKm: "បន្ទះពណ៌ពេញក្រោយអក្សរ ស្អាតច្បាស់",
    duration: 3.0,
    baseW: 740,
    defaultY: 1340,
    hasImage: false,
    fields: [
      { key: "text", label: "អត្ថបទ", type: "text", default: "រៀនបែបនេះ [ងាយស្រួលបំផុត]" }
    ]
  },
  {
    id: "glass-banner",
    num: "15",
    name: "Soft Glass Top-Line Bar",
    descKm: "របារកញ្ចក់ទូលាយ + ខ្សែពណ៌លើស្អាត",
    duration: 3.2,
    baseW: 820,
    defaultY: 1380,
    hasImage: false,
    fields: [
      { key: "text", label: "អត្ថបទ", type: "text", default: "អាចកែទីតាំង & ពណ៌ [តាមចិត្ត]" }
    ]
  },
  {
    id: "grad-pill",
    num: "16",
    name: "Modern Gradient Pill",
    descKm: "ប្រអប់មូល Gradient ភ្លឺស្អាត",
    duration: 3.0,
    baseW: 700,
    defaultY: 1360,
    hasImage: false,
    fields: [
      { key: "text", label: "អត្ថបទ", type: "text", default: "ចាប់ផ្តើមធ្វើ [ឥឡូវនេះ!]" }
    ]
  },
  {
    id: "neon-glow",
    num: "17",
    name: "Clean Neon Glow",
    descKm: "អក្សរភ្លឺ Neon ស្រទន់ សាកសមវីដេអូងងឹត",
    duration: 3.0,
    baseW: 780,
    defaultY: 1280,
    hasImage: false,
    fields: [
      { key: "text", label: "អត្ថបទ", type: "text", default: "បច្ចេកទេស [ជំនាន់ថ្មី]" }
    ]
  },
  {
    id: "split-tag",
    num: "18",
    name: "Badge Top + Clean Subtitle",
    descKm: "ស្លាកតូចខាងលើ + អក្សរ Subtitle កណ្តាល",
    duration: 3.2,
    baseW: 740,
    defaultY: 1360,
    hasImage: false,
    fields: [
      { key: "tag", label: "ស្លាកតូចលើ", type: "text", default: "ចំណុចទី 01" },
      { key: "text", label: "អត្ថបទ", type: "text", default: "ដាក់ Caption ងាយដូច [CapCut]" }
    ]
  }
];

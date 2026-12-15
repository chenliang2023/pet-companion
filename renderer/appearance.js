(() => {
  const THEME_PRESETS = ["claude", "cream", "codex", "lavender"];
  const COLOR_MODES = ["auto", "light", "dark"];
  const RADIUS_STYLES = ["auto", "sharp", "soft", "round"];
  const FONT_FAMILIES = ["serif", "hand", "system", "custom"];
  const TOOL_CATEGORIES = [
    "read",
    "edit",
    "command",
    "search",
    "web",
    "git",
    "test",
    "image",
    "plan",
    "other",
  ];
  const CUSTOM_COLOR_KEYS = [
    "paper",
    "surface",
    "ink",
    "muted",
    "accent",
    "line",
    "accentSoft",
  ];

  const LEGACY_FAMILY_MAP = {
    pixel: "hand",
    cute: "hand",
    rounded: "hand",
    sans: "system",
  };

  const THEME_DEFINITIONS = {
    claude: {
      id: "claude",
      defaultRadius: "soft",
      dividerStyle: "solid",
      stagePattern: "claude",
      swatches: ["#F6F2EA", "#C96442", "#2B2520"],
      light: {
        "--paper": "#F6F2EA",
        "--surface": "#FCFBF7",
        "--surface-soft": "#F9F6EE",
        "--ink": "#2B2520",
        "--muted": "#756B60",
        "--accent": "#C96442",
        "--accent-hover": "#B55434",
        "--accent-ink": "#FFFFFF",
        "--accent-soft": "#F5E5DC",
        "--mint": "#E2EFE6",
        "--pink": "#F6E2DA",
        "--pink-ink": "#A6462A",
        "--cream": "#F8EEDB",
        "--peach": "#FBE4D8",
        "--line": "#E5DDD0",
        "--line-strong": "#D3C7B6",
        "--quiet": "#EFE9DD",
        "--code-bg": "#F2ECE1",
        "--success": "#236B44",
        "--warn-bg": "#FBF2DB",
        "--warn-ink": "#945C0A",
        "--danger-bg": "#FCEAE8",
        "--danger-ink": "#B4362C",
        "--status-working": "#945C0A",
        "--status-working-dot": "#D98A1B",
        "--status-working-bg": "#FBF4E2",
        "--status-working-border": "#E7C88B",
        "--status-completed": "#236B44",
        "--status-completed-dot": "#2E965D",
        "--status-completed-bg": "#EAF5EE",
        "--status-completed-border": "#9ED2B3",
        "--status-blocked": "#B4362C",
        "--status-blocked-dot": "#D84B40",
        "--status-blocked-bg": "#FCECEB",
        "--status-blocked-border": "#EAB3AE",
        "--shadow": "0 6px 20px rgba(43, 37, 32, 0.08)",
        "--sticker-shadow":
          "0 2px 0 rgba(190, 175, 155, 0.55), 0 8px 22px rgba(43, 37, 32, 0.09)",
        "--stage-bg":
          "radial-gradient(circle at 78% 22%, #FAE8DD 0%, transparent 45%), linear-gradient(180deg, #F3ECE0 0%, #ECE3D3 100%)",
        "--stage-accent": "#C96442",
        "--stage-border": "#D3C7B6",
        "--stage-badge-bg": "#FCFBF7EB",
        "--stage-badge-ink": "#5D4B3E",
        "--pet-fallback-body": "#FCF8F2",
        "--pet-fallback-border": "#4A3C31",
        "--pet-fallback-ear": "#F0D5C8",
        "--pet-fallback-cheek": "#D87A5A",
        "--pet-fallback-shadow": "#E7D9C9",
      },
      dark: {
        "--paper": "#1D1A17",
        "--surface": "#27231F",
        "--surface-soft": "#2E2924",
        "--ink": "#F2ECE3",
        "--muted": "#B2A79A",
        "--accent": "#DE7E5D",
        "--accent-hover": "#EA9273",
        "--accent-ink": "#1A1410",
        "--accent-soft": "#3F2D25",
        "--mint": "#233A2E",
        "--pink": "#462E27",
        "--pink-ink": "#F0A48A",
        "--cream": "#3C3323",
        "--peach": "#442E24",
        "--line": "#3A342E",
        "--line-strong": "#524940",
        "--quiet": "#2F2A25",
        "--code-bg": "#211D19",
        "--success": "#73D69F",
        "--warn-bg": "#3A2F1C",
        "--warn-ink": "#F2C15A",
        "--danger-bg": "#422422",
        "--danger-ink": "#F5938A",
        "--status-working": "#F2C15A",
        "--status-working-dot": "#E6AC39",
        "--status-working-bg": "#362B1A",
        "--status-working-border": "#69532A",
        "--status-completed": "#73D69F",
        "--status-completed-dot": "#48BA7C",
        "--status-completed-bg": "#1F3529",
        "--status-completed-border": "#37644B",
        "--status-blocked": "#F5938A",
        "--status-blocked-dot": "#E56B60",
        "--status-blocked-bg": "#402220",
        "--status-blocked-border": "#753B36",
        "--shadow": "0 8px 24px rgba(0, 0, 0, 0.34)",
        "--sticker-shadow":
          "0 2px 0 #14110E, 0 8px 22px rgba(0, 0, 0, 0.36)",
        "--stage-bg":
          "radial-gradient(circle at 78% 22%, #3D2B22 0%, transparent 45%), linear-gradient(180deg, #25211D 0%, #1E1B17 100%)",
        "--stage-accent": "#DE7E5D",
        "--stage-border": "#524940",
        "--stage-badge-bg": "#27231FEB",
        "--stage-badge-ink": "#E6D9CB",
        "--pet-fallback-body": "#F2ECE3",
        "--pet-fallback-border": "#43372E",
        "--pet-fallback-ear": "#E3B4A2",
        "--pet-fallback-cheek": "#DE7E5D",
        "--pet-fallback-shadow": "#D9CCB9",
      },
    },
    cream: {
      id: "cream",
      defaultRadius: "round",
      dividerStyle: "dashed",
      stagePattern: "cream",
      swatches: ["#FFF9ED", "#D6883E", "#473928"],
      light: {
        "--paper": "#FFF9ED",
        "--surface": "#FFFFFF",
        "--surface-soft": "#FFFDF7",
        "--ink": "#473928",
        "--muted": "#8B7960",
        "--accent": "#D6883E",
        "--accent-hover": "#C0732C",
        "--accent-ink": "#FFFFFF",
        "--accent-soft": "#FDF0D8",
        "--mint": "#E3F2E4",
        "--pink": "#FCE5DD",
        "--pink-ink": "#B85A44",
        "--cream": "#FFF2C9",
        "--peach": "#FFE7D1",
        "--line": "#F2E4CB",
        "--line-strong": "#E3CDA9",
        "--quiet": "#FAF2E2",
        "--code-bg": "#FBF4E6",
        "--success": "#23784A",
        "--warn-bg": "#FFF6DB",
        "--warn-ink": "#A66A08",
        "--danger-bg": "#FFF0EE",
        "--danger-ink": "#C44236",
        "--status-working": "#A66A08",
        "--status-working-dot": "#EEB22B",
        "--status-working-bg": "#FFF8E3",
        "--status-working-border": "#F1D48A",
        "--status-completed": "#23784A",
        "--status-completed-dot": "#34B06D",
        "--status-completed-bg": "#ECF9F0",
        "--status-completed-border": "#A1DEB9",
        "--status-blocked": "#C44236",
        "--status-blocked-dot": "#E65C4F",
        "--status-blocked-bg": "#FFF0EE",
        "--status-blocked-border": "#F3B7B1",
        "--shadow": "0 8px 24px rgba(105, 78, 38, 0.08)",
        "--sticker-shadow":
          "0 3px 0 #EBDABE, 0 8px 20px rgba(71, 57, 40, 0.09)",
        "--stage-bg":
          "radial-gradient(circle at 80% 20%, #FFF2C4 0%, transparent 45%), linear-gradient(180deg, #FFF7E4 0%, #FAECCF 100%)",
        "--stage-accent": "#D6883E",
        "--stage-border": "#E3CDA9",
        "--stage-badge-bg": "#FFFFFFEB",
        "--stage-badge-ink": "#7A5325",
        "--pet-fallback-body": "#FFF9EE",
        "--pet-fallback-border": "#6E5438",
        "--pet-fallback-ear": "#F8D8B0",
        "--pet-fallback-cheek": "#E88B68",
        "--pet-fallback-shadow": "#F0DFBE",
      },
      dark: {
        "--paper": "#241E17",
        "--surface": "#30281F",
        "--surface-soft": "#382F24",
        "--ink": "#FBF3E4",
        "--muted": "#C8B79D",
        "--accent": "#EEAB5E",
        "--accent-hover": "#F6BE7C",
        "--accent-ink": "#1F1810",
        "--accent-soft": "#473824",
        "--mint": "#264134",
        "--pink": "#4F332C",
        "--pink-ink": "#F6AC9A",
        "--cream": "#493C23",
        "--peach": "#4E3728",
        "--line": "#463B2D",
        "--line-strong": "#62523F",
        "--quiet": "#3B3126",
        "--code-bg": "#282119",
        "--success": "#7CE0A7",
        "--warn-bg": "#41351D",
        "--warn-ink": "#F7CD62",
        "--danger-bg": "#492826",
        "--danger-ink": "#FA978D",
        "--status-working": "#F7CD62",
        "--status-working-dot": "#F1BE43",
        "--status-working-bg": "#3F331C",
        "--status-working-border": "#735C2A",
        "--status-completed": "#7CE0A7",
        "--status-completed-dot": "#4DCE88",
        "--status-completed-bg": "#213A2D",
        "--status-completed-border": "#3B6C52",
        "--status-blocked": "#FA978D",
        "--status-blocked-dot": "#EE6E62",
        "--status-blocked-bg": "#472625",
        "--status-blocked-border": "#7F413D",
        "--shadow": "0 8px 26px rgba(0, 0, 0, 0.34)",
        "--sticker-shadow":
          "0 3px 0 #18130E, 0 8px 22px rgba(0, 0, 0, 0.36)",
        "--stage-bg":
          "radial-gradient(circle at 80% 20%, #483922 0%, transparent 45%), linear-gradient(180deg, #2D251C 0%, #241D16 100%)",
        "--stage-accent": "#EEAB5E",
        "--stage-border": "#62523F",
        "--stage-badge-bg": "#30281FEB",
        "--stage-badge-ink": "#F3DFBE",
        "--pet-fallback-body": "#FBF3E4",
        "--pet-fallback-border": "#6E5438",
        "--pet-fallback-ear": "#E6C296",
        "--pet-fallback-cheek": "#E88B68",
        "--pet-fallback-shadow": "#DFCDAE",
      },
    },
    codex: {
      id: "codex",
      defaultRadius: "sharp",
      dividerStyle: "solid",
      stagePattern: "codex",
      swatches: ["#F6F7F9", "#181C22", "#5F6875"],
      light: {
        "--paper": "#F6F7F9",
        "--surface": "#FFFFFF",
        "--surface-soft": "#FAFBFD",
        "--ink": "#111418",
        "--muted": "#5F6875",
        "--accent": "#181C22",
        "--accent-hover": "#2F3642",
        "--accent-ink": "#FFFFFF",
        "--accent-soft": "#E9EDF3",
        "--mint": "#E3F3EA",
        "--pink": "#EAEFF6",
        "--pink-ink": "#35455E",
        "--cream": "#F3F4F6",
        "--peach": "#EDF1F7",
        "--line": "#E2E6ED",
        "--line-strong": "#C7CFD9",
        "--quiet": "#EFF2F6",
        "--code-bg": "#F2F4F8",
        "--success": "#167746",
        "--warn-bg": "#FEF6DF",
        "--warn-ink": "#996306",
        "--danger-bg": "#FEECEE",
        "--danger-ink": "#C42B3B",
        "--status-working": "#996306",
        "--status-working-dot": "#E69F1A",
        "--status-working-bg": "#FEF8E7",
        "--status-working-border": "#ECCE82",
        "--status-completed": "#167746",
        "--status-completed-dot": "#1FA260",
        "--status-completed-bg": "#EBF8F1",
        "--status-completed-border": "#94D9B5",
        "--status-blocked": "#C42B3B",
        "--status-blocked-dot": "#DF4454",
        "--status-blocked-bg": "#FEEFF1",
        "--status-blocked-border": "#F0AEB5",
        "--shadow": "0 4px 16px rgba(17, 20, 24, 0.06)",
        "--sticker-shadow":
          "0 1px 0 #CFD6E0, 0 6px 18px rgba(17, 20, 24, 0.08)",
        "--stage-bg":
          "radial-gradient(#D5DCE6 1px, transparent 1px), linear-gradient(180deg, #F5F7FA 0%, #EBEEF3 100%)",
        "--stage-accent": "#181C22",
        "--stage-border": "#C7CFD9",
        "--stage-badge-bg": "#FFFFFFF2",
        "--stage-badge-ink": "#181C22",
        "--pet-fallback-body": "#F9FAFC",
        "--pet-fallback-border": "#1E242D",
        "--pet-fallback-ear": "#DDE3EC",
        "--pet-fallback-cheek": "#5C6F8C",
        "--pet-fallback-shadow": "#DCE2EB",
      },
      dark: {
        "--paper": "#111317",
        "--surface": "#181B20",
        "--surface-soft": "#1E2229",
        "--ink": "#F2F4F8",
        "--muted": "#9AA4B2",
        "--accent": "#E8EDF5",
        "--accent-hover": "#FFFFFF",
        "--accent-ink": "#111317",
        "--accent-soft": "#262B34",
        "--mint": "#1C3429",
        "--pink": "#262D38",
        "--pink-ink": "#C4D1E6",
        "--cream": "#2A2D33",
        "--peach": "#272B33",
        "--line": "#2A2F38",
        "--line-strong": "#3F4754",
        "--quiet": "#20242B",
        "--code-bg": "#13161B",
        "--success": "#5ED698",
        "--warn-bg": "#342A17",
        "--warn-ink": "#F4C152",
        "--danger-bg": "#3A1E24",
        "--danger-ink": "#F68591",
        "--status-working": "#F4C152",
        "--status-working-dot": "#E6AE35",
        "--status-working-bg": "#302615",
        "--status-working-border": "#614D24",
        "--status-completed": "#5ED698",
        "--status-completed-dot": "#3BB879",
        "--status-completed-bg": "#193025",
        "--status-completed-border": "#2E5D46",
        "--status-blocked": "#F68591",
        "--status-blocked-dot": "#E35B69",
        "--status-blocked-bg": "#381C22",
        "--status-blocked-border": "#6C343E",
        "--shadow": "0 8px 24px rgba(0, 0, 0, 0.42)",
        "--sticker-shadow":
          "0 1px 0 #0B0D10, 0 8px 22px rgba(0, 0, 0, 0.45)",
        "--stage-bg":
          "radial-gradient(#2D333D 1px, transparent 1px), linear-gradient(180deg, #16191F 0%, #111317 100%)",
        "--stage-accent": "#E8EDF5",
        "--stage-border": "#3F4754",
        "--stage-badge-bg": "#181B20F2",
        "--stage-badge-ink": "#E8EDF5",
        "--pet-fallback-body": "#F2F4F8",
        "--pet-fallback-border": "#2A313D",
        "--pet-fallback-ear": "#C9D2E0",
        "--pet-fallback-cheek": "#6F87AC",
        "--pet-fallback-shadow": "#CFD6E2",
      },
    },
    lavender: {
      id: "lavender",
      defaultRadius: "round",
      dividerStyle: "dashed",
      stagePattern: "garden",
      swatches: ["#FAF6FC", "#8663B2", "#3E304C"],
      light: {
        "--paper": "#FAF6FC",
        "--surface": "#FFFFFF",
        "--surface-soft": "#FCF9FE",
        "--ink": "#3E304C",
        "--muted": "#7C6B8E",
        "--accent": "#8663B2",
        "--accent-hover": "#724EA0",
        "--accent-ink": "#FFFFFF",
        "--accent-soft": "#F2EAFB",
        "--mint": "#DFF3E8",
        "--pink": "#FCE3EC",
        "--pink-ink": "#B84D74",
        "--cream": "#FFF5DC",
        "--peach": "#FFE9DC",
        "--line": "#ECE2F4",
        "--line-strong": "#D5C2E8",
        "--quiet": "#F5EFFA",
        "--code-bg": "#F4EEF9",
        "--success": "#1F7848",
        "--warn-bg": "#FFF8E3",
        "--warn-ink": "#A86A05",
        "--danger-bg": "#FFF0F2",
        "--danger-ink": "#C43347",
        "--status-working": "#A86A05",
        "--status-working-dot": "#F4B829",
        "--status-working-bg": "#FFF9E6",
        "--status-working-border": "#F5D882",
        "--status-completed": "#1F7848",
        "--status-completed-dot": "#34B371",
        "--status-completed-bg": "#ECFBF2",
        "--status-completed-border": "#A2E0BE",
        "--status-blocked": "#C43347",
        "--status-blocked-dot": "#EE5A6C",
        "--status-blocked-bg": "#FFF0F2",
        "--status-blocked-border": "#F6B5BE",
        "--shadow": "0 8px 24px #4d356b12",
        "--sticker-shadow": "0 3px 0 #e6daf2, 0 8px 20px #3e304c14",
        "--stage-bg": '#F3ECFA url("garden.svg") center bottom / cover',
        "--stage-accent": "#8663B2",
        "--stage-border": "#D5C2E8",
        "--stage-badge-bg": "#FFFFFFDF",
        "--stage-badge-ink": "#5B3F82",
        "--pet-fallback-body": "#FFF6FA",
        "--pet-fallback-border": "#6F5580",
        "--pet-fallback-ear": "#F9D4E2",
        "--pet-fallback-cheek": "#E17B9C",
        "--pet-fallback-shadow": "#EBD2EC",
      },
      dark: {
        "--paper": "#221C2B",
        "--surface": "#2D2538",
        "--surface-soft": "#332A40",
        "--ink": "#F8F1FC",
        "--muted": "#C4B3D6",
        "--accent": "#CFAFF2",
        "--accent-hover": "#E1C8FF",
        "--accent-ink": "#221C2B",
        "--accent-soft": "#433554",
        "--mint": "#284539",
        "--pink": "#593549",
        "--pink-ink": "#F8A7C4",
        "--cream": "#473C26",
        "--peach": "#4D342C",
        "--line": "#443954",
        "--line-strong": "#685680",
        "--quiet": "#382E46",
        "--code-bg": "#251E30",
        "--success": "#7BE2AA",
        "--warn-bg": "#3F341F",
        "--warn-ink": "#F7CF63",
        "--danger-bg": "#47252F",
        "--danger-ink": "#FF93A1",
        "--status-working": "#F7CF63",
        "--status-working-dot": "#F5C647",
        "--status-working-bg": "#3E331F",
        "--status-working-border": "#6F5A2A",
        "--status-completed": "#7BE2AA",
        "--status-completed-dot": "#50D18C",
        "--status-completed-bg": "#213B2F",
        "--status-completed-border": "#3A6E54",
        "--status-blocked": "#FF93A1",
        "--status-blocked-dot": "#F4687A",
        "--status-blocked-bg": "#46252F",
        "--status-blocked-border": "#7C3C4C",
        "--shadow": "0 8px 26px #00000030",
        "--sticker-shadow": "0 3px 0 #181320, 0 8px 22px #00000036",
        "--stage-bg": '#2C2338 url("garden.svg") center bottom / cover',
        "--stage-accent": "#CFAFF2",
        "--stage-border": "#685680",
        "--stage-badge-bg": "#2D2538E6",
        "--stage-badge-ink": "#F0E2FB",
        "--pet-fallback-body": "#FFF6FA",
        "--pet-fallback-border": "#6F5580",
        "--pet-fallback-ear": "#F9D4E2",
        "--pet-fallback-cheek": "#E17B9C",
        "--pet-fallback-shadow": "#EBD2EC",
      },
    },
  };

  const RADIUS_PROFILES = {
    sharp: {
      "--radius-panel": "10px",
      "--radius-card": "8px",
      "--radius-bubble": "10px",
      "--radius-pill": "6px",
      "--radius-control": "6px",
    },
    soft: {
      "--radius-panel": "16px",
      "--radius-card": "12px",
      "--radius-bubble": "14px",
      "--radius-pill": "999px",
      "--radius-control": "10px",
    },
    round: {
      "--radius-panel": "22px",
      "--radius-card": "18px",
      "--radius-bubble": "18px",
      "--radius-pill": "999px",
      "--radius-control": "12px",
    },
  };

  const defaults = {
    width: 440,
    height: 380,
    fontSize: 13,
    fontWeight: 400,
    lineHeight: 1.55,
    letterSpacing: 0,
    fontFamily: "serif",
    customFontFamily: "",
    maxTasks: 5,
    bubbleScope: "summary",
    bubbleSize: 3,
    bubbleWidth: 200,
    bubbleHeight: 108,
    bubbleShowTools: "auto",
    bubbleShowPhases: "auto",
    bubbleShowText: true,
    bubbleToolCategories: [...TOOL_CATEGORIES],
    bubbleAutoHideSec: 6,
    themePreset: "claude",
    colorMode: "auto",
    radiusStyle: "auto",
    customColorsEnabled: false,
    customColors: {
      paper: "",
      surface: "",
      ink: "",
      muted: "",
      accent: "",
      line: "",
      accentSoft: "",
    },
  };

  function steppedNumber(value, fallback, min, max, step) {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    const clamped = Math.max(min, Math.min(max, value));
    const rounded = Number((Math.round(clamped / step) * step).toFixed(4));
    const bounded = Math.max(min, Math.min(max, rounded));
    return bounded === 0 ? 0 : bounded;
  }

  const UNSAFE_FONT_NAME_RE = /["'`;{}():<>\\/\r\n\t\0]/;
  const SAFE_FONT_NAME_RE = /^[\p{L}\p{N}\s._-]+$/u;

  function isValidHexColor(value) {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
  }

  function sanitizeCustomFontFamily(value) {
    if (typeof value !== "string") return "";
    const trimmed = value.trim().slice(0, 80);
    if (!trimmed) return "";
    if (
      UNSAFE_FONT_NAME_RE.test(trimmed) ||
      /url\s*\(/i.test(trimmed) ||
      !SAFE_FONT_NAME_RE.test(trimmed)
    ) {
      return "";
    }
    return trimmed;
  }

  function hexToRgb(hex) {
    const clean = hex.trim().slice(1);
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function rgbToHex(r, g, b) {
    return (
      "#" +
      [r, g, b]
        .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()
    );
  }

  function mixHex(hexA, hexB, weightB = 0.2) {
    if (!isValidHexColor(hexA) || !isValidHexColor(hexB)) return hexA;
    const [r1, g1, b1] = hexToRgb(hexA);
    const [r2, g2, b2] = hexToRgb(hexB);
    const t = Math.max(0, Math.min(1, weightB));
    return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
  }

  function contrastInkForHex(hex) {
    if (!isValidHexColor(hex)) return "#FFFFFF";
    const [r, g, b] = hexToRgb(hex).map((val) => {
      const c = val / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance > 0.42 ? "#14171A" : "#FFFFFF";
  }

  function normalizeCustomColors(value) {
    const out = {
      paper: "",
      surface: "",
      ink: "",
      muted: "",
      accent: "",
      line: "",
      accentSoft: "",
    };
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    for (const key of CUSTOM_COLOR_KEYS) {
      const raw = typeof value[key] === "string" ? value[key].trim() : "";
      out[key] = isValidHexColor(raw) ? raw.toUpperCase() : "";
    }
    return out;
  }

  function normalize(value) {
    const raw = value && typeof value === "object" ? value : {};
    const mappedFamily = LEGACY_FAMILY_MAP[raw.fontFamily] || raw.fontFamily;
    const mappedScope = raw.bubbleScope === "milestones" ? "summary" : raw.bubbleScope;
    return {
      width:
        typeof raw.width === "number" && Number.isFinite(raw.width)
          ? Math.round(Math.max(280, Math.min(1200, raw.width)))
          : defaults.width,
      height:
        typeof raw.height === "number" && Number.isFinite(raw.height)
          ? Math.round(Math.max(240, Math.min(1000, raw.height)))
          : defaults.height,
      fontSize: steppedNumber(raw.fontSize, defaults.fontSize, 10, 20, 0.5),
      fontWeight: steppedNumber(raw.fontWeight, defaults.fontWeight, 300, 700, 50),
      lineHeight: steppedNumber(raw.lineHeight, defaults.lineHeight, 1.25, 1.95, 0.05),
      letterSpacing: steppedNumber(raw.letterSpacing, defaults.letterSpacing, -0.02, 0.08, 0.01),
      fontFamily: FONT_FAMILIES.includes(mappedFamily)
        ? mappedFamily
        : defaults.fontFamily,
      customFontFamily: sanitizeCustomFontFamily(raw.customFontFamily),
      maxTasks:
        typeof raw.maxTasks === "number" && Number.isFinite(raw.maxTasks)
          ? Math.round(Math.max(1, Math.min(20, raw.maxTasks)))
          : defaults.maxTasks,
      bubbleScope: ["quiet", "summary", "all"].includes(mappedScope)
        ? mappedScope
        : defaults.bubbleScope,
      bubbleSize:
        typeof raw.bubbleSize === "number" && Number.isFinite(raw.bubbleSize)
          ? Math.round(Math.max(1, Math.min(5, raw.bubbleSize)))
          : defaults.bubbleSize,
      bubbleWidth: steppedNumber(raw.bubbleWidth, defaults.bubbleWidth, 140, 360, 10),
      bubbleHeight: steppedNumber(raw.bubbleHeight, defaults.bubbleHeight, 56, 320, 8),
      bubbleShowTools: ["auto", "on", "off"].includes(raw.bubbleShowTools)
        ? raw.bubbleShowTools
        : defaults.bubbleShowTools,
      bubbleShowPhases: ["auto", "on", "off"].includes(raw.bubbleShowPhases)
        ? raw.bubbleShowPhases
        : defaults.bubbleShowPhases,
      bubbleShowText:
        typeof raw.bubbleShowText === "boolean"
          ? raw.bubbleShowText
          : defaults.bubbleShowText,
      bubbleToolCategories: Array.isArray(raw.bubbleToolCategories)
        ? TOOL_CATEGORIES.filter((cat) => raw.bubbleToolCategories.includes(cat))
        : [...defaults.bubbleToolCategories],
      bubbleAutoHideSec:
        typeof raw.bubbleAutoHideSec === "number" && Number.isFinite(raw.bubbleAutoHideSec)
          ? raw.bubbleAutoHideSec <= 0
            ? 0
            : Math.round(Math.max(3, Math.min(30, raw.bubbleAutoHideSec)))
          : defaults.bubbleAutoHideSec,
      themePreset: THEME_PRESETS.includes(raw.themePreset)
        ? raw.themePreset
        : defaults.themePreset,
      colorMode: COLOR_MODES.includes(raw.colorMode)
        ? raw.colorMode
        : defaults.colorMode,
      radiusStyle: RADIUS_STYLES.includes(raw.radiusStyle)
        ? raw.radiusStyle
        : defaults.radiusStyle,
      customColorsEnabled: raw.customColorsEnabled === true,
      customColors: normalizeCustomColors(raw.customColors),
    };
  }

  function resolveMode(colorMode) {
    if (colorMode === "light" || colorMode === "dark") return colorMode;
    const hostTheme = window.petI18n?.hostTheme || window.petI18n?.theme;
    if (hostTheme === "light" || hostTheme === "dark") return hostTheme;
    if (typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    return "light";
  }

  function resolvePalette(settingsInput) {
    const safe = normalize(settingsInput);
    const preset = THEME_DEFINITIONS[safe.themePreset] || THEME_DEFINITIONS.claude;
    const mode = resolveMode(safe.colorMode);
    const palette = { ...preset[mode] };
    const effectiveRadius =
      safe.radiusStyle === "auto" ? preset.defaultRadius : safe.radiusStyle;
    const radiusVars = RADIUS_PROFILES[effectiveRadius] || RADIUS_PROFILES.soft;

    if (safe.customColorsEnabled) {
      const cc = safe.customColors;
      if (isValidHexColor(cc.paper)) {
        palette["--paper"] = cc.paper;
        palette["--quiet"] = mixHex(cc.paper, palette["--ink"], mode === "dark" ? 0.08 : 0.05);
        palette["--code-bg"] = mixHex(cc.paper, palette["--ink"], mode === "dark" ? 0.04 : 0.04);
      }
      if (isValidHexColor(cc.surface)) {
        palette["--surface"] = cc.surface;
        palette["--surface-soft"] = mixHex(cc.surface, palette["--paper"], 0.35);
      }
      if (isValidHexColor(cc.ink)) {
        palette["--ink"] = cc.ink;
      }
      if (isValidHexColor(cc.muted)) {
        palette["--muted"] = cc.muted;
      }
      if (isValidHexColor(cc.accent)) {
        palette["--accent"] = cc.accent;
        palette["--accent-ink"] = contrastInkForHex(cc.accent);
        palette["--accent-hover"] = mixHex(
          cc.accent,
          mode === "dark" ? "#FFFFFF" : "#000000",
          0.14,
        );
        palette["--stage-accent"] = cc.accent;
      }
      if (isValidHexColor(cc.line)) {
        palette["--line"] = cc.line;
        palette["--line-strong"] = mixHex(
          cc.line,
          mode === "dark" ? "#FFFFFF" : "#000000",
          0.14,
        );
        palette["--stage-border"] = palette["--line-strong"];
      }
      if (isValidHexColor(cc.accentSoft)) {
        palette["--accent-soft"] = cc.accentSoft;
      } else if (isValidHexColor(cc.accent)) {
        palette["--accent-soft"] = mixHex(palette["--surface"], cc.accent, mode === "dark" ? 0.24 : 0.14);
      }
      if (
        isValidHexColor(cc.paper) ||
        isValidHexColor(cc.accentSoft) ||
        isValidHexColor(cc.surface)
      ) {
        palette["--stage-bg"] = `radial-gradient(circle at 78% 22%, ${palette["--accent-soft"]} 0%, transparent 52%), linear-gradient(180deg, ${palette["--paper"]} 0%, ${palette["--surface"]} 100%)`;
        palette["--stage-badge-bg"] = `${palette["--surface"]}EB`;
        palette["--stage-badge-ink"] = palette["--ink"];
      }
    }

    return {
      mode,
      presetId: preset.id,
      effectiveRadius,
      dividerStyle: preset.dividerStyle,
      palette,
      radiusVars,
    };
  }

  function buildFontStack(fontFamily, customFontFamily) {
    const safeCustom = sanitizeCustomFontFamily(customFontFamily);
    if (fontFamily === "hand") return "var(--font-hand)";
    if (fontFamily === "system") return "var(--font-system)";
    if (fontFamily === "custom") {
      return safeCustom
        ? `"${safeCustom}", "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif`
        : "var(--font-system)";
    }
    return "var(--font-serif)";
  }

  let lastAppliedSettings = null;

  function apply(settingsInput) {
    const safe = normalize(settingsInput);
    lastAppliedSettings = safe;
    const resolved = resolvePalette(safe);
    const docEl = document?.documentElement;
    if (!docEl) return resolved;

    if (docEl.dataset) {
      docEl.dataset.theme = resolved.mode;
      docEl.dataset.themePreset = resolved.presetId;
      docEl.dataset.colorMode = safe.colorMode;
      docEl.dataset.radiusStyle = resolved.effectiveRadius;
      docEl.dataset.dividerStyle = resolved.dividerStyle;
      docEl.dataset.font = safe.fontFamily;
      docEl.dataset.fontWeight = String(safe.fontWeight);
    }

    const style = docEl.style;
    if (style && typeof style.setProperty === "function") {
      for (const [prop, val] of Object.entries(resolved.palette)) {
        style.setProperty(prop, val);
      }
      for (const [prop, val] of Object.entries(resolved.radiusVars)) {
        style.setProperty(prop, val);
      }
      style.setProperty("--divider-style", resolved.dividerStyle);
      const fontStack = buildFontStack(safe.fontFamily, safe.customFontFamily);
      style.setProperty("--app-font", fontStack);
      style.setProperty("--font-body", fontStack);

      const mgrBase = Number(Math.max(11, Math.min(18, safe.fontSize)).toFixed(1));
      style.setProperty("--text-body", `${mgrBase}px`);
      style.setProperty("--text-sm", `${Number(Math.max(10, mgrBase - 1).toFixed(1))}px`);
      style.setProperty("--text-xs", `${Number(Math.max(9.5, mgrBase - 2).toFixed(1))}px`);
      style.setProperty("--text-heading", `${Number((mgrBase + 3).toFixed(1))}px`);

      style.setProperty("--font-weight-body", String(safe.fontWeight));
      style.setProperty("--font-weight-medium", String(Math.min(700, safe.fontWeight + 100)));
      style.setProperty("--font-weight-strong", String(Math.min(700, safe.fontWeight + 150)));
      style.setProperty("--ui-line-height", String(safe.lineHeight));
      style.setProperty("--ui-letter-spacing", `${safe.letterSpacing}em`);
    }
    return resolved;
  }

  window.addEventListener("pet-host-theme-changed", () => {
    if (lastAppliedSettings && lastAppliedSettings.colorMode === "auto") {
      apply(lastAppliedSettings);
    }
  });

  /* Persona local fallback copy (for instant rendering and summary-off mode) */
  const PERSONA_PRESETS = {
    cute: { id: "cute", defaultCallName: "主人", defaultStyle: "brief", defaultEmoji: "on" },
    butler: { id: "butler", defaultCallName: "先生", defaultStyle: "brief", defaultEmoji: "off" },
    engineer: { id: "engineer", defaultCallName: "", defaultStyle: "bullets", defaultEmoji: "off" },
    tsundere: { id: "tsundere", defaultCallName: "老板", defaultStyle: "casual", defaultEmoji: "auto" },
    custom: { id: "custom", defaultCallName: "", defaultStyle: "custom", defaultEmoji: "auto" },
  };

  function normalizePersona(value) {
    const raw = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const preset = Object.prototype.hasOwnProperty.call(PERSONA_PRESETS, raw.preset)
      ? raw.preset
      : "cute";
    const hasCallName = Object.prototype.hasOwnProperty.call(raw, "callName");
    const callName = hasCallName
      ? String(raw.callName || "").trim().slice(0, 24)
      : PERSONA_PRESETS[preset].defaultCallName;
    const summaryStyle = ["brief", "bullets", "casual", "detailed", "custom"].includes(raw.summaryStyle)
      ? raw.summaryStyle
      : "brief";
    const emojiMode = ["auto", "on", "off"].includes(raw.emojiMode)
      ? raw.emojiMode
      : "auto";
    const customPrompt =
      typeof raw.customPrompt === "string" ? raw.customPrompt.trim().slice(0, 2000) : "";
    const summaryStates = ["all", "batched", "important", "completed"].includes(raw.summaryStates)
      ? raw.summaryStates
      : "batched";
    const summaryBatchSize =
      typeof raw.summaryBatchSize === "number" && Number.isFinite(raw.summaryBatchSize)
        ? Math.round(Math.max(1, Math.min(8, raw.summaryBatchSize)))
        : 3;
    return {
      preset,
      callName,
      summaryStyle,
      emojiMode,
      customPrompt,
      summaryStates,
      summaryBatchSize,
    };
  }

  function applyEmojiPolicy(text, persona) {
    if (!text) return "";
    if (persona.emojiMode === "off") {
      return text
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
        .replace(/\s{2,}/g, " ")
        .trim();
    }
    return text;
  }

  function withCallName(callName, body, isZh, sepZh = "，", sepEn = ", ") {
    if (!callName) return body;
    return isZh ? `${callName}${sepZh}${body}` : `${callName}${sepEn}${body}`;
  }

  function formatPersonaCopy(personaInput, key, values = {}, locale = "zh-CN") {
    const persona = normalizePersona(personaInput);
    const isZh = String(locale || "zh-CN").toLowerCase().startsWith("zh");
    const call = persona.callName;
    const q = values.question || "";
    const tool = values.tool || "";

    const tables = {
      "zh-CN": {
        cute: {
          working: withCallName(call, "正在努力干活中，有进展马上来汇报～ ✨"),
          waiting: withCallName(call, "这里需要你拍板才能继续哦 🥺"),
          "waiting.plan": withCallName(call, "方案准备好啦，等你审批后就继续 ✨"),
          "waiting.permission": withCallName(call, "需要你批准工具权限才能继续哦 🥺"),
          "waiting.ask": withCallName(call, "有个小问题等你回答呀 🥺"),
          "waiting.askQuestion": withCallName(call, `等你选一下：「${q}」 🥺`),
          "tool.done": withCallName(call, `刚跑完「${tool}」，继续推进中 🐾`),
          "tool.error": withCallName(call, `「${tool}」遇到点状况，正在排查 🔍`),
          summarizing: withCallName(call, "干完啦！正在整理小纸条… 📝"),
          completed: withCallName(call, "叮咚～任务搞定啦，快来看看结果吧 🎉"),
          error: withCallName(call, "遇到一点状况中断了，回原会话看看详情吧 💦"),
          summaryError: withCallName(call, "任务结束啦，点开就能直接看对话 🐾"),
          "phase.waitingModel": "正在思考下一步，马上就好 ✨",
          "phase.waitingSubagents": "正在等子代理汇报进度 🐾",
          "phase.compacting": "正在整理对话上下文 📝",
          "phase.retrying": "网络有点波动，正在重试 🔄",
          "phase.recovering": "正在恢复刚才的进度 ✨",
        },
        butler: {
          working: withCallName(call, "任务正在执行中，有进展将及时向您汇报。"),
          waiting: withCallName(call, "当前流程暂停，需要您的确认方能继续。"),
          "waiting.plan": withCallName(call, "执行方案已拟定完毕，敬请审批。"),
          "waiting.permission": withCallName(call, "需要您授予相关工具执行权限。"),
          "waiting.ask": withCallName(call, "有一项问题需请您作答后继续。"),
          "waiting.askQuestion": withCallName(call, `请您确认：「${q}」`),
          "tool.done": withCallName(call, `已完成工具「${tool}」调用，正在推进下一步。`),
          "tool.error": withCallName(call, `工具「${tool}」执行异常，正在排查处理。`),
          summarizing: withCallName(call, "任务已完成，正在为您整理摘要简报。"),
          completed: withCallName(call, "本次任务已顺利完成，请查阅结果。"),
          error: withCallName(call, "执行过程出现异常，请前往原会话查看详情。"),
          summaryError: withCallName(call, "任务已结束，摘要暂未生成，可直接查阅原对话。"),
          "phase.waitingModel": "正在推演后续步骤。",
          "phase.waitingSubagents": "正在等待子任务结果汇总。",
          "phase.compacting": "正在整理上下文信息。",
          "phase.retrying": "连接出现波动，正在自动重试。",
          "phase.recovering": "正在恢复当前上下文状态。",
        },
        engineer: {
          working: withCallName(call, "正在执行当前步骤。"),
          waiting: withCallName(call, "已阻塞：等待人工确认。"),
          "waiting.plan": withCallName(call, "方案已生成，等待审批确认。"),
          "waiting.permission": withCallName(call, "等待工具权限授权。"),
          "waiting.ask": withCallName(call, "等待回复提问以继续执行。"),
          "waiting.askQuestion": withCallName(call, `待确认问题：${q}`),
          "tool.done": withCallName(call, `已执行 ${tool}，继续处理中。`),
          "tool.error": withCallName(call, `${tool} 返回异常，排查中。`),
          summarizing: withCallName(call, "执行结束，正在生成结果摘要。"),
          completed: withCallName(call, "任务已完成，可查看输出。"),
          error: withCallName(call, "任务执行失败，请查看原会话日志。"),
          summaryError: withCallName(call, "任务已结束（摘要不可用，可直接查看对话）。"),
          "phase.waitingModel": "等待模型输出下一步。",
          "phase.waitingSubagents": "等待子代理执行返回。",
          "phase.compacting": "压缩上下文中。",
          "phase.retrying": "请求重试中。",
          "phase.recovering": "恢复任务状态中。",
        },
        tsundere: {
          working: withCallName(call, "已经在认真干活了，别催，有消息会喊你的 ✨"),
          waiting: withCallName(call, "卡在这里等你拍板呢，快过来确认一下！"),
          "waiting.plan": withCallName(call, "方案都写好了，就差你点头通过啦 👀"),
          "waiting.permission": withCallName(call, "快给一下工具权限，不然我怎么继续嘛！"),
          "waiting.ask": withCallName(call, "有个问题问你呢，赶紧选一下～"),
          "waiting.askQuestion": withCallName(call, `快帮我拍个板：「${q}」`),
          "tool.done": withCallName(call, `刚把「${tool}」跑完，继续推进中 🐾`),
          "tool.error": withCallName(call, `「${tool}」闹脾气报错了，我看看怎么回事 🔍`),
          summarizing: withCallName(call, "搞定收工！顺手帮你写个总结… 📝"),
          completed: withCallName(call, "哼，已经完美搞定啦，快来看看吧 🎉"),
          error: withCallName(call, "哎呀出岔子了，去原会话看看怎么回事吧 💦"),
          summaryError: withCallName(call, "算了懒得写总结，直接点开看对话吧！"),
          "phase.waitingModel": "正在动脑想下一步呢，稍等 ✨",
          "phase.waitingSubagents": "等那几个子代理干完活回来汇报 🐾",
          "phase.compacting": "把啰嗦的上下文顺手整理一下 📝",
          "phase.retrying": "网络抽风了，重新连一下 🔄",
          "phase.recovering": "正在接回刚才的进度 ✨",
        },
        custom: null,
      },
      en: {
        cute: {
          working: withCallName(call, "working hard right now! I'll nudge you with news ✨"),
          waiting: withCallName(call, "paused here and waiting for your okay 🥺"),
          "waiting.plan": withCallName(call, "the plan is ready and waiting for your approval ✨"),
          "waiting.permission": withCallName(call, "needs your tool permission to keep going 🥺"),
          "waiting.ask": withCallName(call, "has a quick question waiting for your reply 🥺"),
          "waiting.askQuestion": withCallName(call, `waiting for your pick: “${q}” 🥺`),
          "tool.done": withCallName(call, `just ran “${tool}”, keeping going 🐾`),
          "tool.error": withCallName(call, `“${tool}” hit a snag, checking it out 🔍`),
          summarizing: withCallName(call, "all done! Writing a short summary note… 📝"),
          completed: withCallName(call, "ding-dong~ task is all done! Come take a peek 🎉"),
          error: withCallName(call, "bumped into a snag—check the session for details 💦"),
          summaryError: withCallName(call, "all done~ tap to read the conversation directly 🐾"),
          "phase.waitingModel": "Thinking through the next step… ✨",
          "phase.waitingSubagents": "Waiting for helper subagents to report back 🐾",
          "phase.compacting": "Tidying up conversation context… 📝",
          "phase.retrying": "Hit a tiny bump, retrying automatically 🔄",
          "phase.recovering": "Resuming right where we left off ✨",
        },
        butler: {
          working: withCallName(call, "the task is underway; I will update you promptly."),
          waiting: withCallName(call, "progress is paused pending your confirmation."),
          "waiting.plan": withCallName(call, "the proposed plan is ready for your approval."),
          "waiting.permission": withCallName(call, "tool permission is required to proceed."),
          "waiting.ask": withCallName(call, "a question awaits your response."),
          "waiting.askQuestion": withCallName(call, `please confirm: “${q}”`),
          "tool.done": withCallName(call, `completed “${tool}” and continuing onward.`),
          "tool.error": withCallName(call, `“${tool}” encountered an issue; investigating.`),
          summarizing: withCallName(call, "task finished; preparing a concise summary."),
          completed: withCallName(call, "the task has concluded cleanly."),
          error: withCallName(call, "an error occurred; please inspect the session."),
          summaryError: withCallName(call, "finished; summary unavailable, open chat to review."),
          "phase.waitingModel": "Evaluating the next step.",
          "phase.waitingSubagents": "Awaiting subagent reports.",
          "phase.compacting": "Compacting conversation context.",
          "phase.retrying": "Retrying after a transient interruption.",
          "phase.recovering": "Restoring execution state.",
        },
        engineer: {
          working: withCallName(call, "task in progress."),
          waiting: withCallName(call, "blocked: awaiting user confirmation."),
          "waiting.plan": withCallName(call, "plan ready; awaiting approval."),
          "waiting.permission": withCallName(call, "awaiting tool permission grant."),
          "waiting.ask": withCallName(call, "awaiting response to pending prompt."),
          "waiting.askQuestion": withCallName(call, `input required: ${q}`),
          "tool.done": withCallName(call, `executed ${tool}; continuing.`),
          "tool.error": withCallName(call, `${tool} failed; checking diagnostics.`),
          summarizing: withCallName(call, "turn finished; generating summary."),
          completed: withCallName(call, "task complete."),
          error: withCallName(call, "task failed; inspect session logs."),
          summaryError: withCallName(call, "task finished (summary unavailable)."),
          "phase.waitingModel": "Waiting on model response.",
          "phase.waitingSubagents": "Waiting on subagents.",
          "phase.compacting": "Compacting context.",
          "phase.retrying": "Retrying request.",
          "phase.recovering": "Recovering state.",
        },
        tsundere: {
          working: withCallName(call, "already working on it—give me a sec ✨"),
          waiting: withCallName(call, "stuck waiting on your call here, hurry up!"),
          "waiting.plan": withCallName(call, "plan's ready—just waiting on your nod 👀"),
          "waiting.permission": withCallName(call, "approve the tool permission so I can keep going!"),
          "waiting.ask": withCallName(call, "got a question for you—go answer it~"),
          "waiting.askQuestion": withCallName(call, `make the call already: “${q}”`),
          "tool.done": withCallName(call, `just finished “${tool}”, moving on 🐾`),
          "tool.error": withCallName(call, `“${tool}” acted up, checking why 🔍`),
          summarizing: withCallName(call, "all wrapped up—jotting down a quick note… 📝"),
          completed: withCallName(call, "done and dusted! Go take a look 🎉"),
          error: withCallName(call, "oops, hit a bump—check the session details 💦"),
          summaryError: withCallName(call, "skipping the note—just open the chat directly!"),
          "phase.waitingModel": "Thinking through the next move ✨",
          "phase.waitingSubagents": "Waiting on helper subagents to finish up 🐾",
          "phase.compacting": "Cleaning up the chat context 📝",
          "phase.retrying": "Network hiccup—retrying 🔄",
          "phase.recovering": "Picking back up where we left off ✨",
        },
        custom: null,
      },
    };

    const langTable = tables[isZh ? "zh-CN" : "en"];
    const styleKey = langTable[persona.preset] ? persona.preset : "butler";
    const fallbackPreset =
      persona.preset === "custom"
        ? call
          ? "butler"
          : "engineer"
        : styleKey;
    const raw = langTable[fallbackPreset]?.[key] || "";
    return applyEmojiPolicy(raw, persona);
  }

  window.petAppearance = {
    presets: THEME_PRESETS,
    definitions: THEME_DEFINITIONS,
    colorModes: COLOR_MODES,
    radiusStyles: RADIUS_STYLES,
    fontFamilies: FONT_FAMILIES,
    toolCategories: TOOL_CATEGORIES,
    customColorKeys: CUSTOM_COLOR_KEYS,
    defaults,
    normalize,
    apply,
    resolveMode,
    resolvePalette,
    buildFontStack,
    sanitizeCustomFontFamily,
    isValidHexColor,
    contrastInkForHex,
  };

  window.petPersonaCopy = {
    presets: PERSONA_PRESETS,
    defaults: {
      preset: "cute",
      callName: "主人",
      summaryStyle: "brief",
      emojiMode: "auto",
      customPrompt: "",
      summaryStates: "batched",
      summaryBatchSize: 3,
    },
    normalize: normalizePersona,
    formatCopy: formatPersonaCopy,
  };
})();

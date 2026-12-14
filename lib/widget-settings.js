const {
  THEME_PRESETS,
  COLOR_MODES,
  RADIUS_STYLES,
  emptyCustomColors,
  normalizeCustomColors,
  validateCustomColors,
} = require("./theme-presets");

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
  themePreset: "claude",
  colorMode: "auto",
  radiusStyle: "auto",
  customColorsEnabled: false,
  customColors: emptyCustomColors(),
};

const families = ["serif", "hand", "system", "custom"];
const bubbleScopes = ["quiet", "summary", "all"];
const legacyFamilyMap = {
  pixel: "hand",
  cute: "hand",
  rounded: "hand",
  sans: "system",
};
const legacyBubbleScopeMap = {
  milestones: "summary",
};

const UNSAFE_FONT_NAME_RE = /["'`;{}():<>\\/\r\n\t\0]/;
const SAFE_FONT_NAME_RE = /^[\p{L}\p{N}\s._-]+$/u;

function number(value, fallback, min, max) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(Math.max(min, Math.min(max, value)))
    : fallback;
}

function steppedNumber(value, fallback, min, max, step) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  const rounded = Number((Math.round(clamped / step) * step).toFixed(4));
  const bounded = Math.max(min, Math.min(max, rounded));
  return bounded === 0 ? 0 : bounded;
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

function isValidCustomFontFamily(value) {
  if (value === undefined || value === "") return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > 80) return false;
  return (
    !UNSAFE_FONT_NAME_RE.test(trimmed) &&
    !/url\s*\(/i.test(trimmed) &&
    SAFE_FONT_NAME_RE.test(trimmed)
  );
}

function normalizeFontFamily(value) {
  if (typeof value !== "string") return defaults.fontFamily;
  const mapped = legacyFamilyMap[value] || value;
  return families.includes(mapped) ? mapped : defaults.fontFamily;
}

function normalizeBubbleScope(value) {
  if (typeof value !== "string") return defaults.bubbleScope;
  const mapped = legacyBubbleScopeMap[value] || value;
  return bubbleScopes.includes(mapped) ? mapped : defaults.bubbleScope;
}

function normalizeEnum(value, allowed, fallback) {
  return typeof value === "string" && allowed.includes(value) ? value : fallback;
}

function normalizeWidgetSettings(value) {
  const settings = value && typeof value === "object" ? value : {};
  return {
    width: number(settings.width, defaults.width, 280, 1200),
    height: number(settings.height, defaults.height, 240, 1000),
    fontSize: steppedNumber(settings.fontSize, defaults.fontSize, 10, 20, 0.5),
    fontWeight: steppedNumber(
      settings.fontWeight,
      defaults.fontWeight,
      300,
      700,
      50,
    ),
    lineHeight: steppedNumber(
      settings.lineHeight,
      defaults.lineHeight,
      1.25,
      1.95,
      0.05,
    ),
    letterSpacing: steppedNumber(
      settings.letterSpacing,
      defaults.letterSpacing,
      -0.02,
      0.08,
      0.01,
    ),
    fontFamily: normalizeFontFamily(settings.fontFamily),
    customFontFamily: sanitizeCustomFontFamily(settings.customFontFamily),
    maxTasks: number(settings.maxTasks, defaults.maxTasks, 1, 20),
    bubbleScope: normalizeBubbleScope(settings.bubbleScope),
    bubbleSize: number(settings.bubbleSize, defaults.bubbleSize, 1, 5),
    bubbleWidth: steppedNumber(
      settings.bubbleWidth,
      defaults.bubbleWidth,
      140,
      360,
      10,
    ),
    bubbleHeight: steppedNumber(
      settings.bubbleHeight,
      defaults.bubbleHeight,
      56,
      320,
      8,
    ),
    themePreset: normalizeEnum(
      settings.themePreset,
      THEME_PRESETS,
      defaults.themePreset,
    ),
    colorMode: normalizeEnum(
      settings.colorMode,
      COLOR_MODES,
      defaults.colorMode,
    ),
    radiusStyle: normalizeEnum(
      settings.radiusStyle,
      RADIUS_STYLES,
      defaults.radiusStyle,
    ),
    customColorsEnabled: settings.customColorsEnabled === true,
    customColors: normalizeCustomColors(settings.customColors),
  };
}

function validateWidgetSettings(value) {
  const validMaxTasks =
    value?.maxTasks === undefined ||
    (typeof value.maxTasks === "number" && Number.isFinite(value.maxTasks));
  const validBubbleSize =
    value?.bubbleSize === undefined ||
    (typeof value.bubbleSize === "number" && Number.isFinite(value.bubbleSize));
  const validBubbleWidth =
    value?.bubbleWidth === undefined ||
    (typeof value.bubbleWidth === "number" &&
      Number.isFinite(value.bubbleWidth));
  const validBubbleHeight =
    value?.bubbleHeight === undefined ||
    (typeof value.bubbleHeight === "number" &&
      Number.isFinite(value.bubbleHeight));
  const validBubbleScope =
    value?.bubbleScope === undefined ||
    (typeof value.bubbleScope === "string" &&
      (bubbleScopes.includes(value.bubbleScope) ||
        Object.prototype.hasOwnProperty.call(
          legacyBubbleScopeMap,
          value.bubbleScope,
        )));
  const validFamily =
    typeof value?.fontFamily === "string" &&
    (families.includes(value.fontFamily) ||
      Object.prototype.hasOwnProperty.call(legacyFamilyMap, value.fontFamily));
  const validCustomFont = isValidCustomFontFamily(value?.customFontFamily);
  const validThemePreset =
    value?.themePreset === undefined ||
    (typeof value.themePreset === "string" &&
      THEME_PRESETS.includes(value.themePreset));
  const validColorMode =
    value?.colorMode === undefined ||
    (typeof value.colorMode === "string" &&
      COLOR_MODES.includes(value.colorMode));
  const validRadiusStyle =
    value?.radiusStyle === undefined ||
    (typeof value.radiusStyle === "string" &&
      RADIUS_STYLES.includes(value.radiusStyle));
  const validCustomColorsEnabled =
    value?.customColorsEnabled === undefined ||
    typeof value.customColorsEnabled === "boolean";
  const validFontWeight =
    value?.fontWeight === undefined ||
    (typeof value.fontWeight === "number" && Number.isFinite(value.fontWeight));
  const validLineHeight =
    value?.lineHeight === undefined ||
    (typeof value.lineHeight === "number" && Number.isFinite(value.lineHeight));
  const validLetterSpacing =
    value?.letterSpacing === undefined ||
    (typeof value.letterSpacing === "number" &&
      Number.isFinite(value.letterSpacing));

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !["width", "height", "fontSize"].every(
      (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
    ) ||
    !validFontWeight ||
    !validLineHeight ||
    !validLetterSpacing ||
    !validMaxTasks ||
    !validBubbleSize ||
    !validBubbleWidth ||
    !validBubbleHeight ||
    !validBubbleScope ||
    !validFamily ||
    !validCustomFont ||
    !validThemePreset ||
    !validColorMode ||
    !validRadiusStyle ||
    !validCustomColorsEnabled
  ) {
    throw new Error("无效的小窗显示设置");
  }
  validateCustomColors(value.customColors);
}

module.exports = {
  defaults,
  families,
  bubbleScopes,
  legacyFamilyMap,
  legacyBubbleScopeMap,
  sanitizeCustomFontFamily,
  normalizeWidgetSettings,
  validateWidgetSettings,
};

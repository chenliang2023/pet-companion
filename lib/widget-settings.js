const defaults = { width: 440, height: 380, fontSize: 15, fontFamily: "sans" };
const families = ["rounded", "sans", "system"];

function number(value, fallback, min, max) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(Math.max(min, Math.min(max, value)))
    : fallback;
}

function normalizeWidgetSettings(value) {
  const settings = value && typeof value === "object" ? value : {};
  return {
    width: number(settings.width, defaults.width, 280, 1200),
    height: number(settings.height, defaults.height, 240, 1000),
    fontSize: number(settings.fontSize, defaults.fontSize, 13, 24),
    fontFamily: families.includes(settings.fontFamily)
      ? settings.fontFamily
      : defaults.fontFamily,
  };
}

function validateWidgetSettings(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !["width", "height", "fontSize"].every(
      (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
    ) ||
    !families.includes(value.fontFamily)
  )
    throw new Error("无效的小窗显示设置");
}

module.exports = { normalizeWidgetSettings, validateWidgetSettings };

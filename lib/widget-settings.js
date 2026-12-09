const defaults = {
  width: 440,
  height: 380,
  fontSize: 15,
  fontFamily: "sans",
  maxTasks: 5,
  bubbleScope: "summary",
  bubbleSize: 3,
};
const families = ["pixel", "cute", "hand", "sans", "system"];
const bubbleScopes = ["quiet", "summary", "milestones", "all"];
const legacyFamilyMap = { rounded: "cute" };

function number(value, fallback, min, max) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(Math.max(min, Math.min(max, value)))
    : fallback;
}

function normalizeFontFamily(value) {
  if (typeof value !== "string") return defaults.fontFamily;
  const mapped = legacyFamilyMap[value] || value;
  return families.includes(mapped) ? mapped : defaults.fontFamily;
}

function normalizeBubbleScope(value) {
  if (typeof value !== "string") return defaults.bubbleScope;
  return bubbleScopes.includes(value) ? value : defaults.bubbleScope;
}

function normalizeWidgetSettings(value) {
  const settings = value && typeof value === "object" ? value : {};
  return {
    width: number(settings.width, defaults.width, 280, 1200),
    height: number(settings.height, defaults.height, 240, 1000),
    fontSize: number(settings.fontSize, defaults.fontSize, 10, 24),
    fontFamily: normalizeFontFamily(settings.fontFamily),
    maxTasks: number(settings.maxTasks, defaults.maxTasks, 1, 20),
    bubbleScope: normalizeBubbleScope(settings.bubbleScope),
    bubbleSize: number(settings.bubbleSize, defaults.bubbleSize, 1, 5),
  };
}

function validateWidgetSettings(value) {
  const validMaxTasks =
    value?.maxTasks === undefined ||
    (typeof value.maxTasks === "number" && Number.isFinite(value.maxTasks));
  const validBubbleSize =
    value?.bubbleSize === undefined ||
    (typeof value.bubbleSize === "number" && Number.isFinite(value.bubbleSize));
  const validBubbleScope =
    value?.bubbleScope === undefined ||
    (typeof value.bubbleScope === "string" &&
      bubbleScopes.includes(value.bubbleScope));
  const validFamily =
    typeof value?.fontFamily === "string" &&
    (families.includes(value.fontFamily) ||
      Object.prototype.hasOwnProperty.call(legacyFamilyMap, value.fontFamily));
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !["width", "height", "fontSize"].every(
      (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
    ) ||
    !validMaxTasks ||
    !validBubbleSize ||
    !validBubbleScope ||
    !validFamily
  )
    throw new Error("无效的小窗显示设置");
}

module.exports = {
  defaults,
  families,
  bubbleScopes,
  normalizeWidgetSettings,
  validateWidgetSettings,
};

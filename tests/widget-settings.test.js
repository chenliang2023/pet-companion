const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const plugin = require("../main");

test("widget preferences persist through public bridge, migrate legacy values, and preserve unrelated settings", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pet-widget-settings-"));
  const settings = { petScale: 1.1, petSummaries: false };
  global.pi = {
    plugin: {
      getDataPath: async () => root,
      getSettings: async () => ({ ...settings }),
      setSettings: async (partial) => Object.assign(settings, partial),
    },
    desktop: {
      invoke: async ({ operation }) => {
        if (operation === "session/list") {
          return { sessions: [], runningSessionIds: [] };
        }
        if (operation === "plans/pending") return { plans: [] };
        throw Error(operation);
      },
    },
    session: { listMessages: async () => ({ items: [] }) },
    models: { list: async () => [] },
    agent: { complete: async () => ({ text: "" }) },
    commands: { register: async () => {}, unregister: async () => {} },
    events: { on: () => {}, off: () => {} },
  };
  t.after(async () => {
    await plugin.onUnload();
    delete global.pi;
    await fs.rm(root, { recursive: true, force: true });
  });
  await plugin.onLoad();

  const expectedDefaults = {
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
    bubbleShowTools: "auto",
    bubbleShowPhases: "auto",
    bubbleShowText: true,
    bubbleToolCategories: [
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
    ],
    bubbleAutoHideSec: 6,
    bubbleSize: 3,
    bubbleWidth: 200,
    bubbleHeight: 108,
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
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.settings"),
    expectedDefaults,
  );

  const chosen = {
    width: 560,
    height: 480,
    fontSize: 13.5,
    fontWeight: 350,
    lineHeight: 1.65,
    letterSpacing: 0.02,
    fontFamily: "custom",
    customFontFamily: "LXGW WenKai",
    maxTasks: 8,
    bubbleScope: "all",
    bubbleShowTools: "on",
    bubbleShowPhases: "off",
    bubbleShowText: false,
    bubbleToolCategories: ["edit", "test"],
    bubbleAutoHideSec: 10,
    bubbleSize: 4,
    bubbleWidth: 160,
    bubbleHeight: 80,
    themePreset: "codex",
    colorMode: "dark",
    radiusStyle: "sharp",
    customColorsEnabled: true,
    customColors: {
      paper: "#111317",
      surface: "#181B20",
      ink: "#F2F4F8",
      muted: "#9AA4B2",
      accent: "#3B82F6",
      line: "#2A2F38",
      accentSoft: "#1E293B",
    },
  };
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", chosen),
    chosen,
  );
  await plugin.onUnload();
  await plugin.onLoad();
  assert.deepEqual(await plugin.onPanelInvoke("pet.widget.settings"), chosen);
  assert.equal(settings.petScale, 1.1);
  assert.equal(settings.petSummaries, false);

  // Legacy font and bubbleScope migration
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 440,
      height: 380,
      fontSize: 11,
      fontFamily: "rounded",
      maxTasks: 3,
      bubbleScope: "milestones",
    }),
    {
      ...expectedDefaults,
      width: 440,
      height: 380,
      fontSize: 11,
      fontFamily: "hand",
      maxTasks: 3,
      bubbleScope: "summary",
    },
  );
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 440,
      height: 380,
      fontSize: 12,
      fontFamily: "sans",
      maxTasks: 3,
    }),
    {
      ...expectedDefaults,
      width: 440,
      height: 380,
      fontSize: 12,
      fontFamily: "system",
      maxTasks: 3,
    },
  );

  // Clamping boundaries (width 280..1200, height 240..1000, fontSize 10..20, fontWeight 300..700, lineHeight 1.25..1.95, letterSpacing -0.02..0.08, maxTasks 1..20, bubbleSize 1..5, bubbleWidth 140..360, bubbleHeight 56..320)
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 1,
      height: 9999,
      fontSize: 6,
      fontWeight: 100,
      lineHeight: 0.5,
      letterSpacing: -1,
      fontFamily: "hand",
      maxTasks: 0,
      bubbleScope: "quiet",
      bubbleShowTools: "on",
      bubbleShowPhases: "off",
      bubbleAutoHideSec: 1,
      bubbleSize: 0,
      bubbleWidth: 60,
      bubbleHeight: 10,
      themePreset: "cream",
    }),
    {
      ...expectedDefaults,
      width: 280,
      height: 1000,
      fontSize: 10,
      fontWeight: 300,
      lineHeight: 1.25,
      letterSpacing: -0.02,
      fontFamily: "hand",
      maxTasks: 1,
      bubbleScope: "quiet",
      bubbleShowTools: "on",
      bubbleShowPhases: "off",
      bubbleAutoHideSec: 3,
      bubbleSize: 1,
      bubbleWidth: 140,
      bubbleHeight: 56,
      themePreset: "cream",
    },
  );
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 1500,
      height: 100,
      fontSize: 40,
      fontWeight: 900,
      lineHeight: 5,
      letterSpacing: 1,
      fontFamily: "system",
      maxTasks: 99,
      bubbleScope: "all",
      bubbleAutoHideSec: 99,
      bubbleSize: 99,
      bubbleWidth: 900,
      bubbleHeight: 900,
      themePreset: "lavender",
    }),
    {
      ...expectedDefaults,
      width: 1200,
      height: 240,
      fontSize: 20,
      fontWeight: 700,
      lineHeight: 1.95,
      letterSpacing: 0.08,
      fontFamily: "system",
      maxTasks: 20,
      bubbleScope: "all",
      bubbleAutoHideSec: 30,
      bubbleSize: 5,
      bubbleWidth: 360,
      bubbleHeight: 320,
      themePreset: "lavender",
    },
  );

  // bubbleAutoHideSec <= 0 disables auto-hide (normalizes to 0)
  assert.equal(
    (
      await plugin.onPanelInvoke("pet.widget.saveSettings", {
        width: 440,
        height: 380,
        fontSize: 13,
        fontFamily: "serif",
        bubbleAutoHideSec: -5,
      })
    ).bubbleAutoHideSec,
    0,
  );
  assert.equal(
    (
      await plugin.onPanelInvoke("pet.widget.saveSettings", {
        width: 440,
        height: 380,
        fontSize: 13,
        fontFamily: "serif",
        bubbleAutoHideSec: 0,
      })
    ).bubbleAutoHideSec,
    0,
  );

  // Empty bubbleToolCategories=[] preserves empty selection rather than resetting to defaults
  assert.deepEqual(
    (
      await plugin.onPanelInvoke("pet.widget.saveSettings", {
        width: 440,
        height: 380,
        fontSize: 13,
        fontFamily: "serif",
        bubbleToolCategories: [],
      })
    ).bubbleToolCategories,
    [],
  );

  // Security validation rejects CSS injection and invalid enums/colors
  for (const invalid of [
    { width: "500" },
    { height: NaN },
    { fontSize: Infinity },
    { width: 400, height: 300, fontSize: 12, fontWeight: "bold", fontFamily: "serif" },
    { width: 400, height: 300, fontSize: 12, lineHeight: Infinity, fontFamily: "serif" },
    { width: 400, height: 300, fontSize: 12, letterSpacing: "wide", fontFamily: "serif" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", maxTasks: "5" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleScope: "invalid" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleShowTools: "invalid" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleShowPhases: 1 },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleShowText: "yes" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleToolCategories: ["bogus"] },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleToolCategories: "read" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleAutoHideSec: "6" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleAutoHideSec: NaN },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleSize: "big" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleWidth: "narrow" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", bubbleHeight: NaN },
    { width: 400, height: 300, fontSize: 12, fontFamily: "url(https://example.com)" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "custom", customFontFamily: 'Arial";color:red' },
    { width: 400, height: 300, fontSize: 12, fontFamily: "custom", customFontFamily: "url(evil)" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", themePreset: "unknown" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", colorMode: "sepia" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", radiusStyle: "oval" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "serif", customColors: { accent: "red" } },
    null,
  ]) {
    await assert.rejects(
      plugin.onPanelInvoke("pet.widget.saveSettings", invalid),
      /无效/,
    );
  }

  // Corrupted persisted data recovers gracefully to valid normalized values
  settings.petWidget = {
    width: null,
    height: -10,
    fontSize: "30",
    fontWeight: "bold",
    lineHeight: "tall",
    letterSpacing: NaN,
    fontFamily: "bad",
    customFontFamily: 'Bad"Font',
    maxTasks: "many",
    bubbleScope: "bogus",
    bubbleShowTools: 123,
    bubbleShowPhases: "bogus",
    bubbleShowText: "no",
    bubbleToolCategories: "bad",
    bubbleAutoHideSec: NaN,
    bubbleSize: "huge",
    bubbleWidth: "wide",
    bubbleHeight: Infinity,
    themePreset: "bogus",
    colorMode: "bogus",
    radiusStyle: "bogus",
    customColorsEnabled: "yes",
    customColors: { accent: "not-hex" },
  };
  assert.deepEqual(await plugin.onPanelInvoke("pet.widget.settings"), {
    ...expectedDefaults,
    height: 240,
  });

  // Persona IPC persistence + exposure via pet.widget.state
  const longPrompt = "只说重点：" + "细节".repeat(500);
  const savedPersona = await plugin.onPanelInvoke("pet.persona.save", {
    preset: "tsundere",
    callName: "陈永群",
    summaryStyle: "custom",
    emojiMode: "on",
    customPrompt: longPrompt,
    summaryStates: "batched",
    summaryBatchSize: 5,
  });
  assert.equal(savedPersona.preset, "tsundere");
  assert.equal(savedPersona.callName, "陈永群");
  assert.equal(savedPersona.summaryStyle, "custom");
  assert.equal(savedPersona.summaryStates, "batched");
  assert.equal(savedPersona.summaryBatchSize, 5);
  assert.equal(savedPersona.customPrompt, longPrompt);

  await plugin.onUnload();
  await plugin.onLoad();
  const reloadedPersona = await plugin.onPanelInvoke("pet.persona.settings");
  assert.deepEqual(reloadedPersona, savedPersona);

  const widgetState = await plugin.onPanelInvoke("pet.widget.state");
  assert.deepEqual(widgetState.widgetSettings, {
    ...expectedDefaults,
    height: 240,
  });
  assert.deepEqual(widgetState.persona, savedPersona);
});

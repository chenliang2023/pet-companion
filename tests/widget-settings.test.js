const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const plugin = require("../main");

test("widget preferences persist through public bridge and preserve unrelated settings", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pet-widget-settings-"));
  const settings = { petScale: 1.1, petSummaries: false };
  global.pi = {
    plugin: {
      getDataPath: async () => root,
      getSettings: async () => ({ ...settings }),
      setSettings: async (partial) => Object.assign(settings, partial),
    },
    commands: { register: async () => {}, unregister: async () => {} },
    events: { on: () => {}, off: () => {} },
  };
  t.after(async () => {
    await plugin.onUnload();
    delete global.pi;
    await fs.rm(root, { recursive: true, force: true });
  });
  await plugin.onLoad();
  assert.deepEqual(await plugin.onPanelInvoke("pet.widget.settings"), {
    width: 440,
    height: 380,
    fontSize: 15,
    fontFamily: "sans",
    maxTasks: 5,
    bubbleScope: "summary",
    bubbleSize: 3,
  });
  const chosen = {
    width: 560,
    height: 480,
    fontSize: 10,
    fontFamily: "pixel",
    maxTasks: 8,
    bubbleScope: "milestones",
    bubbleSize: 5,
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

  // Cute fonts, legacy rounded migration, and default fallback for omitted bubble fields
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 440,
      height: 380,
      fontSize: 11,
      fontFamily: "rounded",
      maxTasks: 3,
    }),
    {
      width: 440,
      height: 380,
      fontSize: 11,
      fontFamily: "cute",
      maxTasks: 3,
      bubbleScope: "summary",
      bubbleSize: 3,
    },
  );
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 1,
      height: 9999,
      fontSize: 6,
      fontFamily: "hand",
      maxTasks: 0,
      bubbleScope: "quiet",
      bubbleSize: 0,
    }),
    {
      width: 280,
      height: 1000,
      fontSize: 10,
      fontFamily: "hand",
      maxTasks: 1,
      bubbleScope: "quiet",
      bubbleSize: 1,
    },
  );
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 1500,
      height: 100,
      fontSize: 40,
      fontFamily: "system",
      maxTasks: 99,
      bubbleScope: "all",
      bubbleSize: 99,
    }),
    {
      width: 1200,
      height: 240,
      fontSize: 24,
      fontFamily: "system",
      maxTasks: 20,
      bubbleScope: "all",
      bubbleSize: 5,
    },
  );
  for (const invalid of [
    { width: "500" },
    { height: NaN },
    { fontSize: Infinity },
    { width: 400, height: 300, fontSize: 12, fontFamily: "sans", maxTasks: "5" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "sans", bubbleScope: "invalid" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "sans", bubbleSize: "big" },
    { width: 400, height: 300, fontSize: 12, fontFamily: "url(https://example.com)" },
    null,
  ]) {
    await assert.rejects(
      plugin.onPanelInvoke("pet.widget.saveSettings", invalid),
      /无效/,
    );
  }
  settings.petWidget = {
    width: null,
    height: -10,
    fontSize: "30",
    fontFamily: "bad",
    maxTasks: "many",
    bubbleScope: "bogus",
    bubbleSize: "huge",
  };
  assert.deepEqual(await plugin.onPanelInvoke("pet.widget.settings"), {
    width: 440,
    height: 240,
    fontSize: 15,
    fontFamily: "sans",
    maxTasks: 5,
    bubbleScope: "summary",
    bubbleSize: 3,
  });
});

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
    width: 420,
    height: 360,
    fontSize: 15,
    fontFamily: "sans",
  });
  const chosen = { width: 560, height: 480, fontSize: 19, fontFamily: "sans" };
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", chosen),
    chosen,
  );
  await plugin.onUnload();
  await plugin.onLoad();
  assert.deepEqual(await plugin.onPanelInvoke("pet.widget.settings"), chosen);
  assert.equal(settings.petScale, 1.1);
  assert.equal(settings.petSummaries, false);
  assert.deepEqual(
    await plugin.onPanelInvoke("pet.widget.saveSettings", {
      width: 1,
      height: 9999,
      fontSize: 40,
      fontFamily: "system",
    }),
    { width: 280, height: 1000, fontSize: 24, fontFamily: "system" },
  );
  for (const invalid of [
    { width: "500" },
    { height: NaN },
    { fontSize: Infinity },
    { fontFamily: "url(https://example.com)" },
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
  };
  assert.deepEqual(await plugin.onPanelInvoke("pet.widget.settings"), {
    width: 420,
    height: 240,
    fontSize: 15,
    fontFamily: "sans",
  });
});

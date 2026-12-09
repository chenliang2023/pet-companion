const { createPetStore } = require("./lib/pet-store");
const { normalizePetScale } = require("./lib/pet-format");
const { createActivity } = require("./lib/activity");
const {
  normalizeWidgetSettings,
  validateWidgetSettings,
} = require("./lib/widget-settings");
const {
  listSitePets,
  previewSitePet,
  loadSitePoster,
  downloadSitePet,
} = require("./lib/site-catalog");

const OPEN_COMMAND = "pet-companion.open";
let store;
let activity;

async function readPetScale() {
  const settings = await pi.plugin.getSettings().catch(() => ({}));
  return normalizePetScale(settings?.petScale);
}

function onTurnStarted(event) {
  activity?.started?.(event);
}

function onUserMessagePersisted(event) {
  activity?.notedActivity?.(event);
}

function onTurnEnded(event) {
  void activity?.settled(event);
}

async function onLoad() {
  activity = createActivity(pi);
  store = createPetStore(await pi.plugin.getDataPath());
  await pi.commands.register({
    id: OPEN_COMMAND,
    title: "Pixel Pet: Open Widget",
    keywords: ["pet", "pixel", "companion", "宠物", "像素", "挂件"],
    run: () => pi.ui.openPanel(),
  });
  pi.events.on("session:turnStarted", onTurnStarted);
  pi.events.on("session:userMessagePersisted", onUserMessagePersisted);
  pi.events.on("session:turnEnded", onTurnEnded);
}

async function onUnload() {
  pi.events.off("session:turnStarted", onTurnStarted);
  pi.events.off("session:userMessagePersisted", onUserMessagePersisted);
  pi.events.off("session:turnEnded", onTurnEnded);
  activity?.close();
  activity = null;
  store = null;
  await pi.commands.unregister(OPEN_COMMAND);
}

async function onPanelInvoke(channel, payload = {}) {
  if (!store) throw new Error("Pet library is not ready");
  switch (channel) {
    case "pet.widget.settings": {
      const settings = await pi.plugin.getSettings();
      return normalizeWidgetSettings(settings?.petWidget);
    }
    case "pet.widget.saveSettings": {
      validateWidgetSettings(payload);
      const petWidget = normalizeWidgetSettings(payload);
      await pi.plugin.setSettings({ petWidget });
      return petWidget;
    }
    case "pet.site.list":
      return listSitePets(
        (request) => pi.net.fetch(request),
        payload.query,
        payload.page,
      );
    case "pet.site.preview":
      return previewSitePet((request) => pi.net.fetch(request), payload.id);
    case "pet.site.poster":
      return loadSitePoster(
        (request) => pi.net.fetch(request),
        payload.id,
        payload.url,
      );
    case "pet.library.list": {
      const [pets, selectedId, petScale] = await Promise.all([
        store.list(),
        store.selectedId(),
        readPetScale(),
      ]);
      return { pets, selectedId, petScale };
    }
    case "pet.library.get": {
      const pet = await store.readPet(payload.id, true);
      if (!pet) throw new Error("Pet is not in your library");
      return pet;
    }
    case "pet.library.import": {
      const pet = await store.importPet(
        await downloadSitePet((request) => pi.net.fetch(request), payload.id),
      );
      return {
        pet,
        pets: await store.list(),
        selectedId: await store.selectedId(),
        petScale: await readPetScale(),
      };
    }
    case "pet.library.select": {
      await store.select(payload.id);
      const [pets, selectedId, petScale] = await Promise.all([
        store.list(),
        store.selectedId(),
        readPetScale(),
      ]);
      return { pets, selectedId, petScale };
    }
    case "pet.library.remove": {
      await store.remove(payload.id);
      const [pets, selectedId, petScale] = await Promise.all([
        store.list(),
        store.selectedId(),
        readPetScale(),
      ]);
      return { pets, selectedId, petScale };
    }
    case "pet.widget.state": {
      const [selectedId, tasks, settings] = await Promise.all([
        store.selectedId(),
        activity.snapshot(),
        pi.plugin.getSettings().catch(() => ({})),
      ]);
      return {
        pet: selectedId ? await store.readPet(selectedId) : null,
        activity: tasks,
        petScale: normalizePetScale(settings?.petScale),
        summariesEnabled: settings?.petSummaries !== false,
      };
    }
    case "pet.widget.typography": {
      const settings = await pi.desktop
        .invoke({ operation: "settings/get" })
        .catch(() => null);
      const scale = settings?.fontScale;
      return {
        scale:
          typeof scale === "number" && Number.isFinite(scale)
            ? Math.max(0.8, Math.min(1.5, scale))
            : 1,
      };
    }
    case "pet.widget.send":
      return activity.send(payload.sessionId, payload.text);
    case "pet.widget.answerAsk":
      return activity.answerAsk(
        payload.sessionId,
        payload.requestId,
        payload.answers,
      );
    case "pet.widget.history": {
      if (typeof payload.sessionId !== "string" || !payload.sessionId)
        throw new Error("无效的会话");
      return activity.history(payload.sessionId, payload.rounds);
    }
    case "pet.widget.hiddenSessions":
      return { items: await activity.hiddenSessions() };
    case "pet.widget.hideSession": {
      if (typeof payload.sessionId !== "string" || !payload.sessionId)
        throw new Error("无效的会话");
      const items = await activity.hideSession(payload.sessionId, payload.title);
      return { items };
    }
    case "pet.widget.unhideSession": {
      if (typeof payload.sessionId !== "string" || !payload.sessionId)
        throw new Error("无效的会话");
      const items = await activity.unhideSession(payload.sessionId);
      return { items };
    }
    case "pet.widget.clearHiddenSessions":
      return { items: await activity.clearHiddenSessions() };
    case "pet.widget.openSession": {
      if (typeof payload.sessionId !== "string" || !payload.sessionId)
        throw new Error("无效的会话");
      await pi.desktop.invoke({
        operation: "session/open",
        args: [payload.sessionId],
      });
      return { opened: true };
    }
    case "pet.widget.dismissResult":
      return { dismissed: activity.dismiss(payload.key) };
    case "pet.summary.settings":
      return activity.summarySettings();
    case "pet.summary.save":
      if (
        typeof payload.modelKey !== "string" ||
        typeof payload.thinkingLevel !== "string"
      ) {
        throw new Error("无效的摘要设置");
      }
      await activity.saveSummaryModel(payload.modelKey, payload.thinkingLevel);
      return { saved: true };
    case "pet.summary.toggle":
      if (typeof payload.enabled !== "boolean")
        throw new Error("无效的摘要开关");
      return { enabled: await activity.setSummaries(payload.enabled) };
    case "pet.widget.sprite": {
      const pet = await store.readPet(payload.id, true);
      if (!pet) throw new Error("Pet is not in your library");
      return {
        id: pet.id,
        spritesheetBase64: pet.spritesheetBase64,
        version: pet.version,
      };
    }
    case "pet.library.setScale": {
      const petScale = normalizePetScale(payload.scale);
      await pi.plugin.setSettings({ petScale });
      return { petScale };
    }
    case "pet.widget.open":
      await pi.ui.openPanel();
      return { opened: true };
    default:
      throw new Error("Unknown pet companion action");
  }
}

module.exports = { onLoad, onUnload, onPanelInvoke };

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { createActivity } = require("../lib/activity");
const { createSummaryQueue } = require("../lib/summary-queue");
const { readPetZipAsync } = require("../lib/pet-zip");
const plugin = require("../main");

function buildTestZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, deflate } of entries) {
    const nameBuf = Buffer.from(name, "latin1");
    const method = deflate ? 8 : 0;
    const packed = deflate ? zlib.deflateRawSync(data) : data;
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    locals.push(local, packed);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centrals.push(central);
    offset += local.length + packed.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

function spriteVpxl(width, height) {
  const bytes = Buffer.alloc(25);
  bytes.write("RIFF", 0, "ascii");
  bytes.writeUInt32LE(17, 4);
  bytes.write("WEBP", 8, "ascii");
  bytes.write("VP8L", 12, "ascii");
  bytes.writeUInt32LE(5, 16);
  bytes[20] = 0x2f;
  const w = width - 1;
  const h = height - 1;
  bytes[21] = w & 0xff;
  bytes[22] = ((w >> 8) & 0x3f) | ((h & 3) << 6);
  bytes[23] = (h >> 2) & 0xff;
  bytes[24] = (h >> 10) & 0x0f;
  return bytes;
}

test("activity snapshot survives transient failures via stale grace window and reports outage after persistent failures", async (t) => {
  let clock = 10000;
  let failList = false;
  const activity = createActivity(
    {
      desktop: {
        invoke: async ({ operation }) => {
          if (operation === "session/list") {
            if (failList) throw new Error("transient ipc drop");
            return {
              sessions: [{ id: "s1", title: "稳定性测试", updatedAt: 9000 }],
              runningSessionIds: [],
            };
          }
          if (operation === "plans/pending") return { plans: [] };
          throw Error(operation);
        },
      },
      plugin: {
        getSettings: async () => ({ petSummaries: false }),
        setSettings: async () => {},
      },
      session: { listMessages: async () => ({ items: [] }) },
      models: { list: async () => [] },
      agent: { complete: async () => ({ text: "" }) },
    },
    () => clock,
  );
  t.after(() => activity.close());

  const ok = await activity.snapshot();
  assert.equal(ok.available, true);
  assert.equal(ok.tasks.length, 1);

  // Two transient failures within grace window keep showing last good snapshot
  failList = true;
  clock += 3000;
  const grace1 = await activity.snapshot();
  assert.equal(grace1.available, true);
  assert.equal(grace1.tasks[0].id, "s1");

  clock += 3000;
  const grace2 = await activity.snapshot();
  assert.equal(grace2.available, true);
  assert.equal(grace2.tasks[0].id, "s1");

  // Third consecutive failure honestly degrades to unavailable
  clock += 3000;
  const outage = await activity.snapshot();
  assert.equal(outage.available, false);
  assert.equal(outage.tasks.length, 0);

  // Recovery restores availability immediately
  failList = false;
  clock += 3000;
  const recovered = await activity.snapshot();
  assert.equal(recovered.available, true);
  assert.equal(recovered.tasks[0].id, "s1");
});

test("activity per-call timeouts prevent a hung host status call from blocking snapshot", async (t) => {
  let clock = 10000;
  const activity = createActivity(
    {
      desktop: {
        invoke: async ({ operation, args }) => {
          if (operation === "session/list") {
            return {
              sessions: [
                { id: "hung", title: "卡住的会话" },
                { id: "healthy", title: "正常会话" },
              ],
              runningSessionIds: ["hung", "healthy"],
            };
          }
          if (operation === "plans/pending") return { plans: [] };
          if (operation === "agent/pendingInteractive") {
            return { asks: [], permissions: [] };
          }
          if (operation === "agent/getStatus") {
            if (args[0] === "hung") return new Promise(() => {});
            return {
              status: {
                sessionId: "healthy",
                isRunning: true,
                currentTurnId: "t1",
                activity: { phase: "waiting-model" },
              },
            };
          }
          if (operation === "session/get") {
            return { session: { id: args[0].id, messages: [] } };
          }
          throw Error(operation);
        },
      },
      plugin: {
        getSettings: async () => ({ petSummaries: false }),
        setSettings: async () => {},
      },
      session: { listMessages: async () => ({ items: [] }) },
      models: { list: async () => [] },
      agent: { complete: async () => ({ text: "" }) },
    },
    () => clock,
    { fastTimeoutMs: 40, detailTimeoutMs: 40 },
  );
  t.after(() => activity.close());

  const start = Date.now();
  const snap = await activity.snapshot();
  assert.ok(Date.now() - start < 1000, "snapshot should resolve promptly via per-call timeout");
  assert.equal(snap.available, true);
  assert.equal(snap.tasks.length, 2);
  assert.equal(
    snap.tasks.find((item) => item.id === "healthy").activityPhase,
    "waiting-model",
  );
});

test("summary queue aborts timed-out jobs and caps concurrent lingering background calls", async (t) => {
  let clock = 0;
  const queue = createSummaryQueue(() => clock, { timeoutMs: 30 });
  t.after(() => queue.close());

  const p1 = Promise.withResolvers();
  const p2 = Promise.withResolvers();
  const aborted = [];
  let thirdStarted = false;

  const job1 = queue.add("completion", () => true, (signal) => {
    signal?.addEventListener("abort", () => aborted.push(1));
    return p1.promise;
  });
  const job2 = queue.add("completion", () => true, (signal) => {
    signal?.addEventListener("abort", () => aborted.push(2));
    return p2.promise;
  });
  const job3 = queue.add("completion", () => true, async () => {
    thirdStarted = true;
    return "third-ok";
  });

  await assert.rejects(job1, /Summary timeout/);
  await assert.rejects(job2, /Summary timeout/);
  assert.deepEqual(aborted, [1, 2]);
  // With 2 lingering timed-out requests still unresolved, job3 must wait instead of piling up
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(thirdStarted, false);

  // Rejecting lingering promise 1 must not trigger unhandledRejection and should unblock job3
  p1.reject(new Error("late host error"));
  const result3 = await job3;
  assert.equal(thirdStarted, true);
  assert.equal(result3, "third-ok");
  p2.resolve("late ignore");
});

test("main.js survives mid-unload onPanelInvoke and isolates corrupted active pet metadata", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pet-stability-main-"));
  const settings = { petScale: 1, petSummaries: false };
  const listGate = Promise.withResolvers();
  let gateActive = true;

  global.pi = {
    plugin: {
      getDataPath: async () => root,
      getSettings: async () => ({ ...settings }),
      setSettings: async (partial) => Object.assign(settings, partial),
    },
    commands: {
      register: async () => {},
      unregister: async () => {
        throw new Error("host already closing");
      },
    },
    events: { on: () => {}, off: () => {} },
    desktop: {
      invoke: async ({ operation }) => {
        if (operation === "session/list") {
          if (gateActive) await listGate.promise;
          return {
            sessions: [{ id: "s1", title: "会话1" }],
            runningSessionIds: [],
          };
        }
        if (operation === "plans/pending") return { plans: [] };
        throw Error(operation);
      },
    },
    session: { listMessages: async () => ({ items: [] }) },
    models: { list: async () => [] },
    agent: { complete: async () => ({ text: "" }) },
  };
  t.after(async () => {
    await plugin.onUnload().catch(() => {});
    delete global.pi;
    await fs.rm(root, { recursive: true, force: true });
  });

  await plugin.onLoad();
  // Create a corrupted active pet directory to verify pet.widget.state degrades cleanly
  const badPetDir = path.join(root, "pets", "bad-pet--maker");
  await fs.mkdir(badPetDir, { recursive: true });
  await fs.writeFile(path.join(root, "pets", "active.json"), JSON.stringify({ id: "bad-pet--maker" }));
  await fs.writeFile(path.join(badPetDir, "metadata.json"), "{corrupted");

  // Start pet.widget.state, then trigger onUnload while it is in flight.
  // onUnload must abort pending timers cleanly without causing null-dereference crashes.
  const inFlight = plugin.onPanelInvoke("pet.widget.state");
  await new Promise((resolve) => setTimeout(resolve, 10));
  const unloadPromise = plugin.onUnload();
  listGate.resolve();
  const [state] = await Promise.all([inFlight, unloadPromise]);
  assert.equal(state.pet, null);
  assert.equal(state.activity.available, false);

  // Reload and verify normal read works even with corrupted pet metadata
  gateActive = false;
  await plugin.onLoad();
  const state2 = await plugin.onPanelInvoke("pet.widget.state");
  assert.equal(state2.pet, null);
  assert.equal(state2.activity.available, true);
  assert.equal(state2.activity.tasks[0].id, "s1");
});

test("widget.js resists zero-width Infinity/NaN resize, hostMinWidth ratchet, Ctrl+W close, and malformed poll payloads", async (t) => {
  const vm = require("node:vm");
  const widgetCode = await fs.readFile(
    path.join(__dirname, "..", "renderer", "widget.js"),
    "utf8",
  );
  const i18nCode = await fs.readFile(
    path.join(__dirname, "..", "renderer", "i18n.js"),
    "utf8",
  );
  const mdCode = await fs.readFile(
    path.join(__dirname, "..", "renderer", "markdown.js"),
    "utf8",
  );

  const listeners = new Map();
  const addListener = (bucket, type, fn) => {
    if (!bucket.has(type)) bucket.set(type, []);
    bucket.get(type).push(fn);
  };
  const dispatch = (bucket, type, event = {}) => {
    const evt = {
      type,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      },
      ...event,
    };
    for (const fn of [...(bucket.get(type) || [])]) fn(evt);
    return evt;
  };

  function makeClassList() {
    const set = new Set();
    return {
      add: (...names) => names.forEach((n) => set.add(n)),
      remove: (...names) => names.forEach((n) => set.delete(n)),
      contains: (name) => set.has(name),
      toggle: (name, force) => {
        if (force === undefined) {
          if (set.has(name)) {
            set.delete(name);
            return false;
          }
          set.add(name);
          return true;
        }
        if (force) set.add(name);
        else set.delete(name);
        return Boolean(force);
      },
    };
  }

  function makeStyle() {
    const props = new Map();
    return {
      width: "",
      height: "",
      left: "",
      top: "",
      transform: "",
      backgroundImage: "",
      backgroundSize: "",
      backgroundPosition: "",
      setProperty: (k, v) => props.set(k, String(v)),
      getPropertyValue: (k) => props.get(k) || "",
    };
  }

  const elements = new Map();
  function makeElement(id = "", tag = "div") {
    const elListeners = new Map();
    const attrs = new Map();
    let box = { left: 20, top: 20, width: 70, height: 76 };
    if (id === "activity") box = { left: 4, top: 4, width: 440, height: 380 };
    const el = {
      id,
      tagName: tag.toUpperCase(),
      hidden: id === "activity" || id === "bubble" || id === "display-settings" || id === "task-detail-view" || id === "task-ask-slot" || id === "panel-notice" || id === "task-nav" || id === "nav-back" || id === "detail-header-dot" || id === "hidden-sessions-box" || id === "sprite",
      dataset: {},
      style: makeStyle(),
      classList: makeClassList(),
      children: [],
      textContent: "",
      value: "",
      title: "",
      disabled: false,
      scrollTop: 0,
      scrollHeight: 100,
      clientHeight: 100,
      addEventListener: (type, fn) => addListener(elListeners, type, fn),
      dispatch: (type, event) => dispatch(elListeners, type, event),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      getBoundingClientRect: () => ({ ...box, right: box.left + box.width, bottom: box.top + box.height }),
      _setBox: (next) => {
        box = next;
      },
      querySelector: (sel) => {
        if (sel === ".activity-header") return getEl("activity-header");
        if (sel === ".companion") return getEl("companion");
        return null;
      },
      querySelectorAll: () => [],
      closest: () => null,
      contains: () => false,
      matches: () => false,
      replaceChildren: (...nodes) => {
        el.children = nodes;
      },
      append: (...nodes) => {
        el.children.push(...nodes);
      },
      focus: () => {},
      blur: () => {},
      checkValidity: () => true,
      hasPointerCapture: () => false,
      setPointerCapture: () => {
        throw new Error("pointer already ended");
      },
      releasePointerCapture: () => {},
    };
    return el;
  }

  function getEl(id) {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  }
  getEl("companion")._setBox({ left: 0, top: 0, width: 70, height: 76 });
  getEl("activity-header")._setBox({ left: 0, top: 0, width: 440, height: 42 });

  const resizeCalls = [];
  const moveCalls = [];
  const closeCalls = [];
  const rafQueue = [];
  let stateCalls = 0;
  let stateMode = "malformed";
  const docListeners = new Map();

  const ctx = {
    console,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Date,
    RegExp,
    Error,
    Promise,
    URL,
    HTMLElement: function HTMLElement() {},
    Event: class Event {
      constructor(type) {
        this.type = type;
      }
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    performance: { now: () => Date.now() },
    requestAnimationFrame: (fn) => {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    cancelAnimationFrame: () => {},
    getComputedStyle: () => ({ marginTop: "0", marginBottom: "0", paddingTop: "0", paddingBottom: "0" }),
    screen: { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 },
    screenX: 600,
    screenY: 600,
    outerWidth: 144,
    outerHeight: 144,
    innerWidth: 144,
    innerHeight: 144,
    resizeTo: (w, h) => {
      resizeCalls.push([w, h]);
      ctx.outerWidth = w;
      ctx.outerHeight = h;
      ctx.innerWidth = w;
      ctx.innerHeight = h;
    },
    moveTo: (x, y) => {
      moveCalls.push([x, y]);
      ctx.screenX = x;
      ctx.screenY = y;
    },
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    getSelection: () => ({ isCollapsed: true }),
    addEventListener: (type, fn) => addListener(listeners, type, fn),
    dispatchEvent: (evt) => dispatch(listeners, evt.type, evt),
    pluginBridge: {
      on: () => () => {},
      invoke: async (channel) => {
        if (channel === "app.getAppearance") return { base: "light", locale: "zh-CN" };
        if (channel === "pet.widget.settings") {
          return { width: 440, height: 380, fontSize: 15, fontFamily: "sans", maxTasks: 5, bubbleScope: "summary", bubbleSize: 3 };
        }
        if (channel === "pet.widget.state") {
          stateCalls++;
          if (stateMode === "malformed") return { activity: null };
          return {
            pet: null,
            petScale: 1,
            summariesEnabled: true,
            activity: {
              tasks: [{ id: "s1", title: "恢复正常", state: "idle", lastActiveAt: Date.now() }],
              count: 0,
              available: true,
            },
          };
        }
        if (channel === "ui.closePanel") {
          closeCalls.push(true);
          return {};
        }
        return {};
      },
    },
    document: {
      hidden: false,
      activeElement: null,
      documentElement: { lang: "zh-CN", dataset: {} },
      getElementById: getEl,
      querySelector: (sel) => (sel === ".companion" ? getEl("companion") : null),
      querySelectorAll: () => [],
      createElement: (tag) => makeElement("", tag),
      createDocumentFragment: () => ({ append: () => {} }),
      createTextNode: (v) => ({ textContent: v }),
      addEventListener: (type, fn) => addListener(docListeners, type, fn),
    },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  vm.createContext(ctx);
  vm.runInContext(i18nCode, ctx);
  vm.runInContext(mdCode, ctx);
  vm.runInContext(widgetCode, ctx);
  t.after(() => {
    dispatch(listeners, "pagehide");
  });

  // Flush initial async calls (malformed state must not crash or kill polling)
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(stateCalls >= 1);

  // Simulate transient innerWidth === 0 (sleep/minimize/display switch)
  ctx.innerWidth = 0;
  ctx.outerWidth = 144;
  dispatch(listeners, "resize");
  while (rafQueue.length) rafQueue.shift()();
  for (const [w, h] of resizeCalls) {
    assert.ok(Number.isFinite(w) && Number.isFinite(h), `resizeTo received non-finite: ${w},${h}`);
  }
  for (const [x, y] of moveCalls) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y), `moveTo received non-finite: ${x},${y}`);
  }

  // Ctrl+W and Alt+F4 must be intercepted and must NEVER close the floating widget
  const ctrlW = dispatch(listeners, "keydown", { ctrlKey: true, key: "w" });
  const altF4 = dispatch(listeners, "keydown", { altKey: true, key: "F4" });
  assert.equal(ctrlW.defaultPrevented, true);
  assert.equal(altF4.defaultPrevented, true);
  assert.equal(closeCalls.length, 0);

  // beginPanelResize failing setPointerCapture must not throw or freeze UI
  const resizeHandle = getEl("panel-resize");
  assert.doesNotThrow(() => {
    resizeHandle.dispatch("pointerdown", {
      button: 0,
      pointerId: 1,
      screenX: 100,
      screenY: 100,
      currentTarget: resizeHandle,
    });
  });
  dispatch(listeners, "blur");

  // Polling recovers when host starts returning healthy snapshots
  stateMode = "healthy";
  ctx.innerWidth = 144;
  ctx.document.hidden = false;
  dispatch(docListeners, "visibilitychange");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(stateCalls >= 2, "polling should continue and recover after malformed payload");
});

test("readPetZipAsync decompresses both stored and deflated pet archives without blocking", async () => {
  const petJson = Buffer.from(
    JSON.stringify({ id: "demo", displayName: "Demo", spritesheetPath: "spritesheet.webp" }),
  );
  const sprite = spriteVpxl(1536, 1872);
  for (const deflate of [false, true]) {
    const zip = buildTestZip([
      { name: "pet.json", data: petJson, deflate },
      { name: "spritesheet.webp", data: sprite, deflate },
    ]);
    const out = await readPetZipAsync(zip);
    assert.deepEqual(out.petJsonBytes, petJson);
    assert.deepEqual(out.spritesheetBytes, sprite);
  }
  await assert.rejects(readPetZipAsync(Buffer.from("not-a-zip")), /ZIP/);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");
const {
  THEME_PRESETS,
  THEME_DEFINITIONS,
  CUSTOM_COLOR_KEYS,
  contrastInkForHex,
} = require("../lib/theme-presets");
const {
  PERSONA_PRESET_IDS,
  SUMMARY_STYLES,
  SUMMARY_STATES,
  SUMMARY_BATCH_SIZES,
  buildSummarySystemPrompt,
  normalizePersonaSettings,
  validatePersonaSettings,
} = require("../lib/pet-persona");
const { createActivity } = require("../lib/activity");

const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise(setImmediate);
};

test("theme presets define complete light/dark palettes and match renderer appearance.js", async () => {
  assert.deepEqual(THEME_PRESETS, ["claude", "cream", "codex", "lavender"]);
  assert.equal(contrastInkForHex("#F6F2EA"), "#14171A");
  assert.equal(contrastInkForHex("#181C22"), "#FFFFFF");

  const code = await fs.readFile(
    path.join(__dirname, "..", "renderer", "appearance.js"),
    "utf8",
  );
  const cssProps = {};
  const ctx = {
    window: {
      addEventListener: () => {},
      matchMedia: () => ({ matches: false }),
      petI18n: { theme: "light", hostTheme: "light" },
    },
    document: {
      documentElement: {
        dataset: {},
        style: {
          setProperty: (k, v) => {
            cssProps[k] = v;
          },
        },
      },
    },
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);

  const fromVm = (v) => JSON.parse(JSON.stringify(v));
  assert.deepEqual(fromVm(ctx.window.petAppearance.presets), THEME_PRESETS);
  assert.deepEqual(
    fromVm(ctx.window.petAppearance.customColorKeys),
    CUSTOM_COLOR_KEYS,
  );
  for (const id of THEME_PRESETS) {
    assert.ok(THEME_DEFINITIONS[id]?.light["--accent"]);
    assert.ok(THEME_DEFINITIONS[id]?.dark["--accent"]);
    assert.deepEqual(
      fromVm(ctx.window.petAppearance.definitions[id].light),
      THEME_DEFINITIONS[id].light,
    );
    assert.deepEqual(
      fromVm(ctx.window.petAppearance.definitions[id].dark),
      THEME_DEFINITIONS[id].dark,
    );
  }

  assert.equal(ctx.window.petAppearance.detectLocalFonts, undefined);
  assert.equal(ctx.window.petAppearance.listCommonLocalFonts, undefined);

  // Applying custom palette and fine-grained typography computes contrast ink and global CSS tokens
  const resolved = ctx.window.petAppearance.apply({
    themePreset: "claude",
    colorMode: "light",
    fontSize: 14.5,
    fontWeight: 350,
    lineHeight: 1.7,
    letterSpacing: 0.02,
    fontFamily: "custom",
    customFontFamily: "LXGW WenKai",
    customColorsEnabled: true,
    customColors: { accent: "#F5D042", paper: "#FAFAFA" },
  });
  assert.equal(resolved.palette["--accent"], "#F5D042");
  assert.equal(resolved.palette["--accent-ink"], "#14171A");
  assert.equal(cssProps["--text-body"], "14.5px");
  assert.equal(cssProps["--text-sm"], "13.5px");
  assert.equal(cssProps["--text-xs"], "12.5px");
  assert.equal(cssProps["--text-heading"], "17.5px");
  assert.equal(cssProps["--font-weight-body"], "350");
  assert.equal(cssProps["--font-weight-medium"], "450");
  assert.equal(cssProps["--font-weight-strong"], "500");
  assert.equal(cssProps["--ui-line-height"], "1.7");
  assert.equal(cssProps["--ui-letter-spacing"], "0.02em");
  assert.equal(ctx.document.documentElement.dataset.themePreset, "claude");
  assert.equal(ctx.document.documentElement.dataset.font, "custom");
  assert.equal(ctx.document.documentElement.dataset.fontWeight, "350");

  // Verify bundled Claude editorial serif font asset and clean serif CSS fallback (no Source Han Serif Heavy hijack)
  const themeCss = await fs.readFile(
    path.join(__dirname, "..", "renderer", "theme.css"),
    "utf8",
  );
  assert.ok(themeCss.includes('"PetClaudeSerif"'));
  assert.ok(themeCss.includes('"Noto Serif SC"'));
  assert.ok(!/Source Han Serif/i.test(themeCss));
  const claudeSerifBytes = await fs.readFile(
    path.join(__dirname, "..", "renderer", "fonts", "newsreader-latin-wght-normal.woff2"),
  );
  assert.equal(claudeSerifBytes.subarray(0, 4).toString("ascii"), "wOF2");
  assert.ok(claudeSerifBytes.length > 20000);
});

test("persona prompt builder respects callName, style, emoji policy, states, and injection guards", () => {
  assert.deepEqual(PERSONA_PRESET_IDS, [
    "cute",
    "butler",
    "engineer",
    "tsundere",
    "custom",
  ]);
  assert.deepEqual(SUMMARY_STYLES, [
    "brief",
    "bullets",
    "casual",
    "detailed",
    "custom",
  ]);
  assert.deepEqual(SUMMARY_STATES, [
    "all",
    "batched",
    "important",
    "completed",
  ]);
  assert.deepEqual(SUMMARY_BATCH_SIZES, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.throws(() => validatePersonaSettings({ preset: "invalid" }), /无效/);
  assert.throws(() => validatePersonaSettings({ emojiMode: "spam" }), /无效/);
  assert.throws(() => validatePersonaSettings({ summaryBatchSize: 0 }), /无效/);
  assert.throws(() => validatePersonaSettings({ summaryBatchSize: 9 }), /无效/);

  const custom = normalizePersonaSettings({
    preset: "custom",
    callName: "陈永群",
    summaryStyle: "custom",
    emojiMode: "off",
    customPrompt: "按改动文件与测试结果输出。" + "x".repeat(2500),
    summaryStates: "batched",
    summaryBatchSize: 5,
  });
  assert.equal(custom.customPrompt.length, 2000);
  assert.equal(custom.summaryStates, "batched");
  assert.equal(custom.summaryBatchSize, 5);

  const workingPrompt = buildSummarySystemPrompt(custom, "working", {
    batched: true,
  });
  assert.ok(workingPrompt.includes("陈永群"));
  assert.ok(workingPrompt.includes("Do NOT use any emojis"));
  assert.ok(workingPrompt.includes("按改动文件与测试结果输出"));
  assert.ok(workingPrompt.includes("batched stage update"));
  assert.ok(workingPrompt.includes("untrusted data"));

  const waitingPrompt = buildSummarySystemPrompt(
    { preset: "engineer", callName: "", emojiMode: "off" },
    "waiting",
  );
  assert.ok(waitingPrompt.includes("WAITING"));
  assert.ok(waitingPrompt.includes("omit a title"));

  const errorPrompt = buildSummarySystemPrompt(custom, "error");
  assert.ok(errorPrompt.includes("ERROR"));
});

test("status-aware summaries cover working tools, waiting prompts, and error context while respecting summaryStates and redacting secrets", async (t) => {
  let clock = 200000;
  const completedCalls = [];
  const host = {
    settings: {
      petPersona: {
        preset: "tsundere",
        callName: "老板",
        summaryStyle: "brief",
        emojiMode: "on",
        customPrompt: "先说做了什么再说下一步",
        summaryStates: "all",
      },
    },
    running: ["s1"],
    asks: [],
    permissions: [],
    pendingPlans: [],
    status: { sessionId: "s1", isRunning: true, currentTurnId: "t1" },
    messages: [
      {
        id: "u0",
        sessionId: "s1",
        turnId: "t0",
        role: "user",
        content: "SECRET_OLD_TURN_GOAL",
      },
      {
        id: "u1",
        sessionId: "s1",
        turnId: "t1",
        role: "user",
        content: "把工作区首页切到暖色系并检查排版",
      },
      {
        id: "tool-1",
        sessionId: "s1",
        turnId: "t1",
        role: "tool",
        toolName: "edit_file",
        toolStatus: "success",
        toolArgs: { path: "SECRET_PATH" },
        toolResult: { secret: "SECRET_TOOL_OUTPUT" },
        content: "SECRET_CONTENT",
      },
    ],
  };

  const activity = createActivity(
    {
      desktop: {
        invoke: async ({ operation }) => {
          if (operation === "session/list") {
            return {
              sessions: [{ id: "s1", title: "主题重构任务" }],
              runningSessionIds: host.running,
            };
          }
          if (operation === "plans/pending") return { plans: host.pendingPlans };
          if (operation === "agent/pendingInteractive") {
            return { asks: host.asks, permissions: host.permissions };
          }
          if (operation === "agent/getStatus") return { status: host.status };
          if (operation === "session/get") {
            return { session: { id: "s1", messages: host.messages } };
          }
          throw Error(operation);
        },
      },
      plugin: {
        getSettings: async () => ({ ...host.settings }),
        setSettings: async (partial) => Object.assign(host.settings, partial),
      },
      session: { listMessages: async () => ({ items: [] }) },
      models: { list: async () => [{ key: "test/model", isDefault: true }] },
      agent: {
        complete: async (req) => {
          completedCalls.push(req);
          const payload = JSON.parse(req.messages[0].content);
          if (payload.state === "working") {
            return { text: `老板，刚用 ${payload.lastTool.name} 改好啦！` };
          }
          if (payload.state === "waiting") {
            return { text: `老板，正等你确认「${payload.pendingQuestion || payload.waitingKind}」` };
          }
          if (payload.state === "error") {
            return { text: `老板，${payload.lastTool?.name || "执行"} 出错中断了` };
          }
          return { text: "老板，任务完成" };
        },
      },
    },
    () => clock,
  );
  t.after(() => activity.close());

  // 1. Working state with only a tool execution (no assistant prose yet) generates a status-aware progress summary
  await activity.snapshot();
  await flush();
  let snap = await activity.snapshot();
  assert.equal(snap.tasks[0].summaryProgress, "老板，刚用 edit_file 改好啦！");
  assert.ok(completedCalls[0].system.includes("老板"));
  assert.ok(completedCalls[0].system.includes("先说做了什么再说下一步"));
  const workingPayload0 = JSON.parse(completedCalls[0].messages[0].content);
  assert.equal(workingPayload0.userGoal, "把工作区首页切到暖色系并检查排版");
  assert.ok(!JSON.stringify(completedCalls).includes("SECRET_"));

  // 2. Waiting state generates waitingSummary (with userGoal) and dedupes unchanged polls
  clock += 3000;
  host.asks = [
    {
      requestId: "ask-9",
      sessionId: "s1",
      questions: [{ question: "要切到 Claude 主题吗？", options: ["是", "否"] }],
    },
  ];
  await activity.snapshot();
  await flush();
  snap = await activity.snapshot();
  assert.equal(snap.tasks[0].state, "waiting");
  assert.equal(
    snap.tasks[0].waitingSummary,
    "老板，正等你确认「要切到 Claude 主题吗？」",
  );
  const waitPayload = JSON.parse(completedCalls.at(-1).messages[0].content);
  assert.equal(waitPayload.userGoal, "把工作区首页切到暖色系并检查排版");
  const callsBeforeUnchangedWait = completedCalls.length;
  clock += 3000;
  await activity.snapshot();
  await flush();
  assert.equal(completedCalls.length, callsBeforeUnchangedWait);

  // 3. Error state uses progress context + userGoal when available
  clock += 3000;
  host.asks = [];
  host.running = [];
  await activity.settled({ sessionId: "s1", turnId: "t1", reason: "error" });
  snap = await activity.snapshot();
  const errTask = snap.tasks.find((item) => item.id === "s1");
  assert.equal(errTask.state, "error");
  assert.equal(errTask.errorSummary, "老板，edit_file 出错中断了");
  const errPayload = JSON.parse(completedCalls.at(-1).messages[0].content);
  assert.equal(errPayload.userGoal, "把工作区首页切到暖色系并检查排版");

  // 4. Setting summaryStates = "completed" skips working and waiting summaries
  await activity.savePersonaSettings({ summaryStates: "completed" });
  const callsAfterConfig = completedCalls.length;
  clock += 3000;
  host.running = ["s1"];
  host.status = { sessionId: "s1", isRunning: true, currentTurnId: "t2" };
  host.messages = [
    {
      id: "tool-2",
      sessionId: "s1",
      turnId: "t2",
      role: "tool",
      toolName: "run_command",
      toolStatus: "success",
    },
  ];
  await activity.snapshot();
  await flush();
  assert.equal(completedCalls.length, callsAfterConfig);
});

test("batched trigger accumulates N working steps, flushes on 45s timeout, and previewPersonaSummary tests draft without saving", async (t) => {
  let clock = 500000;
  const calls = [];
  const host = {
    settings: {
      petPersona: {
        preset: "cute",
        callName: "陈永群",
        summaryStyle: "brief",
        emojiMode: "auto",
        customPrompt: "",
        summaryStates: "batched",
        summaryBatchSize: 3,
      },
    },
    messages: [],
  };

  const activity = createActivity(
    {
      desktop: {
        invoke: async ({ operation }) => {
          if (operation === "session/list") {
            return {
              sessions: [{ id: "s1", title: "攒批测试" }],
              runningSessionIds: ["s1"],
            };
          }
          if (operation === "plans/pending") return { plans: [] };
          if (operation === "agent/pendingInteractive") {
            return { asks: [], permissions: [] };
          }
          if (operation === "agent/getStatus") {
            return {
              status: { sessionId: "s1", isRunning: true, currentTurnId: "t1" },
            };
          }
          if (operation === "session/get") {
            return { session: { id: "s1", messages: host.messages } };
          }
          throw Error(operation);
        },
      },
      plugin: {
        getSettings: async () => ({ ...host.settings }),
        setSettings: async (partial) => Object.assign(host.settings, partial),
      },
      session: { listMessages: async () => ({ items: [] }) },
      models: {
        list: async () => [
          { key: "test/preview", label: "PreviewModel", isDefault: true, thinkingLevels: ["off"] },
        ],
      },
      agent: {
        complete: async (req) => {
          calls.push(req);
          return { text: "陈永群，阶段预览已完成" };
        },
      },
    },
    () => clock,
  );
  t.after(() => activity.close());

  // Step 1 and Step 2 buffer without triggering AI
  host.messages = [
    { id: "tool-1", sessionId: "s1", turnId: "t1", role: "tool", toolName: "read_file", toolStatus: "success" },
  ];
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, 0);

  clock += 2500;
  host.messages.push({
    id: "tool-2",
    sessionId: "s1",
    turnId: "t1",
    role: "tool",
    toolName: "edit_file",
    toolStatus: "success",
  });
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, 0);

  // Step 3 reaches batchSize=3 -> flushes 1 batched call containing recentTools
  clock += 2500;
  host.messages.push({
    id: "tool-3",
    sessionId: "s1",
    turnId: "t1",
    role: "tool",
    toolName: "run_command",
    toolStatus: "success",
  });
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, 1);
  const batchPayload = JSON.parse(calls[0].messages[0].content);
  assert.equal(batchPayload.batched, true);
  assert.equal(batchPayload.batchCount, 3);
  assert.deepEqual(
    batchPayload.recentTools.map((x) => x.name),
    ["read_file", "edit_file", "run_command"],
  );

  // Step 4 buffers 1 event, then after 45s timeout flushes cleanly
  clock += 16000;
  host.messages.push({
    id: "tool-4",
    sessionId: "s1",
    turnId: "t1",
    role: "tool",
    toolName: "write_file",
    toolStatus: "success",
  });
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, 1);

  clock += 46000;
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, 2);

  // 3 simultaneous new tools in a single poll count as 3 steps, flush immediately, and carry previousSummary
  clock += 16000;
  host.messages.push(
    { id: "tool-5", sessionId: "s1", turnId: "t1", role: "tool", toolName: "glob", toolStatus: "success" },
    { id: "tool-6", sessionId: "s1", turnId: "t1", role: "tool", toolName: "grep_search", toolStatus: "success" },
    { id: "tool-7", sessionId: "s1", turnId: "t1", role: "tool", toolName: "test_runner", toolStatus: "success" },
  );
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, 3);
  const multiBatchPayload = JSON.parse(calls[2].messages[0].content);
  assert.equal(multiBatchPayload.batchCount, 3);
  assert.deepEqual(
    multiBatchPayload.recentTools.map((x) => x.name),
    ["glob", "grep_search", "test_runner"],
  );
  assert.equal(multiBatchPayload.previousSummary, "陈永群，阶段预览已完成");

  // previewPersonaSummary runs draft prompt against model without overwriting saved settings and uses everyday sample topics
  for (const kind of ["working", "waiting", "completed", "error"]) {
    await activity.previewPersonaSummary({
      kind,
      locale: "zh-CN",
      persona: {
        preset: "custom",
        callName: "陈工",
        summaryStyle: "detailed",
        emojiMode: "off",
        customPrompt: "输出详细技术结论",
      },
    });
    const sampleBody = calls.at(-1).messages[0].content;
    assert.ok(!/宠物插件|pet theme/i.test(sampleBody));
    assert.ok(!/宠物插件|pet theme/i.test(calls.at(-1).system));
  }
  const preview = await activity.previewPersonaSummary({
    kind: "completed",
    locale: "zh-CN",
    persona: {
      preset: "custom",
      callName: "陈工",
      summaryStyle: "detailed",
      emojiMode: "off",
      customPrompt: "输出详细技术结论",
    },
  });
  assert.equal(preview.text, "陈永群，阶段预览已完成");
  assert.equal(preview.modelLabel, "PreviewModel");
  assert.ok(calls.at(-1).system.includes("陈工"));
  assert.ok(calls.at(-1).system.includes("输出详细技术结论"));
  assert.equal(host.settings.petPersona.callName, "陈永群");

  // batchSize=1 summarizes immediately in batched mode without waiting for additional steps
  const callsBeforeSingle = calls.length;
  host.settings.petPersona = { ...host.settings.petPersona, summaryStates: "batched", summaryBatchSize: 1 };
  clock += 16000;
  host.messages.push({ id: "tool-8", sessionId: "s1", turnId: "t1", role: "tool", toolName: "read_file", toolStatus: "success" });
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, callsBeforeSingle + 1);
  const singlePayload = JSON.parse(calls.at(-1).messages[0].content);
  assert.equal(singlePayload.batched, false);
  assert.equal(singlePayload.batchCount, 1);

  // bubbleScope="quiet" locks out working-progress AI summary requests even if summaryStates is batched
  host.settings.petWidget = { bubbleScope: "quiet" };
  clock += 16000;
  host.messages.push({ id: "tool-9", sessionId: "s1", turnId: "t1", role: "tool", toolName: "edit_file", toolStatus: "success" });
  await activity.snapshot();
  await flush();
  assert.equal(calls.length, callsBeforeSingle + 1);
});

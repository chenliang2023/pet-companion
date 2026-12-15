const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createActivity,
  extractRecentTurns,
  isArchivedSession,
  normalizePendingAsks,
} = require("../lib/activity");

const ended = (sessionId = "a", turnId = "1", reason = "completed") => ({
  sessionId,
  turnId,
  reason,
});
const message = (sessionId, turnId, content, fields = {}) => ({
  sessionId,
  turnId,
  content,
  role: "assistant",
  status: "complete",
  ...fields,
});

function fixture(settings = {}, sessions = null) {
  let time = 0;
  const calls = [];
  const summaries = [];
  const host = {
    sessions: sessions || [
      { id: "a", title: "A" },
      { id: "b", title: "B" },
    ],
    running: ["a", "b"],
    waiting: [],
    settings,
    items: [],
    models: [
      { key: "test/plain" },
      {
        key: "test/default",
        isDefault: true,
        thinkingLevels: ["off", "medium"],
      },
      {
        key: "test/reasoning",
        label: "Reasoning",
        thinkingLevels: ["high", "xhigh"],
      },
    ],
  };
  const activity = createActivity(
    {
      desktop: {
        invoke: async ({ operation, args }) => {
          calls.push([operation, args]);
          if (operation === "session/list")
            return {
              sessions: host.sessions,
              runningSessionIds: host.running,
            };
          if (operation === "agent/pendingInteractive")
            return {
              asks: host.waiting.includes(args[0].sessionId)
                ? [{ questions: ["private"] }]
                : [],
              permissions: [],
            };
          if (operation === "agent/prompt") return { accepted: true };
          if (operation === "session/get")
            return {
              session: {
                id: args[0].id,
                messages: host.readDetails
                  ? host.readDetails()
                  : host.items.filter((item) => item.sessionId === args[0].id),
              },
            };
          throw Error(operation);
        },
      },
      plugin: {
        getSettings: async () => ({ ...host.settings }),
        setSettings: async (partial) => {
          Object.assign(host.settings, partial);
        },
      },
      session: {
        listMessages: async () => {
          if (host.readError)
            throw Object.assign(new Error("private implementation detail"), {
              code: host.readError,
            });
          return { items: [] };
        },
      },
      models: {
        list: async () => {
          if (host.modelsError) throw new Error("list failed");
          return host.models;
        },
      },
      agent: {
        complete: async (request) => {
          summaries.push(request);
          return host.complete ? host.complete(request) : { text: "完成了。" };
        },
      },
    },
    () => time,
  );
  const results = async () =>
    (await activity.snapshot()).tasks.filter((task) => task.key);
  return {
    activity,
    host,
    calls,
    summaries,
    results,
    tick: (ms = 4000) => {
      time += ms;
    },
  };
}

test("tracks two sessions as single rows and returns completed session to idle on dismiss", async () => {
  const { activity, host, tick, summaries } = fixture({ petSummaries: false });
  assert.equal((await activity.snapshot()).count, 2);
  host.running = ["b"];
  await activity.settled(ended());
  let result = await activity.snapshot();
  assert.equal(result.count, 1);
  assert.equal(result.tasks.length, 2);
  assert.equal(result.tasks[0].id, "a");
  assert.equal(result.tasks[0].title, "A");
  assert.equal(result.tasks[0].state, "completed");
  assert.equal(summaries.length, 0);
  const key = result.tasks[0].key;
  host.waiting = ["b"];
  tick();
  result = await activity.snapshot();
  assert.equal(result.count, 0);
  assert.equal(result.tasks.find((task) => task.id === "b").state, "waiting");
  assert.ok(result.tasks.some((task) => task.key === key));
  host.waiting = [];
  tick();
  assert.equal((await activity.snapshot()).count, 1);
  assert.equal(activity.dismiss(key), true);
  await activity.settled(ended());
  const afterDismiss = await activity.snapshot();
  assert.equal(afterDismiss.tasks.some((task) => task.key === key), false);
  assert.equal(afterDismiss.tasks.find((task) => task.id === "a").state, "idle");
});

test("filters archived and deleted sessions and sorts strictly by most recent conversation", async () => {
  const { activity, host, tick } = fixture({ petSummaries: false }, [
    { id: "old", title: "旧对话", updatedAt: "2026-12-01T10:00:00Z" },
    {
      id: "arch1",
      title: "已归档布尔",
      archived: true,
      updatedAt: "2026-12-09T12:00:00Z",
    },
    {
      id: "arch2",
      title: "已归档时间",
      archivedAt: "2026-12-08T12:00:00Z",
      updatedAt: "2026-12-09T11:00:00Z",
    },
    {
      id: "arch3",
      title: "已归档状态",
      status: "archived",
      updatedAt: "2026-12-09T10:00:00Z",
    },
    {
      id: "arch4",
      title: "SQLite归档",
      is_archived: 1,
      updatedAt: "2026-12-09T09:00:00Z",
    },
    {
      id: "del1",
      title: "已删除",
      deletedAt: 1796800000000,
      updatedAt: "2026-12-09T08:00:00Z",
    },
    { id: "mid", title: "中间对话", lastMessageAt: 1796500000000 },
    { id: "newest", title: "最新空闲对话", updatedAt: "2026-12-09T15:00:00Z" },
  ]);
  // Even though "old" is waiting (blocked) and "mid" is working, strict recency puts "newest" first.
  host.running = ["old", "mid"];
  host.waiting = ["old"];
  const snap = await activity.snapshot();
  assert.deepEqual(
    snap.tasks.map((task) => [task.id, task.state]),
    [
      ["newest", "idle"],
      ["mid", "working"],
      ["old", "waiting"],
    ],
  );
  // Sending to an archived session is rejected.
  assert.deepEqual(await activity.send("arch1", "hi"), {
    status: "unavailable",
  });
  // Settling a turn on "old" with a newer timestamp moves "old" strictly to the top.
  host.running = ["mid"];
  host.waiting = [];
  tick(Date.parse("2026-12-09T16:00:00Z"));
  await activity.settled(ended("old", "turn-99", "completed"));
  const updated = await activity.snapshot();
  assert.deepEqual(
    updated.tasks.map((task) => [task.id, task.state]),
    [
      ["old", "completed"],
      ["newest", "idle"],
      ["mid", "working"],
    ],
  );
  assert.equal(isArchivedSession({ isArchived: true }), true);
  assert.equal(isArchivedSession({ state: "archived" }), true);
  assert.equal(isArchivedSession({ id: "ok", title: "Active" }), false);
});

test("sends only to the chosen existing idle session and never interrupts", async () => {
  const { activity, host, calls } = fixture();
  assert.deepEqual(await activity.send("b", "stay working"), {
    status: "busy",
  });
  assert.deepEqual(await activity.send("missing", "no target"), {
    status: "unavailable",
  });
  host.running = ["a"];
  assert.deepEqual(await activity.send("b", " continue "), { status: "sent" });
  const mutations = calls.filter(([op]) => op !== "session/list");
  assert.equal(mutations.length, 1);
  assert.equal(mutations[0][0], "agent/prompt");
  assert.equal(mutations[0][1][0].sessionId, "b");
  assert.equal(mutations[0][1][0].content, "continue");
});

test("default-on summaries gate completion and only send the matching completed turn", async () => {
  const { activity, host, summaries, results } = fixture();
  host.running = ["b"];
  host.items = [
    message("a", "next", "not this turn"),
    message("b", "1", "not this session"),
    message("a", "1", "stream", { status: "streaming" }),
    message("a", "1", "error", { isError: true }),
    message("a", "1", "this turn only"),
  ];
  const entered = Promise.withResolvers();
  const reply = Promise.withResolvers();
  host.complete = () => {
    entered.resolve();
    return reply.promise;
  };
  const processing = activity.settled(ended());
  await entered.promise;
  const [pending] = await results();
  assert.equal(pending.state, "summarizing");
  assert.equal(pending.summary, undefined);
  assert.equal((await activity.snapshot()).count, 1);
  await activity.settled(ended());
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].modelKey, "test/default");
  assert.equal(summaries[0].messages[0].content, "assistant: this turn only");
  reply.resolve({ text: "完成了。" });
  await processing;
  assert.deepEqual(await results(), [
    { ...pending, state: "completed", summary: "完成了。" },
  ]);
});

test("uses configured ready model and supported thinking level without overwriting other settings", async () => {
  const { activity, host, summaries } = fixture({ petScale: 1.2 });
  assert.equal((await activity.summarySettings()).enabled, true);
  await assert.rejects(
    activity.saveSummaryModel("unknown/model", ""),
    /不可用/,
  );
  await assert.rejects(
    activity.saveSummaryModel("test/reasoning", "medium"),
    /不可用/,
  );
  await activity.saveSummaryModel("test/reasoning", "high");
  const settings = await activity.summarySettings();
  assert.equal(settings.modelKey, "test/reasoning");
  assert.equal(settings.thinkingLevel, "high");
  assert.deepEqual(
    settings.models.find((item) => item.key === settings.modelKey)
      .thinkingLevels,
    ["high", "xhigh"],
  );
  assert.equal(host.settings.petScale, 1.2);
  host.items = [
    message("a", "1", "result"),
    message("b", "1", "another result"),
  ];
  await activity.settled(ended());
  assert.equal(summaries[0].modelKey, "test/reasoning");
  assert.equal(summaries[0].thinkingLevel, "high");
  host.models = host.models.filter((item) => item.key !== "test/reasoning");
  await activity.settled(ended("b"));
  assert.equal(summaries[1].modelKey, "test/default");
  assert.equal(summaries[1].thinkingLevel, undefined);
});

test("rechecks a late reply without using a neighboring turn", async () => {
  const { activity, host, calls, summaries, results } = fixture();
  let reads = 0;
  host.readDetails = () => [
    message("a", "next", "unrelated"),
    ...(++reads === 2 ? [message("a", "1", "saved")] : []),
  ];
  await activity.settled(ended());
  assert.equal((await results())[0].state, "completed");
  assert.equal(summaries[0].messages[0].content, "assistant: saved");
  await activity.settled(ended("a", "missing"));
  assert.equal(
    (await results()).find((task) => task.state === "summary-error")
      .summaryStatus,
    "无法核对本轮回复",
  );
  assert.equal(summaries.length, 1);
  assert.equal(
    calls.filter(([operation]) => operation === "session/get").length,
    5,
  );
});

test("denied read never fetches session details or sends to the model", async () => {
  const { activity, host, calls, summaries, results } = fixture();
  host.readError = "PERMISSION_DENIED";
  await activity.settled(ended());
  const [result] = await results();
  assert.equal(result.state, "summary-error");
  assert.equal(result.summaryStatus, "请检查插件权限");
  assert.equal(summaries.length, 0);
  assert.equal(
    calls.some(([operation]) => operation === "session/get"),
    false,
  );
});

test("no model or empty model output is a summary error, and newer turn replaces older result on same session", async () => {
  const { activity, host, summaries, results } = fixture();
  const models = host.models;
  host.models = [];
  await activity.settled(ended());
  assert.equal((await results())[0].summaryStatus, "没有可用的摘要模型");
  assert.equal(summaries.length, 0);
  host.models = models;
  host.items = [message("b", "1", "result")];
  host.complete = async () => ({ text: "   " });
  await activity.settled(ended("b"));
  await activity.settled(ended("a", "error", "error"));
  const tasks = await results();
  // Session 'a' now has a single merged row with its latest error turn; session 'b' has summary-error.
  assert.equal(tasks.length, 2);
  assert.equal(
    tasks.find((task) => task.id === "b").summaryStatus,
    "模型没有返回摘要",
  );
  assert.equal(tasks.find((task) => task.id === "b").state, "summary-error");
  assert.equal(tasks.find((task) => task.id === "a").state, "error");
  assert.equal(summaries.length, 1);
});

test("disabling during generation ignores a late summary and preserves an earlier summary", async () => {
  const { activity, host, results } = fixture();
  host.items = [
    message("a", "1", "first"),
    message("b", "1", "second"),
  ];
  await activity.settled(ended());
  const entered = Promise.withResolvers();
  const reply = Promise.withResolvers();
  host.complete = () => {
    entered.resolve();
    return reply.promise;
  };
  const pending = activity.settled(ended("b"));
  await entered.promise;
  host.modelsError = true;
  assert.equal((await activity.summarySettings()).modelsAvailable, false);
  await activity.setSummaries(false);
  assert.equal((await activity.summarySettings()).enabled, false);
  reply.resolve({ text: "迟到" });
  await pending;
  const tasks = await results();
  assert.equal(tasks.find((task) => task.id === "a").summary, "完成了。");
  assert.equal(tasks.find((task) => task.id === "b").state, "completed");
  assert.equal(tasks.find((task) => task.id === "b").summary, undefined);
});

test("extracts recent 3 conversation turns per session while hiding private thinking and respecting permissions", async () => {
  const { activity, host, calls } = fixture();
  host.items = [
    message("a", "t1", "第一轮提问", { id: "u1", role: "user" }),
    message("a", "t1", "第一轮回复", { id: "a1", thinking: "秘密思考1" }),
    message("a", "t2", "第二轮提问", { id: "u2", role: "user" }),
    message("a", "t2", "第二轮回复A", { id: "a2a" }),
    message("a", "t2", "第二轮回复B", { id: "a2b" }),
    { id: "tool1", sessionId: "a", turnId: "t2", role: "tool", content: "secret tool output" },
    message("a", "t3", "第三轮提问", { id: "u3", role: "user" }),
    message("a", "t3", "第三轮回复", { id: "a3" }),
    message("a", "t4", "第四轮提问", { id: "u4", role: "user" }),
    message("a", "t4", "第四轮正在回复", { id: "a4", status: "streaming" }),
    message("b", "t9", "其他会话消息", { id: "ub" }),
  ];
  const res = await activity.history("a", 3);
  assert.equal(res.available, true);
  assert.equal(res.rounds.length, 3);
  assert.deepEqual(
    res.rounds.map((round) => round.messages.map((m) => [m.role, m.content])),
    [
      [
        ["user", "第二轮提问"],
        ["assistant", "第二轮回复A"],
        ["assistant", "第二轮回复B"],
      ],
      [
        ["user", "第三轮提问"],
        ["assistant", "第三轮回复"],
      ],
      [
        ["user", "第四轮提问"],
        ["assistant", "第四轮正在回复"],
      ],
    ],
  );
  assert.equal(res.rounds[2].messages[1].status, "streaming");
  assert.ok(!JSON.stringify(res).includes("秘密思考"));
  assert.ok(!JSON.stringify(res).includes("secret tool output"));
  assert.ok(!JSON.stringify(res).includes("其他会话消息"));

  // Permission denial stops before session/get.
  const callsBefore = calls.filter(([op]) => op === "session/get").length;
  host.readError = "PERMISSION_DENIED";
  const denied = await activity.history("a", 3);
  assert.deepEqual(denied, {
    sessionId: "a",
    rounds: [],
    available: false,
    reason: "permission",
  });
  assert.equal(
    calls.filter(([op]) => op === "session/get").length,
    callsBefore,
  );
  assert.equal(extractRecentTurns([], "a", 3).length, 0);
});

test("incomplete host coverage does not show a global count", async () => {
  const { activity, host } = fixture();
  host.running = ["a", "outside-scope"];
  assert.equal((await activity.snapshot()).count, null);
});

test("persists per-panel hidden sessions and restores them cleanly", async () => {
  const { activity, host, tick } = fixture({}, [
    { id: "a", title: "活跃对话", updatedAt: "2026-12-09T15:00:00Z" },
    { id: "b", title: "在宿主已归档的对话", updatedAt: "2026-12-09T14:00:00Z" },
  ]);
  host.running = [];
  assert.equal((await activity.snapshot()).tasks.length, 2);
  const hidden = await activity.hideSession("b", "在宿主已归档的对话");
  assert.equal(hidden.length, 1);
  assert.equal(hidden[0].id, "b");
  tick();
  const afterHide = await activity.snapshot();
  assert.deepEqual(
    afterHide.tasks.map((t) => t.id),
    ["a"],
  );
  await activity.unhideSession("b");
  tick();
  const afterRestore = await activity.snapshot();
  assert.deepEqual(
    afterRestore.tasks.map((t) => t.id),
    ["a", "b"],
  );
});

test("tracks real-time turnStarted invalidation, plan approvals, runtime activityPhase, and safe public tool names", async (t) => {
  let clock = 50000;
  const host = {
    sessions: [
      { id: "s1", title: "实时任务", updatedAt: 40000 },
      { id: "s2", title: "待审批方案", updatedAt: 30000 },
    ],
    running: [],
    pendingPlans: [],
    pendingInteractive: { asks: [], permissions: [] },
    status: {
      sessionId: "s1",
      isRunning: false,
      currentTurnId: null,
    },
    messages: [],
  };
  const activity = createActivity(
    {
      desktop: {
        invoke: async ({ operation, args }) => {
          if (operation === "session/list")
            return { sessions: host.sessions, runningSessionIds: host.running };
          if (operation === "plans/pending")
            return { plans: host.pendingPlans };
          if (operation === "agent/pendingInteractive")
            return host.pendingInteractive;
          if (operation === "agent/getStatus") return { status: host.status };
          if (operation === "session/get")
            return { session: { id: args[0].id, messages: host.messages } };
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

  // Initially idle; settle an older turn so s1 has a completed result.
  await activity.settled(ended("s1", "t0", "completed"));
  assert.equal((await activity.snapshot()).tasks[0].state, "completed");

  // session:turnStarted immediately invalidates cache and clears stale completion badge.
  clock += 200;
  host.running = ["s1"];
  host.status = {
    sessionId: "s1",
    isRunning: true,
    currentTurnId: "t1",
    activity: { phase: "waiting-model", since: clock },
  };
  activity.started({ sessionId: "s1", turnId: "t1" });
  let snap = await activity.snapshot();
  let s1 = snap.tasks.find((item) => item.id === "s1");
  assert.equal(s1.state, "working");
  assert.equal(s1.key, undefined);
  assert.equal(s1.activityPhase, "waiting-model");
  assert.equal(s1.progress, undefined);

  // After 1500ms, tool execution record is surfaced safely (name + status only, no args/result).
  clock += 1600;
  host.messages = [
    {
      id: "tool-1",
      sessionId: "s1",
      turnId: "t1",
      role: "tool",
      toolName: "Read",
      toolStatus: "success",
      toolArgs: { path: "SECRET_PATH" },
      content: "SECRET_FILE_BODY",
      toolResult: { secret: "SECRET_RESULT" },
    },
  ];
  snap = await activity.snapshot();
  s1 = snap.tasks.find((item) => item.id === "s1");
  assert.equal(s1.lastTool.name, "Read");
  assert.equal(s1.lastTool.status, "success");
  assert.ok(!JSON.stringify(s1).includes("SECRET_"));

  // Pending plan approval marks even a non-running session as waiting (blocked red) with waitingKind="plan".
  clock += 1000;
  host.pendingPlans = [{ id: "p1", sessionId: "s2" }];
  snap = await activity.snapshot();
  const s2 = snap.tasks.find((item) => item.id === "s2");
  assert.equal(s2.state, "waiting");
  assert.equal(s2.waitingKind, "plan");

  // Running session entering planningState="awaiting_approval" also switches to waiting ("plan").
  clock += 1000;
  host.status = {
    sessionId: "s1",
    isRunning: true,
    currentTurnId: "t1",
    planningState: "awaiting_approval",
    pendingPlanId: "p2",
  };
  snap = await activity.snapshot();
  s1 = snap.tasks.find((item) => item.id === "s1");
  assert.equal(s1.state, "waiting");
  assert.equal(s1.waitingKind, "plan");
  assert.equal(snap.count, 0);
});

test("streaming assistant messages advance live snippet to latest paragraph and bump liveSeq", async (t) => {
  let clock = 80000;
  const host = {
    sessions: [
      { id: "a", title: "任务A", updatedAt: 70000 },
      { id: "b", title: "任务B", updatedAt: 69000 },
    ],
    running: ["a", "b"],
    statuses: {
      a: { sessionId: "a", isRunning: true, currentTurnId: "ta1" },
      b: { sessionId: "b", isRunning: true, currentTurnId: "tb1" },
    },
    messages: {
      a: [
        {
          id: "ma1",
          sessionId: "a",
          turnId: "ta1",
          role: "assistant",
          status: "streaming",
          content: "第一段：" + "长内容分析".repeat(30),
        },
      ],
      b: [],
    },
  };
  const activity = createActivity(
    {
      desktop: {
        invoke: async ({ operation, args }) => {
          if (operation === "session/list")
            return { sessions: host.sessions, runningSessionIds: host.running };
          if (operation === "plans/pending") return { plans: [] };
          if (operation === "agent/pendingInteractive")
            return { asks: [], permissions: [] };
          if (operation === "agent/getStatus")
            return { status: host.statuses[args[0]] };
          if (operation === "session/get")
            return { session: { id: args[0].id, messages: host.messages[args[0].id] || [] } };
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

  let snap = await activity.snapshot();
  let taskA = snap.tasks.find((item) => item.id === "a");
  assert.ok(taskA.progress.startsWith("…"));
  const firstSeq = taskA.liveSeq;

  // Paragraph 2 streams on the SAME message id "ma1" -> progress must move to paragraph 2!
  clock += 1600;
  host.messages.a[0].content += "\n\n第二段：已经定位到气泡同步原因并开始修复。";
  snap = await activity.snapshot();
  taskA = snap.tasks.find((item) => item.id === "a");
  assert.equal(taskA.progress, "第二段：已经定位到气泡同步原因并开始修复。");
  assert.ok(taskA.liveSeq > firstSeq);

  // Task B emits a newer update right after -> B's liveSeq exceeds A's liveSeq!
  clock += 1600;
  host.messages.b = [
    {
      id: "mb1",
      sessionId: "b",
      turnId: "tb1",
      role: "assistant",
      status: "streaming",
      content: "任务B正在执行回归测试。",
    },
  ];
  snap = await activity.snapshot();
  taskA = snap.tasks.find((item) => item.id === "a");
  const taskB = snap.tasks.find((item) => item.id === "b");
  assert.equal(taskB.progress, "任务B正在执行回归测试。");
  assert.ok(taskB.liveSeq > taskA.liveSeq);
});

test("exposes normalized pending asks and submits confirmed answers via agent/askTool/resolve", async (t) => {
  let clock = 90000;
  const resolvedCalls = [];
  const host = {
    sessions: [{ id: "s1", title: "需求确认", updatedAt: 85000 }],
    running: ["s1"],
    asks: [
      {
        requestId: "ask-1",
        sessionId: "s1",
        questions: [
          {
            question: "选择发布渠道？",
            options: ["本地打包", "正式发布"],
          },
          {
            question: "需要包含哪些附加项？",
            options: [
              { label: "更新日志", description: "生成 RELEASE-NOTES" },
              { label: "校验和", description: "生成 .sha256" },
            ],
            multiSelect: true,
          },
        ],
      },
    ],
    resolveError: null,
  };
  const activity = createActivity(
    {
      desktop: {
        invoke: async (req) => {
          if (req.operation === "session/list")
            return { sessions: host.sessions, runningSessionIds: host.running };
          if (req.operation === "plans/pending") return { plans: [] };
          if (req.operation === "agent/pendingInteractive")
            return { asks: host.asks, permissions: [] };
          if (req.operation === "agent/getStatus")
            return { status: { sessionId: "s1", isRunning: true, currentTurnId: "t1" } };
          if (req.operation === "agent/askTool/resolve") {
            resolvedCalls.push(req);
            if (host.resolveError) throw host.resolveError;
            host.asks = [];
            return { ok: true };
          }
          throw Error(req.operation);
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

  const snap = await activity.snapshot();
  assert.equal(snap.tasks[0].state, "waiting");
  assert.equal(snap.tasks[0].waitingKind, "ask");
  assert.equal(snap.tasks[0].pendingAsks.length, 1);
  assert.equal(snap.tasks[0].pendingAsks[0].questions.length, 2);
  assert.deepEqual(snap.tasks[0].pendingAsks[0].questions[0].options, [
    { label: "本地打包" },
    { label: "正式发布" },
  ]);
  assert.equal(snap.tasks[0].pendingAsks[0].questions[1].multiSelect, true);

  // Invalid inputs rejected before calling host
  assert.deepEqual(await activity.answerAsk("", "ask-1", [["本地打包"]]), {
    status: "invalid",
  });
  assert.deepEqual(await activity.answerAsk("s1", "ask-1", "bad"), {
    status: "invalid",
  });
  assert.equal(resolvedCalls.length, 0);

  // Denied consent returns "denied"
  host.resolveError = Object.assign(new Error("denied"), {
    code: "PERMISSION_DENIED",
  });
  assert.deepEqual(
    await activity.answerAsk("s1", "ask-1", [["本地打包"], ["更新日志", "校验和"]]),
    { status: "denied" },
  );

  // Expired ask returns "expired"
  host.resolveError = Object.assign(new Error("asktool request is no longer pending"), {
    errorCode: "ASKTOOL_NOT_FOUND",
  });
  assert.deepEqual(await activity.answerAsk("s1", "ask-1", [null, null]), {
    status: "expired",
  });

  // Successful answer passes confirm: true and clears waiting state
  host.resolveError = null;
  const okRes = await activity.answerAsk("s1", "ask-1", [
    [" 本地打包 "],
    ["更新日志", "更新日志", "校验和"],
  ]);
  assert.deepEqual(okRes, { status: "answered" });
  const lastCall = resolvedCalls.at(-1);
  assert.equal(lastCall.confirm, true);
  assert.deepEqual(lastCall.args, [
    {
      sessionId: "s1",
      requestId: "ask-1",
      answers: [["本地打包"], ["更新日志", "校验和"]],
    },
  ]);
  const after = await activity.snapshot();
  assert.equal(after.tasks[0].state, "working");
  assert.equal(after.tasks[0].pendingAsks, undefined);

  // Malformed/private ask entries without requestId are ignored safely
  assert.deepEqual(normalizePendingAsks([{ questions: ["private"] }], "s1"), []);
});

test("history requests high contentLimit, preserves long replies, strips host truncation markers, and closes unclosed fences", async () => {
  const { activity, host, calls } = fixture();
  const full5k = "第一段正文，包含完整输出内容。".repeat(250);
  const oversized = "A".repeat(19999) + "😀尾随文字";

  host.items = [
    message("a", "t1", "请给出详细实现", { id: "u1", role: "user" }),
    message("a", "t1", full5k, { id: "a1" }),
    message("a", "t2", "代码片段如下\n```js\nconst a = 1;\n\n[truncated for display; the full content remains in the transcript]", { id: "a2" }),
    message("a", "t3", "半截提示\n[truncated for display; the full content remains in the transcrip", { id: "a3" }),
    message("a", "t4", oversized, { id: "a4" }),
  ];
  host.running = ["a"];

  const res = await activity.history("a", 5);
  assert.equal(res.available, true);
  const getCall = calls.find(([op]) => op === "session/get");
  assert.ok(getCall && getCall[1]?.[0]?.contentLimit >= 16000);

  const flat = res.rounds.flatMap((r) => r.messages);
  const msg1 = flat.find((m) => m.id === "a1");
  const msg2 = flat.find((m) => m.id === "a2");
  const msg3 = flat.find((m) => m.id === "a3");
  const msg4 = flat.find((m) => m.id === "a4");

  assert.equal(msg1.content, full5k);
  assert.equal(msg1.truncated, undefined);

  assert.equal(msg2.truncated, true);
  assert.ok(!/truncated for display/i.test(msg2.content));
  assert.ok(msg2.content.endsWith("\n```"), "expected unclosed code fence to be closed cleanly");

  assert.equal(msg3.truncated, true);
  assert.equal(msg3.content, "半截提示");

  assert.equal(msg4.truncated, true);
  assert.ok(msg4.content.length <= 20000);
  assert.equal(msg4.content.includes("\uFFFD"), false);
  const lastCode = msg4.content.charCodeAt(msg4.content.length - 1);
  assert.ok(!(lastCode >= 0xd800 && lastCode <= 0xdbff), "must not split UTF-16 surrogate pairs");

  // Also ensure working progress snippet strips host truncation markers cleanly
  host.items = [
    {
      id: "w1",
      sessionId: "a",
      turnId: "tw",
      role: "assistant",
      status: "streaming",
      content: "正在检查状态\n\n[truncated for display; the full content remains in the transcript]",
    },
  ];
  const snap = await activity.snapshot();
  const taskA = snap.tasks.find((t) => t.id === "a");
  assert.ok(taskA);
  if (taskA.progress) {
    assert.ok(!/truncated for display/i.test(taskA.progress));
  }
});

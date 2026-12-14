const test = require("node:test");
const assert = require("node:assert/strict");
const { createActivity } = require("../lib/activity");
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise(setImmediate);
};
function fixture() {
  let clock = 100000;
  const host = {
    turn: "t1",
    running: true,
    text: "正在检查任务布局。",
    settings: { petPersona: { summaryStates: "all" } },
    calls: [],
    readDenied: false,
  };
  const pi = {
    plugin: {
      getSettings: async () => host.settings,
      setSettings: async (v) => Object.assign(host.settings, v),
    },
    models: { list: async () => [{ key: "test/small", isDefault: true }] },
    session: {
      listMessages: async () => {
        if (host.readDenied) throw Error("denied");
        return {};
      },
    },
    agent: {
      complete: async (req) => {
        host.calls.push(req);
        return host.reply ? host.reply(req) : { text: "正在检查任务布局" };
      },
    },
    desktop: {
      invoke: async ({ operation }) => {
        if (operation === "session/list")
          return {
            sessions: [{ id: "a", title: "宠物界面" }],
            runningSessionIds: host.running ? ["a"] : [],
          };
        if (operation === "agent/pendingInteractive")
          return { asks: [], permissions: [] };
        if (operation === "agent/getStatus")
          return {
            status: {
              sessionId: "a",
              isRunning: host.running,
              currentTurnId: host.turn,
            },
          };
        if (operation === "session/get")
          return {
            session: {
              id: "a",
              messages: [
                {
                  id: "old",
                  turnId: "old",
                  role: "assistant",
                  status: "complete",
                  content: "不能带到新轮的内容",
                },
                {
                  id: "m1",
                  turnId: host.turn,
                  role: "assistant",
                  status: "streaming",
                  content: host.text,
                  thinking: "秘密推理",
                },
              ],
            },
          };
        throw Error(operation);
      },
    },
  };
  const activity = createActivity(pi, () => clock);
  return {
    activity,
    host,
    tick: (ms = 16000) => {
      clock += ms;
    },
  };
}
test("public current-turn progress becomes a bounded summary and unchanged polls do not regenerate", async (t) => {
  const { activity, host, tick } = fixture();
  t.after(() => activity.close());
  await activity.snapshot();
  await flush();
  const task = (await activity.snapshot()).tasks[0];
  assert.equal(task.turnId, "t1");
  assert.equal(task.progress, "正在检查任务布局");
  assert.equal(task.summaryProgress, "正在检查任务布局");
  assert.equal(task.steps.length, 1);
  assert.equal(host.calls.length, 1);
  assert.ok(!JSON.stringify(host.calls).includes("秘密推理"));
  assert.ok(!JSON.stringify(host.calls).includes("不能带到新轮"));
  tick();
  await activity.snapshot();
  await flush();
  assert.equal(host.calls.length, 1);
});
test("late progress cannot replace a newer turn or completed task", async (t) => {
  const { activity, host, tick } = fixture();
  t.after(() => activity.close());
  const reply = Promise.withResolvers();
  host.reply = (req) =>
    req.messages[0].content.includes("检查测试结果")
      ? { text: "正在检查测试结果" }
      : reply.promise;
  await activity.snapshot();
  await flush();
  host.turn = "t2";
  host.text = "正在检查测试结果";
  tick();
  await activity.snapshot();
  reply.resolve({ text: "旧轮结果" });
  await flush();
  assert.notEqual((await activity.snapshot()).tasks[0].progress, "旧轮结果");
  host.running = false;
  host.settings.petSummaries = false;
  tick();
  await activity.settled({ sessionId: "a", turnId: "t2", reason: "completed" });
  assert.equal(
    (await activity.snapshot()).tasks.find((v) => v.key).state,
    "completed",
  );
});
test("missing or denied progress remains truthful and makes no model request", async (t) => {
  const { activity, host, tick } = fixture();
  t.after(() => activity.close());
  host.readDenied = true;
  await activity.snapshot();
  await flush();
  assert.equal(host.calls.length, 0);
  host.readDenied = false;
  host.text = "";
  tick();
  await activity.snapshot();
  await flush();
  assert.equal(host.calls.length, 0);
  assert.equal((await activity.snapshot()).tasks[0].progress, undefined);
});
test("disabling summaries during progress generation ignores its reply and retains the public update", async (t) => {
  const { activity, host } = fixture();
  t.after(() => activity.close());
  const reply = Promise.withResolvers();
  host.reply = () => reply.promise;
  await activity.snapshot();
  await flush();
  assert.equal(host.calls.length, 1);
  await activity.setSummaries(false);
  reply.resolve({ text: "不能再展示的模型结果" });
  await flush();
  assert.equal(
    (await activity.snapshot()).tasks[0].progress,
    "正在检查任务布局。",
  );
});

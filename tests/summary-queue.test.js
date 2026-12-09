const test = require("node:test");
const assert = require("node:assert/strict");
const { createSummaryQueue } = require("../lib/summary-queue");
const flush = async () => {
  for (let i = 0; i < 4; i++) await new Promise(setImmediate);
};
test("progress is limited globally and completion can pass a waiting progress job", async (t) => {
  let clock = 0;
  const calls = [];
  const queue = createSummaryQueue(() => clock);
  t.after(() => queue.close());
  await queue.add(
    "progress",
    () => true,
    () => calls.push("p1"),
  );
  const next = queue.add(
    "progress",
    () => true,
    () => calls.push("p2"),
  );
  await queue.add(
    "completion",
    () => true,
    () => calls.push("done"),
  );
  assert.deepEqual(calls, ["p1", "done"]);
  clock = 15000;
  queue.pump();
  await next;
  assert.deepEqual(calls, ["p1", "done", "p2"]);
  for (let i = 0; i < 5; i++)
    await queue.add(
      "completion",
      () => true,
      () => calls.push("done"),
    );
  const blocked = queue.add(
    "completion",
    () => true,
    () => calls.push("later"),
  );
  await flush();
  assert.equal(calls.length, 8);
  clock = 60001;
  queue.pump();
  await blocked;
  assert.equal(calls.length, 9);
});
test("four progress requests exhaust the minute budget while completion keeps its reserved capacity", async (t) => {
  let clock = 0,
    progress = 0,
    completion = 0;
  const queue = createSummaryQueue(() => clock);
  t.after(() => queue.close());
  for (let i = 0; i < 4; i++) {
    clock = i * 15000;
    await queue.add(
      "progress",
      () => true,
      () => progress++,
    );
  }
  clock = 59999;
  let valid = true;
  const fifth = queue.add(
    "progress",
    () => valid,
    () => progress++,
  );
  await queue.add(
    "completion",
    () => true,
    () => completion++,
  );
  assert.equal(progress, 4);
  assert.equal(completion, 1);
  valid = false;
  queue.pump();
  await fifth;
  clock = 60001;
  queue.pump();
  await flush();
  assert.equal(progress, 4);
});

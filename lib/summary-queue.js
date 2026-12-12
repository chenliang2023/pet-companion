// One budget for completion and progress requests across every session.
const MAX_LINGERING_JOBS = 2;

function createSummaryQueue(now = Date.now, options = {}) {
  const timeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs > 0
      ? options.timeoutMs
      : 20000;
  const jobs = [];
  const controllers = new Set();
  const activeTimers = new Set();
  let used = [],
    progress = [],
    timer,
    busy = false,
    lingering = 0,
    closed = false;

  function pump() {
    clearTimeout(timer);
    if (closed || busy || lingering >= MAX_LINGERING_JOBS) return;
    for (let i = jobs.length - 1; i >= 0; i--) {
      if (!jobs[i].current()) jobs.splice(i, 1)[0].resolve(undefined);
    }
    used = used.filter((at) => now() - at < 60000);
    progress = progress.filter((at) => now() - at < 60000);
    jobs.sort((a, b) => (a.kind === "progress") - (b.kind === "progress"));
    const job = jobs[0];
    if (!job) return;
    const delay = Math.max(
      0,
      used.length >= 8 ? used[0] + 60010 - now() : 0,
      job.kind === "progress" && progress.length >= 4
        ? progress[0] + 60010 - now()
        : 0,
      job.kind === "progress" && progress.length
        ? progress.at(-1) + 15000 - now()
        : 0,
    );
    if (delay) {
      timer = setTimeout(pump, delay);
      timer.unref?.();
      return;
    }
    jobs.shift();
    busy = true;
    used.push(now());
    if (job.kind === "progress") progress.push(now());
    const controller =
      typeof AbortController === "function" ? new AbortController() : null;
    if (controller) controllers.add(controller);
    let settled = false;
    let timedOut = false;
    let timeout;
    const execution = Promise.resolve().then(() =>
      job.run(controller?.signal),
    );
    // Always observe the underlying run so late rejections never escape and lingering count is released.
    execution
      .then(
        () => {},
        () => {},
      )
      .finally(() => {
        if (controller) controllers.delete(controller);
        if (timedOut) {
          lingering = Math.max(0, lingering - 1);
          pump();
        }
      });
    Promise.race([
      execution,
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          if (settled) return;
          timedOut = true;
          lingering++;
          try {
            controller?.abort();
          } catch {
            /* ignore abort errors */
          }
          reject(new Error("Summary timeout"));
        }, timeoutMs);
        activeTimers.add(timeout);
      }),
    ])
      .then(
        (value) => {
          settled = true;
          job.resolve(job.current() ? value : undefined);
        },
        (error) => {
          settled = true;
          job.reject(error);
        },
      )
      .finally(() => {
        clearTimeout(timeout);
        activeTimers.delete(timeout);
        busy = false;
        pump();
      });
  }
  return {
    add(kind, current, run) {
      if (closed || !current()) return Promise.resolve(undefined);
      return new Promise((resolve, reject) => {
        jobs.push({ kind, current, run, resolve, reject });
        pump();
      });
    },
    pump,
    close() {
      closed = true;
      clearTimeout(timer);
      for (const t of activeTimers) clearTimeout(t);
      activeTimers.clear();
      for (const controller of controllers) {
        try {
          controller.abort();
        } catch {
          /* ignore */
        }
      }
      controllers.clear();
      for (const job of jobs.splice(0)) job.resolve(undefined);
    },
  };
}
module.exports = { createSummaryQueue };

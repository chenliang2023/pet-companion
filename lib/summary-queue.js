// One budget for completion and progress requests across every session.
function createSummaryQueue(now = Date.now) {
  const jobs = [];
  let used = [],
    progress = [],
    timer,
    busy = false,
    closed = false;
  function pump() {
    clearTimeout(timer);
    if (closed || busy) return;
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
    let timeout;
    Promise.race([
      Promise.resolve().then(job.run),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Summary timeout")), 20000);
        timeout.unref?.();
      }),
    ])
      .then(
        (value) => job.resolve(job.current() ? value : undefined),
        job.reject,
      )
      .finally(() => {
        clearTimeout(timeout);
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
      for (const job of jobs.splice(0)) job.resolve(undefined);
    },
  };
}
module.exports = { createSummaryQueue };

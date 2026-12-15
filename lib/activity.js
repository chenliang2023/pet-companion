const { randomUUID } = require("node:crypto");

const { setTimeout: sleep } = require("node:timers/promises");
const { createSummaryQueue } = require("./summary-queue");
const {
  normalizePersonaSettings,
  validatePersonaSettings,
  buildSummarySystemPrompt,
} = require("./pet-persona");

const SEND_LIMIT = 2000;
const DEFAULT_HISTORY_ROUNDS = 3;
const MAX_HISTORY_ROUNDS = 10;
const MAX_HIDDEN_SESSIONS = 200;
const MAX_PENDING_ASKS = 5;
const HISTORY_REQUEST_CONTENT_LIMIT = 16000;
const HISTORY_MAX_CHARS = 20000;
const HOST_TRUNCATED_MARKER_RE = /\s*\[truncated for display;[^\]]*(?:\]|$)\s*$/i;
const MAX_ASK_QUESTIONS = 20;
const MAX_ASK_OPTIONS = 20;
const ACTIVE_CACHE_TTL_MS = 900;
const IDLE_CACHE_TTL_MS = 2200;
const PROGRESS_READ_TTL_MS = 1500;
const MODELS_CACHE_TTL_MS = 15000;
const STALE_GRACE_MS = 15000;
const MAX_TRANSIENT_FAILURES = 2;
const MAX_LOCAL_ACTIVITY_ENTRIES = 512;
const HOST_FAST_TIMEOUT_MS = 6000;
const HOST_DETAIL_TIMEOUT_MS = 8000;
const HOST_MUTATE_TIMEOUT_MS = 12000;
const SUMMARY_BATCH_TIMEOUT_MS = 45000;

function summaryCharLimit(persona, kind) {
  const isLong =
    persona?.summaryStyle === "detailed" || persona?.summaryStyle === "custom";
  if (kind === "completed") return isLong ? 800 : 400;
  if (kind === "error") return isLong ? 320 : 240;
  return isLong ? 260 : 140;
}

function cleanModelSummary(raw, maxLen, preserveNewlines = false) {
  if (typeof raw !== "string") return "";
  const normalized = preserveNewlines
    ? raw.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim()
    : raw.replace(/\s+/g, " ").trim();
  return normalized.slice(0, maxLen);
}

function normalizePendingAsks(asks, sessionId) {
  if (!Array.isArray(asks) || !asks.length) return [];
  const normalized = [];
  for (const raw of asks) {
    if (!raw || typeof raw !== "object") continue;
    const requestId =
      typeof raw.requestId === "string" ? raw.requestId.trim() : "";
    if (!requestId || !Array.isArray(raw.questions)) continue;
    const questions = [];
    for (const q of raw.questions) {
      if (!q || typeof q !== "object") continue;
      const question =
        typeof q.question === "string" ? q.question.trim().slice(0, 400) : "";
      if (!question || !Array.isArray(q.options)) continue;
      const options = [];
      const seenLabels = new Set();
      for (const opt of q.options) {
        let label = "";
        let description = "";
        if (typeof opt === "string") {
          label = opt.trim().slice(0, 200);
        } else if (opt && typeof opt === "object") {
          label =
            typeof opt.label === "string"
              ? opt.label.trim().slice(0, 200)
              : "";
          description =
            typeof opt.description === "string"
              ? opt.description.trim().slice(0, 240)
              : "";
        }
        if (!label || seenLabels.has(label)) continue;
        seenLabels.add(label);
        options.push(description ? { label, description } : { label });
        if (options.length >= MAX_ASK_OPTIONS) break;
      }
      if (!options.length) continue;
      questions.push({
        question,
        options,
        multiSelect: q.multiSelect === true,
      });
      if (questions.length >= MAX_ASK_QUESTIONS) break;
    }
    if (!questions.length) continue;
    normalized.push({
      requestId,
      sessionId:
        typeof raw.sessionId === "string" && raw.sessionId.trim()
          ? raw.sessionId.trim()
          : sessionId,
      questions,
    });
    if (normalized.length >= MAX_PENDING_ASKS) break;
  }
  return normalized;
}

function normalizeHiddenSessions(value) {
  if (!Array.isArray(value)) return [];
  const deduped = new Map();
  for (const item of value) {
    if (typeof item === "string" && item.trim()) {
      const id = item.trim();
      deduped.set(id, { id, title: "已隐藏会话", hiddenAt: 0 });
    } else if (item && typeof item === "object" && typeof item.id === "string" && item.id.trim()) {
      const id = item.id.trim();
      deduped.set(id, {
        id,
        title: String(item.title || "已隐藏会话").slice(0, 160),
        hiddenAt: parseTimestamp(item.hiddenAt) || 0,
      });
    }
  }
  return [...deduped.values()].slice(-MAX_HIDDEN_SESSIONS);
}

function parseTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 1e11 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric < 1e11 ? numeric * 1000 : numeric;
    }
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function isArchivedSession(row) {
  if (!row || typeof row !== "object") return true;
  if (
    row.archived === true ||
    row.archived === 1 ||
    row.isArchived === true ||
    row.isArchived === 1 ||
    row.is_archived === true ||
    row.is_archived === 1 ||
    row.deleted === true ||
    row.deleted === 1 ||
    row.isDeleted === true ||
    row.isDeleted === 1 ||
    row.is_deleted === true ||
    row.is_deleted === 1
  )
    return true;
  for (const field of [
    row.archivedAt,
    row.archived_at,
    row.deletedAt,
    row.deleted_at,
  ]) {
    if (parseTimestamp(field) > 0) return true;
    if (typeof field === "string" && field.trim().length > 0) return true;
  }
  const status =
    typeof row.status === "string" ? row.status.trim().toLowerCase() : "";
  const rowState =
    typeof row.state === "string" ? row.state.trim().toLowerCase() : "";
  if (
    status === "archived" ||
    status === "deleted" ||
    status === "trashed" ||
    rowState === "archived" ||
    rowState === "deleted" ||
    rowState === "trashed"
  )
    return true;
  return false;
}

function extractSessionActivityAt(row) {
  if (!row || typeof row !== "object") return 0;
  const candidates = [
    row.lastMessageAt,
    row.last_message_at,
    row.lastActivityAt,
    row.last_activity_at,
    row.updatedAt,
    row.updated_at,
    row.modifiedAt,
    row.modified_at,
    row.lastUsedAt,
    row.last_used_at,
    row.createdAt,
    row.created_at,
  ];
  for (const candidate of candidates) {
    const ts = parseTimestamp(candidate);
    if (ts > 0) return ts;
  }
  return 0;
}

function turnExcerpt(messages, turnId) {
  if (!Array.isArray(messages) || !turnId) return "";
  const rows = messages.filter(
    (item) =>
      item?.turnId === turnId &&
      item.status === "complete" &&
      !item.isError &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string" &&
      item.content.trim(),
  );
  if (!rows.some((item) => item.role === "assistant")) return "";
  return rows
    .map((item) => `${item.role}: ${item.content.slice(0, 2400)}`)
    .join("\n")
    .slice(-6000);
}

function extractTurnUserGoal(messages, turnId, sessionId, maxChars = 240) {
  if (!Array.isArray(messages) || !turnId) return "";
  const userRows = messages.filter(
    (item) =>
      item &&
      item.turnId === turnId &&
      (!item.sessionId || item.sessionId === sessionId) &&
      item.role === "user" &&
      !item.isError &&
      typeof item.content === "string" &&
      item.content.trim(),
  );
  if (!userRows.length) return "";
  const text = userRows
    .map((item) => item.content.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
  if (!text) return "";
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1)}…`;
}

function sanitizeHistoryContent(raw, maxChars = HISTORY_MAX_CHARS) {
  let text = String(raw || "").trim();
  let truncated = false;
  if (HOST_TRUNCATED_MARKER_RE.test(text)) {
    truncated = true;
    text = text.replace(HOST_TRUNCATED_MARKER_RE, "").trimEnd();
  }
  if (text.length > maxChars) {
    truncated = true;
    let end = maxChars;
    if (
      end > 0 &&
      text.charCodeAt(end - 1) >= 0xd800 &&
      text.charCodeAt(end - 1) <= 0xdbff
    ) {
      end -= 1;
    }
    const softBreak = Math.max(text.lastIndexOf("\n", end), text.lastIndexOf(" ", end));
    if (softBreak > end - 120) end = softBreak;
    text = text.slice(0, end).trimEnd();
  }
  if (truncated && text) {
    let openFence = null;
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(```+|~~~+)/.exec(line);
      if (!m) continue;
      const marker = m[1][0].repeat(3);
      if (!openFence) openFence = marker;
      else if (openFence === marker) openFence = null;
    }
    if (openFence) {
      text = `${text}\n${openFence}`;
    }
  }
  return { content: text, truncated };
}

function extractRecentTurns(
  messages,
  sessionId,
  maxRounds = DEFAULT_HISTORY_ROUNDS,
) {
  if (!Array.isArray(messages)) return [];
  const limit = Math.max(
    1,
    Math.min(
      MAX_HISTORY_ROUNDS,
      typeof maxRounds === "number" && Number.isFinite(maxRounds)
        ? Math.round(maxRounds)
        : DEFAULT_HISTORY_ROUNDS,
    ),
  );
  const publicMessages = messages.filter(
    (item) =>
      item &&
      (!item.sessionId || item.sessionId === sessionId) &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string" &&
      item.content.trim().length > 0 &&
      (item.status === undefined ||
        item.status === "complete" ||
        item.status === "streaming"),
  );
  const rounds = [];
  for (let i = 0; i < publicMessages.length; i++) {
    const item = publicMessages[i];
    const { content, truncated } = sanitizeHistoryContent(item.content);
    if (!content) continue;
    const entry = {
      id: typeof item.id === "string" && item.id ? item.id : `msg-${i}`,
      role: item.role,
      content,
      ...(truncated ? { truncated: true } : {}),
      status: item.status === "streaming" ? "streaming" : "complete",
      isError: item.isError === true,
      at:
        parseTimestamp(
          item.createdAt ?? item.created_at ?? item.timestamp ?? item.at,
        ) || null,
    };
    const turnId =
      typeof item.turnId === "string" && item.turnId.trim()
        ? item.turnId.trim()
        : null;
    const current = rounds.at(-1);
    if (entry.role === "user") {
      if (
        current &&
        turnId &&
        current.turnId === turnId &&
        !current.messages.some((m) => m.role === "assistant")
      ) {
        current.messages.push(entry);
      } else {
        rounds.push({ turnId, messages: [entry] });
      }
    } else if (
      current &&
      (!turnId ||
        !current.turnId ||
        current.turnId === turnId ||
        !current.messages.some((m) => m.role === "assistant"))
    ) {
      if (turnId && !current.turnId) current.turnId = turnId;
      current.messages.push(entry);
    } else {
      rounds.push({ turnId, messages: [entry] });
    }
  }
  return rounds.slice(-limit);
}

const THINKING = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
function readyModels(models) {
  return (Array.isArray(models) ? models : [])
    .filter(
      (model) => typeof model?.key === "string" && model.key.includes("/"),
    )
    .map((model) => ({
      key: model.key,
      label: model.label || model.name || model.key,
      isDefault: model.isDefault === true,
      thinkingLevels: THINKING.filter((level) =>
        model.thinkingLevels?.includes(level),
      ),
    }));
}

function latestProgressSnippet(rawText, maxChars = 140) {
  const normalized = String(rawText || "")
    .replace(HOST_TRUNCATED_MARKER_RE, "")
    .trim();
  if (!normalized) return "";
  const blocks = normalized
    .split(/\n{2,}/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const focus = blocks.at(-1) || normalized.replace(/\s+/g, " ");
  if (focus.length <= maxChars) return focus;
  return "…" + focus.slice(-(maxChars - 1)).trimStart();
}

function createActivity(pi, now = Date.now, options = {}) {
  const fastTimeoutMs =
    typeof options.fastTimeoutMs === "number" && options.fastTimeoutMs > 0
      ? options.fastTimeoutMs
      : HOST_FAST_TIMEOUT_MS;
  const detailTimeoutMs =
    typeof options.detailTimeoutMs === "number" && options.detailTimeoutMs > 0
      ? options.detailTimeoutMs
      : HOST_DETAIL_TIMEOUT_MS;
  const mutateTimeoutMs =
    typeof options.mutateTimeoutMs === "number" && options.mutateTimeoutMs > 0
      ? options.mutateTimeoutMs
      : HOST_MUTATE_TIMEOUT_MS;
  const results = new Map();
  const seen = new Set();
  const sending = new Set();
  const answering = new Set();
  const live = new Map();
  const waitingMeta = new Map();
  const archivedIds = new Set();
  const localActivityAt = new Map();
  const activeTimers = new Set();
  const summaryQueue = createSummaryQueue(now, options.summaryQueue);
  let cache = null;
  let lastGoodData = null;
  let lastGoodAt = -Infinity;
  let consecutiveFailures = 0;
  let progressModelsCache = null;
  let progressModelsPending = null;
  let refresh = null;
  let open = true;
  let summaryRevision = 0;
  let liveSeq = 0;
  const nextSeq = () => ++liveSeq;

  const timed = (promise, ms, label) => {
    if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve(promise);
    let timer;
    let cancel;
    return new Promise((resolve, reject) => {
      cancel = () => {
        clearTimeout(timer);
        reject(Object.assign(new Error(`${label} aborted`), { code: "ABORTED" }));
      };
      activeTimers.add(cancel);
      timer = setTimeout(() => {
        reject(
          Object.assign(new Error(`${label} timed out`), { code: "TIMEOUT" }),
        );
      }, ms);
      Promise.resolve(promise).then(resolve, reject);
    }).finally(() => {
      clearTimeout(timer);
      activeTimers.delete(cancel);
    });
  };

  const invoke = (operation, ...args) =>
    timed(
      pi.desktop.invoke({ operation, args }),
      operation === "session/get" ? detailTimeoutMs : fastTimeoutMs,
      operation,
    );

  const readPluginSettings = () =>
    timed(
      pi.plugin.getSettings(),
      fastTimeoutMs,
      "plugin.getSettings",
    );

  async function getProgressModels() {
    if (
      progressModelsCache &&
      now() - progressModelsCache.at < MODELS_CACHE_TTL_MS
    ) {
      return progressModelsCache.models;
    }
    if (!progressModelsPending) {
      progressModelsPending = timed(
        pi.models.list(),
        fastTimeoutMs,
        "models.list",
      )
        .then((listed) => {
          const models = readyModels(listed);
          progressModelsCache = { models, at: now() };
          return models;
        })
        .catch(() => progressModelsCache?.models || [])
        .finally(() => {
          progressModelsPending = null;
        });
    }
    return progressModelsPending;
  }

  function bumpActivity(sessionId, timestamp = now()) {
    if (!sessionId || typeof timestamp !== "number" || !Number.isFinite(timestamp))
      return;
    const prev = localActivityAt.get(sessionId) || 0;
    if (timestamp > prev) {
      localActivityAt.delete(sessionId);
      localActivityAt.set(sessionId, timestamp);
      if (localActivityAt.size > MAX_LOCAL_ACTIVITY_ENTRIES) {
        const overflow = localActivityAt.size - Math.floor(MAX_LOCAL_ACTIVITY_ENTRIES * 0.75);
        let removed = 0;
        for (const key of localActivityAt.keys()) {
          if (live.has(key) || waitingMeta.has(key)) continue;
          localActivityAt.delete(key);
          if (++removed >= overflow) break;
        }
      }
    }
  }

  function clearSessionResults(sessionId) {
    for (const [key, record] of results.entries()) {
      if (record.id === sessionId) results.delete(key);
    }
  }

  function latestResultForSession(sessionId) {
    let latest = null;
    for (const record of results.values()) {
      if (record.id !== sessionId) continue;
      if (
        !latest ||
        (record.settledAt || 0) >= (latest.settledAt || 0)
      ) {
        latest = record;
      }
    }
    return latest;
  }

  async function readProgress(task, prefetchedSettings = null) {
    try {
      const tracked = live.get(task.id);
      if (tracked) tracked.state = task.state;
      const { status } = await invoke("agent/getStatus", task.id);
      if (!open) return;
      if (
        status?.planningState === "awaiting_approval" ||
        (typeof status?.pendingPlanId === "string" && status.pendingPlanId.trim())
      ) {
        task.state = "waiting";
        task.waitingKind = "plan";
      }
      const turnId = status?.currentTurnId;
      if (
        status?.isRunning !== true ||
        typeof turnId !== "string" ||
        !turnId ||
        (status.sessionId && status.sessionId !== task.id)
      ) {
        live.delete(task.id);
        return;
      }
      if (seen.has(JSON.stringify([task.id, turnId]))) return;
      // A brand-new active turn supersedes any un-dismissed result from an older turn.
      clearSessionResults(task.id);
      let record = live.get(task.id);
      if (record?.turnId !== turnId) {
        const observedAt = now();
        record = {
          turnId,
          observedAt,
          steps: [],
          readAt: -Infinity,
          revision: 0,
          activityPhase: null,
          activityAt: 0,
          lastTool: null,
          lastToolAt: 0,
          seenToolStates: new Map(),
          userGoal: "",
          summaryProgress: null,
          summaryProgressAt: 0,
          pendingBatchCount: 0,
          pendingBatchTools: [],
          pendingBatchStartedAt: 0,
          lastBatchEventSig: null,
          liveSeq: nextSeq(),
        };
        live.set(task.id, record);
        bumpActivity(task.id, observedAt);
      }
      record.state = task.state;
      const phase =
        typeof status?.activity?.phase === "string" &&
        status.activity.phase.trim()
          ? status.activity.phase.trim()
          : null;
      if (record.activityPhase !== phase) {
        record.activityPhase = phase;
        record.activityAt = phase ? now() : 0;
        if (phase) {
          record.liveSeq = nextSeq();
          bumpActivity(task.id, record.activityAt);
        }
      }
      if (task.state !== "working") return;
      if (now() - record.readAt < PROGRESS_READ_TTL_MS) return;
      record.readAt = now();
      const revision = summaryRevision;
      const current = () =>
        open &&
        live.get(task.id) === record &&
        summaryRevision === revision &&
        record.state === "working";
      await timed(
        pi.session.listMessages({
          sessionId: task.id,
          limit: 1,
          contentLimit: 1,
        }),
        detailTimeoutMs,
        "session.listMessages",
      );
      if (!current()) return;
      const { session } = await invoke("session/get", {
        id: task.id,
        messageLimit: 16,
        contentLimit: 1600,
      });
      if (!current() || session?.id !== task.id) return;
      const turnUserGoal = extractTurnUserGoal(
        session.messages,
        turnId,
        task.id,
      );
      if (turnUserGoal) record.userGoal = turnUserGoal;
      const toolMessages = (session.messages || []).filter(
        (item) =>
          item.turnId === turnId &&
          (!item.sessionId || item.sessionId === task.id) &&
          item.role === "tool" &&
          typeof item.toolName === "string" &&
          item.toolName.trim(),
      );
      const newlyChangedTools = [];
      for (let i = 0; i < toolMessages.length; i++) {
        const toolItem = toolMessages[i];
        const toolId =
          typeof toolItem.id === "string" && toolItem.id
            ? toolItem.id
            : `${toolItem.toolName}:${i + 1}`;
        const toolStatus =
          toolItem.isError === true || toolItem.toolStatus === "error"
            ? "error"
            : "success";
        if (record.seenToolStates.get(toolId) !== toolStatus) {
          record.seenToolStates.set(toolId, toolStatus);
          newlyChangedTools.push({
            id: toolId,
            name: toolItem.toolName.trim().slice(0, 48),
            status: toolStatus,
          });
        }
      }
      const toolChanged = newlyChangedTools.length > 0;
      const latestTool = toolMessages.at(-1);
      if (latestTool) {
        const toolId =
          typeof latestTool.id === "string" && latestTool.id
            ? latestTool.id
            : `${latestTool.toolName}:${toolMessages.length}`;
        const toolStatus =
          latestTool.isError === true || latestTool.toolStatus === "error"
            ? "error"
            : "success";
        if (
          record.lastTool?.id !== toolId ||
          record.lastTool?.status !== toolStatus
        ) {
          const toolAt =
            parseTimestamp(
              latestTool.toolCompletedAt ??
                latestTool.createdAt ??
                latestTool.created_at,
            ) || now();
          record.lastTool = {
            id: toolId,
            name: latestTool.toolName.trim().slice(0, 48),
            status: toolStatus,
            at: toolAt,
          };
          record.lastToolAt = now();
          record.liveSeq = nextSeq();
          bumpActivity(task.id, record.lastToolAt);
        }
      }
      const messages = (session.messages || []).filter(
        (item) =>
          item.turnId === turnId &&
          (!item.sessionId || item.sessionId === task.id) &&
          item.role === "assistant" &&
          !item.isError &&
          ["streaming", "complete"].includes(item.status) &&
          typeof item.content === "string" &&
          item.content.trim(),
      );
      const latest = messages.at(-1);
      const text = latest ? latest.content.trim().slice(-1600) : "";
      const textChanged = Boolean(latest && record.source !== text);
      let stepId = null;
      if (textChanged) {
        record.source = text;
        record.revision += 1;
        stepId = latest.id || `message-${messages.length}`;
        const progressAt = now();
        const step = {
          id: stepId,
          text: latestProgressSnippet(text, 140),
          at: progressAt,
        };
        const previous = record.steps.findIndex((item) => item.id === stepId);
        if (previous >= 0)
          record.steps[previous] = { ...step, at: record.steps[previous].at };
        else record.steps.push(step);
        record.steps = record.steps.slice(-12);
        record.progress = step.text;
        record.progressAt = progressAt;
        record.progressSource = "message";
        record.liveSeq = nextSeq();
        bumpActivity(task.id, progressAt);
      }
      if (!record.source && !record.lastTool) return;
      const batchTimedOut =
        record.pendingBatchCount > 0 &&
        now() - record.pendingBatchStartedAt >= SUMMARY_BATCH_TIMEOUT_MS;
      if (!textChanged && !toolChanged && !batchTimedOut) return;
      const settings =
        prefetchedSettings && typeof prefetchedSettings === "object"
          ? prefetchedSettings
          : await readPluginSettings().catch(() => ({}));
      if (!current() || settings?.petSummaries === false) return;
      if (settings?.petWidget?.bubbleScope === "quiet") return;
      const persona = normalizePersonaSettings(settings?.petPersona);
      if (persona.summaryStates !== "all" && persona.summaryStates !== "batched")
        return;

      const baseEventSig = JSON.stringify([
        record.source || "",
        record.lastTool?.id || "",
        record.lastTool?.status || "",
        toolMessages.length,
        newlyChangedTools.map((item) => `${item.id}:${item.status}`).join("|"),
      ]);
      const recentSteps = record.steps
        .slice(-3)
        .map((item) => item.text)
        .filter(Boolean);
      const previousSummary = record.summaryProgress || null;

      let systemPrompt;
      let userPayload;
      let nextSignal;

      if (persona.summaryStates === "batched") {
        const stepDelta = newlyChangedTools.length + (textChanged ? 1 : 0);
        if (stepDelta > 0 && record.lastBatchEventSig !== baseEventSig) {
          record.lastBatchEventSig = baseEventSig;
          if (record.pendingBatchCount === 0) {
            record.pendingBatchStartedAt = now();
          }
          record.pendingBatchCount += stepDelta;
          for (const item of newlyChangedTools) {
            record.pendingBatchTools.push({
              name: item.name,
              status: item.status,
            });
          }
          record.pendingBatchTools = record.pendingBatchTools.slice(-8);
        }
        const readyByCount = record.pendingBatchCount >= persona.summaryBatchSize;
        const readyByTimeout =
          record.pendingBatchCount > 0 &&
          now() - record.pendingBatchStartedAt >= SUMMARY_BATCH_TIMEOUT_MS;
        if (!readyByCount && !readyByTimeout) return;

        const batchCount = record.pendingBatchCount;
        const recentTools = record.pendingBatchTools.map((item) => ({ ...item }));
        record.pendingBatchCount = 0;
        record.pendingBatchTools = [];
        record.pendingBatchStartedAt = 0;

        nextSignal = JSON.stringify([
          "batched",
          baseEventSig,
          batchCount,
          recentTools.length,
          persona.preset,
          persona.callName,
          persona.summaryStyle,
          persona.emojiMode,
          persona.customPrompt,
        ]);
        const isMultiStepBatch = batchCount > 1 || persona.summaryBatchSize > 1;
        systemPrompt = buildSummarySystemPrompt(persona, "working", {
          batched: isMultiStepBatch,
        });
        userPayload = {
          state: "working",
          batched: isMultiStepBatch,
          batchCount,
          task: task.title,
          ...(record.userGoal ? { userGoal: record.userGoal } : {}),
          activityPhase: record.activityPhase || null,
          lastTool: record.lastTool
            ? {
                name: record.lastTool.name,
                status: record.lastTool.status,
              }
            : null,
          recentTools,
          ...(recentSteps.length ? { recentSteps } : {}),
          ...(previousSummary ? { previousSummary } : {}),
          latestPublicMessage: record.source || "",
        };
      } else {
        if (!textChanged && !toolChanged) return;
        nextSignal = JSON.stringify([
          baseEventSig,
          persona.preset,
          persona.callName,
          persona.summaryStyle,
          persona.emojiMode,
          persona.customPrompt,
        ]);
        if (record.summarySignal === nextSignal) return;
        systemPrompt = buildSummarySystemPrompt(persona, "working");
        userPayload = {
          state: "working",
          task: task.title,
          ...(record.userGoal ? { userGoal: record.userGoal } : {}),
          activityPhase: record.activityPhase || null,
          lastTool: record.lastTool
            ? {
                name: record.lastTool.name,
                status: record.lastTool.status,
              }
            : null,
          ...(recentSteps.length ? { recentSteps } : {}),
          ...(previousSummary ? { previousSummary } : {}),
          latestPublicMessage: record.source || "",
        };
      }

      const models = await getProgressModels();
      const model =
        models.find((item) => item.key === settings?.petSummaryModel) ||
        models.find((item) => item.isDefault) ||
        models[0];
      if (!model) return;
      record.summarySignal = nextSignal;
      const version = record.revision;
      const valid = () =>
        current() &&
        record.revision === version &&
        record.summarySignal === nextSignal;
      const maxSummaryLen = summaryCharLimit(persona, "working");
      void summaryQueue
        .add("progress", valid, () =>
          pi.agent.complete({
            modelKey: model.key,
            ...(model.thinkingLevels.includes("off")
              ? { thinkingLevel: "off" }
              : {}),
            system: systemPrompt,
            messages: [
              {
                role: "user",
                content: JSON.stringify(userPayload),
              },
            ],
          }),
        )
        .then((answer) => {
          if (!valid()) return;
          const summary = cleanModelSummary(answer?.text, maxSummaryLen, false);
          if (!summary) return;
          const summarizedAt = now();
          record.progress = summary;
          record.progressAt = summarizedAt;
          record.progressSource = "summary";
          record.summaryProgress = summary;
          record.summaryProgressAt = summarizedAt;
          record.liveSeq = nextSeq();
          if (stepId) {
            const existing = record.steps.find((item) => item.id === stepId);
            if (existing) existing.text = summary;
          } else if (record.lastTool) {
            const toolStepId = `tool:${record.lastTool.id}`;
            const existing = record.steps.find(
              (item) => item.id === toolStepId,
            );
            if (existing) existing.text = summary;
            else {
              record.steps.push({
                id: toolStepId,
                text: summary,
                at: summarizedAt,
              });
              record.steps = record.steps.slice(-12);
            }
          } else {
            record.steps.push({
              id: `batch:${summarizedAt}`,
              text: summary,
              at: summarizedAt,
            });
            record.steps = record.steps.slice(-12);
          }
        })
        .catch(() => {});
    } catch {
      /* Missing host coverage never becomes invented progress. */
    }
  }

  async function loadSessions(prefetchedSettings = null) {
    const [list, settings, pendingPlans] = await Promise.all([
      invoke("session/list"),
      prefetchedSettings && typeof prefetchedSettings === "object"
        ? Promise.resolve(prefetchedSettings)
        : readPluginSettings().catch(() => ({})),
      invoke("plans/pending", {}).catch(() => null),
    ]);
    if (
      !Array.isArray(list?.sessions) ||
      !Array.isArray(list.runningSessionIds) ||
      !list.runningSessionIds.every((id) => typeof id === "string") ||
      !list.sessions.every((row) => typeof row?.id === "string" && row.id)
    )
      throw new Error("Invalid session snapshot");
    const hiddenSet = new Set(
      normalizeHiddenSessions(settings?.petHiddenSessions).map((item) => item.id),
    );
    const pendingPlanSessionIds = new Set(
      (Array.isArray(pendingPlans?.plans) ? pendingPlans.plans : [])
        .map((plan) => (typeof plan?.sessionId === "string" ? plan.sessionId : ""))
        .filter(Boolean),
    );
    const running = new Set(list.runningSessionIds);
    const allRows = [
      ...new Map(list.sessions.map((row) => [row.id, row])).values(),
    ];
    archivedIds.clear();
    const visibleRows = [];
    for (const row of allRows) {
      if (isArchivedSession(row) || hiddenSet.has(row.id)) {
        archivedIds.add(row.id);
        clearSessionResults(row.id);
        live.delete(row.id);
        continue;
      }
      visibleRows.push(row);
    }
    const complete = [...running].every((id) =>
      allRows.some((row) => row.id === id),
    );
    const tasks = visibleRows.map((row, index) => ({
      id: row.id,
      title: String(row.title || "未命名会话").slice(0, 160),
      modelKey: typeof row.modelKey === "string" ? row.modelKey : null,
      state: running.has(row.id)
        ? "working"
        : pendingPlanSessionIds.has(row.id)
          ? "waiting"
          : row.source === "remote" || row.remoteWorkspace
            ? "unknown"
            : "idle",
      ...(pendingPlanSessionIds.has(row.id) && !running.has(row.id)
        ? { waitingKind: "plan" }
        : {}),
      lastActiveAt: extractSessionActivityAt(row),
      _index: index,
    }));
    const active = tasks.filter((task) => task.state === "working");
    for (let i = 0; i < active.length; i += 8) {
      await Promise.all(
        active.slice(i, i + 8).map(async (task) => {
          if (task.id.startsWith("native-pi:")) return;
          const pending = await invoke("agent/pendingInteractive", {
            sessionId: task.id,
          }).catch(() => null);
          if (
            !Array.isArray(pending?.asks) ||
            !Array.isArray(pending?.permissions)
          ) {
            if (pendingPlanSessionIds.has(task.id)) {
              task.state = "waiting";
              task.waitingKind = "plan";
            } else {
              task.state = "unknown";
            }
          } else if (pending.permissions.length) {
            task.state = "waiting";
            task.waitingKind = "permission";
            const asks = normalizePendingAsks(pending.asks, task.id);
            if (asks.length) task.pendingAsks = asks;
          } else if (pending.asks.length) {
            task.state = "waiting";
            task.waitingKind = "ask";
            const asks = normalizePendingAsks(pending.asks, task.id);
            if (asks.length) task.pendingAsks = asks;
          } else if (pendingPlanSessionIds.has(task.id)) {
            task.state = "waiting";
            task.waitingKind = "plan";
          }
        }),
      );
    }
    for (const id of live.keys()) if (!running.has(id)) live.delete(id);
    for (let i = 0; i < active.length; i += 8)
      await Promise.all(
        active.slice(i, i + 8).map((task) => readProgress(task, settings)),
      );
    const currentWaitingIds = new Set();
    const persona = normalizePersonaSettings(settings?.petPersona);
    for (const task of tasks) {
      if (task.state === "waiting") {
        currentWaitingIds.add(task.id);
        const kind = task.waitingKind || "waiting";
        let waitInfo = waitingMeta.get(task.id);
        if (!waitInfo || waitInfo.kind !== kind) {
          const at = now();
          waitInfo = {
            kind,
            at,
            seq: nextSeq(),
            summary: null,
            summarySig: null,
          };
          waitingMeta.set(task.id, waitInfo);
          bumpActivity(task.id, at);
        }
        if (
          settings?.petSummaries !== false &&
          persona.summaryStates !== "completed"
        ) {
          const record = live.get(task.id);
          const firstQuestion =
            task.pendingAsks?.[0]?.questions?.[0]?.question || "";
          const waitSig = JSON.stringify([
            kind,
            firstQuestion,
            record?.lastTool?.id || "",
            record?.progress || "",
            persona.preset,
            persona.callName,
            persona.summaryStyle,
            persona.emojiMode,
            persona.customPrompt,
          ]);
          if (waitInfo.summarySig !== waitSig) {
            waitInfo.summarySig = waitSig;
            const revision = summaryRevision;
            const validWait = () =>
              open &&
              summaryRevision === revision &&
              waitingMeta.get(task.id) === waitInfo &&
              waitInfo.summarySig === waitSig;
            void (async () => {
              const models = await getProgressModels();
              if (!validWait()) return;
              const model =
                models.find((item) => item.key === settings?.petSummaryModel) ||
                models.find((item) => item.isDefault) ||
                models[0];
              if (!model) return;
              const answer = await summaryQueue.add("waiting", validWait, () =>
                pi.agent.complete({
                  modelKey: model.key,
                  ...(model.thinkingLevels.includes("off")
                    ? { thinkingLevel: "off" }
                    : {}),
                  system: buildSummarySystemPrompt(persona, "waiting"),
                  messages: [
                    {
                      role: "user",
                      content: JSON.stringify({
                        state: "waiting",
                        waitingKind: kind,
                        task: task.title,
                        ...(record?.userGoal
                          ? { userGoal: record.userGoal }
                          : {}),
                        pendingQuestion: firstQuestion || null,
                        lastTool: record?.lastTool
                          ? {
                              name: record.lastTool.name,
                              status: record.lastTool.status,
                            }
                          : null,
                        ...(record?.steps?.length
                          ? {
                              recentSteps: record.steps
                                .slice(-3)
                                .map((s) => s.text),
                            }
                          : {}),
                        recentProgress: record?.progress || "",
                      }),
                    },
                  ],
                }),
              );
              if (!validWait()) return;
              const summary = cleanModelSummary(
                answer?.text,
                summaryCharLimit(persona, "waiting"),
                false,
              );
              if (!summary) return;
              waitInfo.summary = summary;
              waitInfo.seq = nextSeq();
            })().catch(() => {});
          }
        }
      }
    }
    for (const id of waitingMeta.keys()) {
      if (!currentWaitingIds.has(id)) waitingMeta.delete(id);
    }
    summaryQueue.pump();
    return {
      tasks,
      count:
        complete &&
        !tasks.some((task) => task.state === "unknown" && running.has(task.id))
          ? tasks.filter((task) => task.state === "working").length
          : null,
    };
  }

  async function snapshot(prefetchedSettings = null) {
    const hasLiveWork =
      live.size > 0 ||
      results.size > 0 ||
      Boolean(
        cache?.data?.tasks?.some(
          (task) => task.state === "working" || task.state === "waiting",
        ),
      );
    const cacheTtl = hasLiveWork ? ACTIVE_CACHE_TTL_MS : IDLE_CACHE_TTL_MS;
    if (!cache || now() - cache.at >= cacheTtl) {
      refresh ??= loadSessions(prefetchedSettings)
        .then((data) => {
          consecutiveFailures = 0;
          lastGoodData = data;
          lastGoodAt = now();
          cache = { data, at: now() };
          return data;
        })
        .catch(() => {
          consecutiveFailures += 1;
          const canFallback =
            Boolean(lastGoodData) &&
            consecutiveFailures <= MAX_TRANSIENT_FAILURES &&
            now() - lastGoodAt < STALE_GRACE_MS;
          const fallback = canFallback ? lastGoodData : null;
          cache = { data: fallback, at: now() };
          return fallback;
        })
        .finally(() => {
          refresh = null;
        });
    }
    const data = refresh ? await refresh : cache.data;
    const seenSessionIds = new Set();
    const tasks = (data?.tasks ?? []).map(({ modelKey, _index, ...task }) => {
      seenSessionIds.add(task.id);
      const record = live.get(task.id);
      const waitInfo = waitingMeta.get(task.id);
      const localAt = localActivityAt.get(task.id) || 0;
      const isWaiting = task.state === "waiting";
      const hasNewerLiveTurn = live.has(task.id);
      const result =
        !isWaiting && !hasNewerLiveTurn
          ? latestResultForSession(task.id)
          : null;
      const mergedLastActiveAt = Math.max(
        task.lastActiveAt || 0,
        localAt,
        waitInfo?.at || 0,
        record?.progressAt || 0,
        record?.activityAt || 0,
        record?.lastToolAt || 0,
        record?.observedAt || 0,
        result?.settledAt || 0,
      );
      if (result) {
        return {
          ...task,
          ...result,
          title: task.title || result.title || "未命名会话",
          lastActiveAt: mergedLastActiveAt,
          _index,
        };
      }
      const liveSequence = Math.max(
        record?.liveSeq || 0,
        waitInfo?.seq || 0,
      );
      return {
        ...task,
        lastActiveAt: mergedLastActiveAt,
        ...(liveSequence > 0 ? { liveSeq: liveSequence } : {}),
        ...(isWaiting && waitInfo?.summary
          ? { waitingSummary: waitInfo.summary }
          : {}),
        _index,
        ...(record && ["working", "waiting", "unknown"].includes(task.state)
          ? {
              turnId: record.turnId,
              observedAt: record.observedAt,
              progress: record.progress,
              progressAt: record.progressAt,
              progressSource: record.progressSource,
              ...(record.summaryProgress
                ? {
                    summaryProgress: record.summaryProgress,
                    summaryProgressAt: record.summaryProgressAt,
                  }
                : {}),
              ...(record.activityPhase
                ? {
                    activityPhase: record.activityPhase,
                    activityAt: record.activityAt,
                  }
                : {}),
              ...(record.lastTool
                ? {
                    lastTool: { ...record.lastTool },
                    lastToolAt: record.lastToolAt,
                  }
                : {}),
              steps: record.steps.map((item) => ({ ...item })),
            }
          : {}),
      };
    });
    // Include any un-dismissed results whose session wasn't returned (e.g. when session/list failed).
    const fallbackBySession = new Map();
    for (const result of results.values()) {
      if (seenSessionIds.has(result.id) || archivedIds.has(result.id)) continue;
      const prev = fallbackBySession.get(result.id);
      if (!prev || (result.settledAt || 0) >= (prev.settledAt || 0)) {
        fallbackBySession.set(result.id, result);
      }
    }
    let fallbackIndex = tasks.length;
    for (const result of fallbackBySession.values()) {
      tasks.push({
        ...result,
        title: result.title || "未命名会话",
        lastActiveAt: Math.max(
          result.settledAt || 0,
          localActivityAt.get(result.id) || 0,
        ),
        _index: fallbackIndex++,
      });
    }
    tasks.sort((a, b) => {
      const diff = (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
      if (diff !== 0) return diff;
      return (a._index ?? 0) - (b._index ?? 0);
    });
    const normalized = tasks.map(({ _index, ...task }) => task);
    return {
      tasks: normalized,
      count: data?.count ?? null,
      available: Boolean(data),
    };
  }

  async function history(sessionId, rounds = DEFAULT_HISTORY_ROUNDS) {
    if (typeof sessionId !== "string" || !sessionId) {
      throw new Error("无效的会话");
    }
    try {
      // Preserve the transcript permission check before reading desktop session details.
      await timed(
        pi.session.listMessages({
          sessionId,
          limit: 1,
          contentLimit: 1,
        }),
        detailTimeoutMs,
        "session.listMessages",
      );
      const { session } = await invoke("session/get", {
        id: sessionId,
        messageLimit: 60,
        contentLimit: HISTORY_REQUEST_CONTENT_LIMIT,
      });
      if (!open || session?.id !== sessionId) {
        return { sessionId, rounds: [], available: false, reason: "unavailable" };
      }
      const extracted = extractRecentTurns(session.messages, sessionId, rounds);
      return { sessionId, rounds: extracted, available: true };
    } catch (error) {
      return {
        sessionId,
        rounds: [],
        available: false,
        reason:
          error?.code === "PERMISSION_DENIED" || error?.code === "UNAUTHORIZED"
            ? "permission"
            : "error",
      };
    }
  }

  async function summarySettings() {
    const settings = await readPluginSettings();
    const listed = await timed(
      pi.models.list(),
      fastTimeoutMs,
      "models.list",
    ).catch(() => null);
    const models = readyModels(listed);
    if (Array.isArray(listed)) {
      progressModelsCache = { models, at: now() };
    }
    const selected = models.find(
      (model) => model.key === settings?.petSummaryModel,
    );
    const model =
      selected || models.find((model) => model.isDefault) || models[0];
    const persona = normalizePersonaSettings(settings?.petPersona);
    return {
      models,
      modelsAvailable: Array.isArray(listed),
      enabled: settings?.petSummaries !== false,
      modelKey: selected?.key || "",
      thinkingLevel: model?.thinkingLevels.includes(
        settings?.petSummaryThinking,
      )
        ? settings.petSummaryThinking
        : "",
      summaryStates: persona.summaryStates,
      summaryBatchSize: persona.summaryBatchSize,
    };
  }

  async function saveSummaryModel(modelKey, thinkingLevel) {
    const { models } = await summarySettings();
    const model = modelKey
      ? models.find((item) => item.key === modelKey)
      : models.find((item) => item.isDefault) || models[0];
    if (
      (modelKey && !model) ||
      (thinkingLevel && !model?.thinkingLevels.includes(thinkingLevel))
    ) {
      throw new Error("所选模型或思考强度不可用");
    }
    await pi.plugin.setSettings({
      petSummaryModel: modelKey || "",
      petSummaryThinking: thinkingLevel || "",
    });
  }

  async function personaSettings() {
    const settings = await readPluginSettings().catch(() => ({}));
    return normalizePersonaSettings(settings?.petPersona);
  }

  async function savePersonaSettings(payload) {
    validatePersonaSettings(payload);
    const current = await readPluginSettings().catch(() => ({}));
    const merged = normalizePersonaSettings({
      ...(current?.petPersona && typeof current.petPersona === "object"
        ? current.petPersona
        : {}),
      ...payload,
    });
    await pi.plugin.setSettings({ petPersona: merged });
    summaryRevision++;
    for (const record of live.values()) {
      record.summarySignal = null;
      record.pendingBatchCount = 0;
      record.pendingBatchTools = [];
      record.pendingBatchStartedAt = 0;
      record.lastBatchEventSig = null;
      record.readAt = -Infinity;
    }
    for (const info of waitingMeta.values()) {
      info.summarySig = null;
    }
    if (cache) cache.at = -Infinity;
    return merged;
  }

  async function previewPersonaSummary(payload = {}) {
    if (payload?.persona !== undefined) {
      validatePersonaSettings(payload.persona);
    }
    const draftPersona = normalizePersonaSettings(payload?.persona);
    const kind = ["working", "waiting", "completed", "error"].includes(
      payload?.kind,
    )
      ? payload.kind
      : "completed";
    const isZh = String(payload?.locale || "zh-CN")
      .toLowerCase()
      .startsWith("zh");

    const settings = await readPluginSettings().catch(() => ({}));
    const listed = await timed(
      pi.models.list(),
      fastTimeoutMs,
      "models.list",
    );
    const models = readyModels(listed);
    const model =
      models.find((item) => item.key === settings?.petSummaryModel) ||
      models.find((item) => item.isDefault) ||
      models[0];
    if (!model) throw new Error("没有可用的摘要模型");

    const sampleContent = {
      working: JSON.stringify({
        state: "working",
        batched: true,
        batchCount: 3,
        task: isZh
          ? "排查登录接口偶发超时问题"
          : "Investigate intermittent login API timeout",
        userGoal: isZh
          ? "帮我查一下用户登录接口为什么在高峰期偶尔返回 504 超时"
          : "Find why the user login endpoint occasionally returns 504 during peak load",
        activityPhase: null,
        lastTool: { name: "run_command", status: "success" },
        recentTools: [
          { name: "read_file", status: "success" },
          { name: "grep_search", status: "success" },
          { name: "run_command", status: "success" },
        ],
        recentSteps: isZh
          ? ["检查网关超时配置", "发现 Redis 会话池上限过小"]
          : ["Checked gateway timeout config", "Found Redis pool cap too low"],
        latestPublicMessage: isZh
          ? "已定位到高并发下 Redis 会话连接池耗尽，正在运行压测验证扩容后的响应耗时。"
          : "Identified Redis session pool exhaustion under concurrency; benchmarking response latency after raising the limit.",
      }),
      waiting: JSON.stringify({
        state: "waiting",
        waitingKind: "ask",
        task: isZh
          ? "整理季度销售报表脚本"
          : "Prepare quarterly sales report script",
        userGoal: isZh
          ? "写个脚本把本季度各区销售 CSV 汇总并导出 Excel"
          : "Aggregate this quarter's regional sales CSVs and export Excel",
        pendingQuestion: isZh
          ? "导出 Excel 时需要按部门拆分成多个工作表，还是合并在同一个汇总页里？"
          : "Should the Excel export split departments into separate sheets or combine them in one summary tab?",
        lastTool: { name: "read_file", status: "success" },
        recentProgress: isZh
          ? "已完成各区销售数据清洗与口径校验，等待确认导出格式。"
          : "Finished cleaning and validating regional sales data; awaiting sheet layout confirmation.",
      }),
      completed: isZh
        ? "user: 帮我修一下并发提交订单时同一张优惠券会被扣两次的 Bug，并补上回归测试。\nassistant: 已在结算服务中为优惠券核销逻辑补充 Redis 分布式幂等锁与数据库状态条件更新，12 项并发及边界回归测试全部通过，重复请求现已稳定拦截。"
        : "user: Fix the bug where concurrent checkouts apply the same coupon twice and add regression tests.\nassistant: Added a distributed idempotent lock and conditional DB status guard around coupon redemption in the checkout service; all 12 concurrency and edge-case regression tests pass.",
      error: JSON.stringify({
        state: "error",
        task: isZh
          ? "执行测试环境数据迁移脚本"
          : "Run staging database migration script",
        userGoal: isZh
          ? "把新增的订单归档表迁移到测试库"
          : "Migrate the new order archive table to staging DB",
        lastTool: { name: "run_command", status: "error" },
        recentProgress: isZh
          ? "正在测试库执行订单归档表的 DDL 迁移脚本。"
          : "Running DDL migration for the order archive table on staging.",
        steps: [
          isZh ? "校验 SQL 迁移脚本语法通过" : "Validated SQL migration syntax",
          isZh
            ? "执行迁移命令时因测试库账号缺少 ALTER 权限而中断"
            : "Migration command aborted because staging DB account lacks ALTER privilege",
        ],
      }),
    }[kind];

    const thinkingLevel =
      kind === "working" || kind === "waiting"
        ? model.thinkingLevels.includes("off")
          ? "off"
          : model.thinkingLevels.includes(settings?.petSummaryThinking)
            ? settings.petSummaryThinking
            : undefined
        : model.thinkingLevels.includes(settings?.petSummaryThinking)
          ? settings.petSummaryThinking
          : undefined;

    const startedAt = now();
    const answer = await timed(
      pi.agent.complete({
        modelKey: model.key,
        ...(thinkingLevel ? { thinkingLevel } : {}),
        system: buildSummarySystemPrompt(draftPersona, kind, {
          ...(kind === "working" ? { batched: true } : {}),
          ...(kind === "completed"
            ? {
                taskTitle: isZh
                  ? "修复购物车优惠券重复扣减问题"
                  : "Fix duplicate coupon deduction in shopping cart",
              }
            : {}),
        }),
        messages: [{ role: "user", content: sampleContent }],
      }),
      20000,
      "persona.preview",
    );
    const preserveNewlines =
      draftPersona.summaryStyle === "bullets" ||
      draftPersona.summaryStyle === "detailed" ||
      draftPersona.summaryStyle === "custom";
    const text = cleanModelSummary(
      answer?.text,
      summaryCharLimit(draftPersona, kind),
      preserveNewlines,
    );
    if (!text) throw new Error("模型没有返回预览内容");
    return {
      text,
      modelKey: model.key,
      modelLabel: model.label,
      kind,
      durationMs: Math.max(0, now() - startedAt),
    };
  }

  async function triggerSummary(event, record) {
    const revision = summaryRevision;
    const current = () =>
      open &&
      revision === summaryRevision &&
      results.get(record.key) === record;
    const fail = (reason) => {
      if (!current()) return;
      record.summaryStatus = reason;
      record.state = "summary-error";
    };
    try {
      const settings = await readPluginSettings();
      if (!current()) return;
      if (settings?.petSummaries === false) {
        record.state = "completed";
        return;
      }
      const models = readyModels(
        await timed(pi.models.list(), fastTimeoutMs, "models.list"),
      );
      if (!current()) return;
      const model =
        models.find((item) => item.key === settings?.petSummaryModel) ||
        models.find((item) => item.isDefault) ||
        models[0];
      if (!model) return fail("没有可用的摘要模型");
      let excerpt = "";
      for (const delay of [0, 300, 900]) {
        if (delay) await sleep(delay);
        if (!current()) return;
        // Preserve the transcript permission check before using desktop session details.
        await timed(
          pi.session.listMessages({
            sessionId: record.id,
            limit: 1,
            contentLimit: 1,
          }),
          detailTimeoutMs,
          "session.listMessages",
        );
        if (!current()) return;
        const { session } = await invoke("session/get", {
          id: record.id,
          messageLimit: 40,
          contentLimit: 2400,
        });
        excerpt =
          session?.id === record.id
            ? turnExcerpt(session.messages, event.turnId)
            : "";
        if (excerpt) break;
      }
      if (!current()) return;
      if (!excerpt) return fail("无法核对本轮回复");
      const thinkingLevel = settings?.petSummaryThinking;
      const persona = normalizePersonaSettings(settings?.petPersona);
      const answer = await summaryQueue.add("completion", current, () =>
        pi.agent.complete({
          modelKey: model.key,
          ...(model.thinkingLevels.includes(thinkingLevel)
            ? { thinkingLevel }
            : {}),
          system: buildSummarySystemPrompt(persona, "completed", {
            taskTitle: record.title || "",
          }),
          messages: [{ role: "user", content: excerpt }],
        }),
      );
      if (!current()) return;
      const preserveNewlines =
        persona.summaryStyle === "bullets" ||
        persona.summaryStyle === "detailed" ||
        persona.summaryStyle === "custom";
      const text = cleanModelSummary(
        answer?.text,
        summaryCharLimit(persona, "completed"),
        preserveNewlines,
      );
      if (!text) return fail("模型没有返回摘要");
      record.summary = text;
      record.state = "completed";
    } catch (error) {
      fail(
        error?.code === "PERMISSION_DENIED" || error?.code === "UNAUTHORIZED"
          ? "请检查插件权限"
          : error?.code === "RATE_LIMITED"
            ? "模型调用过于频繁"
            : "读取或模型调用失败",
      );
    }
  }

  function started(event) {
    if (!open || typeof event?.sessionId !== "string" || !event.sessionId)
      return;
    if (cache) cache.at = -Infinity;
    bumpActivity(event.sessionId, now());
    const turnId =
      typeof event.turnId === "string" && event.turnId.trim()
        ? event.turnId.trim()
        : null;
    if (!turnId || !seen.has(JSON.stringify([event.sessionId, turnId]))) {
      clearSessionResults(event.sessionId);
    }
  }

  function notedActivity(event) {
    if (!open || typeof event?.sessionId !== "string" || !event.sessionId)
      return;
    if (cache) cache.at = -Infinity;
    bumpActivity(event.sessionId, now());
  }

  function settled(event) {
    if (
      !open ||
      typeof event?.sessionId !== "string" ||
      !event.sessionId ||
      typeof event.turnId !== "string" ||
      !event.turnId
    )
      return;
    if (cache) cache.at = -Infinity;
    if (event.reason !== "completed" && event.reason !== "error") return;
    if (archivedIds.has(event.sessionId)) return;
    const key = JSON.stringify([event.sessionId, event.turnId]);
    if (seen.has(key)) return;
    seen.add(key);
    const settledAt = now();
    bumpActivity(event.sessionId, settledAt);
    const progress = live.get(event.sessionId);
    if (progress?.turnId === event.turnId) live.delete(event.sessionId);
    if (seen.size > 2048) seen.delete(seen.values().next().value);
    // Keep at most one active completion state per session so older turns don't linger.
    clearSessionResults(event.sessionId);
    const record = {
      id: event.sessionId,
      key,
      state: event.reason === "completed" ? "summarizing" : "error",
      settledAt,
      title: cache?.data?.tasks.find((row) => row.id === event.sessionId)
        ?.title,
      ...(progress?.turnId === event.turnId
        ? {
            turnId: event.turnId,
            steps: progress.steps.map((item) => ({ ...item })),
          }
        : {}),
    };
    results.set(key, record);
    if (record.state === "summarizing") return triggerSummary(event, record);
    if (
      record.state === "error" &&
      progress?.turnId === event.turnId &&
      (progress.lastTool || progress.steps?.length || progress.source)
    ) {
      return triggerErrorSummary(record, progress);
    }
  }

  async function triggerErrorSummary(record, progress) {
    const revision = summaryRevision;
    const current = () =>
      open &&
      revision === summaryRevision &&
      results.get(record.key) === record;
    try {
      const settings = await readPluginSettings();
      if (!current() || settings?.petSummaries === false) return;
      if (settings?.petWidget?.bubbleScope === "quiet") return;
      const persona = normalizePersonaSettings(settings?.petPersona);
      if (persona.summaryStates === "completed") return;
      const models = readyModels(
        await timed(pi.models.list(), fastTimeoutMs, "models.list"),
      );
      if (!current()) return;
      const model =
        models.find((item) => item.key === settings?.petSummaryModel) ||
        models.find((item) => item.isDefault) ||
        models[0];
      if (!model) return;
      const thinkingLevel = settings?.petSummaryThinking;
      const answer = await summaryQueue.add("completion", current, () =>
        pi.agent.complete({
          modelKey: model.key,
          ...(model.thinkingLevels.includes(thinkingLevel)
            ? { thinkingLevel }
            : {}),
          system: buildSummarySystemPrompt(persona, "error"),
          messages: [
            {
              role: "user",
              content: JSON.stringify({
                state: "error",
                task: record.title || "",
                ...(progress.userGoal ? { userGoal: progress.userGoal } : {}),
                lastTool: progress.lastTool
                  ? {
                      name: progress.lastTool.name,
                      status: progress.lastTool.status,
                    }
                  : null,
                recentProgress: progress.progress || progress.source || "",
                steps: (progress.steps || []).slice(-3).map((s) => s.text),
              }),
            },
          ],
        }),
      );
      if (!current()) return;
      const text = cleanModelSummary(
        answer?.text,
        summaryCharLimit(persona, "error"),
        false,
      );
      if (text) record.errorSummary = text;
    } catch {
      /* Error summary is optional enhancement; never degrade core error state. */
    }
  }

  async function send(id, text) {
    if (
      typeof id !== "string" ||
      !id ||
      typeof text !== "string" ||
      !text.trim() ||
      text.length > SEND_LIMIT
    )
      return { status: "invalid" };
    if (sending.has(id)) return { status: "busy" };
    sending.add(id);
    try {
      const list = await invoke("session/list");
      if (
        !Array.isArray(list?.sessions) ||
        !Array.isArray(list.runningSessionIds)
      )
        return { status: "unavailable" };
      const target = list.sessions.find((row) => row.id === id);
      if (!target || isArchivedSession(target)) return { status: "unavailable" };
      if (list.runningSessionIds.includes(id)) return { status: "busy" };
      const result = await timed(
        pi.desktop.invoke({
          operation: "agent/prompt",
          args: [
            {
              sessionId: id,
              content: text.trim(),
              messageId: randomUUID(),
            },
          ],
        }),
        mutateTimeoutMs,
        "agent/prompt",
      );
      if (result?.accepted === true) {
        clearSessionResults(id);
        bumpActivity(id, now());
      }
      if (cache) cache.at = -Infinity;
      return { status: result?.accepted === true ? "sent" : "unconfirmed" };
    } catch {
      return { status: "unconfirmed" };
    } finally {
      sending.delete(id);
    }
  }

  async function answerAsk(sessionId, requestId, answers) {
    if (
      !open ||
      typeof sessionId !== "string" ||
      !sessionId.trim() ||
      typeof requestId !== "string" ||
      !requestId.trim() ||
      !Array.isArray(answers) ||
      !answers.length ||
      answers.length > MAX_ASK_QUESTIONS
    ) {
      return { status: "invalid" };
    }
    const cleanSessionId = sessionId.trim();
    const cleanRequestId = requestId.trim();
    const sanitized = [];
    for (const entry of answers) {
      if (entry === null) {
        sanitized.push(null);
        continue;
      }
      if (!Array.isArray(entry)) return { status: "invalid" };
      const cleaned = [
        ...new Set(
          entry
            .filter((item) => typeof item === "string")
            .map((item) => item.trim().slice(0, 1000))
            .filter(Boolean),
        ),
      ].slice(0, MAX_ASK_OPTIONS + 1);
      sanitized.push(cleaned.length ? cleaned : null);
    }
    const lockKey = `${cleanSessionId}:${cleanRequestId}`;
    if (answering.has(lockKey)) return { status: "busy" };
    answering.add(lockKey);
    try {
      await timed(
        pi.desktop.invoke({
          operation: "agent/askTool/resolve",
          args: [
            {
              sessionId: cleanSessionId,
              requestId: cleanRequestId,
              answers: sanitized,
            },
          ],
          confirm: true,
        }),
        mutateTimeoutMs,
        "agent/askTool/resolve",
      );
      if (cache) cache.at = -Infinity;
      waitingMeta.delete(cleanSessionId);
      bumpActivity(cleanSessionId, now());
      return { status: "answered" };
    } catch (error) {
      if (cache) cache.at = -Infinity;
      const code = error?.code || error?.errorCode || "";
      if (
        code === "PERMISSION_DENIED" ||
        code === "UNAUTHORIZED" ||
        code === "CONFIRMATION_REQUIRED"
      ) {
        return { status: "denied" };
      }
      if (
        code === "ASKTOOL_NOT_FOUND" ||
        code === "NOT_FOUND" ||
        /no longer pending|not found|not open/i.test(String(error?.message || ""))
      ) {
        return { status: "expired" };
      }
      return { status: "error" };
    } finally {
      answering.delete(lockKey);
    }
  }

  async function setSummaries(enabled) {
    await pi.plugin.setSettings({ petSummaries: enabled === true });
    if (!enabled) {
      summaryRevision++;
      for (const record of results.values()) {
        if (record.state === "summarizing" || record.state === "summary-error")
          record.state = "completed";
        delete record.summaryStatus;
      }
      for (const info of waitingMeta.values()) {
        info.summary = null;
        info.summarySig = null;
      }
    }
    return enabled === true;
  }

  async function hiddenSessions() {
    const settings = await pi.plugin.getSettings().catch(() => ({}));
    return normalizeHiddenSessions(settings?.petHiddenSessions);
  }

  async function hideSession(sessionId, title = "") {
    if (typeof sessionId !== "string" || !sessionId.trim()) {
      throw new Error("无效的会话");
    }
    const id = sessionId.trim();
    const current = await hiddenSessions();
    const cachedTitle =
      title ||
      cache?.data?.tasks.find((row) => row.id === id)?.title ||
      "已隐藏会话";
    const next = normalizeHiddenSessions([
      ...current.filter((item) => item.id !== id),
      { id, title: String(cachedTitle).slice(0, 160), hiddenAt: now() },
    ]);
    await pi.plugin.setSettings({ petHiddenSessions: next });
    archivedIds.add(id);
    clearSessionResults(id);
    live.delete(id);
    if (cache) cache.at = -Infinity;
    return next;
  }

  async function unhideSession(sessionId) {
    if (typeof sessionId !== "string" || !sessionId.trim()) {
      throw new Error("无效的会话");
    }
    const id = sessionId.trim();
    const current = await hiddenSessions();
    const next = current.filter((item) => item.id !== id);
    await pi.plugin.setSettings({ petHiddenSessions: next });
    archivedIds.delete(id);
    if (cache) cache.at = -Infinity;
    return next;
  }

  async function clearHiddenSessions() {
    await pi.plugin.setSettings({ petHiddenSessions: [] });
    archivedIds.clear();
    if (cache) cache.at = -Infinity;
    return [];
  }

  return {
    snapshot,
    history,
    started,
    notedActivity,
    settled,
    send,
    answerAsk,
    setSummaries,
    summarySettings,
    saveSummaryModel,
    personaSettings,
    savePersonaSettings,
    previewPersonaSummary,
    hiddenSessions,
    hideSession,
    unhideSession,
    clearHiddenSessions,
    dismiss: (key) => results.delete(key),
    close: () => {
      open = false;
      for (const cancel of [...activeTimers]) cancel();
      activeTimers.clear();
      cache = null;
      lastGoodData = null;
      lastGoodAt = -Infinity;
      consecutiveFailures = 0;
      progressModelsCache = null;
      progressModelsPending = null;
      results.clear();
      live.clear();
      waitingMeta.clear();
      archivedIds.clear();
      localActivityAt.clear();
      summaryQueue.close();
    },
  };
}

module.exports = {
  createActivity,
  turnExcerpt,
  extractRecentTurns,
  isArchivedSession,
  extractSessionActivityAt,
  normalizePendingAsks,
};

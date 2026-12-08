const DEFAULT_RESULT_TTL_MS = 8000;
const DEFAULT_MAX_SEEN_TURNS = 128;

function normalizeNonEmptyString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractTurnId(activeTurn) {
  if (!activeTurn) return null;
  if (typeof activeTurn === 'string') return normalizeNonEmptyString(activeTurn);
  if (typeof activeTurn === 'object') {
    return normalizeNonEmptyString(activeTurn.turnId) || normalizeNonEmptyString(activeTurn.id);
  }
  return null;
}

function makeTurnKey(sessionId, turnId) {
  return turnId ? `${sessionId}:${turnId}` : null;
}

function createSessionStatusTracker({
  ttlMs = DEFAULT_RESULT_TTL_MS,
  maxSeenTurns = DEFAULT_MAX_SEEN_TURNS,
  now = () => Date.now()
} = {}) {
  const seenTurns = new Set();
  let pendingTurn = null;
  let lastKnownActiveSessionId = null;
  let lastActivatedSnapshot = null;
  let activationEpoch = 0;
  let eventSequence = 0;

  function rememberTurn(key) {
    if (!key) return;
    if (seenTurns.has(key)) return;
    seenTurns.add(key);
    while (seenTurns.size > maxSeenTurns) {
      const oldest = seenTurns.values().next().value;
      seenTurns.delete(oldest);
    }
  }

  function isTurnStale(sessionId, turnId) {
    const key = makeTurnKey(sessionId, turnId);
    return key ? seenTurns.has(key) : false;
  }

  function onSessionActivated(snapshot) {
    activationEpoch += 1;
    lastActivatedSnapshot = snapshot && typeof snapshot === 'object' ? snapshot : null;
    const sessionId = normalizeNonEmptyString(lastActivatedSnapshot?.sessionId);
    if (sessionId) lastKnownActiveSessionId = sessionId;
  }

  function onTurnEnded(event) {
    if (!event || typeof event !== 'object') return false;
    const sessionId = normalizeNonEmptyString(event.sessionId);
    if (!sessionId) return false;

    const turnId = normalizeNonEmptyString(event.turnId);
    const turnKey = makeTurnKey(sessionId, turnId);
    if (turnKey && seenTurns.has(turnKey)) return false;

    if (turnKey) rememberTurn(turnKey);

    if (event.reason !== 'completed' && event.reason !== 'error') {
      if (pendingTurn && pendingTurn.sessionId === sessionId && (!turnId || pendingTurn.turnId !== turnId)) {
        pendingTurn = null;
      }
      return false;
    }

    const settledAt = now();
    eventSequence += 1;
    const eventId = `${eventSequence}:${sessionId}:${turnId || 'turn'}:${event.reason}`;
    const settledInForeground = lastKnownActiveSessionId !== null
      ? sessionId === lastKnownActiveSessionId
      : null;

    pendingTurn = {
      eventId,
      sessionId,
      turnId,
      state: event.reason,
      settledAt,
      expiresAt: settledAt + ttlMs,
      settledInForeground
    };
    return true;
  }

  async function readActiveSnapshot(getActive) {
    if (typeof getActive !== 'function') {
      return { active: null, failed: true };
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const epochBefore = activationEpoch;
      let snapshot;
      try {
        snapshot = await getActive();
      } catch {
        return { active: null, failed: true };
      }
      if (activationEpoch === epochBefore) {
        return {
          active: snapshot && typeof snapshot === 'object' ? snapshot : null,
          failed: false
        };
      }
      // Recheck session identity once if session:activated arrived during the await.
      if (attempt === 1) {
        return {
          active: lastActivatedSnapshot,
          failed: false
        };
      }
    }
    return { active: null, failed: false };
  }

  async function resolveStatus(getActive, { consume = false } = {}) {
    const { active, failed } = await readActiveSnapshot(getActive);
    const currentTime = now();
    const activeSessionId = normalizeNonEmptyString(active?.sessionId);

    if (!failed) {
      lastKnownActiveSessionId = activeSessionId;
    }

    if (pendingTurn && currentTime >= pendingTurn.expiresAt) {
      pendingTurn = null;
    }

    const activeTurn = active?.activeTurn ?? null;
    const activeTurnId = extractTurnId(activeTurn);
    const foregroundWorking = Boolean(activeTurn) && !(activeSessionId && isTurnStale(activeSessionId, activeTurnId));

    if (foregroundWorking) {
      // Clear any earlier settled result from this same foreground session so it cannot resurrect later.
      if (pendingTurn && activeSessionId && pendingTurn.sessionId === activeSessionId) {
        pendingTurn = null;
      }
      return {
        state: 'working',
        background: false,
        sessionId: activeSessionId,
        turnId: activeTurnId,
        eventId: null,
        remainingMs: 0,
        degraded: false
      };
    }

    if (pendingTurn) {
      const result = pendingTurn;
      const remainingMs = Math.max(0, result.expiresAt - currentTime);
      let background;
      if (!failed) {
        background = activeSessionId ? result.sessionId !== activeSessionId : true;
      } else if (result.settledInForeground !== null) {
        background = !result.settledInForeground;
      } else {
        background = true;
      }

      if (consume) {
        pendingTurn = null;
      }

      return {
        state: result.state,
        background,
        sessionId: result.sessionId,
        turnId: result.turnId,
        eventId: result.eventId,
        remainingMs,
        degraded: failed
      };
    }

    return {
      state: 'idle',
      background: false,
      sessionId: activeSessionId,
      turnId: null,
      eventId: null,
      remainingMs: 0,
      degraded: failed
    };
  }

  function reset() {
    seenTurns.clear();
    pendingTurn = null;
    lastKnownActiveSessionId = null;
    lastActivatedSnapshot = null;
    activationEpoch = 0;
    eventSequence = 0;
  }

  return {
    onSessionActivated,
    onTurnEnded,
    resolveStatus,
    reset
  };
}

module.exports = {
  DEFAULT_RESULT_TTL_MS,
  DEFAULT_MAX_SEEN_TURNS,
  extractTurnId,
  createSessionStatusTracker
};

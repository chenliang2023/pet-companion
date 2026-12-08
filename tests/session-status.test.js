const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionStatusTracker } = require('../lib/session-status');

test('expires settled turn status after TTL and consumes once when requested', async () => {
  let clock = 1000;
  const tracker = createSessionStatusTracker({ ttlMs: 8000, now: () => clock });

  assert.equal(tracker.onTurnEnded({ sessionId: 's1', turnId: 't1', reason: 'completed' }), true);

  clock = 5000;
  const peek = await tracker.resolveStatus(async () => ({ sessionId: 's1', activeTurn: null }));
  assert.equal(peek.state, 'completed');
  assert.equal(peek.background, false);
  assert.equal(peek.remainingMs, 4000);
  assert.ok(peek.eventId);

  // Consuming delivers once and prevents replay on the next poll.
  const consumed = await tracker.resolveStatus(async () => ({ sessionId: 's1', activeTurn: null }), { consume: true });
  assert.equal(consumed.state, 'completed');
  assert.equal(consumed.eventId, peek.eventId);

  const afterConsume = await tracker.resolveStatus(async () => ({ sessionId: 's1', activeTurn: null }), { consume: true });
  assert.equal(afterConsume.state, 'idle');

  // A new settled turn expires automatically at settledAt + ttlMs.
  clock = 6000;
  assert.equal(tracker.onTurnEnded({ sessionId: 's1', turnId: 't2', reason: 'error' }), true);
  clock = 14000;
  const expired = await tracker.resolveStatus(async () => ({ sessionId: 's1', activeTurn: null }));
  assert.equal(expired.state, 'idle');
  assert.equal(expired.remainingMs, 0);
});

test('dedupes repeated turnEnded events and ignores stale activeTurn snapshots', async () => {
  let clock = 1000;
  const tracker = createSessionStatusTracker({ ttlMs: 8000, now: () => clock });

  assert.equal(tracker.onTurnEnded({ sessionId: 's1', turnId: 't1', reason: 'completed' }), true);
  assert.equal(tracker.onTurnEnded({ sessionId: 's1', turnId: 't1', reason: 'completed' }), false);

  // Even if getActive still reports the already-ended turnId, it must not override as working.
  const settled = await tracker.resolveStatus(
    async () => ({ sessionId: 's1', activeTurn: { turnId: 't1' } }),
    { consume: true }
  );
  assert.equal(settled.state, 'completed');
  assert.equal(settled.turnId, 't1');

  // After consumption, the same stale activeTurn snapshot settles calmly to idle.
  const calm = await tracker.resolveStatus(async () => ({ sessionId: 's1', activeTurn: { turnId: 't1' } }));
  assert.equal(calm.state, 'idle');

  // Non-completed/error reasons do not surface a result and clear stale pending result for that session.
  assert.equal(tracker.onTurnEnded({ sessionId: 's1', turnId: 't2', reason: 'error' }), true);
  assert.equal(tracker.onTurnEnded({ sessionId: 's1', turnId: 't3', reason: 'cancelled' }), false);
  const afterCancel = await tracker.resolveStatus(async () => ({ sessionId: 's1', activeTurn: null }));
  assert.equal(afterCancel.state, 'idle');
});

test('prioritizes foreground working turn over settled results and labels foreground vs background', async () => {
  let clock = 1000;
  const tracker = createSessionStatusTracker({ ttlMs: 8000, now: () => clock });

  // Same-session settled turn is cleared when the foreground session starts a new active turn.
  tracker.onSessionActivated({ sessionId: 'fg' });
  assert.equal(tracker.onTurnEnded({ sessionId: 'fg', turnId: 't1', reason: 'completed' }), true);

  const fgWorking = await tracker.resolveStatus(async () => ({ sessionId: 'fg', activeTurn: { id: 't2' } }));
  assert.equal(fgWorking.state, 'working');
  assert.equal(fgWorking.background, false);
  assert.equal(fgWorking.turnId, 't2');

  // Prior fg settled result must not resurrect once fg becomes idle.
  const fgIdle = await tracker.resolveStatus(async () => ({ sessionId: 'fg', activeTurn: null }));
  assert.equal(fgIdle.state, 'idle');

  // Background turn ends while foreground is working: foreground working wins, background result remains queued.
  clock = 2000;
  assert.equal(tracker.onTurnEnded({ sessionId: 'bg', turnId: 'b1', reason: 'error' }), true);

  const stillWorking = await tracker.resolveStatus(
    async () => ({ sessionId: 'fg', activeTurn: { id: 't3' } }),
    { consume: true }
  );
  assert.equal(stillWorking.state, 'working');
  assert.equal(stillWorking.background, false);

  // Once foreground is idle (within TTL), the background error surfaces with background: true.
  clock = 3500;
  const bgError = await tracker.resolveStatus(
    async () => ({ sessionId: 'fg', activeTurn: null }),
    { consume: true }
  );
  assert.equal(bgError.state, 'error');
  assert.equal(bgError.background, true);
  assert.equal(bgError.sessionId, 'bg');
  assert.equal(bgError.turnId, 'b1');
});

test('falls back safely when getActive fails and rechecks on mid-flight session activation', async () => {
  let clock = 1000;
  const tracker = createSessionStatusTracker({ ttlMs: 8000, now: () => clock });

  tracker.onSessionActivated({ sessionId: 'fg' });
  assert.equal(tracker.onTurnEnded({ sessionId: 'fg', turnId: 't1', reason: 'completed' }), true);

  const degraded = await tracker.resolveStatus(async () => {
    throw new Error('host busy');
  }, { consume: true });
  assert.equal(degraded.state, 'completed');
  assert.equal(degraded.background, false);
  assert.equal(degraded.degraded, true);

  // Mid-flight session:activated triggers a recheck so the latest active session wins.
  let calls = 0;
  const rechecked = await tracker.resolveStatus(async () => {
    calls += 1;
    if (calls === 1) {
      tracker.onSessionActivated({ sessionId: 's2', activeTurn: { turnId: 'u1' } });
      return { sessionId: 's1', activeTurn: null };
    }
    return { sessionId: 's2', activeTurn: { turnId: 'u1' } };
  });
  assert.equal(calls, 2);
  assert.equal(rechecked.state, 'working');
  assert.equal(rechecked.sessionId, 's2');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { createActivity } = require('../lib/activity');

const ended = (sessionId = 'a', turnId = '1', reason = 'completed') => ({ sessionId, turnId, reason });
const message = (sessionId, turnId, content, fields = {}) => ({
  sessionId, turnId, content, role: 'assistant', status: 'complete', ...fields
});

function fixture(settings = {}) {
  let time = 0;
  const calls = [];
  const summaries = [];
  const host = { running: ['a', 'b'], waiting: [], settings, items: [],
    models: [{ key: 'test/plain' }, { key: 'test/default', isDefault: true, thinkingLevels: ['off', 'medium'] },
      { key: 'test/reasoning', label: 'Reasoning', thinkingLevels: ['high', 'xhigh'] }] };
  const activity = createActivity({
    desktop: { invoke: async ({ operation, args }) => {
      calls.push([operation, args]);
      if (operation === 'session/list') return { sessions: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], runningSessionIds: host.running };
      if (operation === 'agent/pendingInteractive') return { asks: host.waiting.includes(args[0].sessionId) ? [{ questions: ['private'] }] : [], permissions: [] };
      if (operation === 'agent/prompt') return { accepted: true };
      if (operation === 'session/get') return { session: { id: args[0].id,
        messages: host.readDetails ? host.readDetails() : host.items.filter(item => item.sessionId === args[0].id) } };
      throw Error(operation);
    } },
    plugin: { getSettings: async () => ({ ...host.settings }), setSettings: async partial => { Object.assign(host.settings, partial); } },
    session: { listMessages: async () => {
      if (host.readError) throw Object.assign(new Error('private implementation detail'), { code: host.readError });
      return { items: [] };
    } },
    models: { list: async () => {
      if (host.modelsError) throw new Error('list failed');
      return host.models;
    } },
    agent: { complete: async request => {
      summaries.push(request);
      return host.complete ? host.complete(request) : { text: '完成了。' };
    } }
  }, () => time);
  const results = async () => (await activity.snapshot()).tasks.filter(task => task.key);
  return { activity, host, calls, summaries, results, tick: () => { time += 4000; } };
}

test('tracks two sessions and retains a result until dismissed with summaries disabled', async () => {
  const { activity, host, tick, summaries } = fixture({ petSummaries: false });
  assert.equal((await activity.snapshot()).count, 2);
  host.running = ['b'];
  await activity.settled(ended());
  let result = await activity.snapshot();
  assert.equal(result.count, 1);
  assert.equal(result.tasks[0].title, 'A');
  assert.equal(result.tasks[0].state, 'completed');
  assert.equal(summaries.length, 0);
  const key = result.tasks[0].key;
  host.waiting = ['b'];
  tick();
  result = await activity.snapshot();
  assert.equal(result.count, 0);
  assert.deepEqual(result.tasks[0], { id: 'b', title: 'B', state: 'waiting' });
  assert.ok(result.tasks.some(task => task.key === key));
  host.waiting = [];
  tick();
  assert.equal((await activity.snapshot()).count, 1);
  activity.dismiss(key);
  await activity.settled(ended());
  assert.equal((await activity.snapshot()).tasks.some(task => task.key === key), false);
});

test('sends only to the chosen existing idle session and never interrupts', async () => {
  const { activity, host, calls } = fixture();
  assert.deepEqual(await activity.send('b', 'stay working'), { status: 'busy' });
  assert.deepEqual(await activity.send('missing', 'no target'), { status: 'unavailable' });
  host.running = ['a'];
  assert.deepEqual(await activity.send('b', ' continue '), { status: 'sent' });
  const mutations = calls.filter(([op]) => op !== 'session/list');
  assert.equal(mutations.length, 1);
  assert.equal(mutations[0][0], 'agent/prompt');
  assert.equal(mutations[0][1][0].sessionId, 'b');
  assert.equal(mutations[0][1][0].content, 'continue');
});

test('default-on summaries gate completion and only send the matching completed turn', async () => {
  const { activity, host, summaries, results } = fixture();
  host.running = ['b'];
  host.items = [message('a', 'next', 'not this turn'), message('b', '1', 'not this session'),
    message('a', '1', 'stream', { status: 'streaming' }), message('a', '1', 'error', { isError: true }),
    message('a', '1', 'this turn only')];
  const entered = Promise.withResolvers();
  const reply = Promise.withResolvers();
  host.complete = () => { entered.resolve(); return reply.promise; };
  const processing = activity.settled(ended());
  await entered.promise;
  const [pending] = await results();
  assert.equal(pending.state, 'summarizing');
  assert.equal(pending.summary, undefined);
  assert.equal((await activity.snapshot()).count, 1);
  await activity.settled(ended());
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].modelKey, 'test/default');
  assert.equal(summaries[0].messages[0].content, 'assistant: this turn only');
  reply.resolve({ text: '完成了。' });
  await processing;
  assert.deepEqual(await results(), [{ ...pending, state: 'completed', summary: '完成了。' }]);
});

test('uses configured ready model and supported thinking level without overwriting other settings', async () => {
  const { activity, host, summaries } = fixture({ petScale: 1.2 });
  assert.equal((await activity.summarySettings()).enabled, true);
  await assert.rejects(activity.saveSummaryModel('unknown/model', ''), /不可用/);
  await assert.rejects(activity.saveSummaryModel('test/reasoning', 'medium'), /不可用/);
  await activity.saveSummaryModel('test/reasoning', 'high');
  const settings = await activity.summarySettings();
  assert.equal(settings.modelKey, 'test/reasoning');
  assert.equal(settings.thinkingLevel, 'high');
  assert.deepEqual(settings.models.find(item => item.key === settings.modelKey).thinkingLevels, ['high', 'xhigh']);
  assert.equal(host.settings.petScale, 1.2);
  host.items = [message('a', '1', 'result'), message('b', '1', 'another result')];
  await activity.settled(ended());
  assert.equal(summaries[0].modelKey, 'test/reasoning');
  assert.equal(summaries[0].thinkingLevel, 'high');
  host.models = host.models.filter(item => item.key !== 'test/reasoning');
  await activity.settled(ended('b'));
  assert.equal(summaries[1].modelKey, 'test/default');
  assert.equal(summaries[1].thinkingLevel, undefined);
});

test('rechecks a late reply without using a neighboring turn', async () => {
  const { activity, host, calls, summaries, results } = fixture();
  let reads = 0;
  host.readDetails = () => [message('a', 'next', 'unrelated'), ...(++reads === 2 ? [message('a', '1', 'saved')] : [])];
  await activity.settled(ended());
  assert.equal((await results())[0].state, 'completed');
  assert.equal(summaries[0].messages[0].content, 'assistant: saved');
  await activity.settled(ended('a', 'missing'));
  assert.equal((await results()).find(task => task.state === 'summary-error').summaryStatus, '无法核对本轮回复');
  assert.equal(summaries.length, 1);
  assert.equal(calls.filter(([operation]) => operation === 'session/get').length, 5);
});

test('denied read never fetches session details or sends to the model', async () => {
  const { activity, host, calls, summaries, results } = fixture();
  host.readError = 'PERMISSION_DENIED';
  await activity.settled(ended());
  const [result] = await results();
  assert.equal(result.state, 'summary-error');
  assert.equal(result.summaryStatus, '请检查插件权限');
  assert.equal(summaries.length, 0);
  assert.equal(calls.some(([operation]) => operation === 'session/get'), false);
});

test('no model or empty model output is a summary error, not a task failure', async () => {
  const { activity, host, summaries, results } = fixture();
  const models = host.models;
  host.models = [];
  await activity.settled(ended());
  assert.equal((await results())[0].summaryStatus, '没有可用的摘要模型');
  assert.equal(summaries.length, 0);
  host.models = models;
  host.items = [message('b', '1', 'result')];
  host.complete = async () => ({ text: '   ' });
  await activity.settled(ended('b'));
  await activity.settled(ended('a', 'error', 'error'));
  const tasks = await results();
  assert.equal(tasks.filter(task => task.state === 'summary-error').length, 2);
  assert.equal(tasks.find(task => task.id === 'b').summaryStatus, '模型没有返回摘要');
  assert.equal(tasks.filter(task => task.state === 'error').length, 1);
  assert.equal(summaries.length, 1);
});

test('disabling during generation ignores a late summary and preserves an earlier summary', async () => {
  const { activity, host, results } = fixture();
  host.items = [message('a', '1', 'first'), message('b', '1', 'second')];
  await activity.settled(ended());
  const entered = Promise.withResolvers();
  const reply = Promise.withResolvers();
  host.complete = () => { entered.resolve(); return reply.promise; };
  const pending = activity.settled(ended('b'));
  await entered.promise;
  host.modelsError = true;
  assert.equal((await activity.summarySettings()).modelsAvailable, false);
  await activity.setSummaries(false);
  assert.equal((await activity.summarySettings()).enabled, false);
  reply.resolve({ text: '迟到' });
  await pending;
  const tasks = await results();
  assert.equal(tasks.find(task => task.id === 'a').summary, '完成了。');
  assert.equal(tasks.find(task => task.id === 'b').state, 'completed');
  assert.equal(tasks.find(task => task.id === 'b').summary, undefined);
});

test('incomplete host coverage does not show a global count', async () => {
  const { activity, host } = fixture();
  host.running = ['a', 'outside-scope'];
  assert.equal((await activity.snapshot()).count, null);
});

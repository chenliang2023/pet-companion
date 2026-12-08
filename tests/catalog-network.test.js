const test = require('node:test');
const assert = require('node:assert/strict');
const { requestBytes } = require('../lib/catalog');
const url = 'https://codex-pets.net/api/pets?page=1';
const ok = { status: 200, bodyBase64: Buffer.from('{}').toString('base64') };

test('retries a transient GET connection closure once through the same permitted transport', async () => {
  const calls = [];
  const bytes = await requestBytes(async request => {
    calls.push(request);
    if (calls.length === 1) throw Error('net::ERR_CONNECTION_CLOSED');
    return ok;
  }, url, 1024);
  assert.equal(bytes.toString(), '{}');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, url);
  assert.equal(calls[1].redirect, 'error');
  assert.equal(calls[1].maxResponseBytes, 1024);
});

test('persistent connection failures become actionable messages, not raw Electron errors', async () => {
  let attempts = 0;
  await assert.rejects(requestBytes(async () => { attempts++; throw Error('net::ERR_CONNECTION_CLOSED'); }, url, 1024), error => {
    assert.equal(error.code, 'PET_NETWORK_UNAVAILABLE');
    assert.match(error.message, /连接.*重试/);
    assert.doesNotMatch(error.message, /ERR_|remote method/);
    return true;
  });
  assert.equal(attempts, 2);
});

test('permission failures and malformed responses are never retried', async () => {
  for (const response of [null, { ...ok, bodyBase64: 'invalid-base64' }]) {
    let calls = 0;
    await assert.rejects(requestBytes(async () => {
      calls++;
      if (!response) throw Object.assign(Error('permission denied'), { code: 'PERMISSION_DENIED' });
      return response;
    }, url, 1024));
    assert.equal(calls, 1);
  }
});

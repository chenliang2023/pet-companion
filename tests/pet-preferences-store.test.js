const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createPetStore } = require('../lib/pet-store');

test('persists and clamps pet image scale across store reloads', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pet-scale-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const first = createPetStore(root);
  assert.equal(await first.petScale(), 1);
  assert.equal(await first.setPetScale(1.75), 1.25);
  const reloaded = createPetStore(root);
  assert.equal(await reloaded.petScale(), 1.25);
  assert.equal(await reloaded.setPetScale(99), 1.25);
  assert.equal(await reloaded.petScale(), 1.25);
});

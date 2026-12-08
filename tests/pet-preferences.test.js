const test = require('node:test');
const assert = require('node:assert/strict');
const { isImportAllowed, normalizePetScale } = require('../lib/pet-format');

test('allows explicit personal non-commercial and CC BY-NC licenses, but blocks unknown/prohibited terms', () => {
  assert.equal(isImportAllowed('Personal non-commercial fan use'), true);
  assert.equal(isImportAllowed('CC BY-NC 4.0'), true);
  assert.equal(isImportAllowed('All rights reserved. No redistribution.'), false);
  assert.equal(isImportAllowed('Personal non-commercial fan use. No redistribution.'), false);
  assert.equal(isImportAllowed('No redistribution without permission'), false);
  assert.equal(isImportAllowed('personal use'), false);
  assert.equal(isImportAllowed('unknown license words'), false);
  assert.equal(isImportAllowed(''), false);
  assert.equal(isImportAllowed(null), false);
});

test('normalizes pet image scale to remain visible within the fixed widget', () => {
  assert.equal(normalizePetScale(1), 1);
  assert.equal(normalizePetScale(1.13), 1.13);
  assert.equal(normalizePetScale(99), 1.25);
  assert.equal(normalizePetScale(0), 0.75);
  assert.equal(normalizePetScale('bad'), 1);
});

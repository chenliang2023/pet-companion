const test = require('node:test');
const assert = require('node:assert/strict');
const { displayLicense, isImportAllowed } = require('../lib/pet-format');

test('allows non-commercial fan-use licenses after the user confirmation flow', () => {
  assert.equal(displayLicense('Personal non-commercial fan use'), 'Personal non-commercial fan use');
  assert.equal(isImportAllowed('Personal non-commercial fan use'), true);
  assert.equal(isImportAllowed('CC BY-NC 4.0'), true);
});

test('blocks licenses that explicitly prohibit redistribution and unknown licenses', () => {
  assert.equal(isImportAllowed('All rights reserved. No redistribution.'), false);
  assert.equal(isImportAllowed('No redistribution without permission'), false);
  assert.equal(isImportAllowed(''), false);
  assert.equal(isImportAllowed('Personal non-commercial fan use'), true);
  assert.equal(isImportAllowed('CC BY-NC 4.0'), true);
  assert.equal(isImportAllowed('All rights reserved. No redistribution.'), false);
  assert.equal(isImportAllowed('No redistribution without permission'), false);
  assert.equal(isImportAllowed('unknown terms'), false);
  assert.equal(isImportAllowed(''), false);
  assert.equal(isImportAllowed(null), false);
});

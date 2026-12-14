const test = require('node:test');
const assert = require('node:assert/strict');
const { listSitePets, previewSitePet } = require('../lib/site-catalog');

const pet = { id: 'shiba', displayName: 'Shiba', spriteVersionNumber: 2 };
const response = value => ({ status: 200, bodyBase64: Buffer.from(JSON.stringify(value)).toString('base64') });

test('queries the site with bounded pagination (default 12, selectable 16/24) and ignores invalid catalog entries', async () => {
  const result = await listSitePets(async request => {
    const url = new URL(request.url);
    assert.equal(url.origin + url.pathname, 'https://codex-pets.net/api/pets');
    assert.equal(url.searchParams.get('q'), 'shiba & friends');
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('pageSize'), '12');
    assert.equal(request.redirect, 'error');
    return response({ pets: [pet, { ...pet, id: '../escape' }], total: 49, page: 2, totalPages: 5 });
  }, 'shiba & friends', 2);
  assert.equal(result.pets.length, 1);
  assert.equal(result.count, 49);
  assert.equal(result.page, 2);
  assert.equal(result.pageSize, 12);

  // Supports 16/24 page sizes and slices oversized upstream arrays safely
  const oversized = Array.from({ length: 20 }, (_, i) => ({
    id: `pet-${i}`,
    displayName: `Pet ${i}`,
    spriteVersionNumber: 1
  }));
  const paged16 = await listSitePets(async request => {
    const url = new URL(request.url);
    assert.equal(url.searchParams.get('pageSize'), '16');
    return response({ pets: oversized, total: 40, page: 1, totalPages: 3 });
  }, '', 1, 16);
  assert.equal(paged16.pets.length, 16);
  assert.equal(paged16.pageSize, 16);

  // Invalid pageSize falls back to 12
  const fallback = await listSitePets(async request => {
    const url = new URL(request.url);
    assert.equal(url.searchParams.get('pageSize'), '12');
    return response({ pets: oversized.slice(0, 12), total: 40, page: 1, totalPages: 4 });
  }, '', 1, 99);
  assert.equal(fallback.pageSize, 12);
});

test('keeps previews importable without trusting external download or asset URLs', async () => {
  let calls = 0;
  const detail = await previewSitePet(async request => {
    calls++;
    assert.equal(request.url, 'https://codex-pets.net/api/pets/shiba');
    return response({ pet: { ...pet, spritesheetUrl: 'https://codex-pets.net/private/shiba/spritesheet.webp', downloadUrl: 'https://other.invalid/' } });
  }, 'shiba');
  assert.equal(calls, 1);
  assert.equal(detail.downloadUrl, undefined);
  assert.equal(detail.canImport, true);
  assert.equal(detail.spritesheetBase64, undefined);
  await assert.rejects(previewSitePet(assert.fail, '../shiba'), /ID/);
});

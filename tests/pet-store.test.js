const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createPetStore } = require('../lib/pet-store');

const petId = 'sample-pet--maker';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function spriteVpxl(width, height) {
  const bytes = Buffer.alloc(25);
  bytes.write('RIFF', 0, 'ascii');
  bytes.writeUInt32LE(17, 4);
  bytes.write('WEBP', 8, 'ascii');
  bytes.write('VP8L', 12, 'ascii');
  bytes.writeUInt32LE(5, 16);
  bytes[20] = 0x2f;
  const w = width - 1;
  const h = height - 1;
  bytes[21] = w & 0xff;
  bytes[22] = ((w >> 8) & 0x3f) | ((h & 3) << 6);
  bytes[23] = (h >> 2) & 0xff;
  bytes[24] = (h >> 10) & 0x0f;
  return bytes;
}

function petPackage() {
  const license = 'Personal non-commercial fan use';
  const petJson = Buffer.from(JSON.stringify({ id: petId, displayName: 'Sample Pet', description: 'Test', spritesheetPath: 'spritesheet.webp' }));
  return { id: petId, version: 1, canImport: true, license, author: 'maker', petJson: petJson.toString('utf8'), spritesheetBase64: spriteVpxl(1536, 1872).toString('base64') };
}

test('imports, preserves license, selects, reloads and removes only a validated private pet', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pet-companion-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = createPetStore(root);
  const input = petPackage();
  await store.importPet(input);
  assert.equal((await store.list()).length, 1);
  assert.equal(await store.selectedId(), null);
  await store.select(petId);
  assert.equal(await store.selectedId(), petId);
  await store.setPetScale(1.25);

  const reloaded = createPetStore(root);
  const savedPet = await reloaded.readPet(petId, true);
  assert.equal(savedPet.name, 'Sample Pet');
  assert.equal(savedPet.canImport, true);
  assert.equal(savedPet.license, 'Personal non-commercial fan use');
  assert.equal(await reloaded.petScale(), 1.25);
  assert.equal(sha256(Buffer.from(savedPet.spritesheetBase64, 'base64')), sha256(Buffer.from(input.spritesheetBase64, 'base64')));

  await assert.rejects(reloaded.importPet(input), /already/i);
  await reloaded.remove(petId);
  assert.equal(await reloaded.selectedId(), null);
  assert.equal((await reloaded.list()).length, 0);
});

test('rejects unsafe IDs, prohibited licenses and malformed image payloads before writing', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pet-companion-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = createPetStore(root);
  await assert.rejects(store.importPet({ ...petPackage(), id: '../escape' }), /id|license/i);
  await assert.rejects(store.importPet({ ...petPackage(), license: 'All rights reserved. No redistribution.' }), /license/i);
  await assert.rejects(store.importPet({ ...petPackage(), license: 'unknown license terms' }), /license/i);
  await assert.rejects(store.importPet({ ...petPackage(), spritesheetBase64: Buffer.from('bad').toString('base64') }), /sha-?256|webp/i);
  assert.equal(await store.selectedId(), null);
  assert.deepEqual(await store.list(), []);
  await assert.rejects(store.select('../escape'), /id/i);
  await assert.rejects(store.remove('../escape'), /id/i);
});

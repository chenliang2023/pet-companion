const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { crc32, deflateRawSync } = require('node:zlib');
const { readPetZip } = require('../lib/pet-zip');
const { downloadSitePet } = require('../lib/site-catalog');
const { createPetStore } = require('../lib/pet-store');

function zipFiles(entries, compressed = false) {
  const locals = [], directory = [];
  let offset = 0;
  for (const [file, content] of entries) {
    const name = Buffer.from(file);
    const bytes = compressed ? deflateRawSync(content) : content;
    const local = Buffer.alloc(30);
    const central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    central.writeUInt32LE(0x02014b50);
    local.writeUInt16LE(compressed ? 8 : 0, 8);
    local.writeUInt32LE(crc32(content), 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.copy(central, 10, 8, 10);
    local.copy(central, 16, 14, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, bytes);
    directory.push(central, name);
    offset += local.length + name.length + bytes.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, index, end]);
}

const json = id => Buffer.from(JSON.stringify({ id, displayName: 'Shiba', spriteVersionNumber: 2, spritesheetPath: 'spritesheet.webp' }));
const image = Buffer.alloc(30);
image.write('RIFF', 0);
image.writeUInt32LE(22, 4);
image.write('WEBPVP8X', 8);
image.writeUInt32LE(10, 16);
image.writeUIntLE(1535, 24, 3);
image.writeUIntLE(2287, 27, 3);
const files = [['pet.json', json('shiba')], ['spritesheet.webp', image]];

function broker(archive) {
  return async ({ url, redirect, method, maxResponseBytes }) => {
    assert.equal(method, 'GET');
    assert.equal(redirect, 'error');
    let bytes;
    if (url === 'https://codex-pets.net/api/pets/shiba') {
      bytes = Buffer.from(JSON.stringify({ pet: { id: 'shiba', displayName: 'Shiba', ownerName: 'maker', spriteVersionNumber: 2, downloadUrl: 'https://untrusted.invalid' } }));
    } else {
      assert.equal(url, 'https://codex-pets.net/api/pets/shiba/download');
      bytes = archive;
    }
    assert.ok(bytes.length <= maxResponseBytes);
    return { status: 200, bodyBase64: bytes.toString('base64'), byteLength: bytes.length };
  };
}

test('imports and selects a site pet without claiming a license or upstream hash', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pet-zip-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const pet = await downloadSitePet(broker(zipFiles(files, true)), 'shiba');
  const saved = await createPetStore(dir).importPet(pet);
  assert.equal(saved.license, null);
  assert.equal(saved.localOnly, true);
  assert.match(saved.spritesheetSha256, /^[a-f0-9]{64}$/);
  const store = createPetStore(dir);
  await store.select(saved.id);
  const selected = await store.readPet(await store.selectedId(), true);
  assert.equal(selected.name, 'Shiba');
  assert.equal(selected.author, 'maker');
  assert.equal(selected.spritesheetBase64, image.toString('base64'));
  await assert.rejects(store.importPet(pet), /already/);
  const corrupt = Buffer.from(image);
  corrupt[29] ^= 1;
  await fs.writeFile(path.join(dir, 'pets', saved.id, 'spritesheet.webp'), corrupt);
  await assert.rejects(store.readPet(saved.id, true), /hash mismatch/);
});

test('rejects corrupt, unexpected, oversized or mismatched archives', async () => {
  const zip = zipFiles(files);
  assert.deepEqual(readPetZip(zip).petJsonBytes, json('shiba'));
  const corrupt = Buffer.from(zip);
  corrupt[38] ^= 1;
  assert.throws(() => readPetZip(corrupt), /ZIP/);
  assert.throws(() => readPetZip(zipFiles([...files, ['third.txt', image]])), /ZIP/);
  assert.throws(() => readPetZip(zipFiles([files[0], ['../sprite.webp', image]])), /ZIP/);
  assert.throws(() => readPetZip(zipFiles([['pet.json', Buffer.alloc(65537)], files[1]], true)), /ZIP/);
  await assert.rejects(downloadSitePet(broker(zipFiles([['pet.json', json('other')], files[1]])), 'shiba'), /id/i);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const {
  parseInstallManifest,
  validatePetAssets,
  readWebpDimensions,
  normalizeLicense,
  normalizePetScale,
  isPetId
} = require('../lib/pet-format');

test('normalizes pet image scale to hundredth steps between 0.75x and 1.25x', () => {
  assert.equal(normalizePetScale(0.5), 0.75);
  assert.equal(normalizePetScale(0.906), 0.91);
  assert.equal(normalizePetScale(1.13), 1.13);
  assert.equal(normalizePetScale(2), 1.25);
  assert.equal(normalizePetScale(Number.NaN), 1);
  assert.equal(normalizePetScale(Number.POSITIVE_INFINITY), 1);
  assert.equal(normalizePetScale('1.25'), 1);
});


const petId = 'sample-pet--maker';
const sha256 = data => createHash('sha256').update(data).digest('hex');

function makeVp8x(width, height) {
  const bytes = Buffer.alloc(30);
  bytes.write('RIFF', 0, 'ascii');
  bytes.writeUInt32LE(22, 4);
  bytes.write('WEBP', 8, 'ascii');
  bytes.write('VP8X', 12, 'ascii');
  bytes.writeUInt32LE(10, 16);
  bytes[24] = (width - 1) & 0xff;
  bytes[25] = ((width - 1) >> 8) & 0xff;
  bytes[26] = ((width - 1) >> 16) & 0xff;
  bytes[27] = (height - 1) & 0xff;
  bytes[28] = ((height - 1) >> 8) & 0xff;
  bytes[29] = ((height - 1) >> 16) & 0xff;
  return bytes;
}

function makeVp8l(width, height) {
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
  bytes[22] = ((w >> 8) & 0x3f) | ((h & 0x03) << 6);
  bytes[23] = (h >> 2) & 0xff;
  bytes[24] = (h >> 10) & 0x0f;
  return bytes;
}

function packageFor(version = 1, spritesheetBytes = makeVp8x(1536, version === 1 ? 1872 : 2288)) {
  const pet = {
    id: petId,
    displayName: 'Sample Pet',
    description: 'A test pet',
    spritesheetPath: 'spritesheet.webp',
    ...(version === 2 ? { spriteVersionNumber: 2 } : {})
  };
  const petJsonBytes = Buffer.from(JSON.stringify(pet));
  return {
    petJsonBytes,
    spritesheetBytes,
    record: {
      name: 'Sample Pet',
      spriteVersionNumber: version,
      petJsonSha256: sha256(petJsonBytes),
      petJsonBytes: petJsonBytes.length,
      spritesheetSha256: sha256(spritesheetBytes),
      spritesheetBytes: spritesheetBytes.length,
      spritesheetWidth: 1536,
      spritesheetHeight: version === 1 ? 1872 : 2288
    }
  };
}

function manifest(pets = { [petId]: packageFor().record }) {
  return { schemaVersion: 1, repository: 'legeling/awesome-codex-pet', ref: 'main', pets };
}

test('accepts the community manifest and rejects traversal ids', () => {
  const parsed = parseInstallManifest(Buffer.from(JSON.stringify(manifest())));
  assert.equal(parsed.pets[petId].name, 'Sample Pet');
  assert.equal(isPetId(petId), true);
  assert.equal(isPetId('../escape'), false);
  assert.throws(() => parseInstallManifest(Buffer.from(JSON.stringify(manifest({ '../escape': packageFor().record })))), /id/i);
});

test('rejects malformed hashes, oversized catalogs, and incorrect atlas declarations', () => {
  const invalidHash = manifest();
  invalidHash.pets[petId].petJsonSha256 = 'nope';
  assert.throws(() => parseInstallManifest(Buffer.from(JSON.stringify(invalidHash))), /sha-?256/i);
  assert.throws(() => parseInstallManifest(Buffer.alloc(1_000_001)), /size/i);
  const wrongAtlas = manifest();
  wrongAtlas.pets[petId].spritesheetHeight = 1;
  assert.throws(() => parseInstallManifest(Buffer.from(JSON.stringify(wrongAtlas))), /atlas/i);
});

test('validates V1/V2 package hashes, metadata and atlas dimensions', () => {
  for (const version of [1, 2]) {
    const sample = packageFor(version);
    const record = parseInstallManifest(Buffer.from(JSON.stringify(manifest({ [petId]: sample.record })))).pets[petId];
    const result = validatePetAssets({ id: petId, ...sample, record });
    assert.equal(result.pet.displayName, 'Sample Pet');
    assert.deepEqual(result.dimensions, { width: 1536, height: version === 1 ? 1872 : 2288, version });
  }
});

test('reads dimensions from both common lossless VP8L and VP8X WebP headers', () => {
  assert.deepEqual(readWebpDimensions(makeVp8x(1536, 1872)), { width: 1536, height: 1872 });
  assert.deepEqual(readWebpDimensions(makeVp8l(1536, 1872)), { width: 1536, height: 1872 });
  assert.throws(() => readWebpDimensions(Buffer.from('not a webp')), /webp/i);
});

test('rejects mismatched sizes, hashes, pet versions, atlas sizes and submission identity', () => {
  const sample = packageFor();
  assert.throws(() => validatePetAssets({ id: petId, record: sample.record, petJsonBytes: Buffer.concat([sample.petJsonBytes, Buffer.from('x')]), spritesheetBytes: sample.spritesheetBytes }), /size/i);
  assert.throws(() => validatePetAssets({ id: petId, record: { ...sample.record, spritesheetSha256: '0'.repeat(64) }, petJsonBytes: sample.petJsonBytes, spritesheetBytes: sample.spritesheetBytes }), /sha-?256/i);
  assert.throws(() => validatePetAssets({ id: petId, record: sample.record, petJsonBytes: sample.petJsonBytes, spritesheetBytes: makeVp8x(1536, 2288) }), /sha-?256/i);
  const versionTwo = packageFor(2);
  assert.throws(() => validatePetAssets({ id: petId, record: sample.record, ...versionTwo }), /version/i);
  const validPackage = packageFor();
  const parsedRecord = parseInstallManifest(Buffer.from(JSON.stringify(manifest({ [petId]: validPackage.record })))).pets[petId];
  const wrongSubmission = Buffer.from(JSON.stringify({ slug: 'other--maker', author: 'maker', license: 'CC BY-NC 4.0' }));
  assert.throws(() => validatePetAssets({ id: petId, ...validPackage, record: parsedRecord, submissionBytes: wrongSubmission }), /submission/i);
});

test('recognizes only the approved CC BY-NC 4.0 asset license', () => {
  assert.equal(normalizeLicense('CC BY-NC 4.0'), 'CC BY-NC 4.0');
  assert.equal(normalizeLicense('https://creativecommons.org/licenses/by-nc/4.0/'), 'CC BY-NC 4.0');
  assert.equal(normalizeLicense('All Rights Reserved'), null);
  assert.equal(normalizeLicense(''), null);
});

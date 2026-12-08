const { createHash } = require('node:crypto');

const MAX_MANIFEST_BYTES = 1_000_000;
const MAX_PET_JSON_BYTES = 64 * 1024;
const MAX_SPRITESHEET_BYTES = 5_000_000;
const PET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LICENSES = new Map([
  ['cc by 4.0', 'CC BY 4.0'],
  ['https://creativecommons.org/licenses/by/4.0', 'CC BY 4.0'],
  ['cc by-nc 4.0', 'CC BY-NC 4.0'],
  ['https://creativecommons.org/licenses/by-nc/4.0', 'CC BY-NC 4.0']
]);

function isPetId(value) {
  return typeof value === 'string' && PET_ID.test(value);
}

function parseJson(bytes, label) {
  try { return JSON.parse(Buffer.from(bytes).toString('utf8')); }
  catch { throw new Error(`${label} is not valid JSON`); }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function parseInstallManifest(bytes) {
  if (!Buffer.isBuffer(bytes)) bytes = Buffer.from(bytes);
  if (bytes.length > MAX_MANIFEST_BYTES) throw new Error('Install manifest exceeds the size limit');
  const value = parseJson(bytes, 'Install manifest');
  if (value?.schemaVersion !== 1 || value.repository !== 'legeling/awesome-codex-pet' || typeof value.pets !== 'object' || value.pets === null || Array.isArray(value.pets)) throw new Error('Install manifest schema is not supported');
  const pets = {};
  for (const [id, raw] of Object.entries(value.pets)) {
    if (!isPetId(id)) throw new Error(`Invalid pet id: ${id}`);
    const version = raw?.spriteVersionNumber;
    if (version !== 1 && version !== 2) throw new Error(`Invalid sprite version for ${id}`);
    if (!/^[a-f0-9]{64}$/i.test(raw.petJsonSha256 || '') || !/^[a-f0-9]{64}$/i.test(raw.spritesheetSha256 || '')) throw new Error(`Invalid SHA-256 in manifest record for ${id}`);
    if (!Number.isSafeInteger(raw.petJsonBytes) || raw.petJsonBytes < 1 || raw.petJsonBytes > MAX_PET_JSON_BYTES || !Number.isSafeInteger(raw.spritesheetBytes) || raw.spritesheetBytes < 1 || raw.spritesheetBytes > MAX_SPRITESHEET_BYTES || typeof raw.name !== 'string' || raw.name.length > 160) throw new Error(`Invalid sizes or name in manifest record for ${id}`);
    const width = 1536;
    const height = version === 1 ? 1872 : 2288;
    if (raw.spritesheetWidth !== width || raw.spritesheetHeight !== height) throw new Error(`Invalid atlas dimensions for ${id}`);
    pets[id] = {
      id,
      name: raw.localizedNames?.zh || raw.name,
      englishName: raw.localizedNames?.en || raw.name,
      version,
      petJsonSha256: raw.petJsonSha256.toLowerCase(),
      petJsonBytes: raw.petJsonBytes,
      spritesheetSha256: raw.spritesheetSha256.toLowerCase(),
      spritesheetBytes: raw.spritesheetBytes,
      width,
      height,
      author: id.slice(id.lastIndexOf('--') + 2),
      license: null,
      sourceUrl: `https://codexpet.top/pets/${id}`,
      remote: true
    };
  }
  return { pets, count: Object.keys(pets).length };
}

function normalizeLicense(value) {
  if (typeof value !== 'string') return null;
  return LICENSES.get(value.trim().toLowerCase().replace(/\/$/, '')) || null;
}

function displayLicense(value) {
  if (typeof value !== 'string') return null;
  return value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 100) || null;
}

function isImportAllowed(value) {
  if (typeof value !== 'string') return false;
  const text = value.trim().toLowerCase().replace(/[.!]+$/, '');
  if (/(all rights reserved|no redistribution|do not redistribute|not for redistribution|view(?:ing)? only|not for personal|no personal)/i.test(text)) return false;
  return normalizeLicense(text) !== null || text === 'personal non-commercial fan use';
}

function normalizePetScale(value) {
  if (!Number.isFinite(value)) return 1;
  const stepped = Math.round(value * 100) / 100;
  return Math.min(1.25, Math.max(0.75, stepped));
}


function readWebpDimensions(bytes) {
  if (!Buffer.isBuffer(bytes)) bytes = Buffer.from(bytes);
  if (bytes.length < 21 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Spritesheet is not a valid WebP image');
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8X' && bytes.length >= 30) return { width: 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16), height: 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16) };
  if (kind === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) return { width: 1 + bytes[21] + ((bytes[22] & 0x3f) << 8), height: 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10) };
  throw new Error('Spritesheet WebP dimensions are unsupported');
}

function validatePetAssets({ id, upstreamId = id, record, petJsonBytes, spritesheetBytes, submissionBytes }) {
  if (!isPetId(id)) throw new Error('Invalid pet id');
  if (!Buffer.isBuffer(petJsonBytes)) petJsonBytes = Buffer.from(petJsonBytes);
  if (!Buffer.isBuffer(spritesheetBytes)) spritesheetBytes = Buffer.from(spritesheetBytes);
  if (petJsonBytes.length !== record.petJsonBytes || petJsonBytes.length > MAX_PET_JSON_BYTES) throw new Error('pet.json size does not match the install manifest');
  if (spritesheetBytes.length !== record.spritesheetBytes || spritesheetBytes.length > MAX_SPRITESHEET_BYTES) throw new Error('Spritesheet size does not match the install manifest');
  if (sha256(petJsonBytes) !== record.petJsonSha256) throw new Error('pet.json SHA-256 mismatch');
  if (sha256(spritesheetBytes) !== record.spritesheetSha256) throw new Error('Spritesheet SHA-256 mismatch');
  const pet = parseJson(petJsonBytes, 'pet.json');
  if (pet?.id !== upstreamId || pet.spritesheetPath !== 'spritesheet.webp' || (pet.spriteVersionNumber ?? 1) !== record.version) throw new Error('pet.json id, version, or spritesheetPath does not match the catalog');
  const dimensions = readWebpDimensions(spritesheetBytes);
  if (dimensions.width !== record.width || dimensions.height !== record.height) throw new Error('Spritesheet dimensions do not match the Codex atlas');
  let submission = null;
  if (submissionBytes) {
    if (!Buffer.isBuffer(submissionBytes)) submissionBytes = Buffer.from(submissionBytes);
    if (submissionBytes.length > 64 * 1024) throw new Error('submission.json exceeds the size limit');
    const raw = parseJson(submissionBytes, 'submission.json');
    if (raw.slug !== id || typeof raw.author !== 'string' || typeof raw.license !== 'string') throw new Error('submission.json is missing author or license metadata');
    submission = {
      author: raw.author.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 100),
      license: displayLicense(raw.license),
      canImport: isImportAllowed(raw.license),
      sourceUrl: typeof raw.source_url === 'string' && /^https:\/\//.test(raw.source_url) ? raw.source_url.slice(0, 500) : ''
    };
  }
  return { pet, dimensions: { ...dimensions, version: record.version }, submission };
}

module.exports = { MAX_MANIFEST_BYTES, MAX_PET_JSON_BYTES, MAX_SPRITESHEET_BYTES, isPetId, parseInstallManifest, normalizeLicense, displayLicense, isImportAllowed, readWebpDimensions, validatePetAssets, sha256 };
module.exports.normalizePetScale = normalizePetScale;

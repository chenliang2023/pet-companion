const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { isPetId, isImportAllowed, normalizePetScale, readWebpDimensions, sha256, validatePetAssets } = require('./pet-format');
const MAX_METADATA_BYTES = 16 * 1024;
const MAX_PET_JSON_BYTES = 64 * 1024;
const MAX_SPRITESHEET_BYTES = 5_000_000;
const TRANSIENT_FS_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const isSiteLocal = pet => pet?.localOnly === true && pet.license === null && pet.sourceUrl === 'https://codex-pets.net' && /^[a-f0-9]{2,160}--codex-pets-net$/.test(pet.id);

async function renameWithRetry(from, to) {
  const delays = [25, 60, 120];
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (error) {
      if (!TRANSIENT_FS_CODES.has(error?.code) || attempt >= delays.length) throw error;
      await sleep(delays[attempt]);
    }
  }
}

function createPetStore(dataPath) {
  const root = path.join(dataPath, 'pets');
  async function ensureRoot() {
    await fs.mkdir(root, { recursive: true });
    const stat = await fs.lstat(root);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Pet library directory is unsafe');
  }
  function petPath(id) {
    if (!isPetId(id)) throw new Error('Invalid pet id');
    const target = path.resolve(root, id);
    if (path.dirname(target) !== path.resolve(root)) throw new Error('Pet path escapes the private library');
    return target;
  }
  async function atomicWrite(file, bytes) {
    const temp = `${file}.${randomUUID()}.tmp`;
    try { await fs.writeFile(temp, bytes, { flag: 'wx' }); await renameWithRetry(temp, file); }
    finally { await fs.rm(temp, { force: true }).catch(() => {}); }
  }
  async function checkedDirectory(id) {
    const directory = petPath(id);
    const stat = await fs.lstat(directory).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (!stat) return null;
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Pet library entry is not a safe directory');
    return directory;
  }
  async function readRegularFile(file, maxBytes) {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBytes) throw new Error('Pet resource file is unsafe or too large');
    return fs.readFile(file);
  }
  async function readPet(id, includeImage = false) {
    await ensureRoot();
    const directory = await checkedDirectory(id);
    if (!directory) return null;
    const metadataBytes = await readRegularFile(path.join(directory, 'metadata.json'), MAX_METADATA_BYTES);
    let metadata;
    try { metadata = JSON.parse(metadataBytes.toString('utf8')); } catch { throw new Error('Stored pet metadata is invalid'); }
    if (metadata?.id !== id || !(isSiteLocal(metadata) || isImportAllowed(metadata.license)) || (metadata.version !== 1 && metadata.version !== 2)) throw new Error('Stored pet metadata is invalid');
    const petJsonBytes = await readRegularFile(path.join(directory, 'pet.json'), MAX_PET_JSON_BYTES);
    if (sha256(petJsonBytes) !== metadata.petJsonSha256) throw new Error('Stored pet metadata hash mismatch');
    let petJson;
    try { petJson = JSON.parse(petJsonBytes.toString('utf8')); } catch { throw new Error('Stored pet.json is invalid'); }
    if (petJson.id !== id || petJson.spritesheetPath !== 'spritesheet.webp' || (petJson.spriteVersionNumber ?? 1) !== metadata.version) throw new Error('Stored pet.json contract is invalid');
    const spritePath = path.join(directory, 'spritesheet.webp');
    const spriteStat = await fs.lstat(spritePath);
    if (!spriteStat.isFile() || spriteStat.isSymbolicLink() || spriteStat.size > MAX_SPRITESHEET_BYTES) throw new Error('Stored pet image is unsafe');
    const expected = metadata.version === 1 ? { width: 1536, height: 1872 } : { width: 1536, height: 2288 };
    const item = { id, name: metadata.name, description: metadata.description, author: metadata.author, license: metadata.license, canImport: isImportAllowed(metadata.license), localOnly: isSiteLocal(metadata), sourceUrl: metadata.sourceUrl, version: metadata.version, width: expected.width, height: expected.height, remote: false };
    if (includeImage) {
      const image = await readRegularFile(spritePath, MAX_SPRITESHEET_BYTES);
      if (sha256(image) !== metadata.spritesheetSha256) throw new Error('Stored pet image hash mismatch');
      const dimensions = readWebpDimensions(image);
      if (dimensions.width !== expected.width || dimensions.height !== expected.height) throw new Error('Stored pet atlas dimensions are invalid');
      item.spritesheetBase64 = image.toString('base64');
    }
    return item;
  }
  async function list() {
    await ensureRoot();
    const entries = await fs.readdir(root, { withFileTypes: true });
    const pets = [];
    for (const entry of entries) if (entry.isDirectory() && isPetId(entry.name)) { const pet = await readPet(entry.name); if (pet) pets.push(pet); }
    return pets.sort((a, b) => a.name.localeCompare(b.name));
  }
  async function readPreferences() {
    await ensureRoot();
    try { return JSON.parse((await readRegularFile(path.join(root, 'preferences.json'), 1024)).toString('utf8')); }
    catch { return {}; }
  }
  async function petScale() { return normalizePetScale((await readPreferences()).petScale); }
  async function setPetScale(value) {
    const petScale = normalizePetScale(value);
    await atomicWrite(path.join(root, 'preferences.json'), JSON.stringify({ petScale }));
    return petScale;
  }
  async function selectedId() {
    await ensureRoot();
    try {
      const value = JSON.parse((await readRegularFile(path.join(root, 'active.json'), 1024)).toString('utf8'));
      return isPetId(value?.id) && await checkedDirectory(value.id) ? value.id : null;
    } catch { return null; }
  }
  async function select(id) {
    await ensureRoot();
    if (!await readPet(id)) throw new Error('Pet is not installed');
    await atomicWrite(path.join(root, 'active.json'), JSON.stringify({ id }));
    return { id };
  }
  async function importPet(pet) {
    await ensureRoot();
    if (!pet || !isPetId(pet.id) || !pet.canImport || !(isSiteLocal(pet) || isImportAllowed(pet.license))) throw new Error('This pet has a prohibited or missing license');
    const petJsonBytes = Buffer.from(pet.petJson || '', 'utf8');
    const spritesheetBytes = Buffer.from(pet.spritesheetBase64 || '', 'base64');
    const record = { version: pet.version, petJsonBytes: petJsonBytes.length, petJsonSha256: sha256(petJsonBytes), spritesheetBytes: spritesheetBytes.length, spritesheetSha256: sha256(spritesheetBytes), width: 1536, height: pet.version === 1 ? 1872 : 2288 };
    const checked = validatePetAssets({ id: pet.id, record, petJsonBytes, spritesheetBytes });
    const destination = petPath(pet.id);
    if (await checkedDirectory(pet.id)) throw new Error('Pet is already in your library');
    const staging = path.join(root, `.${pet.id}.${randomUUID()}.tmp`);
    await fs.mkdir(staging, { recursive: false });
    try {
      await fs.writeFile(path.join(staging, 'pet.json'), petJsonBytes, { flag: 'wx' });
      await fs.writeFile(path.join(staging, 'spritesheet.webp'), spritesheetBytes, { flag: 'wx' });
      const localOnly = isSiteLocal(pet);
      const metadata = { id: pet.id, name: checked.pet.displayName, description: typeof checked.pet.description === 'string' ? checked.pet.description.slice(0, 500) : '', author: String(pet.author || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 100), license: localOnly ? null : pet.license.trim().slice(0, 100), localOnly, sourceUrl: typeof pet.sourceUrl === 'string' && /^https:\/\//.test(pet.sourceUrl) ? pet.sourceUrl.slice(0, 500) : `https://codexpet.top/pets/${pet.id}`, version: pet.version, petJsonSha256: record.petJsonSha256, spritesheetSha256: record.spritesheetSha256 };
      await fs.writeFile(path.join(staging, 'metadata.json'), JSON.stringify(metadata), { flag: 'wx' });
      await renameWithRetry(staging, destination);
      return metadata;
    } finally { await fs.rm(staging, { recursive: true, force: true }).catch(() => {}); }
  }
  async function remove(id) {
    await ensureRoot();
    const directory = await checkedDirectory(id);
    if (!directory) return { removed: false };
    if (await selectedId() === id) await fs.rm(path.join(root, 'active.json'), { force: true });
    await fs.rm(directory, { recursive: true, force: true });
    return { removed: true };
  }
  return { list, readPet, selectedId, select, importPet, remove, petScale, setPetScale };
}
module.exports = { createPetStore };

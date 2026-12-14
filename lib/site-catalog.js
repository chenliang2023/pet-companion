const { requestBytes } = require('./catalog');
const { readWebpDimensions, sha256, validatePetAssets, MAX_SPRITESHEET_BYTES } = require('./pet-format');
const { readPetZipAsync, MAX_ZIP_BYTES } = require('./pet-zip');

const BASE = 'https://codex-pets.net';
const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const DEFAULT_PAGE_SIZE = 12;
const ALLOWED_PAGE_SIZES = [12, 16, 24];
const MAX_REMOTE_PAGE_SIZE = 48;

function normalizePageSize(value) {
  const num = Number(value);
  return ALLOWED_PAGE_SIZES.includes(num) ? num : DEFAULT_PAGE_SIZE;
}

function siteBytes(fetcher, url, limit) {
  const validateUrl = value => {
    const target = new URL(value);
    const api = /^\/api\/pets(?:\/[a-z0-9][a-z0-9_-]{0,79}(?:\/download)?)?$/.test(target.pathname);
    const asset = /^\/assets\/pets\/v\/\d{1,16}\/[a-z0-9][a-z0-9_-]{0,79}\/(?:spritesheet|poster)\.webp$/.test(target.pathname);
    if (target.origin !== BASE || target.username || target.password || target.hash || (!api && !asset) || (target.pathname !== '/api/pets' && target.search)) throw new Error('Invalid codex-pets.net URL');
    return target.href;
  };
  return requestBytes(fetcher, validateUrl(url), limit);
}

function normalizePet(raw) {
  if (typeof raw?.id !== 'string' || !ID.test(raw.id) || typeof raw.displayName !== 'string' || !raw.displayName.trim()) return null;
  const version = raw.spriteVersionNumber ?? 1;
  if (version !== 1 && version !== 2) return null;
  return {
    id: raw.id, name: raw.displayName.trim().slice(0, 160),
    description: typeof raw.description === 'string' ? raw.description.slice(0, 500) : '',
    author: typeof raw.ownerName === 'string' ? raw.ownerName.slice(0, 100) : '',
    version, sourceName: 'codex-pets.net', sourceUrl: BASE,
    posterUrl: typeof raw.posterUrl === 'string' && raw.posterUrl.length < 256 ? raw.posterUrl : null,
    canImport: true, remote: true
  };
}

async function listSitePets(fetcher, query, page, pageSize = DEFAULT_PAGE_SIZE) {
  const safePageSize = normalizePageSize(pageSize);
  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1;
  const params = new URLSearchParams({
    page: safePage,
    pageSize: safePageSize,
    q: typeof query === 'string' ? query.trim().slice(0, 120) : ''
  });
  const data = JSON.parse(await siteBytes(fetcher, `${BASE}/api/pets?${params}`, 256 * 1024));
  if (
    !Array.isArray(data?.pets) ||
    data.pets.length > Math.max(safePageSize, MAX_REMOTE_PAGE_SIZE) ||
    !Number.isSafeInteger(data.total) ||
    data.total < 0 ||
    !Number.isSafeInteger(data.totalPages) ||
    data.totalPages < 0 ||
    !Number.isSafeInteger(data.page) ||
    data.page < 1
  ) {
    throw new Error('codex-pets.net 返回了无效的清单');
  }
  const normalized = data.pets.map(normalizePet).filter(Boolean).slice(0, safePageSize);
  return {
    pets: normalized,
    count: data.total,
    page: data.page,
    totalPages: data.totalPages,
    pageSize: safePageSize
  };
}

async function previewSitePet(fetcher, id) {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('无效的宠物 ID');
  const { pet: raw } = JSON.parse(await siteBytes(fetcher, `${BASE}/api/pets/${id}`, 64 * 1024));
  const pet = normalizePet(raw);
  if (!pet || pet.id !== id) throw new Error('codex-pets.net 返回了无效的宠物信息');
  try {
    const asset = new URL(raw.spritesheetUrl);
    if (asset.origin !== BASE || asset.pathname.split('/').at(-2) !== id) throw new Error('Invalid spritesheet URL');
    const image = await siteBytes(fetcher, asset.href, MAX_SPRITESHEET_BYTES);
    const { width, height } = readWebpDimensions(image);
    if (width === 1536 && height === (pet.version === 2 ? 2288 : 1872)) pet.spritesheetBase64 = image.toString('base64');
  } catch { /* Preview is optional; the official download remains available. */ }
  return pet;
}

async function loadSitePoster(fetcher, id, value) {
  if (typeof id !== 'string' || !ID.test(id) || typeof value !== 'string' || value.length > 256) throw new Error('无效的封面地址');
  const url = new URL(value);
  if (url.pathname.split('/').at(-2) !== id || !url.pathname.endsWith('/poster.webp')) throw new Error('无效的封面地址');
  const image = await siteBytes(fetcher, url.href, 256 * 1024);
  if (image.length < 20 || image.toString('ascii', 0, 4) !== 'RIFF' || image.toString('ascii', 8, 12) !== 'WEBP') throw new Error('无效的封面图片');
  return image.toString('base64');
}

async function downloadSitePet(fetcher, id) {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('无效的宠物 ID');
  const { pet: raw } = JSON.parse(await siteBytes(fetcher, `${BASE}/api/pets/${id}`, 64 * 1024));
  const pet = normalizePet(raw);
  if (!pet || pet.id !== id) throw new Error('codex-pets.net 返回了无效的宠物信息');
  const zip = await siteBytes(fetcher, `${BASE}/api/pets/${id}/download`, MAX_ZIP_BYTES);
  const { petJsonBytes, spritesheetBytes } = await readPetZipAsync(zip);
  const localId = `${Buffer.from(id).toString('hex')}--codex-pets-net`;
  validatePetAssets({ id: localId, upstreamId: id, petJsonBytes, spritesheetBytes, record: {
    version: pet.version, width: 1536, height: pet.version === 2 ? 2288 : 1872,
    petJsonBytes: petJsonBytes.length, petJsonSha256: sha256(petJsonBytes),
    spritesheetBytes: spritesheetBytes.length, spritesheetSha256: sha256(spritesheetBytes)
  } });
  return { ...pet, id: localId, localOnly: true, license: null,
    petJson: JSON.stringify({ id: localId, displayName: pet.name, description: pet.description, spriteVersionNumber: pet.version, spritesheetPath: 'spritesheet.webp' }),
    spritesheetBase64: spritesheetBytes.toString('base64') };
}

module.exports = {
  DEFAULT_PAGE_SIZE,
  ALLOWED_PAGE_SIZES,
  normalizePageSize,
  listSitePets,
  previewSitePet,
  loadSitePoster,
  downloadSitePet,
};

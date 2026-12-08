const { crc32, inflateRawSync } = require('node:zlib');
const { MAX_PET_JSON_BYTES, MAX_SPRITESHEET_BYTES } = require('./pet-format');

const limits = new Map([['pet.json', MAX_PET_JSON_BYTES], ['spritesheet.webp', MAX_SPRITESHEET_BYTES]]);
const MAX_ZIP_BYTES = MAX_PET_JSON_BYTES + MAX_SPRITESHEET_BYTES + 16 * 1024;

function readPetZip(zip) {
  const invalid = () => { throw new Error('宠物 ZIP 格式不受支持或内容损坏'); };
  if (zip.length < 22 || zip.length > MAX_ZIP_BYTES) invalid();
  // The download endpoint emits ordinary, single-disk ZIPs without an archive comment.
  const end = zip.length - 22;
  if (zip.readUInt32LE(end) !== 0x06054b50 || zip.readUInt32LE(end + 4) !== 0 || zip.readUInt16LE(end + 8) !== 2 || zip.readUInt16LE(end + 10) !== 2 || zip.readUInt16LE(end + 20) !== 0) invalid();
  const central = zip.readUInt32LE(end + 16);
  if (central + zip.readUInt32LE(end + 12) !== end) invalid();
  const files = new Map();
  const regions = [];
  let offset = central;
  for (let i = 0; i < 2; i++) {
    if (offset + 46 > end || zip.readUInt32LE(offset) !== 0x02014b50) invalid();
    const flags = zip.readUInt16LE(offset + 8);
    const method = zip.readUInt16LE(offset + 10);
    const crc = zip.readUInt32LE(offset + 16);
    const packed = zip.readUInt32LE(offset + 20);
    const size = zip.readUInt32LE(offset + 24);
    const nameSize = zip.readUInt16LE(offset + 28);
    const nameEnd = offset + 46 + nameSize;
    const next = nameEnd + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
    const local = zip.readUInt32LE(offset + 42);
    const mode = zip.readUInt32LE(offset + 38) >>> 16;
    if (next > end || zip.readUInt16LE(offset + 34) !== 0 || local + 30 > central || (flags & ~0x806) || (method !== 0 && method !== 8) || ((mode & 0xf000) !== 0 && (mode & 0xf000) !== 0x8000)) invalid();
    const name = zip.toString('latin1', offset + 46, nameEnd);
    if (!limits.has(name) || files.has(name) || !size || size > limits.get(name) || !packed || (method === 0 && packed !== size)) invalid();
    if (zip.readUInt32LE(local) !== 0x04034b50 || zip.readUInt16LE(local + 6) !== flags || zip.readUInt16LE(local + 8) !== method || zip.readUInt32LE(local + 14) !== crc || zip.readUInt32LE(local + 18) !== packed || zip.readUInt32LE(local + 22) !== size || zip.readUInt16LE(local + 26) !== nameSize) invalid();
    const start = local + 30 + nameSize + zip.readUInt16LE(local + 28);
    if (start + packed > central || zip.toString('latin1', local + 30, local + 30 + nameSize) !== name) invalid();
    const payload = zip.subarray(start, start + packed);
    const bytes = method === 0 ? payload : inflateRawSync(payload, { maxOutputLength: size });
    if (bytes.length !== size || crc32(bytes) !== crc) invalid();
    files.set(name, bytes);
    regions.push([local, start + packed]);
    offset = next;
  }
  regions.sort((a, b) => a[0] - b[0]);
  if (offset !== end || regions[0][0] !== 0 || regions[0][1] !== regions[1][0] || regions[1][1] !== central) invalid();
  return { petJsonBytes: files.get('pet.json'), spritesheetBytes: files.get('spritesheet.webp') };
}

module.exports = { readPetZip, MAX_ZIP_BYTES };

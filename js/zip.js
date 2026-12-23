// Minimal ZIP writer. JPEGs do not shrink, so files are stored as they are.
import { concat } from './jpeg.js';

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const u16 = (n) => [n & 255, (n >> 8) & 255];
const u32 = (n) => [...u16(n & 0xffff), ...u16(n >>> 16)];

/** files: [{ name, data }] */
export function zip(files) {
  const d = new Date();
  const stamp = [...u16((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)),
    ...u16(((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate())];
  const local = [], central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const n = new TextEncoder().encode(name);
    const info = [...u16(20), ...u16(0x800), ...u16(0), ...stamp, ...u32(crc32(data)), ...u32(data.length), ...u32(data.length), ...u16(n.length), ...u16(0)];
    const head = Uint8Array.from([...u32(0x04034b50), ...info, ...n]);
    local.push(head, data);
    central.push(Uint8Array.from([...u32(0x02014b50), ...u16(20), ...info, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...n]));
    offset += head.length + data.length;
  }
  const dir = concat(...central);
  return concat(...local, dir, Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(dir.length), ...u32(offset), ...u16(0)]));
}

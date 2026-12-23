// A made-up camera file with the same structure as a real one. No real camera data is stored in this repository.
import { encodeBody, segment, concat } from '../js/jpeg.js';

export function picture(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data.set([(x * 255) / width, (y * 255) / height, 128 + 100 * Math.sin((x + y) / 25), 255], (y * width + x) * 4);
  }
  return { data, width, height };
}

const bytes = (s) => new TextEncoder().encode(s);
const SOI = [0xff, 0xd8];

export function fakeCameraFile({ make = 'FUJIFILM', software = 'Hybrid Instant Camera FI019 Ver1.09', width = 2560, height = 1920 } = {}) {
  const tiff = new Uint8Array(600), v = new DataView(tiff.buffer);
  tiff.set(bytes('II*\0')); v.setUint32(4, 8, true);
  let heap = 200;
  const str = (s) => { const at = heap; tiff.set(bytes(s + '\0'), at); heap += s.length + 1; return [2, s.length + 1, at]; };
  const ifd = (at, entries, next) => {
    v.setUint16(at, entries.length, true);
    entries.forEach(([tag, type, count, value], i) => {
      const e = at + 2 + i * 12;
      v.setUint16(e, tag, true); v.setUint16(e + 2, type, true); v.setUint32(e + 4, count, true); v.setUint32(e + 8, value, true);
    });
    v.setUint32(at + 2 + entries.length * 12, next, true);
  };
  const date = '2026:01:02 03:04:05', thumb = concat(SOI, encodeBody(picture(160, 120), 7000));
  ifd(8, [[0x10f, ...str(make)], [0x110, ...str('FI019')], [0x112, 3, 1, 6], [0x131, ...str(software)], [0x132, ...str(date)], [0x8769, 4, 1, 100]], 140);
  ifd(100, [[0x9003, ...str(date)], [0x9004, ...str(date)]], 0);
  ifd(140, [[0x112, 3, 1, 6], [0x201, 4, 1, 600], [0x202, 4, 1, thumb.length]], 0);
  const stream = concat(bytes('FPXR\0'), [0, 2, 0, 2, 0, 0, 0, 0], new Uint8Array(47), SOI, encodeBody(picture(640, 480), 50000), new Uint8Array(62));
  const n = stream.length - 13;
  return concat(SOI, segment(0xe1, bytes('Exif\0\0'), tiff, thumb),
    segment(0xe2, bytes('FPXR\0'), [0, 1, 0, 3, 0xff, 0xff, 0xff, 0xff, 0, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, 0]),
    segment(0xe2, stream), encodeBody(picture(width, height), 1_300_000));
}

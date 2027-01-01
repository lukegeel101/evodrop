// Reads one photo taken by the camera and uses its metadata as the mould for new files.
import { segment, concat } from './jpeg.js';

const ascii = (bytes, at, n) => String.fromCharCode(...bytes.subarray(at, at + n)).replace(/\0[^]*$/, '').trim();
const isJpeg = (b) => b[0] === 0xff && b[1] === 0xd8;
const isTiff = (b) => /^(II\*\0|MM\0\*)$/.test(String.fromCharCode(...b.subarray(0, 4)));

export function readSegments(bytes) {
  if (!isJpeg(bytes)) throw new Error('That file is not a JPEG');
  const out = [];
  for (let p = 2; p + 4 <= bytes.length && bytes[p] === 0xff && bytes[p + 1] !== 0xda;) {
    const len = (bytes[p + 2] << 8) | bytes[p + 3];
    if (len < 2) break;
    out.push({ marker: bytes[p + 1], data: bytes.subarray(p + 4, p + 2 + len) });
    p += 2 + len;
  }
  return out;
}

const isExif = (s) => s.marker === 0xe1 && ascii(s.data, 0, 4) === 'Exif';

/** Walk IFD0, EXIF and IFD1. Returns { 'ifd0:112': {type, count, at, value}, ... } */
export function readTags(tiff) {
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const le = tiff[0] === 0x49, tags = {};
  const walk = (at, name) => {
    const count = view.getUint16(at, le);
    for (let i = 0; i < count; i++) {
      const e = at + 2 + i * 12, id = view.getUint16(e, le), type = view.getUint16(e + 2, le);
      const tag = { type, count: view.getUint32(e + 4, le), at: e + 8,
        value: type === 3 ? view.getUint16(e + 8, le) : view.getUint32(e + 8, le) };
      tags[`${name}:${id.toString(16)}`] = tag;
      if (name === 'ifd0' && id === 0x8769) walk(tag.value, 'exif');
    }
    const next = at + 2 + count * 12;
    if (name === 'ifd0' && next + 4 <= tiff.length && view.getUint32(next, le)) walk(view.getUint32(next, le), 'ifd1');
  };
  walk(view.getUint32(4, le), 'ifd0');
  return { tags, view, le };
}

const text = (tiff, tag) => (tag && tag.type === 2 && tag.count > 4 ? ascii(tiff, tag.value, tag.count) : '');
const DATE = /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/;

/** Date a photo was taken as "YYYY:MM:DD HH:MM:SS", or '' (JPEG, TIFF, and HEIC with a plain Exif block). */
export function photoDate(bytes) {
  try {
    let tiff;
    if (isJpeg(bytes)) tiff = readSegments(bytes).find(isExif)?.data.subarray(6);
    else if (isTiff(bytes)) tiff = bytes;
    else {
      for (let i = 0; i < bytes.length - 10 && !tiff; i++) {
        if (bytes[i] === 0x45 && bytes[i + 1] === 0x78 && bytes[i + 2] === 0x69 && bytes[i + 3] === 0x66 &&
          !bytes[i + 4] && !bytes[i + 5] && (bytes[i + 6] === 0x49 || bytes[i + 6] === 0x4d)) tiff = bytes.subarray(i + 6);
      }
    }
    if (!tiff) return '';
    const { tags } = readTags(tiff);
    return [tags['exif:9003'], tags['ifd0:132']].map((t) => text(tiff, t)).find((d) => DATE.test(d)) || '';
  } catch { return ''; }
}

export function formatDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** Turn a photo taken by the camera into a reusable template. */
export function readCamera(bytes) {
  const wrong = 'That photo was not taken by an Instax camera. Pick one from the DCIM folder on its card, usually named DSCF1234.JPG.';
  const segs = readSegments(bytes), app1 = segs.find(isExif)?.data;
  if (!app1) throw new Error(wrong);
  const tiff = app1.slice(6), { tags } = readTags(tiff);
  const software = text(tiff, tags['ifd0:131']), sof = segs.find((s) => s.marker === 0xc0)?.data;
  if (text(tiff, tags['ifd0:10f']) !== 'FUJIFILM' || !/instant camera/i.test(software) || !sof) throw new Error(wrong);
  const thumbAt = tags['ifd1:201'], thumbLen = tags['ifd1:202'];
  if (!thumbAt || !thumbLen || thumbAt.value + thumbLen.value !== tiff.length || !tags['ifd0:112']) {
    throw new Error('This camera stores its photos in a layout this tool does not know yet. Please open an issue on GitHub.');
  }
  const model = text(tiff, tags['ifd0:110']);
  return {
    model, firmware: /Ver([\d.]+)/.exec(software)?.[1] || '1.00',
    tested: model === 'FI019',
    width: (sof[3] << 8) | sof[4], height: (sof[1] << 8) | sof[2],
    exif: tiff.slice(0, thumbAt.value),
    flashpix: segs.filter((s) => s.marker === 0xe2 && ascii(s.data, 0, 4) === 'FPXR').map((s) => s.data.slice()),
  };
}

const indexOf = (hay, needle, from = 0) => {
  outer: for (let i = from; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
};
const be32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/** Swap the camera's 640x480 preview for ours, and correct the size recorded in the contents list. */
function replacePreview(flashpix, preview) {
  const parts = flashpix.map((p) => p.slice());
  const i = parts.findIndex((p) => indexOf(p, [0xff, 0xd8, 0xff]) >= 0);
  if (i < 0) return parts;
  const old = parts[i], start = indexOf(old, [0xff, 0xd8, 0xff]);
  let end = old.length;
  while (end > start && !(old[end - 2] === 0xff && old[end - 1] === 0xd9)) end--;
  parts[i] = concat(old.subarray(0, start), preview, old.subarray(end));
  const HEADER = 13; // "FPXR\0", version, type, index and offset come before the stream data
  const at = indexOf(parts[0], be32(old.length - HEADER));
  if (i === 0 || at < 0) throw new Error('This camera stores its previews in a layout this tool does not know yet.');
  parts[0].set(be32(parts[i].length - HEADER), at);
  return parts;
}

/** Assemble a finished camera file. main, thumb and preview are bodies from encodeBody(). */
export function buildPhoto(camera, { main, thumb, preview, date }) {
  if (!DATE.test(date)) throw new Error('Bad photo date');
  const SOI = [0xff, 0xd8], exif = camera.exif.slice(), { tags, view, le } = readTags(exif);
  for (const key of ['ifd0:132', 'exif:9003', 'exif:9004']) {
    if (tags[key]?.count === 20) exif.set(new TextEncoder().encode(date), tags[key].value);
  }
  for (const key of ['ifd0:112', 'ifd1:112']) if (tags[key]) view.setUint16(tags[key].at, 6, le);
  const small = concat(SOI, thumb);
  view.setUint32(tags['ifd1:202'].at, small.length, le);
  return concat(SOI,
    segment(0xe1, new TextEncoder().encode('Exif\0\0'), exif, small),
    ...replacePreview(camera.flashpix, concat(SOI, preview)).map((p) => segment(0xe2, p)),
    main);
}

/** The small settings file the camera keeps next to every photo: no lens, no film effect. */
export function buildSidecar(camera, date) {
  return new TextEncoder().encode(['Effect_information,', `MODEL,${camera.model},`, `Firmware_version,${camera.firmware},`,
    'Effect_profile,1.00,', `Date,${date.slice(0, 10).replaceAll(':', '/')},`, 'Effect_number,6,',
    'Effect1,FILTER_A,FILTER_A_01,', 'Effect2,FILTER_B,FILTER_B_01,', 'Effect3,ZOOM,0,', 'Effect4,START_X,0,',
    'Effect5,START_Y,0,', 'Effect6,FAVORITE,0,', 'EOF'].join('\r\n') + '\r\n');
}

export const photoNumber = (name) => Number(/^DSCF(\d{4})\.(?:JPG|CSV)$/i.exec(name)?.[1] || 0);
export function photoName(n) {
  if (!Number.isInteger(n) || n < 1 || n > 9999) throw new Error('Photo numbers must be between 1 and 9999.');
  return `DSCF${String(n).padStart(4, '0')}`;
}

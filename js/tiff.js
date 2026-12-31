// A small TIFF reader, because Chrome, Edge and Firefox can't open TIFF photos.
// Reads 8 and 16-bit color or gray, in strips or tiles, stored plain or with LZW, Deflate or PackBits.
import { readTags } from './camera.js';
import { CannotOpen } from './kind.js';

const MAX_PIXELS = 2 ** 28;
const damaged = () => new CannotOpen('a damaged TIFF');

/** Each unpacker returns exactly `size` bytes, or fewer if the data ends early. */
const unpackers = {
  1: (src, size) => src.subarray(0, size),
  5: lzw,
  8: inflate,
  32773: packBits,
  32946: inflate,
};

function lzw(src, size) {
  const out = new Uint8Array(size), prefix = new Uint16Array(4096), last = new Uint8Array(4096), length = new Uint16Array(4096);
  for (let i = 0; i < 256; i++) { last[i] = i; length[i] = 1; }
  let at = 0, p = 0, bits = 0, held = 0, width = 9, next = 258, old = -1;
  while (at < size) {
    while (held < width) {
      if (p >= src.length) return out.subarray(0, at);
      bits = (bits << 8) | src[p++]; held += 8;
    }
    held -= width;
    const code = bits >>> held;
    bits &= (1 << held) - 1;
    if (code === 257) break;
    if (code === 256) { width = 9; next = 258; old = -1; continue; }
    if (code > next || (old < 0 && code > 255)) throw damaged();
    // A code that isn't in the table yet means "the previous run, plus its own first byte".
    const isNew = code === next, run = isNew ? old : code, n = length[run];
    for (let k = run, i = at + n - 1; i >= at; i--, k = prefix[k]) if (i < size) out[i] = last[k];
    const first = out[at];
    if (isNew && at + n < size) out[at + n] = first;
    at += n + (isNew ? 1 : 0);
    if (old >= 0 && next < 4096) { prefix[next] = old; last[next] = first; length[next] = length[old] + 1; next++; }
    if (next >= (1 << width) - 1 && width < 12) width++;
    old = code;
  }
  return out.subarray(0, Math.min(at, size));
}

function packBits(src, size) {
  const out = new Uint8Array(size);
  let at = 0, p = 0;
  while (at < size && p < src.length) {
    const n = src[p++];
    if (n < 128) { const run = src.subarray(p, p + Math.min(n + 1, size - at)); out.set(run, at); at += run.length; p += n + 1; }
    else if (n > 128) { const end = Math.min(at + 257 - n, size); out.fill(src[p++], at, end); at = end; }
  }
  return out.subarray(0, at);
}

async function inflate(src, size) {
  const out = new Uint8Array(size), reader = new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let at = 0;
  try {
    while (at < size) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, size - at);
      out.set(part, at); at += part.length;
    }
  } catch { /* at < size, so the caller reports it */ }
  reader.cancel().catch(() => {});
  return out.subarray(0, at);
}

/** Undo "horizontal differencing", which stores each sample as the change from the pixel to its left. */
function addUp(data, rowBytes, step, wide, le) {
  for (let row = 0; row < data.length; row += rowBytes) {
    if (!wide) for (let i = row + step; i < row + rowBytes; i++) data[i] += data[i - step];
    else for (let i = row + step * 2, hi = le ? 1 : 0, lo = 1 - hi; i < row + rowBytes; i += 2) {
      const b = i - step * 2, sum = data[i + lo] + data[b + lo];
      data[i + lo] = sum; data[i + hi] += data[b + hi] + (sum >> 8);
    }
  }
}

const isDisplayP3 = (profile) => /Display P3/.test(new TextDecoder('latin1').decode(profile).replaceAll('\0', ''));

/** Returns { width, height, data (RGBA on white), orientation (1 to 8), colorSpace }. */
export async function decodeTiff(bytes) {
  let parsed;
  try { parsed = readTags(bytes); } catch { throw damaged(); }
  const { tags, view, le } = parsed;
  const list = (id) => {
    const tag = tags[`ifd0:${id.toString(16)}`], size = { 3: 2, 4: 4 }[tag?.type];
    if (!size) return [];
    const at = tag.count * size > 4 ? view.getUint32(tag.at, le) : tag.at; // short lists sit in the tag itself
    if (at + tag.count * size > bytes.length) throw damaged();
    return Array.from({ length: tag.count }, (_, i) => (size === 2 ? view.getUint16(at + i * 2, le) : view.getUint32(at + i * 4, le)));
  };
  const one = (id, otherwise) => list(id)[0] ?? otherwise;

  // RAW photos are often TIFFs whose first picture is only a small preview.
  if (tags['ifd0:c612'] || one(0xfe, 0) & 1) throw new CannotOpen('a RAW photo');

  const width = one(0x100, 0), height = one(0x101, 0), depths = list(0x102), depth = depths[0], ink = one(0x106);
  const samples = one(0x115, 1), colors = ink === 2 ? 3 : 1, unpack = unpackers[one(0x103, 1)], predictor = one(0x13d, 1);
  if (!width || !height) throw damaged();
  if (!unpack || ![0, 1, 2].includes(ink) || ![8, 16].includes(depth) || depths.some((d) => d !== depth) || samples < colors ||
    ![1, 2].includes(predictor) || one(0x153, 1) !== 1 || width * height > MAX_PIXELS) throw new CannotOpen("a kind of TIFF EvoDrop can't read");

  const tiled = Boolean(tags['ifd0:142']), planes = one(0x11c, 1) === 2 ? samples : 1, step = samples / planes, size = depth / 8;
  const partW = tiled ? one(0x142, 0) : width, partH = tiled ? one(0x143, 0) : Math.min(one(0x116, height), height);
  if (!partW || !partH || partW * partH > MAX_PIXELS) throw damaged();
  const across = Math.ceil(width / partW), perPlane = across * Math.ceil(height / partH), rowBytes = partW * step * size;
  const offsets = list(tiled ? 0x144 : 0x111), lengths = list(tiled ? 0x145 : 0x117);
  if (offsets.length < perPlane * planes) throw damaged();

  const alpha = samples > colors ? list(0x152)[0] : 0; // 1: colors are already multiplied by alpha, 2: they are not
  const data = new Uint8ClampedArray(width * height * 4).fill(255), high = size === 2 && le ? 1 : 0;
  for (let part = 0; part < perPlane * planes; part++) {
    const cell = part % perPlane, plane = Math.floor(part / perPlane), left = (cell % across) * partW, top = Math.floor(cell / across) * partH;
    const rows = tiled ? partH : Math.min(partH, height - top), need = rowBytes * rows;
    let raw = await unpack(bytes.subarray(offsets[part], offsets[part] + (lengths[part] ?? need)), need);
    if (raw.length < need) throw damaged();
    if (predictor === 2) { raw = raw.slice(); addUp(raw, rowBytes, step, size === 2, le); }
    for (let s = 0; s < step; s++) {
      const sample = planes > 1 ? plane : s, channel = sample < colors ? sample : sample === colors && alpha ? 3 : -1;
      if (channel < 0) continue;
      for (let y = 0, h = Math.min(rows, height - top), w = Math.min(partW, width - left); y < h; y++) {
        let from = y * rowBytes + s * size + high, to = ((top + y) * width + left) * 4 + channel;
        for (let x = 0; x < w; x++, from += step * size, to += 4) data[to] = raw[from];
      }
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    if (colors === 1) data[i] = data[i + 1] = data[i + 2] = ink ? data[i] : 255 - data[i];
    const a = data[i + 3];
    if (a === 255) continue;
    for (let c = i; c < i + 3; c++) data[c] = (alpha === 1 ? data[c] : (data[c] * a) / 255) + 255 - a;
    data[i + 3] = 255;
  }
  const turn = one(0x112, 1), profile = tags['ifd0:8773'];
  return {
    width, height, data, orientation: turn >= 1 && turn <= 8 ? turn : 1,
    colorSpace: profile && isDisplayP3(bytes.subarray(profile.value, profile.value + profile.count)) ? 'display-p3' : 'srgb',
  };
}

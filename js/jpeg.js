// Small baseline JPEG encoder that writes the same layout the camera does:
// one DQT, one DHT, SOF0, then the scan. 4:2:2 colour, standard Huffman tables.

const ZIGZAG = [0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,
  35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
const LUMA_Q = [16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,
  18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99];
const CHROMA_Q = [17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99,
  ...Array(32).fill(99)];

const hex = (s) => Uint8Array.from(s.replace(/\s/g, '').match(/../g), (h) => parseInt(h, 16));
const seq = (n) => Uint8Array.from({ length: n }, (_, i) => i);
const TABLES = [
  { id: 0x00, bits: [0,1,5,1,1,1,1,1,1,0,0,0,0,0,0,0], vals: seq(12) },
  { id: 0x10, bits: [0,2,1,3,3,2,4,3,5,5,4,4,0,0,1,0x7d], vals: hex(`
    01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a
    3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a929394
    95969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8
    e9eaf1f2f3f4f5f6f7f8f9fa`) },
  { id: 0x01, bits: [0,3,1,1,1,1,1,1,1,1,1,0,0,0,0,0], vals: seq(12) },
  { id: 0x11, bits: [0,2,1,2,4,4,3,4,7,5,4,4,0,1,2,0x77], vals: hex(`
    0001020311040521310612415107617113223281081442 91a1b1c109233352f0156272d10a162434e125f11718191a262728
    292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92
    939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7
    e8e9eaf2f3f4f5f6f7f8f9fa`) },
];

function huffman({ bits, vals }) {
  const code = new Uint16Array(256), size = new Uint8Array(256);
  let c = 0, k = 0;
  for (let len = 1; len <= 16; len++, c <<= 1) {
    for (let i = 0; i < bits[len - 1]; i++) { code[vals[k]] = c++; size[vals[k++]] = len; }
  }
  return { code, size };
}
const [DC_Y, AC_Y, DC_C, AC_C] = TABLES.map(huffman);

// Orthonormal 8-point DCT basis.
const COS = new Float32Array(64);
for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) {
  COS[u * 8 + x] = (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
}
const tmp = new Float32Array(64);
function dct1(src, s, step, dst, d, dstep) {
  const p = (i) => src[s + i * step];
  const a0 = p(0) + p(7), a1 = p(1) + p(6), a2 = p(2) + p(5), a3 = p(3) + p(4);
  const b0 = p(0) - p(7), b1 = p(1) - p(6), b2 = p(2) - p(5), b3 = p(3) - p(4);
  for (let u = 0; u < 8; u++) {
    const c = u * 8;
    dst[d + u * dstep] = u & 1
      ? b0 * COS[c] + b1 * COS[c + 1] + b2 * COS[c + 2] + b3 * COS[c + 3]
      : a0 * COS[c] + a1 * COS[c + 1] + a2 * COS[c + 2] + a3 * COS[c + 3];
  }
}
function dct(block, out, at) {
  for (let y = 0; y < 8; y++) dct1(block, y * 8, 1, tmp, y * 8, 1);
  for (let x = 0; x < 8; x++) dct1(tmp, x, 8, out, at + x, 8);
}

/** RGBA pixels to DCT coefficients, in scan order: Y Y Cb Cr for each 16x8 unit. */
function transform({ data, width, height }) {
  const mw = Math.ceil(width / 16), mh = Math.ceil(height / 8);
  const coef = new Float32Array(mw * mh * 256);
  const Y = [new Float32Array(64), new Float32Array(64)], cb = new Float32Array(64), cr = new Float32Array(64);
  let at = 0;
  for (let my = 0; my < mh; my++) for (let mx = 0; mx < mw; mx++) {
    cb.fill(0); cr.fill(0);
    for (let y = 0; y < 8; y++) {
      const row = Math.min(my * 8 + y, height - 1) * width;
      for (let x = 0; x < 16; x++) {
        const i = (row + Math.min(mx * 16 + x, width - 1)) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2], c = y * 8 + (x >> 1);
        Y[x >> 3][y * 8 + (x & 7)] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
        cb[c] += (-0.168736 * r - 0.331264 * g + 0.5 * b) / 2;
        cr[c] += (0.5 * r - 0.418688 * g - 0.081312 * b) / 2;
      }
    }
    for (const block of [Y[0], Y[1], cb, cr]) { dct(block, coef, at); at += 64; }
  }
  return coef;
}

function scaleTable(base, quality) {
  const s = quality < 50 ? 5000 / quality : 200 - quality * 2;
  return base.map((v) => Math.max(1, Math.min(255, Math.floor((v * s + 50) / 100))));
}

/** Entropy-code the coefficients. Returns null as soon as the scan passes maxBytes. */
function scan(coef, qY, qC, maxBytes) {
  const out = new Uint8Array(maxBytes + 1024);
  let n = 0, acc = 0, nbits = 0;
  const put = (code, size) => {
    acc = (acc << size) | code; nbits += size;
    while (nbits >= 8) {
      const byte = (acc >> (nbits - 8)) & 255;
      out[n++] = byte; if (byte === 255) out[n++] = 0;
      nbits -= 8;
    }
    acc &= (1 << nbits) - 1;
  };
  const value = (v, size) => { if (size) put(v < 0 ? v + (1 << size) - 1 : v, size); };
  const width = (v) => 32 - Math.clz32(Math.abs(v));
  const order = [0, 0, 1, 2], pred = [0, 0, 0], zz = new Int32Array(64);
  for (let at = 0, b = 0; at < coef.length; at += 64, b = (b + 1) & 3) {
    const comp = order[b], q = comp ? qC : qY, dc = comp ? DC_C : DC_Y, ac = comp ? AC_C : AC_Y;
    let last = 0;
    for (let i = 0; i < 64; i++) {
      const k = ZIGZAG[i];
      zz[i] = Math.round(coef[at + k] / q[k]);
      if (zz[i]) last = i;
    }
    const diff = zz[0] - pred[comp], ds = width(diff);
    pred[comp] = zz[0];
    put(dc.code[ds], dc.size[ds]); value(diff, ds);
    let run = 0;
    for (let i = 1; i <= last; i++) {
      if (!zz[i]) { run++; continue; }
      while (run > 15) { put(ac.code[0xf0], ac.size[0xf0]); run -= 16; }
      const s = width(zz[i]), sym = (run << 4) | s;
      put(ac.code[sym], ac.size[sym]); value(zz[i], s);
      run = 0;
    }
    if (last < 63) put(ac.code[0], ac.size[0]);
    if (n > maxBytes) return null;
  }
  if (nbits) put((1 << (8 - nbits)) - 1, 8 - nbits);
  return out.subarray(0, n);
}

export function segment(marker, ...parts) {
  const len = parts.reduce((s, p) => s + p.length, 2);
  if (len > 65535) throw new Error('JPEG segment too large');
  const out = new Uint8Array(len + 2);
  out.set([0xff, marker, len >> 8, len & 255]);
  let at = 4;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/**
 * Encode {data, width, height} RGBA at the best quality that fits in maxBytes.
 * The result starts at DQT: the caller adds the SOI marker and any metadata.
 */
export function encodeBody(image, maxBytes) {
  const coef = transform(image);
  const { width: w, height: h } = image;
  const HEADER = 700;
  let lo = 1, hi = 95, best = null;
  while (lo <= hi) {
    const q = lo === 1 && hi === 95 ? 95 : (lo + hi) >> 1;
    const qY = scaleTable(LUMA_Q, q), qC = scaleTable(CHROMA_Q, q);
    const data = scan(coef, qY, qC, maxBytes - HEADER);
    if (data) { best = { data, qY, qC, q }; lo = q + 1; } else hi = q - 1;
  }
  if (!best) throw new Error('This image could not be compressed enough for the camera');
  const zig = (t) => ZIGZAG.map((k) => t[k]);
  return concat(
    segment(0xdb, [0], zig(best.qY), [1], zig(best.qC)),
    segment(0xc4, ...TABLES.flatMap((t) => [[t.id], t.bits, t.vals])),
    segment(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x21, 0, 2, 0x11, 1, 3, 0x11, 1]),
    segment(0xda, [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0]),
    best.data, [0xff, 0xd9],
  );
}

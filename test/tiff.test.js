import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { photoDate } from '../js/camera.js';
import { photoKind } from '../js/kind.js';
import { decodeTiff } from '../js/tiff.js';
import { fakeCameraFile } from './fixtures.js';

// The files in test/photos hold one made-up picture, saved by macOS (mac-lzw) and by Python's tifffile (the rest).
const W = 61, H = 47;
const open = (name) => new Uint8Array(readFileSync(new URL(`photos/${name}.tif`, import.meta.url)));
const text = (s) => new TextEncoder().encode(s);

/** The made-up picture: ramps in red and green, noise in blue. `paint` turns each pixel into the expected color. */
function expected(paint) {
  const out = new Uint8ClampedArray(W * H * 4);
  let seed = 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    seed = (seed * 48271) % 2147483647;
    out.set([...paint([x * 4, y * 5, seed & 255], x), 255], (y * W + x) * 4);
  }
  return out;
}

for (const name of ['mac-lzw', 'deflate-predictor', '16-bit-big-endian', '16-bit-little-endian', 'tiles', 'planes']) {
  test(`opens a TIFF: ${name}`, async () => {
    const { width, height, data, orientation, colorSpace } = await decodeTiff(open(name));
    assert.deepEqual([width, height, orientation, colorSpace], [W, H, 1, 'srgb']);
    assert.deepEqual(data, expected((rgb) => rgb));
  });
}

test('opens a gray TIFF', async () => {
  assert.deepEqual((await decodeTiff(open('gray'))).data, expected(([, , b]) => [b, b, b]));
});

test('puts a see-through TIFF on white', async () => {
  assert.deepEqual((await decodeTiff(open('alpha'))).data, expected((rgb, x) => rgb.map((c) => (c * x * 4) / 255 + 255 - x * 4)));
});

test('says why a TIFF cannot be opened', async () => {
  await assert.rejects(decodeTiff(open('float')), /a kind of TIFF/);
  await assert.rejects(decodeTiff(open('mac-lzw').subarray(0, 2000)), /a damaged TIFF/);
  const cut = open('tiles');
  new DataView(cut.buffer).setUint32(4, 0xfffffff0, true);
  await assert.rejects(decodeTiff(cut), /a damaged TIFF/);
});

test('goes by what a file contains, not its name', () => {
  assert.equal(photoKind(open('mac-lzw'), 'photo.jpeg'), 'tiff');
  assert.equal(photoKind(open('tiles'), 'photo.jpeg'), 'tiff');
  assert.equal(photoKind(text('\0\0\0\x18ftypheic'), 'photo.jpg'), 'heic');
  for (const [bytes, name, why] of [
    [text('\0\0\0\x14ftypqt  '), 'clip.jpg', /a video/], [text('\0\0\0\x18ftypcrx '), 'photo.jpg', /a RAW photo/],
    [open('tiles'), 'photo.NEF', /a RAW photo/], [text('%PDF-1.7'), 'scan.jpg', /a PDF/], [text('8BPS\0\x01'), 'art.jpg', /a Photoshop file/],
    [new Uint8Array(0), 'photo.jpg', /an empty file/], [text('hello'), 'photo.jpg', /damaged, or not a photo/],
  ]) assert.throws(() => photoKind(bytes, name), why);
});

test('reads the date from a TIFF', () => {
  const jpeg = fakeCameraFile(), at = 12; // the metadata inside a camera file is itself laid out as a TIFF
  assert.equal(photoDate(jpeg.subarray(at)), '2026:01:02 03:04:05');
});

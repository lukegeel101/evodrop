import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeBody } from '../js/jpeg.js';
import { buildPhoto, buildSidecar, formatDate, photoDate, photoName, photoNumber, readCamera, readSegments } from '../js/camera.js';
import { crc32, zip } from '../js/zip.js';
import { fakeCameraFile, picture } from './fixtures.js';

const camera = readCamera(fakeCameraFile());
const date = '2025:12:31 23:59:58';
const make = () => buildPhoto(camera, {
  main: encodeBody(picture(2560, 1920), 1_300_000), thumb: encodeBody(picture(160, 120), 5000), preview: encodeBody(picture(640, 480), 30000), date,
});

test('reads the camera model, firmware and photo size', () => {
  assert.deepEqual([camera.model, camera.firmware, camera.tested, camera.width, camera.height], ['FI019', '1.09', true, 2560, 1920]);
});

test('a finished photo has the camera layout, and can itself be read as a camera photo', () => {
  const file = make();
  assert.deepEqual(readSegments(file).map((s) => s.marker), [0xe1, 0xe2, 0xe2, 0xdb, 0xc4, 0xc0]);
  assert.equal(photoDate(file), date);
  assert.deepEqual([...file.slice(-2)], [0xff, 0xd9]);
  const again = readCamera(file);
  assert.equal(again.model, 'FI019');
  const [list, stream] = again.flashpix;
  assert.equal(new DataView(list.buffer).getUint32(14), stream.length - 13);
});

test('the template is not changed by building a photo', () => {
  const before = camera.exif.slice(); make();
  assert.deepEqual(camera.exif, before);
});

test('encoder stays inside its size limit, even for noise', () => {
  // The three sizes and limits used by js/worker.js, with the hardest possible input.
  let seed = 1;
  for (const [w, h, limit] of [[160, 120, 7_000], [640, 480, 50_000], [2560, 1920, 1_300_000]]) {
    const noise = picture(w, h);
    for (let i = 0; i < noise.data.length; i++) noise.data[i] = (seed = (seed * 48271) % 2147483647) & 255;
    assert.ok(encodeBody(noise, limit).length <= limit, `${w}x${h}`);
  }
});

test('rejects photos from anything else', () => {
  assert.throws(() => readCamera(fakeCameraFile({ make: 'Apple' })), /not taken by an Instax/);
  assert.throws(() => readCamera(fakeCameraFile({ software: 'Digital Camera X100V Ver2.00' })), /not taken by an Instax/);
  assert.throws(() => readCamera(new Uint8Array([1, 2, 3, 4])), /not a JPEG/);
});

test('file names, dates and sidecar', () => {
  assert.equal(photoNumber('DSCF1057.JPG'), 1057);
  assert.equal(photoNumber('._DSCF1057.JPG'), 0);
  assert.equal(photoNumber('IMG_1685.jpeg'), 0);
  assert.equal(photoName(42), 'DSCF0042');
  assert.throws(() => photoName(10000));
  assert.equal(formatDate(new Date(2026, 0, 2, 3, 4, 5)), '2026:01:02 03:04:05');
  assert.equal(photoDate(new Uint8Array(50)), '');
  const csv = new TextDecoder().decode(buildSidecar(camera, date));
  assert.match(csv, /MODEL,FI019,\r\n/); assert.match(csv, /Date,2025\/12\/31,\r\n/); assert.match(csv, /EOF\r\n$/);
});

test('zip', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = zip([{ name: 'a.txt', data: new Uint8Array([1, 2]) }]);
  assert.equal(new DataView(z.buffer).getUint32(0, true), 0x04034b50);
});

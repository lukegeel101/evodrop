import { buildSidecar, formatDate, photoDate, photoName, photoNumber, readCamera } from './camera.js';
import { CannotOpen, photoKind } from './kind.js';
import { zip } from './zip.js';

const $ = (id) => document.getElementById(id);
const canOpenCard = 'showDirectoryPicker' in window;
const state = { camera: null, folder: null, last: 0, photos: [], busy: false };
const say = (message) => { $('status').textContent = $('save-status').textContent = message; }; // shown at the top and next to Save
const bytesOf = async (file) => new Uint8Array(await file.arrayBuffer());
const plural = (n) => `${n} photo${n === 1 ? '' : 's'}`;

/* ---------- 1. Camera ---------- */

if (!canOpenCard) {
  $('open-card').hidden = $('where').hidden = $('gray').hidden = true;
  $('pick-reference').classList.add('primary');
  $('camera-help').textContent = 'Choose the newest photo your camera took, from the DCIM folder on its SD card.';
  $('reference-hint').textContent = 'EvoDrop copies its format, so your camera recognizes the result. In Chrome or Edge on a computer, you can open the SD card directly instead.';
}

/** Find the camera's photo folder, whether the person picked the card, DCIM or the folder itself. */
async function findPhotoFolder(root) {
  const found = [];
  const look = async (dir, depth) => {
    const numbers = new Map();
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind === 'file' && photoNumber(name)) numbers.set(name, photoNumber(name));
      else if (handle.kind === 'directory' && depth < 2 && (name === 'DCIM' || /^\d{3}/.test(name))) await look(handle, depth + 1);
    }
    if (numbers.size) found.push({ dir, numbers, last: Math.max(...numbers.values()) });
  };
  await look(root, 0);
  return found.sort((a, b) => b.last - a.last)[0];
}

async function openCard() {
  let root;
  try { root = await showDirectoryPicker({ id: 'sd-card', mode: 'readwrite' }); } catch (e) {
    if (e.name === 'AbortError') return say('No card selected. Look for it in the left sidebar of that window.');
    throw e;
  }
  await useCard(root);
}

async function useCard(root) {
  say('Reading the card...');
  const folder = await findPhotoFolder(root);
  if (!folder) throw new Error('No camera photos found there. Open the SD card itself, and make sure your camera has taken at least one photo on it.');
  const names = [...folder.numbers].filter(([n]) => /\.jpg$/i.test(n)).sort((a, b) => b[1] - a[1]).map(([n]) => n);
  let problem;
  for (const name of names.slice(0, 20)) {
    try {
      const camera = readCamera(await bytesOf(await (await folder.dir.getFileHandle(name)).getFile()));
      connect(camera, folder.last, folder.dir);
      return;
    } catch (e) { problem = e; }
  }
  throw problem || new Error('No camera photos found on that card.');
}

function connect(camera, last, dir) {
  Object.assign(state, { camera, last, folder: dir || null });
  $('camera-name').textContent = `Connected: Instax ${camera.model === 'FI019' ? 'Mini Evo' : camera.model}, firmware ${camera.firmware}.` +
    (camera.tested ? '' : ' EvoDrop is untested with this model, so try one photo first.');
  $('first-number').value = last ? last + 1 : '';
  $('step-camera').hidden = true;
  $('step-photos').hidden = false;
  say('Camera connected');
  refresh();
}

/* ---------- 2. Photos ---------- */

/** Try the browser first. If it can't open the photo, go by what the file contains, because its name can be wrong. */
async function decode(file) {
  try { return { bitmap: await createImageBitmap(file), source: file }; } catch { /* convert it below */ }
  const bytes = await bytesOf(file), kind = photoKind(bytes, file.name);
  let source;
  if (kind === 'heic') {
    say('Opening HEIC photos. The first one takes a few seconds.');
    const { heicTo } = await import('../vendor/heic-to.min.js');
    source = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.95 });
  } else {
    const { decodeTiff } = await import('./tiff.js');
    source = await tiffToJpeg(await decodeTiff(bytes));
  }
  return { bitmap: await createImageBitmap(source), source };
}

async function tiffToJpeg({ data, width: w, height: h, orientation, colorSpace }) {
  const image = await createImageBitmap(new ImageData(data, w, h, { colorSpace }));
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  [canvas.width, canvas.height] = orientation > 4 ? [h, w] : [w, h];
  ctx.setTransform(...[
    [1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, w, 0], [-1, 0, 0, -1, w, h], [1, 0, 0, -1, 0, h],
    [0, 1, 1, 0, 0, 0], [0, 1, -1, 0, h, 0], [0, -1, -1, 0, h, w], [0, -1, 1, 0, 0, w],
  ][orientation - 1]);
  ctx.drawImage(image, 0, 0);
  image.close();
  const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
  if (!jpeg) throw new CannotOpen('too large for this browser');
  return jpeg;
}

async function addPhotos(files) {
  if (!files.length || state.busy) return;
  const failed = [];
  await working(async () => {
    $('done').hidden = true;
    for (const [i, file] of files.entries()) {
      say(`Opening photo ${i + 1} of ${files.length}...`);
      try {
        const { bitmap, source } = await decode(file);
        const { width, height } = bitmap, s = Math.min(1, 900 / Math.max(width, height));
        const preview = await createImageBitmap(bitmap, { resizeWidth: Math.max(1, Math.round(width * s)), resizeHeight: Math.max(1, Math.round(height * s)), resizeQuality: 'high' });
        bitmap.close();
        const date = photoDate(await bytesOf(file)) || formatDate(new Date(file.lastModified));
        const photo = { name: file.name, source, preview, date, wide: width > height, fit: false, x: 0.5, y: 0.5 };
        state.photos.push(photo);
        addPrint(photo);
      } catch (e) { console.error(e); failed.push(`${file.name} (${e instanceof CannotOpen ? e.message : 'damaged, or not a photo'})`); }
    }
  });
  refresh();
  say(failed.length ? `Could not open ${failed.join(', ')}. EvoDrop opens JPEG, HEIC, PNG, WebP and TIFF photos.` : `${plural(state.photos.length)} ready`);
}

/** Draw a photo into a w x h frame, either filling it (cropped around x, y) or showing all of it. */
function draw(ctx, image, photo, w, h) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  const s = Math[photo.fit ? 'min' : 'max'](w / image.width, h / image.height);
  const iw = image.width * s, ih = image.height * s;
  ctx.drawImage(image, (w - iw) * (photo.fit ? 0.5 : photo.x), (h - ih) * (photo.fit ? 0.5 : photo.y), iw, ih);
}

function addPrint(photo) {
  const li = $('print').content.firstElementChild.cloneNode(true);
  const canvas = li.querySelector('canvas'), fit = li.querySelector('.fit');
  const paint = () => {
    li.querySelector('.paper').classList.toggle('wide', photo.wide);
    [canvas.width, canvas.height] = photo.wide ? [496, 372] : [372, 496];
    draw(canvas.getContext('2d'), photo.preview, photo, canvas.width, canvas.height);
    canvas.classList.toggle('fixed', photo.fit);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${photo.name}. ${photo.fit ? 'Showing the whole photo.' : 'Drag, or use the arrow keys, to adjust the crop.'}`);
    canvas.title = photo.fit ? '' : 'Drag to adjust the crop';
    fit.setAttribute('aria-pressed', photo.fit);
  };
  const move = (dx, dy) => {
    if (photo.fit || state.busy) return;
    const s = Math.max(canvas.clientWidth / photo.preview.width, canvas.clientHeight / photo.preview.height);
    const slackX = photo.preview.width * s - canvas.clientWidth, slackY = photo.preview.height * s - canvas.clientHeight;
    const clamp = (v) => Math.min(1, Math.max(0, v));
    if (slackX > 0.5) photo.x = clamp(photo.x - dx / slackX);
    if (slackY > 0.5) photo.y = clamp(photo.y - dy / slackY);
    paint();
  };
  canvas.addEventListener('pointerdown', (e) => { if (!photo.fit) canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (canvas.hasPointerCapture(e.pointerId)) move(e.movementX, e.movementY); });
  canvas.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
    if (d && !photo.fit) { e.preventDefault(); move(...d); }
  });
  li.querySelector('.turn').onclick = () => { photo.wide = !photo.wide; photo.x = photo.y = 0.5; paint(); };
  fit.onclick = () => { photo.fit = !photo.fit; paint(); };
  li.querySelector('.remove').onclick = () => {
    state.photos.splice(state.photos.indexOf(photo), 1); photo.preview.close(); li.remove(); refresh();
    say(state.photos.length ? `${plural(state.photos.length)} ready` : 'Camera connected');
  };
  for (const b of li.querySelectorAll('button')) b.setAttribute('aria-label', `${b.textContent}: ${photo.name}`);
  paint();
  $('prints').append(li);
}

/* ---------- 3. Save ---------- */

function refresh() {
  const n = state.photos.length;
  $('save').hidden = !n || !state.camera;
  $('number-row').hidden = Boolean(state.folder);
  $('save-title').textContent = state.folder ? '3. Save to your SD card' : '3. Download your photos';
  $('save-help').textContent = state.folder ? 'New files are added next to your camera photos. Nothing is replaced.'
    : 'This number must be higher than every DSCF photo already on your card.';
  $('save-button').textContent = state.folder ? `Save ${plural(n)}` : `Download ${plural(n)}`;
}

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let jobs = 0;
const convert = (job, transfer) => new Promise((resolve, reject) => {
  const id = ++jobs;
  const finish = (settle, value) => { worker.removeEventListener('message', onMessage); worker.removeEventListener('error', onError); settle(value); };
  const onMessage = ({ data }) => { if (data.id === id) data.error ? finish(reject, new Error(data.error)) : finish(resolve, data.file); };
  const onError = (e) => finish(reject, new Error(e.message || 'The converter could not start.'));
  worker.addEventListener('message', onMessage);
  worker.addEventListener('error', onError);
  worker.postMessage({ id, ...job }, transfer);
});

/** Render at the camera's size. The camera is held upright, so it stores every photo on its side. */
async function render(photo, camera) {
  const image = await createImageBitmap(photo.source);
  const { width: W, height: H } = camera;
  const make = (w, h, paint) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high';
    paint(ctx); return c;
  };
  const full = make(W, H, (ctx) => {
    if (photo.wide) draw(ctx, image, photo, W, H);
    else { ctx.translate(0, H); ctx.rotate(-Math.PI / 2); draw(ctx, image, photo, H, W); }
  });
  image.close();
  const preview = make(640, 480, (ctx) => ctx.drawImage(full, 0, 0, 640, 480));
  const thumb = make(160, 120, (ctx) => ctx.drawImage(preview, 0, 0, 160, 120));
  const pixels = (c) => { const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height); return { data, width, height }; };
  const job = { camera, main: pixels(full), preview: pixels(preview), thumb: pixels(thumb), date: photo.date };
  return convert(job, [job.main.data.buffer, job.preview.data.buffer, job.thumb.data.buffer]);
}

async function writeNew(dir, name, data) {
  try { await dir.getFileHandle(name); } catch (e) {
    if (e.name !== 'NotFoundError') throw e;
    const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await out.write(data); await out.close();
    const saved = await bytesOf(await (await dir.getFileHandle(name)).getFile());
    if (saved.length !== data.length || saved.some((b, i) => b !== data[i])) throw new Error(`${name} did not save correctly. Check the card and try again.`);
    return;
  }
  throw new Error(`${name} already exists on the card, so nothing was replaced. Connect the card again.`);
}

async function save() {
  const { camera, folder, photos } = state, total = photos.length;
  // A card that was dragged in starts read-only, so ask before writing to it.
  const write = { mode: 'readwrite' };
  if (folder && await folder.queryPermission(write) !== 'granted' && await folder.requestPermission(write) !== 'granted') {
    throw new Error('Your browser needs permission to save to the card. Click Save again and allow it.');
  }
  let number = state.last + 1;
  if (folder) number = Math.max(number, (await findPhotoFolder(folder))?.last + 1 || 0);
  else {
    number = $('first-number').valueAsNumber;
    photoName(number);
    if (number <= state.last) throw new Error(`The first number must be higher than ${state.last}.`);
  }
  photoName(number + total - 1);
  const files = [], first = number;
  for (const [i, photo] of photos.entries()) {
    say(`Converting photo ${i + 1} of ${total}...`);
    const data = await render(photo, camera), base = photoName(number);
    const pair = [{ name: `${base}.JPG`, data }, { name: `${base}.CSV`, data: buildSidecar(camera, photo.date) }];
    if (folder) for (const f of pair) await writeNew(folder, f.name, f.data);
    else files.push(...pair);
    state.last = number++;
  }
  if (!folder) {
    const url = URL.createObjectURL(new Blob([zip(files)], { type: 'application/zip' }));
    Object.assign(document.createElement('a'), { href: url, download: 'evodrop-photos.zip' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  finish(folder, first, number - 1);
}

function finish(folder, first, last) {
  const names = first === last ? photoName(first) : `${photoName(first)} to ${photoName(last)}`;
  $('done-title').textContent = folder ? `Saved to your card as ${names}` : 'Downloaded. Now copy them to your card';
  const steps = folder ? [] : ['Open the zip file you just downloaded.', "Copy everything inside it to your card's DCIM/101_FUJI folder, next to your camera's own photos. If you're asked to replace a file, stop and use a higher first number."];
  steps.push('Eject the card before you take it out.', 'Put it in the camera and open playback. Photos keep the date they were taken, so scroll back if you don\'t see them at the end.', 'Print one first to check that you like it.');
  $('done-steps').replaceChildren(...steps.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
  clearPhotos();
  $('done').hidden = false;
  $('done').focus();
  say(folder ? 'Saved' : 'Downloaded');
}

function clearPhotos() {
  for (const p of state.photos) p.preview.close();
  state.photos = []; $('prints').replaceChildren(); $('first-number').value = state.last ? state.last + 1 : ''; refresh();
}

/* ---------- Wiring ---------- */

async function working(task) {
  if (state.busy) return;
  state.busy = true;
  for (const b of document.querySelectorAll('main button, main input')) b.disabled = true;
  try { await task(); } catch (e) { console.error(e); say(e.message); } finally {
    state.busy = false;
    for (const b of document.querySelectorAll('main button, main input')) b.disabled = false;
  }
}

async function useReference(file) {
  if (file) await connecting(async () => connect(readCamera(await bytesOf(file)), photoNumber(file.name)));
}
const connecting = async (task) => { await working(task); if (state.camera) $('pick-photos').focus(); };
$('open-card').onclick = () => connecting(openCard);
$('pick-reference').onclick = () => $('reference-input').click();
$('reference-input').onchange = async (e) => { const [f] = e.target.files; await useReference(f); e.target.value = ''; };
$('pick-photos').onclick = () => $('photo-input').click();
$('photo-input').onchange = async (e) => { const files = [...e.target.files]; e.target.value = ''; await addPhotos(files); };
$('save-button').onclick = () => working(save);
$('again').onclick = () => { $('done').hidden = true; $('screen').scrollIntoView({ block: 'center' }); $('pick-photos').focus(); say('Camera connected'); };
$('change-camera').onclick = () => {
  Object.assign(state, { camera: null, folder: null, last: 0 });
  $('step-camera').hidden = false; $('step-photos').hidden = true; refresh(); say("Start with your camera's SD card");
};

addEventListener('dragover', (e) => { e.preventDefault(); $('screen').classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('screen').classList.remove('over'); });
addEventListener('drop', (e) => {
  e.preventDefault(); $('screen').classList.remove('over');
  const files = [...e.dataTransfer.files];
  if (state.camera) return addPhotos(files);
  const handle = canOpenCard && e.dataTransfer.items[0]?.getAsFileSystemHandle?.(); // must be called before any await
  connecting(async () => {
    const dropped = await handle;
    if (dropped?.kind === 'directory') return useCard(dropped);
    if (files[0]) connect(readCamera(await bytesOf(files[0])), photoNumber(files[0].name));
  });
});

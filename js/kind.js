// Works out what a file really is from its first bytes. Its name can be wrong: Photos on a Mac can export a TIFF named .jpeg.

/** Thrown when EvoDrop knows why it can't open a file. The message finishes "Could not open photo.jpg (...)". */
export class CannotOpen extends Error {}

const RAW = /\.(dng|cr2|cr3|crw|nef|nrw|arw|raf|orf|rw2|pef|srw)$/i;

/** Returns 'heic' or 'tiff', which EvoDrop can convert, or throws CannotOpen. */
export function photoKind(bytes, name = '') {
  const start = String.fromCharCode(...bytes.subarray(0, 12));
  const brand = start.slice(4, 8) === 'ftyp' ? start.slice(8, 12) : '';
  if (!bytes.length) throw new CannotOpen('an empty file');
  if (RAW.test(name) || brand === 'crx ') throw new CannotOpen('a RAW photo');
  if (/^(he[iv][cxms]|mif1|msf1)$/.test(brand)) return 'heic';
  if (/^(II\*\0|MM\0\*)/.test(start)) return 'tiff';
  if (/^(qt  |mp4|iso|M4V|avc1|3gp)/.test(brand) || start.startsWith('\x1aE\xdf\xa3')) throw new CannotOpen('a video');
  if (start.startsWith('%PDF')) throw new CannotOpen('a PDF');
  if (start.startsWith('8BPS')) throw new CannotOpen('a Photoshop file');
  throw new CannotOpen('damaged, or not a photo');
}

# Gotchas

## Never commit a real camera photo

Mini Evo photos contain a maker note that appears to include the camera's serial number.
Tests use a made-up file from `test/fixtures.js` instead.

## Very noisy images could fail to encode

The encoder used to stop at quality 5, which could be too large for the thumbnail limits.
It now goes down to quality 1, and a test encodes pure noise at all three sizes.

## macOS adds hidden files

Finder can add `._DSCF1234.JPG` files next to photos it copies to the card.
They are not photos.
EvoDrop ignores them when it looks for the highest photo number.
To remove them, run `dot_clean -m` on the card's `DCIM` folder.

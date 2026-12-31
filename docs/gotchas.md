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

## The SD card seems to be missing from the picker

The browser opens its folder picker in Documents or the last folder used, and a web page can't point it at an SD card.
On a Mac the card's icon shows on the desktop, but the card is not inside the Desktop folder, so people looked there and didn't find it.
The page now says to look in the sidebar under Locations, and accepts the card's icon dragged onto it.

## Photos look grayed out in the first window

Step 1 opens a folder picker, which grays out every file.
People expected to choose their photos there.
The page now says to choose the card first and add photos in the next step.

## A photo named .jpeg would not open

The page said "Could not open" for a photo edited in Facetune and copied out of Photos on a Mac.
The file was named `.jpeg` but was really a TIFF, and Chrome can't open TIFF.
EvoDrop now goes by what a file contains instead of its name, opens TIFFs itself, and says why when it can't open something.
To check a file on a Mac, run `file photo.jpeg`.

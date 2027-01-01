# How it works

Fujifilm says the Mini Evo prints "JPEG images taken with this unit".
A normal JPEG copied to the card does not appear in playback.
EvoDrop reads one photo taken by your camera and builds new files with the same structure.

We don't know which of these details the camera checks, so EvoDrop matches all of them.

| Part | What the camera writes | What EvoDrop does |
|---|---|---|
| Name | `DSCF1234.JPG` in `DCIM/101_FUJI` | Continues from the highest number |
| Image | 2560 x 1920 baseline JPEG, 4:2:2 color, about 1.3 MB | Encodes to match, with its own small encoder |
| Rotation | Always stored sideways with orientation 6 | Same |
| EXIF | Make, model, firmware, maker note | Copied from your camera's photo, with your photo's date |
| Thumbnail | 160 x 120 JPEG in the EXIF block | Replaced with your photo |
| Preview | 640 x 480 JPEG in a FlashPix (`FPXR`) block | Replaced with your photo, and its recorded size updated |
| Settings file | `DSCF1234.CSV` with lens and film effects | Written with no effects |

## Code

- `js/camera.js` reads the camera's photo and assembles new ones.
- `js/jpeg.js` is the JPEG encoder.
- `js/kind.js` works out what a file is from its contents.
- `js/tiff.js` opens TIFF photos, which most browsers can't.
- `js/worker.js` runs the conversion off the main thread.
- `js/zip.js` writes the download for browsers that can't open the card.
- `js/app.js` is the page.

The page's content security policy only allows connections to its own address, so photos can't be sent to another site.

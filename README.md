<p align="center"><img src="icon.svg" width="84" alt=""></p>
<h1 align="center">EvoDrop</h1>
<p align="center"><strong>Print any photo on your Instax Mini Evo.</strong></p>
<p align="center"><a href="https://lukegeel101.github.io/evodrop/"><img src="https://img.shields.io/badge/Open_EvoDrop-ffd25e?style=for-the-badge" alt="Open EvoDrop"></a></p>

[![Walkthrough: open the SD card, choose photos, adjust them, save, and print](docs/demo.gif)](https://lukegeel101.github.io/evodrop/docs/demo.mp4)

<p align="center"><a href="https://lukegeel101.github.io/evodrop/docs/demo.mp4">Watch the full-size video</a> (49 seconds, captions, no sound). The file windows are recreated and may look a little different on your computer.</p>

The Mini Evo ignores photos it didn't take, even when you copy them to its SD card.
EvoDrop converts your photos so the camera shows them and prints them like its own.

- **Nothing to install.** It's a web page.
- **Private.** Photos are converted in your browser and never uploaded.
- **Safe for your card.** It only adds new files and never replaces one.
- **Works with your photos.** JPEG, HEIC, PNG, WebP and TIFF, with cropping built in.

## How to use it

1. Put the camera's SD card in your computer and open **[EvoDrop](https://lukegeel101.github.io/evodrop/)**.
2. Click **Open SD card** and pick the card, or drag its icon onto the page.
   On a Mac the card is in the left sidebar under **Locations**, often called **Untitled**. On Windows it's under **This PC**.
   Choose the card, not your photos: photos look grayed out in that window.
3. Drop in your photos, adjust the crop if you like, and click **Save**.
4. Eject the card, put it back in the camera, and print from playback.

**Open SD card** needs Chrome or Edge on a computer.
In other browsers, choose the newest photo your camera took, then download a zip and copy its contents to `DCIM/101_FUJI` on the card.

You need at least one photo taken by the camera on the card.
EvoDrop uses it as the pattern for the new files.

## Tested cameras

| Camera | Firmware | Shows photos | Prints |
|---|---|---|---|
| Instax Mini Evo (FI019) | 1.09 | Yes | Yes |

The method was confirmed on that camera.
Tried another one? [Tell us how it went](https://github.com/lukegeel101/evodrop/issues).

## How it works

Each new file copies the structure of your camera's own photos: size, name, metadata, both built-in previews and the small settings file next to each photo.
The details are in [docs/how-it-works.md](docs/how-it-works.md).

Because of that, converted photos carry your camera's metadata, including what appears to be its serial number, as every photo from the camera does.
Keep that in mind if you share the converted files.

## Run it yourself

There is no build step and nothing to install.

```sh
git clone https://github.com/lukegeel101/evodrop.git
cd evodrop
npm start   # then open http://localhost:8080
npm test
```

## License

[MIT](LICENSE).
HEIC support uses [heic-to](https://github.com/hoppergee/heic-to) (LGPL-3.0), included unmodified in `vendor/`.

EvoDrop is not affiliated with or endorsed by Fujifilm.
Instax and Mini Evo are trademarks of FUJIFILM Corporation.

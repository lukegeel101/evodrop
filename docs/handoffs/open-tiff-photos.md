Updated: 2027-01-01 on mac16
Branch: open-tiff-photos at 2b52e75 plus this commit, base main
Claim: none (released)   PR: https://github.com/lukegeel101/evodrop/pull/5

## Environment traps

- This repository is public, and a real camera photo can hold the camera's serial number.
  Never commit one.
  The files in `test/photos` are small made-up images.
- GitHub Pages serves `main`, so merging this pull request releases it.
  Wait for the rebuild before testing: `curl -s https://lukegeel101.github.io/evodrop/ | cmp - index.html`.
- Merging on the website can put a private email address in the commit.
  Merge with `gh pr merge 5 --squash --author-email <no-reply address>` and check with `git log --format='%ae %ce' -3`.
- The branch `session-handoff` has no pull request and conflicts with this one in `docs/gotchas.md`.
  Both add entries at the end, so keep both sides.
  Check with `git merge-tree --write-tree origin/open-tiff-photos origin/session-handoff`.

## Done and verified

- Cause: a photo named `.jpeg` was really a big-endian TIFF, which Chrome can't open.
  On `main` in headless Chromium, that file gave "Could not open" and a JPEG copy of it gave "1 photo ready".
- `js/kind.js` works out what a file is from its contents, and `js/tiff.js` decodes TIFFs.
  `decode` in `js/app.js` tries the browser first and uses them only when that fails.
- Tests: 19 of 19 pass locally on 2027-01-01, and the CI `test` job passed at 2b52e75.
- These matched their reference images in headless Chromium, with a mean difference under 1:
  all 8 orientations, a Display P3 TIFF, a HEIC, a HEIC named `.jpg`, and a 3672x4896 TIFF named `.jpeg`.
  As a control, the Display P3 file differed by 11.95 from a reference with the wrong colors.
- The full-size TIFF took 564 ms to decode.
- About 86,000 runs on corrupted files all decoded or gave a clear error, and the slowest took 699 ms.
- Adding good and bad files together kept the good one and gave a reason for each bad one.
- Saving produced a zip with a photo that kept the original's date, plus its CSV.
- The message fits without overflow at 1100 and 390 pixels wide.

## Not verified or in flight

- The pull request is open and not merged, so the live site still has the old behavior.
- The original failing file was not run through the new code.
  The same photo, saved again as an LZW TIFF by macOS, was used instead.
- No photo converted from a TIFF has been printed on a real camera.
- Safari, Firefox, Edge and Windows have not been tested.
- CMYK, floating point and JPEG-compressed TIFFs are not supported and say so.
- The browser and corruption test scripts were temporary and are not in this repository.

## Regression controls

- `npm test` must report 19 passing tests.
  The `session-handoff` branch says 8, which was right before this work.
- A JPEG must still open through the browser's own decoder, without reaching `js/tiff.js`.
- A file named `.jpeg` that holds a TIFF must give "1 photo ready".
- After a change to `js/camera.js`, `js/jpeg.js` or `js/worker.js`, print one photo on a real camera before announcing it.

## Next step

Merge pull request 5, once the owner says to.
Then add the original TIFF on the live site and print it on the camera.

## Open questions

- Should `session-handoff` get its own pull request or be closed?
  It holds three gotchas that are not on `main`.
- Should the browser tests be added to the repository and CI?
- Firmware 1.06 works, according to issue 4, which nobody has answered yet.
  The mini Evo 2 and the Wide Evo are still unknown.
- Ruled out: the photo's dimensions and damage to the file, because a JPEG made from it at the same size opened.

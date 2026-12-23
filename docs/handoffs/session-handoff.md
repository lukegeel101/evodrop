Updated: 2026-12-23 on mac16
Branch: session-handoff at fef88c7 plus this commit, base main
Claim: held by mac16   PR: none

## Environment traps

- This repository is public.
  Never commit a real camera photo, because its maker note appears to hold the camera's serial number.
  Check with `git grep --cached -n FUJIFILM`, which should only match code, docs and the made-up fixture.
- GitHub Pages serves `main` from the root, so every merge to `main` is a release.
  Wait for the rebuild before testing: `curl -s https://lukegeel101.github.io/evodrop/ | cmp - index.html`.
- Commits must use the GitHub no-reply address, and merges need `--author-email` with it.
  Check with `git log --format='%ae %ce' | sort -u`.
- The page's content security policy blocks other hosts and inline styles.
  A new external script, font or style attribute fails without an obvious error on the page.

## Done and verified

- The site is live at https://lukegeel101.github.io/evodrop/ and pull requests 1, 2 and 3 are merged.
- Tests pass: 8 of 8 locally and in CI on `main` at fef88c7.
- The first conversion script's files showed up and printed on a real Mini Evo (FI019, firmware 1.09), as reported by the owner.
- Seven photos converted by the site's code through the zip path also showed up and printed on that camera, as reported by the owner.
- The owner completed the site flow in Chrome on a Mac with the real card and reported that it worked.
- Headless Chromium runs passed for saving to a card folder, the zip download, HEIC, a wrong reference photo, a broken photo and a low photo number.
- The README walkthrough is 49 seconds, has captions and has no audio track.
  Its file windows are recreated, and the README says so.

## Not verified or in flight

- Safari, Firefox, Edge and Windows have not been tested.
- Dragging the card's icon onto the page was only tested with a simulated drop.
- No other Instax model or firmware has been tested.
- Nobody knows which detail the camera checks, so the tool matches all of them.
- The browser test and video recording scripts were temporary and are not in this repository.
- This branch only adds this file and three entries in `docs/gotchas.md`.

## Regression controls

- `npm test` must report 8 passing tests.
- The file structure test must keep the segment order E1, E2, E2, DB, C4, C0.
  Real camera files have a third E2 segment, which is copied as it is.
- After a change to `js/camera.js`, `js/jpeg.js` or `js/worker.js`, print one photo on a real camera before announcing it.

## Next step

Test the site in Safari and Firefox with the zip download path, and fix what fails.
A camera is not needed for that, but one photo taken by a Mini Evo is.

## Open questions

- Does the tool work on the mini Evo 2, the Wide Evo or other firmware?
  Watch the GitHub issues for reports.
- Should the browser tests be added to the repository and CI?
- Ruled out: file format alone is not the cause, because ordinary JPEG files on the card were ignored.

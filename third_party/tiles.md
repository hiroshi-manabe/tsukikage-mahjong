## Tile faces

The artwork comes from [Japanese Mahjong Tiles](https://github.com/hiroshi-manabe/mahjong-tiles) by hiroshi-manabe. We use the [engraved designs at revision 8f52595](https://github.com/hiroshi-manabe/mahjong-tiles/tree/8f52595fea9261c1895af4cdec08c228cdc0b13b/engraved), including the standard undotted red fives. The white dragon is blank. The game renders the tile bodies and backs in CSS.

## Automatic updates

[Sync engraved tiles](https://github.com/hiroshi-manabe/tsukikage-mahjong/actions/workflows/sync-tiles.yml) checks the tile repository's `main` branch every six hours. To check immediately, select **Run workflow** on `main`. It compares the committed SVG files in `engraved/` with the revision linked above. Changes to documentation, previews or other finishes alone do not start a release.

The job validates the 37 sources, renders changed markings and saves a **tile-comparison** artifact showing the old and new faces at hand and discard sizes. Only after the game and browser tests pass does it commit the atlas and this revision link to `main` and publish the tested site. The renderer and XML parser come from the game's lockfile. No upstream build scripts run.

If the SVG structure changes or a check fails, inspect the workflow failure and any comparison image before updating the importer. If another commit reached `main` during testing, start a fresh sync against the new game revision. If deployment alone failed after the tile commit, rerun [Build and publish the table](https://github.com/hiroshi-manabe/tsukikage-mahjong/actions/workflows/pages.yml) on `main`.

## Local checks

Use Node.js 24 with `npm ci` in the game repository and a full Git checkout of the tile repository containing both the linked revision and the candidate commit. The first command only reports changes. The second updates the two local files and requires the WebP encoder `cwebp`.

```sh
node scripts/sync-tiles.mjs /path/to/mahjong-tiles --check
node scripts/sync-tiles.mjs /path/to/mahjong-tiles
```

To inspect the change locally before committing, install Playwright Chromium and run the comparison from the game repository.

```sh
npx playwright install chromium
mkdir -p test-results
git show HEAD:public/tiles/faces.svg > test-results/before.svg
node scripts/compare-tiles.mjs test-results/before.svg test-results/tiles.png
```

For a full rebuild from the working files, use the following command. This leaves the revision link unchanged.

```sh
node scripts/import-tiles.mjs /path/to/mahjong-tiles/engraved
```

The importer maps filenames such as `1m.svg` to game codes such as `m1`. It removes the ivory body and renders the markings, recessed shading and highlights onto a transparent 192 × 256 surface. The lossless WebP images are embedded in `public/tiles/faces.svg`. The build embeds this atlas in the page, so building and playing the game require no access to the tile repository.

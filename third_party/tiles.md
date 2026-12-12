## Tile faces

The artwork comes from [Japanese Mahjong Tiles](https://github.com/hiroshi-manabe/mahjong-tiles) by hiroshi-manabe. We use the [engraved designs at revision 089af3d](https://github.com/hiroshi-manabe/mahjong-tiles/tree/089af3d0c21cf503088797cab74c694c8c32f8c5/engraved), including the standard undotted red fives. The white dragon is blank. The game renders the tile bodies and backs in CSS.

To regenerate the artwork, install the WebP command-line encoder `cwebp` and run `npm ci` in a checkout of that tile revision for its SVG renderer. Then run this command from the game repository.

```sh
node scripts/import-tiles.mjs /path/to/mahjong-tiles/engraved
```

The importer maps filenames such as `1m.svg` to game codes such as `m1`. It removes the ivory body and renders the markings, recessed shading and highlights onto a transparent 192 × 256 surface. The lossless WebP images are embedded in `public/tiles/faces.svg`. The build embeds this atlas in the page, so building and playing the game require no access to the tile repository.

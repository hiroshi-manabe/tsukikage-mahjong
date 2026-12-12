## Tile faces

The artwork comes from [Japanese Mahjong Tiles](https://github.com/hiroshi-manabe/mahjong-tiles) by hiroshi-manabe. We use the [transparent markings at revision 089af3d](https://github.com/hiroshi-manabe/mahjong-tiles/tree/089af3d0c21cf503088797cab74c694c8c32f8c5/faces), including the standard undotted red fives. The white dragon is blank. The game renders the tile bodies and backs in CSS.

To rebuild the embedded artwork from a checkout of that revision, run this command from the game repository.

```sh
node scripts/import-tiles.mjs /path/to/mahjong-tiles/faces
```

The importer maps filenames such as `1m.svg` to game codes such as `m1`. The resulting `public/tiles/faces.svg` is committed here and embedded in the page at build time. Building and playing the game require no access to the tile repository.

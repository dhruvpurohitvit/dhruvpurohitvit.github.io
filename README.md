# The Private Machine

**Live site:** [dhruvpurohit.pages.dev](https://dhruvpurohit.pages.dev/)

Portfolio website of Dhruv Purohit. One 3D world: an instant camera on a desk, and a room inside its lens for every project. Nine chapters, and a plain [quick view](quick.html) with the same facts.

## Change the content
All text, links and media are in `content/`. Edit `content/profile.json`, then run:

```bash
node build.mjs
```

This writes `index.html` and `quick.html`. The site itself is static: no server code, no tracking.

The photos on the desk come from `content/media/photos.webp`: one square per project, side by side, in the order of `projects`. The cards come from `cards`.

## See it on your computer
```bash
npx http-server . -p 8080
```

Then open `http://localhost:8080`. Opening the file directly does not work, because browsers block 3D files from the disk.

## Check it
```bash
node tests/check.mjs
```

It checks facts, links, file sizes, and that no phone number or private address is inside.

## How it is built
| Folder | What |
|---|---|
| `content/` | One person's profile. Replace it to make another site |
| `engine/js/main.js` | Chapters, tour, keyboard, details |
| `engine/js/world.js` | Camera path, time of day, loading, quality levels |
| `engine/js/desk.js` | The camera on the desk: turn, zoom, photos, light |
| `engine/js/chapters.js` | The five mechanisms |
| `engine/js/surfaces.js` | Materials, baked light, reflections |
| `engine/js/lens.js` | Depth of field, bloom, haze, colour |
| `tools/` | Python scripts for Blender that make the models, textures and baked light |

**Quality:** the site measures its own frame time and steps down through four levels. Add `?tier=0` to `?tier=3` to the address to fix one level.

**Without 3D:** if WebGL is missing, the quick view opens. With "reduce motion" switched on, nothing plays by itself.

[Credits](CREDITS.md) · [Licence options](LICENSE-OPTIONS.md)

**Measure it on your own computer:** open the site, wait a few seconds, open the browser console and type `world3d.frame` (milliseconds per picture; 16.7 is 60 a second) and `world3d.tier` (quality level now in use).

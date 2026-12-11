# vendor/

`three.js` is [three.js](https://threejs.org) **r187** (MIT, see `three.LICENSE`), bundled down to only the
classes `../gl.js` uses (listed in `three-entry.js`) and minified: 544 KB, 139 KB gzipped. It is loaded lazily,
after the page text is on screen, so it never delays the first paint.

The page itself still has no npm dependencies and no build step. This file was produced once with:

```bash
npm i --no-save three@0.187.0 esbuild@0.25
npx esbuild three-entry.js --bundle --format=esm --minify --legal-comments=eof --outfile=three.js
```

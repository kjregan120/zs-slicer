# Zero Sparse Slicer

Drop in an STL, see it on the build plate, and get G-code for your 3D printer.
Everything runs in your browser. Your model never leaves your computer.

Live at **https://slicer.zerosparse.com**

## How it works

Plain HTML, CSS and JavaScript. No npm, no build step: open `index.html` through any web server and it works.

| File | What it is |
|---|---|
| `index.html` | The page |
| `style.css` | The look |
| `app.js` | Loading the STL, the 3D view, settings, slicing, the toolpath preview and the safety check |
| `lib/polyslice.js` | [Polyslice](https://github.com/jgphilpott/polyslice) 26.7.0 by Jacob Philpott (MIT), the slicing engine; its browser build, unchanged |
| `lib/three.module.js`, `lib/three.core.js` | [three.js](https://threejs.org) 0.185.1 (MIT), the 3D drawing |
| `lib/STLLoader.js`, `lib/OrbitControls.js` | three.js add-ons: read STL files, turn and zoom the view |
| `lib/LICENSE-*.txt` | The libraries' licenses |

## Safety

- Number fields have limits (nozzle 170–260 °C, bed 0–110 °C, and so on).
- Models that don't fit the chosen printer can't be sliced.
- After slicing, every move is checked against the bed size and height. If anything would go off the bed, the G-code is not offered for download.
- The skirt follows the part's outline instead of Polyslice's default circle, which can run off the bed for wide parts.

Still: check the preview, and stay near the printer for the first layers.

## Defaults

Creality Ender 5 / 5 Pro, generic PLA, 205 °C nozzle, 60 °C bed, 0.2 mm layers, 3 walls, 15 % grid infill,
one skirt line, 4 mm retraction, 150 mm/s travel. Changes are remembered in the browser.

## Run it locally

Any static web server works. For example:

```
python -m http.server 8777
```

then open http://127.0.0.1:8777. (Opening `index.html` straight from disk won't work: browsers block JavaScript modules on `file://`.)

## Updating the libraries

Download the same files from a newer version and replace them in `lib/`. three.js must stay the version Polyslice is built for
(check `peerDependencies` in Polyslice's `package.json`).

- `https://unpkg.com/@jgphilpott/polyslice@VERSION/dist/index.browser.esm.js` → `lib/polyslice.js`
- `https://unpkg.com/three@VERSION/build/three.module.js` and `three.core.js`
- `https://unpkg.com/three@VERSION/examples/jsm/loaders/STLLoader.js` and `examples/jsm/controls/OrbitControls.js`

## License

MIT. See `LICENSE`. The libraries in `lib/` keep their own MIT licenses.

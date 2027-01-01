# Immortalpowder

**▶ [Play it in your browser](https://brendanbezuko.github.io/Immortalpowder/)**

> **FREE and open source (MIT).** Anyone can fork it, modify it, remix it and build their own version, so you don't have to generate a game like this from scratch. **Contributions are very welcome!** See [CONTRIBUTING.md](CONTRIBUTING.md).

Original first-person backcountry snowboard game (Three.js + Vite). Inspired by the genre; no third-party code or assets.

- `npm install && npm run dev` (localhost only), `npm test`, `npm run build`
- Tutorial: "Learn to ride" on the map and in the menu teaches every control on an endless slope of jumps and rails, with a retro low-poly crew.
- Controls (shown on screen while you ride with a list of all the grabs; H hides them, B just the grabs): A/D carve, W go faster on the nose, S tail press, A or D then W or S (or both at once) brake, on heels / toes, F on foot when stopped (W runs, click a spot to go there). T look around from the air and click where to ride; drag the mouse to look around. Hold Space to crouch and wind a trick up with the directions: A or D spin (before or after Space), W front flip, S back flip, W then A/D rodeo, A/D then W cork; let go to throw it, press Space again in the air to grab. Without a spin, A or D in the air starts a 180. A spin or flip carries on until you land: A or D the way you spin speeds it up, the other way slows it down (W / S on a straight flip), and a carve into the jump adds to it. A grab locks in once picked. W nose press, S tail press; then add A/D to butter. Rails lock in by themselves: balance with A/D. C look back, V camera (turns with your flips and spins, or stays still while only the board turns), G map, N mini map size, P pause, O settings. Gamepad and touch work too.
- Phones and tablets: left thumb steers (up nose press, down tail press, with a side to butter), buttons for jump/grab and brake; tricks are wound up on the stick while Jump is held; starts in a low-resolution graphics mode that lowers itself further if frames are slow. Both can be changed in Settings
- Tweak defaults in `src/config.js`; physics in `src/physics.js`; terrain in `src/terrain.js`
- License: MIT. Contributions welcome (see issues).
- Extras: snowfall, speed FOV kick, 500 m milestones, pause (P), gamepad, day/night cycle, real-mountain map (G), shadows, tree species and boulders
- Developer mode (Settings, or `?dev` on the address): records the ride in the tab's memory and flags oddities; the key left of 1 marks a bug with a picture. `powderDev.report()`, `.report({ around: n })` and `.show(n)` in the page read it, by hand or by Claude in Chrome. Nothing is saved or sent
- Docs: `stories.md`, `docs/references.md`
- Privacy: no analytics or accounts. The only network use is the world map, which opens first (tiles from opentopomap.org, elevation from AWS Open Data; they see which area you look at), and the music. Settings + best score stay in localStorage.

## License and credits
- Game code: [MIT](LICENSE) (c) 2026 Brendan Bezuko. Use it, change it, sell it, just keep the license notice.
- Dependencies: [three.js](https://threejs.org) (MIT), [Leaflet](https://leafletjs.com) (BSD-2-Clause).
- Models in `public/models/` (all CC0): [Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html) by Quaternius (trees, bushes, grass); [dead_tree_trunk](https://polyhaven.com/a/dead_tree_trunk) and [tree_stump_01](https://polyhaven.com/a/tree_stump_01) by Rob Tuytel, Poly Haven. Packed with `scripts/build-trees.mjs`.
- Runs, lifts, terrain parks and roads in `public/resorts/`: (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). Refresh with `node scripts/fetch-resorts.mjs`, then `fetch-buildings.mjs` and `fetch-roads.mjs`.
- Map data: (c) OpenStreetMap contributors, SRTM, OpenTopoMap (CC-BY-SA); elevation from AWS Open Data Terrain Tiles.

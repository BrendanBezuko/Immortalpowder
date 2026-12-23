# Immortalpowder

**▶ [Play it in your browser](https://brendanbezuko.github.io/Immortalpowder/)**

> **FREE and open source (MIT).** Anyone can fork it, modify it, remix it and build their own version, so you don't have to generate a game like this from scratch. **Contributions are very welcome!** See [CONTRIBUTING.md](CONTRIBUTING.md).

Original first-person backcountry snowboard game (Three.js + Vite). Inspired by the genre; no third-party code or assets.

- `npm install && npm run dev` (localhost only), `npm test`, `npm run build`
- Controls: A/D steer, W tuck, Z/X hockey stop (S also brakes), F to step off the board and walk when stopped (F again straps in), Space jump (hold to grab, let go and hold again for the second set), W+A or W+D while crouching with Space for a cork, Q/E spin, R restart, M mute, G world map, N mini map size (click it to choose where to ride), O settings
- Phones and tablets: left thumb steers (up tucks, down brakes), buttons for jump/grab and spin; starts in a low-resolution graphics mode that lowers itself further if frames are slow. Both can be changed in Settings
- Tweak defaults in `src/config.js`; physics in `src/physics.js`; terrain in `src/terrain.js`
- License: MIT. Contributions welcome (see issues).
- Extras: snowfall, speed FOV kick, 500 m milestones, pause (P), gamepad, day/night cycle, real-mountain map (G, opt-in network), shadows, tree species and boulders
- Docs: `stories.md`, `docs/references.md`
- Privacy: no analytics or accounts. The only network use is the opt-in world map (tiles from opentopomap.org, elevation from AWS Open Data). Settings + best score stay in localStorage.

## License and credits
- Game code: [MIT](LICENSE) (c) 2026 Brendan Bezuko. Use it, change it, sell it, just keep the license notice.
- Dependencies: [three.js](https://threejs.org) (MIT), [Leaflet](https://leafletjs.com) (BSD-2-Clause).
- Map data (only if you open the map): (c) OpenStreetMap contributors, SRTM, OpenTopoMap (CC-BY-SA); elevation from AWS Open Data Terrain Tiles.

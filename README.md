# Immortalpowder

Original first-person backcountry snowboard game (Three.js + Vite). Inspired by the genre; no third-party code or assets.

- `npm install && npm run dev` (localhost only), `npm test`, `npm run build`
- Controls: A/D steer, W tuck, S brake, Space jump (hold to grab), Q/E spin, R restart, M mute, O settings
- Tweak defaults in `src/config.js`; physics in `src/physics.js`; terrain in `src/terrain.js`
- License: MIT. Contributions welcome (see issues).
- Extras: snowfall, speed FOV kick, 500 m milestones, pause (P), gamepad, day/night cycle, real-mountain map (G, opt-in network), shadows, tree species and boulders
- Docs: `stories.md`, `docs/references.md`
- Privacy: no analytics or accounts. The only network use is the opt-in world map (tiles from opentopomap.org, elevation from AWS Open Data). Settings + best score stay in localStorage.

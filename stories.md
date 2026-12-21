# User stories
1. As a player I can ride a first-person backcountry run through powder, trees and cliffs.
2. As a player I can customize terrain, trees, board, crew and sounds from an in-game settings panel (O).
3. As a player I get tricks, scoring and combos.
4. As a player my crew hollers at my tricks and wipeouts (synthesized audio only, nothing recorded).
5. As a player I can play with no accounts, tracking or network calls.
6. As a player I can use a gamepad (left stick steer, RT tuck, LT/B brake, A jump/grab, LB/RB or right stick spin, Start pause, Y restart, Back settings) with rumble on landings and crashes.
7. As a player I get a day/night cycle (sun, moon, stars, shadows, dusk/dawn colors, night headlamp) with a configurable start hour and day length.
8. As a player I see detailed models (several tree types, boulders, a shaped board with boots and gloves, detailed crew) that look like real backcountry wilderness.
9. As a player I can open a world map, pick ANY mountain on Earth (or a preset), and have that real terrain generated in real time from public elevation data (trees thin out at a latitude-based tree line, boulders above it).
10. As a player the map is opt-in: nothing is fetched from the network until I agree, and I am told exactly which servers see which data.

## Standing requirements for stories 8, 9 (so they survive model upgrades)
- Models are swappable: whatever models are used later (e.g. CC0 GLB packs), the same behavior must hold: multiple tree species placed by elevation/seed, boulders above the tree line, snow caps, instanced rendering, shadows, and collision with trees and rocks.
- Real-mountain mode must keep working with any model set: world origin = chosen point, start facing the fall line, tree line by latitude, relief slider, sea-level warning.
- Look-and-feel references and CC0 asset candidates are listed in `docs/references.md`.
11. As a player I leave persistent snow tracks (and so does my crew) that stay on the slope, and I can hold C (or click a gamepad stick) to look back and see my line, with gaps where I was airborne and wider marks when I skid.

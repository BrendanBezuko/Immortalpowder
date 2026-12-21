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
12. As a player the board handles like real snowboarding: rolling onto an edge carves (turn rate follows speed and edge angle, grip grows with edge so a flat board drifts), braking scrubs speed, I crouch and pop (hold then release Space), butter on the ground (Q/E), spin and flip in the air (Q/E, W/S) and grab (hold Space), and landings absorb with a camera dip.
13. As a player the weather changes believably (clear, partly cloudy, overcast, light snow, snowfall, heavy snow, blizzard, fog) with real clouds, wind, fog distance, dimmed light and falling snow, either dynamic or locked to a type in settings. The weather system is original, not a copy of any other game.
14. As a player the crew are AI riders using the same physics (they carve, jump, dodge trees and wipe out) and look like real people (jointed pose, helmet or beanie, goggles, backpack), and powder looks soft and volumetric (spray plumes, trailing clouds, landing bursts).
15. As a player the scenery should look photographic: surface detail and real photo-based textures/HDRIs from CC0 sources (see docs/references.md) once approved for download.

# Working Memory

> Maintained automatically during Cowork sessions. Never store secrets here —
> credentials belong in Bitwarden.

## Current goal
Make the game look like a real winter day (story 25, 26) without downloading assets; keep CI and Pages green.

## Key facts
- Rendering is HDR + ACES; lights are balanced in `main.js` (sun ~5x sky when clear). Custom shaders must include `<tonemapping_fragment>`.
- Scenery is mostly procedural. Since 2026-12-29 the owner allows free CC0 downloads, bundled in `public/` (textures via `tex()` in `gear.js`), credited in `docs/references.md`. Real product looks are fine as a style; never brand names or logos.
- `quality` setting: high = long view + bloom, low = short view, no post.
- Dev server exposes `window.__game` (player, cfg) for moving the rider to a feature when testing; not in production builds.
- Real-mountain mode needs network consent in the map; it was not exercised in the 2026-12-21 session.

## Open questions
- Make lifts rideable?
- Approve OSM piste/lift data for real resorts (story 21)?

## Progress log
- 2026-12-29 — Boots and bindings rebuilt in gear.js (`skin`/`front` place anything on the boot, `FOOTBED` under the sole); board top face winding fixed in models.js.
- 2026-12-29 — Board seating per snow kind (`seat.js`, `seated` shader patch in main.js, `makeContactShadow`) and skimming wake (`wake.js`, `wakemesh.js`). Crew boards sink by the same table but do not make wakes.
- 2026-12-29 — Deep clouds (`clouds.js`, `cloudnoise.js`), motion blur and grading (`lens.js`, `grade.js`), high graphics only; settings `clouds`, `motionBlur`, `look`. If `inFront` in main.js changes the board's depth range, change `RIG` in lens.js too. `window.__view` holds the camera still, so blur only shows without it.
- 2026-12-29 — Atmospheric scattering (`atmosphere.js`, `air.js`) and Gerstner waves on lakes (`waves.js`). `installAir()` patches three's fog chunks, so check them when upgrading three. Checked in the browser at 75 fps (the display's cap) on the generated mountain, high and low quality; not on mobile quality or a downloaded real mountain. Lakes, so waves, are only on generated mountains.
- 2026-12-29 — Water seating (`seat`, `ribbon`, `WET_SEGS`, `restOn`) and full freeze on pause (dt 0 in `frame`). Checked in the browser on the generated mountain; real-map streams only on a made-up elevation map.
- 2026-12-29 — Collisions: `CRASH_IN` (7.5 m/s into it) in physics.js decides crash or slide; `slip` and `shuffleOut` get you round and out of tree wells.
- 2026-12-29 — Long landings (`KICK`, F/O/D), hips (`HIP`, `hipHeight`), riding help (`assist`; `aimLanding`, `pullToRail` in physics.js, `landingOf`, `railAimed` in park.js), tumbling wipeouts (`tumble.js`, `p.fall`). Checked in the browser on the generated mountain, not on a real one or a phone.
- 2026-12-29 — Park rebuilt: `parksnow.js` skins over lowered terrain, `ridePipe` in physics.js, `KICK` jump table in park.js, swept rails and printed boxes in `parkmodels.js`, leaned pipe camera in main.js. Music in `music.js` (J next, K station). Checked in the browser on the generated mountain, not on a real resort; tracks were never listened to.
- 2026-12-29 — Storm fronts (`arrive`, `stormNow` in `weather.js`; wall in `front.js`) and recorded sound (`audio.js`, `scripts/make-sounds.py`). Claude cannot hear: levels were checked by meter only, so the owner's ears decide. To measure a level, clear `__game.storm.bolts` and wait 30 s first, or thunder still on its way spoils it.
- 2026-12-29 — Weather overhaul (`weather.js`, `snowfall.js`, `cloudsea.js`, sky shader) and parties outside resort buildings (`party.js` plan, `partymodel.js` drawing, sounds in `audio.js`). Checked in the browser at 75 fps on a made-up resort and a generated mountain; not on a downloaded real mountain, and the sound was not listened to. Dev hooks: `__game.weather`, `__game.hour`, `__game.newRun()`.
- 2026-12-29 — Owner wants far more snow-covered deadfall in the forest. Anything called from heightAt must be measured (deadfall doubled its cost until cached per square).
- 2026-12-29 — Owner wants natural edges to be gnarled, never uniform (streams, lakes). Shoreline wander lives in src/gnarl.js, shared by physics and shaders.
- 2026-12-29 — Owner called the ledged-plate waterfalls 'boxy'; replaced with traced streams skinned as one body (src/icefall.js). Rock is now photo-textured. Lesson: check winding of generated meshes separately from add-on parts; look at every kind on screen before shipping.
- 2026-12-29 — Owner: 'rock geometry' feedback means frozen waterfalls and high alpine rock, NOT boulders. Wants sharp, jagged, less uniform rock and ice that flows over it. Free online assets are welcome (CC0; record in docs/references.md). Menu should stay simple. Water tricks: butters and hops while skimming.
- 2026-12-29 — Owner feedback on terrain: wants it to look like real mountains: chaotic frozen waterfalls fed by a creek, caves that vary, pillow fields and boulders BIG and dense, open and frozen lakes. Water: lean back to skim with jet-ski spray, else fall in, view frosts, swim/walk out (stories 118-122). Lakes exist only on the generated mountain so far.
- 2026-12-29 — Real buildings/power from OSM (`scripts/fetch-buildings.mjs`; Overpass is slow and fails often, rerun to fill the gaps: it skips files that already have `builds`). Caves and icefalls on real mountains. Offline service worker `public/sw.js` (production only). Owner wants first person to show boots and glove only: no legs, no arms; a clean 'Tech Deck' toy look for the gear, which is a named feature (story 117); low plain highbacks (tall ribbed ones 'look stupid'); boots flat on the board.
- 2026-12-29 — Gear overhaul (`gear.js`: boots, bindings, gloves, board graphics; board shapes in `models.js`, setting `boardShape`), escape from terrain traps (`escape.js`, key U). The board deck's upward face is its second layer (the mesh is inside out); UVs account for it.
- 2026-12-29 — Resorts: lifts of every kind on their real lines with moving chairs and cabins, stations, chalets, power lines (`lifts.js` plan and cable heights, `liftmodels.js` drawing, `resort.under` tree clearing, `resort.solid` collisions). Checked in the browser with Whistler's lift data on a made-up slope; not on its downloaded elevation.
- 2026-12-29 — Crests and summits (`ridgeAt`, `cragAt`, `crestAdd` in relief.js): sharpened edge, summit horn, lee cornices, rock teeth with scoured snow and loose blocks. Checked in the browser on a synthetic elevation map set through `__game.cfg.dem`; not on a downloaded real mountain.
- 2026-12-29 — Streams: gorges and gentle banks (`bankAt`, `gorgeAt`), snow-covered ice sheets (`iceAt`, terrain raised over the water), clear water over a painted bed of stones, mossy stones and logs (`stuffAlong`, drawn in `watermesh.js`). Dev hook `window.__view = [ex, ey, ez, tx, ty, tz]` fixes the camera for checking scenery.
- 2026-12-22 — Powder sink is physical (`p.sinkD`, board clipped at the snow line), walk mode on F (`stepWalk`), Walk button on touch, X on gamepad.
- 2026-12-22 — Hockey stop on Z/X (`p.stop`, `STOP_YAW`), board rolls onto its edge in carves and stops, snow wall spray.
- 2026-12-22 — Artificially steep (45° default, to 58°), powder mounds everywhere (`pillows` setting, `moundAdd`), snow holds on steep faces, launches use arrival velocity, landings judged by speed into the slope.
- 2026-12-21 — Steeper terrain with varied pitch, balance, board flex, couloirs/cornices/rock gardens/icefalls/lakes/caves, clipping fixes, per-snow spray and trench tracks, skating on flats, head-led camera, arms hidden.
- 2026-12-21 — Realism pass: lighting, sky, snow shader, conifers, boulders, procedural ranges, bloom, longer view, first-person rig.

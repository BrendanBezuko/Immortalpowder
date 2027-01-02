# Decision Log

> One entry per significant decision. Never store secrets here.

## Format
Each entry: date, decision, rationale, alternatives considered, who decided.

---

<!-- Example
### 2026-07-09 — Use read-on-demand for Bitwarden
**Decision:** Read secrets from Bitwarden at runtime; never auto-capture to the vault.
**Rationale:** Auto-harvesting credentials is risky and rarely intended.
**Alternatives:** Auto-capture all session credentials (rejected — security risk).
**Decided by:** Michel
-->

### 2026-12-21 — Realism comes from shaders and generated geometry, not downloaded assets
**Decision:** Snow detail (ripples, grain, glitter, rock strata), conifers, boulders, sky, clouds and the distant
ranges are all computed in code. No textures, HDRIs or models are fetched or bundled.
**Rationale:** Stories 15 and 24 need the owner's approval before any asset download, and the only CC0 trees found
were 487 MB each. Procedural keeps the game offline, small (one JS bundle) and free of licensing questions, and it
never tiles or repeats. The standing requirement for stories 8 and 9 still holds: several species by elevation and
seed, snow caps, instancing, shadows, unchanged collision.
**Alternatives:** Poly Haven snow/rock textures and photoscanned models (still open, needs approval and a lighter
tree source); baked sky HDRIs (rejected: fixed time of day, and the game has a day/night cycle and weather).
**Decided by:** Claude, under the owner's standing "keep improving" instruction.

### 2026-12-21 — HDR rendering with filmic tone mapping, sun much stronger than sky
**Decision:** Render to a half-float target, bloom only what is brighter than white (sun, glitter), then ACES tone
map. Sun intensity is about 5x the sky light in clear weather; under cloud the ratio flips.
**Rationale:** Before, sky light was stronger than the sun, so nothing had form and shadows were grey. Snow in
real sun has deep blue shadows, and under cloud it has none (flat light). Tone mapping stops sunlit snow clipping
to pure white.
**Alternatives:** Keep LDR and just retune the lights (rejected: snow clips); AgX tone mapping (kept as an easy
swap if ACES looks too contrasty).
**Decided by:** Claude.

### 2026-12-21 — Generated mountains get a ring of procedural ranges that travels with the rider
**Decision:** The cone-ring backdrop is replaced by a ridged-noise mountain range (`panoramaHeight`, pure and
tested) drawn with the same haze shader as the real-terrain horizon. It is fixed relative to the rider.
**Rationale:** A generated run is an endless slope, so there is no real "other side of the valley" to draw. A
range that keeps its distance reads as far-away mountains and costs one static mesh.
**Alternatives:** World-fixed ranges (rejected: an endless descent would sink below them); keep the cones
(rejected: they were the least convincing thing on screen).
**Decided by:** Claude.

### 2026-12-21 — Longer view on "High", short view kept as "Low"
**Decision:** High quality draws terrain to 280 m (coarse chunks with skirts past 120 m), trees to 235 m, and
scales weather fog distances by 1.7. Low keeps the previous 160 m / 140 m and renders without the bloom pass.
**Rationale:** 150 m visibility on a clear day was the biggest giveaway. Weather types stay as data in
`weather.js`; only the scale changes, so storms are still storms.
**Alternatives:** Tree impostors for a much longer range (later, if needed).
**Decided by:** Claude.

### 2026-12-21 — View follows the head, not the board
**Decision:** The camera stays on the line of travel during butters and spins. The board and arms rotate in view.
The neck plus shoulders allow 150 degrees either side of the chest; past that the view whips round (the blind
side of a spin). Arms follow the board at half its angle, and switch is treated as the same stance.
**Rationale:** Owner feedback: the view spun rigidly with the board, and the arms were posed like a skier's.
**Alternatives:** Keep the full-body spin camera as a setting (not built; add if it is missed).
**Decided by:** Owner request, details by Claude.

### 2026-12-21 — Hold W to skate off flats
**Decision:** Below 4.5 m/s, holding tuck pushes the rider forward in strides. No new key.
**Rationale:** Owner feedback: flat spots trapped the rider. Tuck is unused at walking speed, and skating is what a
real rider does. It can climb a gentle rise but not a slope.
**Decided by:** Owner request, details by Claude.

### 2026-12-21 — First-person arms hidden
**Decision:** The arm models stay in the code but are never drawn. Supersedes the arm part of "View follows the head".
**Rationale:** Owner asked for them not to be visible after seeing the sideways-stance version.
**Decided by:** Owner.

### 2026-12-21 — One table (`SNOW_FX`) drives how each snow tracks and sprays
**Decision:** Track depth, berm, raggedness and floor colour, and the spray's amount, size, hang time, weight,
colour and "chip" share, are data per snow kind in `snow.js`. The terrain shader gets softness, crust, wetness and
grooming per vertex and draws the skin of each snow from them. Tracks are a lit strip with a faked trench
cross-section, not real displaced geometry.
**Rationale:** New snow types or tuning become one table row. Really displacing the terrain mesh under the board
would need a much finer mesh near the rider; the lit strip reads as a trench at a fraction of the cost.
**Alternatives:** Deforming terrain around the rider (later, if the faked trench is not convincing enough).
**Decided by:** Claude.

### 2026-12-21 — Default steepness raised to 0.55 with varied pitch
**Decision:** Default slope 0.42 -> 0.55 (mean about 30° measured over 3 km), slider max 0.8 -> 1.2, plus a slow
noise term that swings the local pitch between roughly 0.4x and 1.6x. Saved settings keep their old slope.
**Rationale:** Owner asked for real-mountain steepness. 23° is a blue run; freeride faces are 30-45°.
**Decided by:** Owner request, numbers by Claude.

### 2026-12-21 — Balance is a simple unstable pendulum, player only
**Decision:** One number (`bal`, -1..1). Instability grows with speed on a flat base, rough snow and presses; an
edge or a tuck steadies it; A/D corrects it during a press; past 1 is a fall. The crew are exempt. Default
difficulty 0.5, 0 turns it off.
**Rationale:** Owner asked for balance in presses and in riding that gets harder with speed. No new keys.
At the default, an untucked flat base starts to wobble near 50 km/h and becomes unstable around 110 km/h.
**Alternatives:** A separate balance stick or key (rejected: more to learn for little gain).
**Decided by:** Owner request, model by Claude.

### 2026-12-21 — Caves, waterfalls and lakes within a heightfield
**Decision:** The terrain stays a heightfield. A cave is a rock and ice arch model over a deep gully. A frozen
waterfall is a cliff band with an ice curtain model and water ice on the face. A lake levels the ground to its
centre height and is water ice. A cornice is a roll with a sheer face, not a true overhang.
**Rationale:** True overhangs and enclosed caves need a different terrain representation (voxels or meshes with
collision), which would mean rewriting physics, chunks and tracks.
**Alternatives:** Real enclosed caves with mesh collision (possible later as a separate piece of work).
**Decided by:** Claude.

### 2026-12-22 — Artificially steep mountains with powder mounds everywhere
**Decision:** Default steepness 1.0 (45°, slider to 1.6 = 58°), real-terrain relief 1.35 (slider to 2), natural
features 0.8, and a new `pillows` setting (0.7). `moundAdd` puts one possible mound per 7 m cell over the whole
mountain: a shelf with a long back and a short steep downhill face, gathered into fields by low-frequency noise.
Mounds stay off the start, the park, lakes and the run-in and landing of shaped features. Mound cells are memoised
per seed and settings (heightAt is still pure). Snow now holds to about 60° before it turns to rock or thins, and
the default region is deeper and softer. The park flattens to a fixed ~17° instead of a fraction of the slope.
Settings saved before this change have their steepness, relief and feature density reset once to the new defaults.
**Physics that had to change with it:** (1) a rider leaves the snow with the vertical speed they arrived with, not
the gradient of the drop under them, so pillows and cliff edges launch instead of crashing (before, riding off any
cliff band at speed was a wipeout); (2) landing impact is the speed into the surface, never more than the old
downward speed, so steep landings are soft.
**Rationale:** Owner asked for artificially steep terrain with pillows and mounds everywhere, in the spirit of
big-mountain freeride games. No art, names or levels from any other game are used.
**Alternatives:** Only raising the feature density (pillow fields stay 90 m apart); a noise-based lumpy layer
(cheaper but no distinct pillows or drop faces).
**Cost:** heightAt goes from about 0.15 to 0.3 µs per call.
**Decided by:** Owner request, design by Claude.

### 2026-12-22 — Hockey stop on Z/X, visible edge lean
**Decision:** Braking is a hockey stop: `p.stop` (-1 heel side on Z, +1 toe side on X) swings the board about 83°
across the line of travel. It adds a speed-proportional drag plus a steady edge bite scaled by snow grip, so it
reaches a dead stop and holds on a 45° face (on ice it slides). The heading stays the line of travel; only the
board, tracks, spray and crew model turn. S, the gamepad brake and the phone stick still work and pick the side
you are leaning to. The first-person board rolls onto its edge in a carve (up to about 30°) and onto the uphill
edge in a stop, and the view leans further into turns.
**Rationale:** Owner asked for turns that visibly carve and a brake that works like a real snowboard stop.
**Alternatives:** Rotating the heading itself into the stop (rejected: you would lose your line and the camera
would swing 90°).
**Decided by:** Owner request, design by Claude.

### 2026-12-22 — Powder sink in the physics, walk mode on F
**Decision:** `p.sinkD` (metres, up to 0.6) is part of the rider state: it follows snow softness and falls to zero
as speed approaches 47 km/h, jumps on soft landings, adds drag, lowers the eye and the crew models, and drives a
clip plane that cuts the first-person board off at the snow line. Walk mode (`p.walking`, `stepWalk`) is entered
with F only under 4 m/s: no gravity slide, 3 m/s on firm level snow, slower in soft snow and uphill, blocked by
faces steeper than about 55°, trees and boulders; F straps back in facing the view. Hold-W skating stays.
**Rationale:** Owner asked to really sink into powder and for a way to carry the board out of flat spots.
**Alternatives:** A teleport cursor to place the board (rejected: breaks the first-person feel and lets you skip
terrain); sinking as a camera effect only (was already there, too subtle and had no effect on riding).
**Decided by:** Owner request, design by Claude.

### 2026-12-23 — Elevation tiles are decoded from the file, never through a canvas
**Decision:** `png.js` unpacks the PNG bytes. The canvas is a fallback only, followed by a filter for lone bad pixels.
**Rationale:** Privacy tools add random noise to canvas pixels. One step of red is 256 m, which put towers on real
mountains (about 450 bad readings per tile in testing; none when decoded directly).
**Alternatives:** Only filtering spikes (rejected: hides the damage instead of avoiding it).
**Decided by:** Claude, from the owner's report.

### 2026-12-23 — Maps are cached as viewed, not bundled
**Decision:** Tiles go into the browser's Cache Storage as they are viewed (oldest dropped past 1,500), with a clear button
and a setting to turn it off. Generated mountains draw their mini map locally with no network at all.
**Rationale:** Owner asked for local maps. OpenTopoMap does not allow bulk downloading, and a useful offline copy of every
mountain would be many gigabytes. Saved tiles reveal where someone has looked, hence the controls.
**Alternatives:** Self-hosted map extracts for a few chosen mountains (possible later, needs approval and hosting).
**Decided by:** Owner request, approach by Claude.


### 2026-12-29 — Streams: everything about a stretch is read off its place
**Decision:** Whether a stretch of stream is a gorge, which bank is cut, how far ice has grown over it and where its stones
and logs lie are all noise sampled at the nearest point of its centre line (`water.js`). The ground, the snow, the water
shader and the scenery each ask the same functions. A full ice sheet is the terrain itself, raised just above the water
and drawn as snow; the water ribbon draws only the bare ice at its edge. The bed of stones is painted in the water shader.
**Rationale:** Owner asked for natural-looking water: steep banks only sometimes, clear water, rocks, logs, moss, ice
sheets. Sampling by place needs no ids per river and no stored state, and keeps physics and picture in agreement.
**Alternatives:** Real refraction of the terrain under the water (rejected: a second render pass, and the bed is only
1.25 m squares). Solid stream stones and logs (not done: they are small and stand in or over open water).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Crests and summits are found from how the ground bends
**Decision:** `ridgeAt` (relief.js) reads the curvature of a smoothed copy of the elevation map (on a generated mountain,
of its broad swells): a strongly convex line is a crest, convex both ways a summit, and slope divided by curvature gives
the distance to the crest line. On that it puts a sharper edge and a summit horn (seen from afar too), and close up
either a cornice on the lee side or rock teeth with the snow blown off and loose blocks. The per-cell cornice feature
on real mountains is gone; crests carry their own, all along.
**Rationale:** Owner asked for ridge lines with cornices, real summits and rock sticking out. An elevation map draws a
ridge as smooth as a tent; curvature finds every crest at any angle with one lookup, with no search per point.
**Alternatives:** Tracing ridge lines as polylines, like the rivers (more exact, but much more code and state).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Resort buildings: lifts from the map, chalets and power lines made up
**Decision:** Lifts stand on their real OpenStreetMap lines and are built as their real kind (`lifts.js`, drawn by
`liftmodels.js` from boxes and cylinders). Chalets, lodges, huts and power lines are not in our map data, so they are
placed by rule: a lodge by each bottom station, a hut at the top of long lifts, a village round the lowest station, a
pole line up beside each lift and one down to the valley. Towers, poles and buildings are solid (circles), and the
trees are cut back along every line. The ground is not levelled for buildings; they stand on deep stone footings.
**Rationale:** Owner asked for power lines, chalets, chair lifts, T-bars, tow ropes and gondolas. Real building and
power line positions would need a new download from OpenStreetMap, which needs the owner's approval first.
**Alternatives:** Fetch buildings and power lines from OpenStreetMap (more true to each resort; ask the owner).
Riding the lifts back up (not done; they are scenery for now).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Free assets from the web are allowed, bundled; gear modelled after real kit without branding
**Decision:** The owner approved downloading free assets. Only CC0 files are taken (Poly Haven so far), resized and
saved in `public/textures`, listed in `docs/references.md`, so the game needs no internet for them. Boots, bindings and
gloves are built in code (`src/gear.js`) in the style the owner named (Nitro Team Pro boots, Union Force bindings) but
with no names, logos or copied graphics. Board shape (twin, directional, wide, race) is a look only; it does not change
how the board rides.
**Rationale:** Owner: "lean heavily on free assets and textures online", "cached locally without internet", and the
gear should "look like real snowboarding stuff". Project rule: art is original or CC0.
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Escaping terrain traps
**Decision:** After 4 s at a crawl (not braking, not on foot) the game offers a way out; U (touch button, Back + B on a
gamepad) sets the rider down at the nearest roomy spot whose fall line keeps dropping for 56 m (`src/escape.js`).
Score and distance carry on. G was already the map, so the key is U.
**Alternatives:** Rewind to an earlier position (puts you back above the same trap); restart only (R, loses the run).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Real buildings and power lines; playing offline
**Decision:** Owner approved the download. `scripts/fetch-buildings.mjs` adds `builds` (footprint boxes) and `power`
to each `public/resorts/*.json`, keeping at most 260 buildings within 320 m of a lift or run. Where a place has them
they replace the made-up chalets and lines (`planLifts(..., real)`); buildings standing on a lift line or station are
left out. A network-first service worker (`public/sw.js`, production only) keeps the game and opened resorts on the
device, so it plays offline but never serves an old version while online.
**Alternatives:** Cache-first service worker (faster, but players would stay on old versions after a deploy).
**Decided by:** Owner request ("fetch away", "cached locally without internet"), approach by Claude.

### 2026-12-29 — Caves and frozen waterfalls on real mountains
**Decision:** `icefall` and `cave` join the features placed on real elevation, turned to the fall line
(`fromFeature`, `turnOf`); models, collisions and the icy surface all use the feature's own frame.
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Open water: skim or swim
**Decision:** Half the lakes are open water (`lakeOpen`), drawn as a still dark disc over the level basin. Deep water
(open lakes, and rivers wider than 3.2 m) is `surface.deep`: holding the tail press above 6 m/s planes across it
(`p.skim`, only a slow water drag, 0.3 s of grace on the way in); otherwise the rider is in (`p.swim`): stopped, view
iced over by `p.cold` (`#frost`), W swims at 1.5 m/s, the bank puts you on foot. Crew riders are not affected.
Lakes stay a generated-mountain feature: real elevation has no level basins to put them in.
**Alternatives:** Water as a plain crash (less to do, no way out but a reset); a deepened lake bed with a separate
water level (truer, but every height query would need to know about it).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Pillow country and boulder gardens
**Decision:** Besides the one-cell fields, `pillowCountry` lays pillows over whole hillsides from a low-frequency mask
on a 24 m grid (15 m pillows, to about 7 m high), kept off runs, parks, rivers and shaped features. Boulder gardens
come from a second mask in `dropRock`, strongest round the tree line and below; both follow the Features setting.
**Decided by:** Owner request ("not big enough", "very dense"), approach by Claude.

### 2026-12-29 — Jagged rock, ice over rock, snow assets, simpler menu
**Decision:** `jag()` (terrain.js) is a continuous cellular noise of tilted flat blocks; crests and rock buttresses
use it, masked so some faces stay smooth slab. It must stay continuous: the terrain is one height field, and a real
step tears the mesh and throws the rider (tests 'never torn', 'sheer rock stops you'). A frozen waterfall is two
models from one form (`fallForm`): a ledged, jointed rock face (drawn with the boulder material) and the ice that ran
over it. Snow: Poly Haven snow normal maps in the snow shader, Kenney smoke puffs (CC0) for soft particles. The main
menu is one column: Drop in, three tiles, run setup, the rest in `<details>`.
**Alternatives:** Real overhanging 3D rock meshes for crags (truer, but physics is a height field); Kenney's newer
Particle Pack (its download is behind a script, so the older CC0 smoke pack on OpenGameArt was used).
**Decided by:** Owner requests, approach by Claude.

### 2026-12-29 — Waterfalls grown by a simulation; photographed rock
**Decision:** `src/icefall.js` replaces the `fallForm` model from earlier today (owner: "boxy"). Streams are traced down a
rock face, laid into a distance field and skinned with surface nets; three kinds are built once, after load, one at a
time (about 0.3 to 0.4 s each on a Mac). The rock shader samples Poly Haven maps from three sides instead of drawing cracks with noise.
Caves (`src/cavemodel.js`) keep `caveRadius` as the shape the physics uses. Lakes: `lakeCove` is written twice, in
features.js and in the pond shader in world.js; change both together.
**Alternatives:** A ready-made ice model (one shape repeated, no fit to the rock); more detail on the old sheets (still flat).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — One shoreline map for ground, physics and shaders
**Decision:** `src/gnarl.js` holds a repeating 64 m map of edge wander. `riverAt` adds it to the width, `lakeAt` to the
distance, and the water shaders read the same bytes as a texture, so the drawn edge is the edge you fall in at. It
replaces `lakeCove` (two sine waves, written twice). Lakes are cut slightly deeper into the slope to make room.
**Alternatives:** Noise computed separately in JS and GLSL (drifts apart at large coordinates); a finely cut water mesh (heavy).
**Decided by:** Owner request ("way too uniform"), approach by Claude.

### 2026-12-29 — Deadfall through the whole forest
**Decision:** Logs are placed on an 8.5 m grid (was 17 m, thick low forest only), with wind-thrown patches lying one way.
`src/deadfall.js` makes two long fallen trees (roots, snapped) with a modelled loaf of snow. They stay rideable humps,
not walls. `logHump` keeps a per-square list of the logs that reach it, because it runs for every ground point.
**Alternatives:** Solid logs that crash you (unfair when half buried); more copies of the one scanned log (too short, all alike).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Weather: more kinds, and snow worked out on the graphics card
**Decision:** Each kind of weather stays one row in `weather.js`, with new numbers for gusts, ground drift, lightning,
flake size, ice dust, cloud sea and aurora. `gustAt`, `Lightning` and `inSea` are pure and tested. Flakes moved from a
CPU loop of 3,200 points to `snowfall.js`: up to 25,000 instanced cards stretched along the way they pass you. Drifting snow and
cloud shadows are drawn in the snow shader. Lightning stays at three flickers a strike and is dimmed to a fifth when
the system asks for reduced motion.
**Alternatives:** Downloaded snow sprites (cannot streak with your speed); true volumetric cloud (too slow for 60 fps).
**Decided by:** Owner request ("enhance the weather 10x"), approach by Claude.

### 2026-12-29 — Parties outside the lodges
**Decision:** `party.js` (pure) plans each yard from the buildings, clear of runs, lifts and neighbours; `partymodel.js`
draws at most four near the rider. People are the crew's rider model posed twice and swung between the poses in the
vertex shader, one draw call per dance move. Props are solid, people step aside. Music is an original loop made in
`audio.js`. Partygoers follow the "Crew look" setting and wear ordinary ski gear; no sexualised characters.
**Alternatives:** A live skinned rider per person (about 15 draw calls each); downloaded characters (would not match the crew).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Storms with a front, and recorded sound
**Decision:** Fair weather turning to a storm goes through `arrive()` in `weather.js` (lull, wall, hit) instead of a plain
blend; `stormNow()` adds surges. The wall is one shaded cylinder (`front.js`). The push on the rider is capped at 24 m/s
however hard it sounds. `audio.js` plays 19 recordings (2.7 MB, mp3 because every browser decodes it) in layers, with the
old synthesis as the fallback until they load. `scripts/make-sounds.py` cuts them from the originals, which are not kept
in the repo. True Storms was used for ideas only; none of its files, sounds or art.
**Alternatives:** Better synthesis alone (thunder and wind never sound real); streaming the sounds (would not work offline).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Park snow as its own mesh, a pipe you ride on the wall, and music
**Decision:** Jumps, ramps and the pipe are drawn as fine meshes along the park (`parksnow.js`); the 1.25 m terrain squares
are let down under them (`parkDig`). In the pipe the physics works on the unrolled wall (`ridePipe`), and an air is given just
enough drift to come back down on the same wall. A little pump on the way up and extra drag keep speeds rideable; both are
tuned, not measured. Rails and boxes are swept profiles, still merged per 90 m.
Music: ten CC0 rock tracks ship with the game (10 MB, fetched one at a time as they play). Other stations stream CC0 and CC BY
albums from archive.org, which is contacted only once one is picked.
**Alternatives:** A finer terrain grid everywhere (too heavy); SomaFM (asks people not to link its streams directly).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — A crash needs speed
**Decision:** Hitting anything solid is a crash only at 7.5 m/s (27 km/h) or more straight into it, and never while still getting
up. Below that `knock()` in `physics.js` turns you aside (`slip`), and for a few seconds afterwards `shuffleOut` moves you out of
the dip round the tree, unless you brake. Before, any touch cost 1.2 s of control and gravity rolled you straight back in.
**Alternatives:** Letting riders pass through trees after a crash (looks wrong); relying on the rescue offer alone (4 s wait).
**Decided by:** Owner request, approach and numbers by Claude.

### 2026-12-29 — Water seated in the ground, and a pause that stops
**Decision:** A stream's level comes from the lower of its two banks (`seat` in `water.js`), side streams meet the main one level,
and the drawn strip takes its height from the same function that cuts the bed. Ground squares by nearby water are 0.83 m
instead of 1.25 m. The strip is drawn only over the detailed ground; further off the coarse squares show it as a colour.
Trunks rest on their two highest contact points (`restOn`). Paused, the frame's time step is 0 for everything but the menus.
Measured on three generated mountains: stream edge more than 15 cm above the ground in about 8-9% of places before, under 2% after.
**Alternatives:** A finer grid everywhere (too heavy); a separate bed mesh as for the parks (more code, little more to gain).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Scattered sunlight and real waves
**Decision:** `atmosphere.js` follows sunlight through molecules, dust and ozone (single scattering, plus a rough stand-in for
light that bounces again) and fills a 32 x 48 table on the CPU, only when the sun has moved (2-6 ms). The sky, the fog of every
built-in material (`air.js` patches three's fog chunks), the far ranges and the water's reflections all read it. Brightness is
still set by the palette in `daynight.js`, which also keeps night, heavy cloud and the lights. The loss of blue with distance is softened.
Lakes are a grid moved by three Gerstner waves, tilted by six (`waves.js`); the view bobs with the same waves, the physics stays
on level water. Streams get standing waves in the shading only: their mesh has a row every 3 m, too coarse to move.
**Alternatives:** three's Sky example (does not reach the fog or the ranges); ray marching per pixel (dear on a retina screen);
FFT ocean (made for open sea, far more than a 30 m lake needs).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Deep clouds, motion blur and colour grading (high graphics only)
**Decision:** Clouds are ray marched into a 1280 px round map of the whole sky, 1/64 of it a frame, and the dome fades between
finished maps (`clouds.js`). The cost is fixed and nothing smears when the rider spins. Their noise is made at the start (0.2 s,
`cloudnoise.js`). Motion blur (`lens.js`) works out from depth how each point moved with the camera; the board is told apart by the
front sliver of depth it is drawn in. Tone mapping and grading share one pass; `grade.js` picks the grade from the hour and weather.
Measured at 1920 x 831 with all of it on: median 13.3 ms, 95% under 14.4 ms, on a 75 Hz screen, the same as with it off.
Known limits: only the camera's own motion blurs, not other riders'; cloud shadows on the snow do not match the clouds above;
mountains always stand in front of the clouds. "Above the clouds" weather keeps its own layered sheets.
**Alternatives:** Marching clouds per screen pixel with reprojection (ghosts in fast spins); grading by lookup texture (harder to
change with the weather); three's afterimage pass (leaves trails, and smears the board).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Bigger landings, hips, riding help and real tumbles
**Decision:** Landings are 42 to 74 m long (were 11 to 26) and as long as the furthest flight, no longer dug to a fixed 35 degrees;
the generated park grew from 2.1 to 2.9 km to hold them. Hips are one shape (`hipHeight`) whose landing edge runs slantwise, so
that riding straight at one works. Riding help (`assist`, on by default, 0 off) is applied once, as you leave a lip: speed and arc
are set so that a free flight ends on the landing (`aimLanding`), and trick timing sees the real flight. Rails pull sideways only,
at most 13 m/s2, and steering away cancels it (`pullToRail`). A wipeout is a small rigid body (`tumble.js`, pure) drawn over the
rider's own simple motion; falls last up to a second longer at speed.
Measured, 645 approaches up to 2 m wide and 7 degrees off: 248 caught the rail without help, all of them with it.
**Alternatives:** Steering all through the air (feels like being dragged); a full physics engine for the fall (a dependency for one
effect); a magnet on the rail itself (snaps you visibly).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — No lightning, no thunder
**Decision:** Removed outright rather than switched off: the thundersnow weather, the strikes and far flashes in every storm, their
light on sky, air and storm front, and the thunder recordings. A saved "Thundersnow" setting becomes heavy snow. Storms keep their
dark sky, wind, surges and closing wall. This replaces the lightning parts of the earlier weather and sound decisions.
**Decided by:** Owner ("that's silly").

### 2026-12-29 — How the board sits in the snow, and its wake on water
**Decision:** One table (`seat.js`, pure) says for every kind of snow how deep the board rides, how far an edge cuts in, how much snow
lies on the deck and how it shakes. The board is drawn over the slope, so the part under the surface is painted as snow in its own
shader, with a trench and a contact shadow round it. Snow never covers the whole deck, even at a standstill in deep powder: true to
life would hide the board. The wake (`wake.js` pure, `wakemesh.js`) is a strip of real geometry along the way you came, shaped on the
CPU, plus rings where you fall in. It works on lakes and streams alike.
Measured skimming a lake: wake 0.6 ms of CPU a frame (p95 0.9); frame time the same with and without it (15 ms).
**Alternatives:** Bending the lake's own surface (its triangles are too coarse, and streams have another mesh); a simulated height
field (a render pass each frame for something seen for seconds).
**Decided by:** Owner request, approach by Claude.

### 2026-12-29 — Boots and bindings rebuilt, and the board turned right side out
**Decision:** White moulded bindings (thin plate, side rails and heel cup in one piece, tall shaped highback) and black boots, all
built from one formula for the boot's skin (`skin` in gear.js), so laces and straps lie on it. The board's top face was wound inside
out: what showed was the inside of its base, 28 mm too low, which is why everything strapped to it seemed to float. Fixed in
`boardGeometry`; snow cover per kind in `seat.js` was set again to match.
**Decided by:** Owner (look), approach by Claude.

### 2026-12-29 — The sea and the lakes of real mountains
**Decision:** `still.js` (pure) finds every lake and the sea in the elevation map itself, where water is a dead level plate, and ground,
snow, trees, props, streams, physics, resorts and the drawn water (`stillmesh.js`) all ask it. Two hard rules, not settings: the sea
is always open water; nothing grows, lies or stands on a lake. Big low lakes stay open, small high ones freeze and carry snow, and
one a mapped run crosses is always frozen. Put down in open water, you land on the nearest bank.
Measured: found in 45 to 150 ms while loading; 132 places checked, no tree on any of their three biggest waters; frame time at Howe
Sound 17 ms with the water and 17 without.
**Limits:** Canada's map is in whole metres, so a small pond there can be missed or a flat meadow taken for one.
**Alternatives:** Lake outlines from OpenStreetMap (exact, but a new download, which needs the owner's approval).
**Decided by:** Owner (rules), approach by Claude.

### 2026-12-30 — Tracks are cut into the snow by its shader
**Decision:** Every track within 15 m is drawn from above into a 1024 x 1024 picture of how deep the snow is dug and how high it is
heaped (`SnowCut` in `tracks.js`). The snow's shader (`cutshader.js`) follows the line of sight down into that picture, so a trench
has walls that hide what is behind them, its own shadow and blue light at the bottom. Only the squares of mountain near the rider
pay for it. Further off, on faces near vertical and on roofs the old kind of strip is drawn, without its dark outline.
**Alternatives:** Moving the snow's own mesh (its points are far too coarse for a 30 cm trench, and finer ones cost more);
a normal map only (light changes but nothing is hidden, so it still looks painted on).
**Limits:** The phone quality setting keeps the strip.
**Decided by:** Owner (cut into the snow, by shader), approach by Claude.

### 2026-12-30 — Roofs, and how you get up on them
**Decision:** `roofs.js` (pure) holds the top of the snow on every house and lift station. It only counts for someone up there or
coming down on it, so walking under the eaves works as before. Nobody can jump on to a roof from flat ground, so where there is room
the wind has laid a drift against a house, at most 5.2 m high, to ride up by. Parks take down any house, pole or party in their way;
real lift towers stay where they are.
**Decided by:** Owner (ridable roofs, empty parks), drifts by Claude.

### 2026-12-30 — The map opens at once
**Decision:** The page that asked before loading map tiles is gone; the map loads when the game does. What it said (which servers see
the area you look at, what is kept on the device, how to clear it) is now under the map, in "Where the map comes from".
**Trade-off:** The tile server sees every visitor, not only those who agreed. "Generated" and the tutorial need no map.
**Decided by:** Owner.

### 2026-12-30 — Developer mode read through the browser, not an MCP server
**Decision:** `flightlog.js` (pure) records and judges the ride, `devmode.js` puts it on the page as `window.powderDev`. Claude in
Chrome reads that and takes pictures of the tab the owner is playing in. Off unless switched on; memory of the tab only.
**Alternatives:** An MCP server of our own: another process and dependency, a socket from the live page to the computer, and it could
do nothing more than this.
**Decided by:** Owner (Claude in Chrome), approach by Claude.

### 2026-12-30 — Rocks are something to crash into and something to ride on
**Decision:** `boulders.js` (pure) knows the top of every boulder from the same shapes that are drawn. From the snow, one that stands
up to 0.8 m out along your line sends you up and over; higher ones stop you, and 3.5 m/s into one is a crash (a tree still takes 7.5).
From the air you land on any of them.
**Alternatives:** Making boulders part of the ground's height: that would drape snow over them, and cost every height lookup.
**Decided by:** Owner (crash, but ride over), the numbers by Claude.

### 2026-12-31 — Two camera modes for flips and spins
**Decision:** `cfg.camera`: 'turn' (flips and spins both turn the view) or 'still' (neither does; the board turns about its own middle in
front of you). V switches. This replaces the old mix, where flips turned the view and spins mostly did not. In both, the view stays on
your line on the snow and on rails. The angle of the head is worked out in `view.js` (pure).
**Decided by:** Owner; 'turn' as the default by Claude.

### 2026-12-31 — Bigger jumps, a street section, roads and road gaps
**Decision:** Every jump (table, step-down, step-up, gap, road gap) is one shape, `kickHeight` or `roadGapHeight`, described by its
measurements, with a landing 16 to 30 m wide and 54 to 105 m long. Checked by riding them from 14 to 34 m/s with and without the riding
help. Wide parks have two lines of jumps instead of three, so that the landings fit beside each other. Roads are in `roads.js` (pure) and
`roadmesh.js`; the small import-free `roadgap.js` breaks the circle between parks and roads. Each road gap is a small terrain park, so
grooming, riding help and keeping trees and rocks away come with it. A stream goes under a road in a pipe.
**Roads on real mountains are made up:** there is no road data yet, so they follow the contours where the hill has room for a gap, clear
of runs, lifts, buildings, parks and water.
**Alternatives:** Real roads from OpenStreetMap: waits for the owner's approval of the download.
**Decided by:** Owner; sizes, number (up to 8 on a real mountain) and places by Claude.

### 2026-12-31 — A cornice on every ridge line, and steep apexes
**Decision:** Cornices no longer depend on height, wind or rock: `corniceAdd` puts one of about 4 to 9 m on the lee side of every crest. It
changes sides only where the ridge turns along the wind. Since a height map cannot overhang, `world.js` leans the drawn lip out up to
2.6 m; what you ride on does not overhang. Peaks (`horns.js`, pure) are steep pyramids with 3 to 5 ridges. They stand on a real mountain's own
summits above the trees, 36 to 95 m higher than the map says, and beside the way down a generated one. None where a run, a lift, a
park or your start is, so the tops of some resorts keep their real shape.
**Decided by:** Owner; sizes and places by Claude.

### 2027-01-01 — Grok's pull requests: security fixes as they are, the terrain with changes
**Decision:** #16 to #22 (plain-text map names, Docker ignore list, model file paths, map cache clearing, picture size limits, a content
policy for the built site, a deploy job with fewer rights) are merged unchanged. #8 (`elevation.js`, pure: glaciers, creeks and pole jams at
the tree line, glades below) is merged with changes. The ice stays on the gentler ground, since it covered cliffs and summits and smoothed
the alpine. Its two 2 m jumps became up to two 46 foot tables with the landing they have in a park, only where the hill is even and steep
enough (0.32 to 0.95) to carry you to it, with an orange pole at each side of the lip.
**A new outside service needs adding to the content policy in `vite.config.js`,** or the built site blocks it while the dev server does not.
**Decided by:** Owner ("merge or modify it if it enhances this"); what to change by Claude.

### 2027-01-01 — Tracks as wide as the board
**Decision:** The walls of a trench are inside the width of the board, not added to it, and riding straight heaps next to no snow beside it.
Across the hill (a brake, a butter) the swath is still as wide as what slides over it.
**Decided by:** Owner.

### 2027-01-01 — Real roads for the built-in resorts
**Decision:** The roads come from OpenStreetMap and are saved with each resort (`roads`, by `scripts/fetch-roads.mjs`). All paved ones are
there. Dirt and forest tracks stay under the snow unless there is a gap over them, as clearing every track would take the rocks, gullies and
trees off half the mountain. A gap needs an average pitch of at least 0.34 down its whole strip, a hill above the road for speed, a road that
runs across the slope, and no other road, lake, house, run or park where you land. At most 8 a resort, 340 m apart, within 2.8 km of the
pin. Resorts with no such place have roads and no gaps. Made-up roads remain only on places without downloaded data.
Roads that meet take their height from the place alone, so that they are level with each other (`manyRoads` in `roads.js`).
**Decided by:** Owner (real roads, gaps only with enough vertical); the numbers and leaving out tracks by Claude.

## Ultra and extreme graphics (2027-01-01)
- High, Low and Phone stay as they were, and High stays what a computer starts with. Ultra and Extreme are chosen in the settings; if they stay under 30 frames a second the game says so and never switches by itself.
- The forest there is drawn by `src/megaforest.js`: squares of land worked out once, nearest first, a few milliseconds a frame; near trees pick one of three grades by distance, far squares are drawn whole. They are the same trees the physics knows.
- Shadows are thrown by the lighter grades: the full ones would cost as much again and look the same.
- High resolution rock faces wait until they can match what the rider collides with.

## Smooth on an ordinary laptop (2027-01-01)
- On High the resolution now comes down by itself while frames are slow, to no less than one dot a pixel, and the setting "When High runs slow" turns that off. Ultra and Extreme stay at full sharpness.
- Only the picture of the mountain is edge-smoothed (4 samples). Each step after it used to be smoothed again, for nothing. The glare is added in the last step.
- Anything that takes longer than a few ms while riding (roads, the snow of a road gap) is built in steps, over several frames.
- **Decided by:** Owner ("the frame is brutal since recent updates on my m2 air"); how by Claude.

## Road gaps are cliffs in powder (2027-01-01)
- A road gap is a sheer rock wall of about 50 to 55 feet, some 32 m wide, over the road, with a small booter (about 4 feet) on its edge. Above it and below the road lies deep powder, never groomed. This replaces the 30 foot cliff with a groomed run-in. The dye, flags and the mark on the map stay.
- The snow skins of parks take the same tint low on a mountain as the snow beside them, so they have no visible edge.
- **Decided by:** Owner ("massive cliff over a road it's not a groomer it's powder ... i like how it's marked and there should be a small booter"); sizes by Claude.

# User stories
1. As a player I can ride a first-person backcountry run through powder, trees and cliffs.
2. As a player I can customize terrain, trees, board, crew and sounds from an in-game settings panel (O).
3. As a player I get tricks, scoring and combos. While airborne the grab, spin, flip and airtime show on screen, and any new best from a trick, butter, grind or distance milestone is saved in the browser.
4. As a player my crew hollers at my tricks and wipeouts (synthesized audio only, nothing recorded).
5. As a player I can play with no accounts, tracking or network calls.
6. As a player I can use a gamepad (left stick steer, RT nose press, LT tail press, B brake, A jump/grab, Start pause, Y restart, Back settings) with rumble on landings and crashes.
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

## 16. Snow types
As a rider I want blue ice, hardpack, wind crust, thin cover, spring slush and perfect powder, each changing grip, drag, chatter, spray, sound and colour, so conditions matter. (`snow.js`, `conditions` setting, regional defaults incl. Japan.)

## 17. Terrain park and natural features
As a rider I want a terrain park (kickers, tabletop, rollers, halfpipe, rails and boxes) and natural features (wind lips, pillows, gullies, chutes, spines, cliff drops), so I can freestyle anywhere. (`features.js`)

## 18. Grabs and grinds
As a rider I want named grabs chosen by direction (Indy, Melon, Mute, Nose, Tail, Japan, Method, Stalefish, Roast Beef) and 50-50 / boardslide grinds that score. (`tricks.js`)

## 19. Menu with dice and mountain picker
As a player I want a tidy menu to pick a real mountain, roll a random run, tune weather, snow and board colour, then drop in.

## 20. Real boards, real stance, buttery controls
As a rider I want a board shaped like a real snowboard seen from a sideways stance, and smooth critically-damped edge control.

## 21. Planned: real resorts, lifts, glades, slide paths, side hits (not built yet)
As a rider I want real resort layouts (pistes, chairlifts, power-line runs, glades, slide paths, couloirs, side hits). Needs real piste/lift data (candidate: OpenStreetMap, ODbL) and the user's approval to fetch it.

## 22. The map is the home screen
As a player I want to open the game on a world map with pins and presets (Japan, Alps, North America, big mountains), tune weather, snow and board colour in a side panel, and drop in, so picking a place is the first thing I do. Pause → Main menu returns there. Offline play is one click away.

## 23. Real surroundings on the horizon
As a rider on a real mountain I want the actual surrounding ridgelines (from the same elevation data) visible with atmospheric haze, so the backdrop matches the place. (`far.js`)

## 24. Planned: photoreal scenery (needs approval to download CC0 assets)
Snow textures (Poly Haven snow_01/02), photoscanned rocks, better trees. Poly Haven tree models are 487 MB+ each, too large for the web; need a lighter CC0 tree source.

## 25. Realistic light, snow and scenery without any downloads
As a rider I want the mountain to look like a real winter day: a strong low sun with cool blue shadows, flat light
under cloud, snow that glitters and shows wind ripples, conifers with drooping snow-loaded boughs, real-looking
boulders, a sky with a sun, halo and sun-lit clouds, and proper mountain ranges across the valley, all generated
in code so nothing is fetched. (`sky.js`, `far.js`, `world.js`, `models.js`, `post.js`)

## 26. See further, and choose how hard the game works the GPU
As a player I want a long view down the slope (about 1.7x further than before) with glare from the sun and
sparkling snow, and a "Graphics: Low" setting that brings back the short view and skips the glare on slower
machines.

## 27. Never stranded on a flat
As a rider who has stopped on a bench or in a hollow, I want to hold W to push along (skating, up to a slow glide)
so I can always get moving again without restarting.

## 28. The head looks where I am going, the board turns under me
As a rider I want the view to stay on my line while the board spins beneath me in butters and air spins, with my
head whipping round only through the blind part of a rotation. My arms are not shown (they got in the way); I see
the board, bindings and boots.

## 29. Every snow looks, sprays and tracks like itself
As a rider I want each kind of snow to be recognisable without reading the HUD: powder pillows, glitters and
throws a tall hanging plume with a bow wake and face shots; hardpack and corduroy give a low fine fan; blue ice
shines and only throws bright chips; wind crust is carved into ridges and breaks off in plates; slush is wet, grey
and heavy; thin cover throws dirt. In soft snow I ride lower until speed lifts the board.

## 30. Tracks like real tracks
As a rider I want my line to be a trench cut into the snow: a compacted grooved floor, walls that catch the sun or
fall in shade, and a berm of thrown snow on each rim. Deep in powder, a white scratch on ice, ragged in crust,
brown on thin cover. A carve leaves a thin line, a flat board a board-wide strip, a skid or butter a wide swath.

## 31. As steep as a real mountain
As a rider I want generated mountains to be as steep as real freeride terrain (about 30° on average, with benches
you coast across and headwalls past 40°), and a steepness slider that goes to 50°.

## 32. A board that flexes
As a rider I want to see the board bend: tips lifting when I crouch or land, one end lifting when I press.

## 33. Balance
As a rider I want balance to matter. Holding a press drifts off centre and I lean against it with A/D or wash
out. Riding gets harder to hold as speed builds: a flat base wobbles and can catch an edge, while being on an
edge or in a tuck steadies it. A meter appears only when balance is in play. A setting turns it down or off.

## 34. Real mountain features
As a rider I want couloirs between rock buttresses, cornices with a sheer lee face, rock gardens under snow
pillows, frozen waterfalls on cliff bands, frozen lakes to glide or skate across, and ice caves I can ride through,
on top of the lips, pillows, gullies, chutes, spines and drops. Trees and boulders keep out of the line.

## 35. No more clipping
As a rider I never want the view to go under the snow or be filled by a branch: the eye stays above the surface
(including just ahead on rolls and landings and in the menu orbit), close branches thin out, and things right in
front of me are not cut off.

## Automatic updates and redeploys
As the owner I want Dependabot to keep dependencies current, and safe (minor/patch) updates to merge and redeploy the live site on their own once tests pass.

## 36. Playable on a phone
As a player on a phone I want controls made for thumbs (a stick to steer, tuck and brake, buttons for jump, grab and
spin), menus that fit the screen upright or sideways, and a low-resolution graphics mode that starts by itself, so
the game runs smoothly without a keyboard. (`touch.js`, `quality.js`)

## 37. Artificially steep, pillows everywhere
As a rider I want the mountains steeper than real ones (45° by default, up to 58°) with pillows and mounds of
powder on them (since story 56: gathered in tight fields, not everywhere), so those lines are a staircase of drops. Snow holds on faces a real
mountain would shed, pillows and cliff edges throw me out into the air, and landing on a steep face is soft.
A slider sets how many pillows there are. (`moundAdd` in `features.js`)

## 38. The board leans into a carve
As a rider I want to see the board roll onto its edge when I turn, more the faster I go, with my view leaning
into the turn with it.

## 39. A real hockey stop
As a rider I want Z and X to throw the board sideways across my line (heel side, toe side) and set the edge, the
way a snowboarder actually stops: a wall of snow ahead, a board-wide swath behind, a dead stop that holds on a
steep face. Ice gives the edge less to bite. (S, the gamepad brake and the phone stick stop on the side I am leaning.)

## 40. Actually sink into the powder
As a rider I want to settle down into deep snow when I slow or stop (the board stays in view, sitting down in a
hollow it has pressed, never covered over), float back up as speed makes the board plane, punch in on soft landings, and feel it hold me back.

## 41. Walk out of a flat spot
As a rider stuck on a flat or in a hollow I want to step off the board (F when stopped), walk with it under my arm
(W/S walk, A/D turn, slower in deep snow and uphill, not up walls or through trees) and strap back in where I
choose. A button does the same on a phone, X on a gamepad.

## 42. Ride switch
As a rider I want to ride backwards: land a 180 or let go of a butter half way round and the board stays that way, the
tail leading, until I turn it back myself. If I roll back down a bank I ride out of it switch. (`settleStance` in `physics.js`)

## 43. Only powder swallows the board
As a rider I want the board to sink in only where the snow is loose powder. Corduroy, hardpack and ice hold it up on
the surface. (`settle` in `snow.js`)

## 44. Grabs you can see, and more of them
As a rider I want each grab to put the board in its own position (nose up for a nose grab, tweaked behind me for a
method, pulled up and tucked for a japan) with a floating glove where the hand takes hold, and more grabs: letting
go and grabbing again in the same air picks from a second set of nine. (`tricks.js`)

## 45. Corks
As a rider I want to throw a cork by holding W+A or W+D while I crouch with Space, then letting go: the off-axis spin carries
itself round. It only starts when there is air enough to finish, and goes round again if I keep the keys down on big air.

## 46. The whole board flexes
As a rider I want the centre strip, bindings and boots to bend with the board.

## 47. Butters cost speed
As a rider I want a butter to scrub speed while I hold it, more in soft snow, so it is a choice and not free.

## 48. Rock that looks like rock
As a rider I want boulders and cliffs to look like broken stone: flat split faces, straight joints, layers, stains and
lichen, with snow lodged on top. (`rock.js`)

## 49. The board leaves an open trench
As a rider I want the dent the board makes in powder to run on behind it as my trail, not close at the tail.

## 50. Nothing sticks out of the mountain that should not
As a rider I want no random towers or shelves: elevation tiles are decoded exactly (`png.js`), lone bad pixels are removed,
lakes shrink and sit into steep faces, wild features stay out of the park, and overlapping mounds stop at head height.

## 51. Mini map
As a rider I want a topo map beside the slope showing where I am and the line I rode, where I can click a spot and drop in
there: the same OpenTopoMap as the big map on real mountains, one drawn from the terrain on generated ones. N resizes it.
(`mini.js`)

## 52. Maps saved on my device, and a loading screen
As a player I want map and elevation tiles I have viewed kept on my device, so a mountain opens fast and without a
connection, with an animated loading screen while it arrives. I can clear them or turn saving off. (`tiles.js`, `loading.js`)

## 53. The powder dent stays on the snow
As a rider I want the trench I press into powder to follow the slope, never running out into the air: board and hollow lie on
the slope that is really there, the track is cut where the board is seen to touch, and its ends fade out.

## 54. Bumps and drops throw me
As a rider I want to free fall off a bump or drop with the speed I came in with, not be glued to its far side, at any frame
rate. Knees soak up ripples (`LEG_REACH`), and letting go of a crouch just after the edge still pops. Holding W or S over a
bump keeps tucking or braking; a flip needs a fresh press in the air, or a jump you popped yourself.

## 55. Companions that look and ride like riders
As a rider I want my crew to look like real snowboarders (one smooth body in loose clothes, boots strapped in, helmets,
beanies, goggles) and to do tricks: spins, flips, corks, every grab with the hand on the board, butters, and a fist up when
they stomp one. They only throw what fits the air they have. (`rider.js`, `crewtricks.js`)

## 56. An alpine that looks like the alpine
As a rider I want the high mountain to be massive rock split by chutes, not loose boulders: ranks of buttresses 20 to 40 m
tall with clean chutes between them, above the tree line on real mountains and at the top (and on later high shoulders) of
generated runs. Loose boulders are a lower mountain thing. (`alpine.js`)

## 57. Pillow fields worth finding
As a rider I want pillow and boulder fields to be less common, but tight: big fat pillows shoulder to shoulder, low down in
the trees, with open slope between fields.

## 58. Rock is a wall
As a rider I want sheer rock to stop me (and a hard hit to drop me), not to carry me up it like a ramp.

## 59. Alaskan spine lines
As a rider I want steep walls fluted with sharp snow spines, crest beside crest, splitting in two on the way down, deep
powder on all of it: pick a spine, or drop off its side into the gully. (`alpine.js`, kind `spines`)

## 60. Powdery pillow ridge lines
As a rider I want super steep ridge lines with fat pillows stacked down the crest and clean gullies between them, up high
and now and then lower down. (`alpine.js`, kind `ridge`; `pillows.js`)

## 61. Something big right below the start
As a rider I want every generated run to drop into one of the big faces (rock and couloirs, spines, or a pillow ridge).

## 62. Real resorts and popular spots on the map
As a rider I want the map to mark real ski resorts and popular backcountry spots all over the world, the Edmonton hills
Sunridge and Rabbit Hill included, and to find one by typing its name. (`places.js`)

## 63. Real terrain parks at every one of them
As a rider I want those places to have actual terrain parks: tubes, rails, boxes, battleships, rainbows, C rails, kinks,
stairs, pole jams, balls to tap, jumps, hips, halfpipes, quarter pipes, wall rides, stalls and much more. Each park lies on
the resort's own slope; its features are ours, as nobody publishes the real layouts. (`park.js`, `parkmodels.js`)

## 64. Terrain parks marked on the maps
As a rider I want the terrain parks marked on the world map and the mini map by name, and to start at the top of any of them.
65. As a rider, I brake with a side first and then W or S, or both at once: A on my heels, D on my toes.
66. As a rider, I wind a trick up before I jump: hold Space, then press and hold directions. W front flip, S back flip, A/D spin, W then A/D rodeo, A/D then W cork. How long I hold it sets how fast and how far it goes; it cannot be started in the air.
67. As a rider, once I am spinning I press Space again with a direction to grab.
68. As a rider, Q+E is a nose press and Z+X a tail press (the nose is whichever end was leading when I began, never swapped), and holding one while I steer butters the board round.
69. As a rider, rails lock me in with no button, and I balance along them with A/D.
70. As a rider, balance matters while riding when I turn too sharply at speed or go flat out, and otherwise stays out of my way.
71. As a player, I can show the controls on screen and turn them off (H or Settings). They change with what I am doing. On a phone the thumb stick is labelled instead.
72. As a player, I get three goals at a time, points for close calls, and a rank that builds up over every run.
73. As a rider, I see a resort's real runs, lifts and terrain parks on the map and the mini map, start at the top of any named run, and get points for riding it top to bottom. Runs are cut through the trees and the easier ones are groomed.
74. As a player, maps I have loaded stay on this device: they are not downloaded again, they work offline, and I am asked for permission only once.
75. As a rider, a mountain without blue runs has a height that fits the length of the ride: long ones are true to scale, short hills are made taller. I can set it myself.
76. As a rider on a computer, on a clear day I see for kilometres: full detail near me, coarser ground and simple trees further out, then the whole mountain and, on a real one, the real ranges about 35 km around. Storms still close in. I can set the distance.
77. As a rider, a nose press looks like one: the leading end stays flat on the snow, the rest of the board peels up off it with my boots tilting along, and it stays on that same end all through a butter. A tail press is the mirror of it.
78. As a rider, when I carve hard across the hill at speed I travel a long way sideways, losing only a little height, and a slight angle down carries my speed for the whole traverse. Slow right down, or hit ice, and the edge lets go.
79. As a rider, my ollie is a real one: 3 ft at most, with time for a spin or a quick front flip wound right up, but never a back flip, cork or rodeo. Those need a jump or a drop, and a pop timed on a lip goes a little higher.
80. As a rider, a spin winds up whether I press A/D or Space first. Order only matters between a cork (A/D then W) and a rodeo (W then A/D).
81. As a rider, I can spin a 360 off flat ground from a full crouch.
82. As a rider, I can learn the grabs before I am in the air: they are listed on screen the whole time (B hides them), and a Grabs page in the pause and main menus shows every one with its keys, hands and points.
83. As a rider, my view never cuts through things: boulders, cave walls and frozen waterfalls are solid where they look solid, boughs bend out of my way, and the slope beside me never slices the picture.
84. As a player, a day lasts about two hours of riding (a setting), not six minutes.
85. As a rider, W gives me a smooth push forward, strongest from a standstill, with no judder in the view.
86. As a player on foot, I run fast (over 50 km/h), so getting somewhere is quick and fun.
87. As a player, I can look around: drag the mouse while riding or on foot, or press T to rise above the snow, fly about and click a spot to go there. On foot a click takes me straight there.
88. As a rider, my spin comes from the carve I set up with and how hard I preload it, and it never just stops in mid-air.
89. As a rider, I control a spin in the air with A or D: the way I am spinning speeds it up, the other way slows it down. A straight flip uses W (faster) and S (slower).
90. As a rider, I do not have to press Space before the directions. Order only matters for a rodeo (load the flip first) against a cork.
91. As a rider, a grab locks in: Space, then the direction. I let go with Space and can grab again, and meanwhile W and S work the rotation.
92. As a rider, W is a nose press and S a tail press, on snow and on metal. W or S first and then A or D is a butter; A or D first, or both together, is the brake. Q, E, Z, X and Shift do nothing. With Space held they are the preload instead.
93. As a new player, a tutorial walks me through every control, one at a time, and ticks each off when I have done it. I can skip, go back or leave.
94. As a new player, the tutorial slope never ends: jumps, rails and boxes keep coming, so there is always another try.
95. As a player, the tutorial crew are cheesy 90s low-poly women in loud ski suits, coached by Polly. I can have that look for my crew anywhere (Settings, Crew look).
96. As a rider, what I hold going into a rail or box picks the slide: A or D boardslide, W nose press, S tail press, W with A or D nose slide, S with A or D tail slide. Balance only starts once I am locked in.
97. As a rider, real resorts are steepened to suit their blue runs: a typical blue is a proper 40% grade, with greens gentler and blacks steeper than that.
98. As a rider, terrain parks are laid out like real ones: sections of rails side by side, then lines of jumps that get bigger, a pipe beside them, each in the manner of a real park (Freeway, Park Lane, Absolut Park, Laax, The Stash, an Olympic slopestyle course).
99. As a player, real terrain parks are marked on the world map with their names. I click one and start at the top of it.
100. As a rider, terrain parks and the rails and boxes in them are longer than in real life, and the hill is shaped so that every feature rides well.
101. As a rider, the mountains feel real: boulder gullies, rocks, pillows, tree wells and cliffs, more couloirs, pillowy snow-covered peaks, cornices in the saddles and over the chutes, huge rock wells in the alpine, and flat spots here and there.
102. As a rider, every mountain is a bit bigger, and its slopes are as steep as its topo map says a blue run should be.
103. As a rider, the forest gets very dense and rocky on the lower mountain, then opens into meadows at the very bottom.
104. As a rider, there are real streams and rivers with water flowing in them.
105. As a rider, each area has the trees that really grow there (pine, spruce, larch, tamarack, maple, poplar, Douglas fir, fir, sequoia), with snow on them and at their real size, so some are massive.
106. As a rider, the ground is gnarled like real terrain, with logs, stumps and little saplings sticking out of the snow.
107. As a player, I can see who made the free models in the game.
108. As a rider, streams look like real ones: crystal clear water over a bed of stones, steep cut banks in some places and gentle ones I can ride down in others, rocks and fallen logs with moss on them, and sheets of snow-covered ice I can ride across.
109. As a rider, ridge lines are real ones: they come to an edge, the wind has built cornices out over their lee side, rock towers and loose blocks stick out of the snow where it has been blown bare, and a summit comes to an actual point.
110. As a rider, a resort has what a real one has: chair lifts, gondolas, aerial trams, T-bars, button lifts, rope tows and magic carpets on their real lines, with towers, moving chairs and cabins and stations; lodges, chalets and huts; and power lines running up beside the lifts. The trees are cut back for them and I can crash into all of it.
111. As a rider stuck in a terrain trap (a pit, a creek bed, a tree well, a flat), the game notices after a few seconds and one key (U; a Get out button on a phone; Back + B on a gamepad) sets me down at the nearest spot with a clear line downhill, so I am never left frustrated. F still lets me walk out.
112. As a rider, my gear looks like real snowboarding gear: speed-lace team boots in the style of Nitro Team Pros, strap bindings in the style of Union Forces (aluminium heel cup, webbed straps, ratchets) with a low plain highback and the boots sitting flat on the board, the whole thing clean like a Tech Deck toy, leather-palmed gloves that close over the edge in a grab, and a board with real graphics. I can choose its shape: twin, directional, wide or race. In first person I see just the boots (no trouser legs) and, in a grab, just the glove (no arm). (No brand names or logos: original models.)
113. As the owner, free CC0 textures and models from the web may be used to make it look good, as long as they are saved with the game so everything works with no internet.
114. As a rider, a resort's buildings and power lines are the real ones from the map, each where it really stands and of its real size (the village at Big White, the lodges at the lifts), saved with the game so no internet is needed. A place where nobody has mapped them gets made-up ones.
115. As a rider on a real mountain, I come across ice caves I can ride through and frozen waterfalls, turned to face down the slope they are on, as on the generated mountain.
116. As a player, once I have opened the game it keeps working with no internet: the game saves a copy of itself and of every resort I have opened on my device.
117. As a player, the board, boots and bindings have a Tech Deck style: clean, chunky and toy-like, like a well-made finger-snowboard seen up close, not fussy realism. This is a feature of the game's look and new gear should keep to it (low plain highbacks, boots flat on the board, bold simple graphics, nothing hollow or half-finished such as an open glove cuff).
118. As a rider, a frozen waterfall looks like a real one: fed by a frozen creek that runs down to its lip, chaotic, in tiers and bulges, with curtains of icicles of every length and the odd pillar, ice spreading out at its foot; some are clear grey-blue, some blue, some nearly white, and no two alike (a broad curtain, a narrow run of pillars, or two flows side by side).
119. As a rider, ice caves vary a lot: wide or narrow, high or low, a short arch or a long tunnel, more rock or more ice.
120. As a rider, pillow fields are as big as in real life: whole hillsides of house-sized pillows packed shoulder to shoulder, in the forest and up to the tree line.
121. As a rider, boulder gardens are common, most of all round the tree line and on the lower mountain: dense patches of big blocks, some the size of a hut.
122. As a rider, some lakes are frozen and some are open water. On open water (and wide open rivers) I can skim across if I lean back on the tail with enough speed, throwing spray out both sides like a jet ski. If I do not lean back, or run out of speed, I fall in: I stop, my view freezes over from the edges, and I have to swim to the bank (W, with A and D to turn) and walk out, board in hand.
123. As a rider, high alpine rock looks like rock: crests and buttresses split into sharp-edged blocks, flakes and splinters with sheer steps between them, and now and then a smooth slab face. A frozen waterfall runs over a broken rock face of ledges and blocks: the ice pours from a notch at the lip, spreads on each ledge, steps sideways along it, and hangs from every overhang as icicles, with bare rock showing beside and behind it.
124. As a rider skimming open water, I can butter the board round and hop (and spin) and land back on the water still planing. Both cost speed: a butter drains it four times as fast, each landing takes a fifth.
125. As a player, the main menu is simple: one big Drop in button, three clear ways in (Learn to ride, Pick a mountain, Surprise me), my mountain and board, and everything else (day settings, grabs, all settings, controls, credits) folded away until I ask for it.
126. As a rider, the snow looks better for free assets from the web: the surface carries the grain and drifts of photographed snow, and powder clouds are real billows, not round blobs. All of it is CC0 and bundled with the game.
127. As a rider, a frozen waterfall looks grown, not built: water let go at the lip clings to the rock, slides into hollows, falls clear of overhangs and splits on ledges, and all of it is frozen into one flowing body of clear blue and white ice, with rock showing between the runs. It sits in a curved, ragged bowl, not a square slot.
128. As a rider, bare rock everywhere (cliffs, boulders, caves, river stones) has the detail of photographed rock.
129. As a rider, a cave is a mass of broken rock with a ragged mouth, clusters of icicles and ice columns by the walls, and an open lake has an uneven shore, clear shallows, ripples and a skin of ice at its edge, and never hangs out over the slope.
130. As a rider, the edges of streams and lakes look like real ones: gnarled, with coves, spits and nicks, stones in clusters, ice grown out in the slack corners and missing where the current runs, snow right to the water in one place and a bar of stones in the next.
131. As a rider in the trees, the forest floor is full of deadfall: long fallen trees with their roots torn up or snapped off, short logs and stumps, all loaded with snow, scattered through the whole forest and piled up where a storm laid a patch flat. The snow humps over them, so I can ride over or pop off them.
132. As a rider, the weather is an event: thirteen kinds, among them huge soft flakes, squalls that blow through, a ground blizzard streaming snow along the slope under a blue sky, diamond dust with a ring and sun dogs round the sun, a sea of cloud in the valley that I can ride down into and out below, and northern lights on clear nights. Wind comes in gusts that I hear, feel and lose the view in, and snow streaks past me by how fast I am going.
133. As a rider at a resort, people are partying outside the lodges and chalets: bonfires and fire pits with sparks and smoke, a DJ and speakers, hot tubs, coloured lights, a grill, tables, boards stood in the snow, a snowman, and a crowd in ski gear dancing on the beat. I hear the thump from up the hill and the whole tune up close, they step out of my way, and they go wild when I land a trick in front of them. I can switch the parties off in the settings.
134. As a rider at night, windows are lit, chimneys smoke and fires light the snow around them.
135. As a rider, storms arrive like real ones: the wind drops, the sky goes dark, a wall of snow stands up the valley and closes in, then it hits all at once. Once here it surges and slackens, shoves my view about, and it can be a whiteout or a pelting of graupel as well as a blizzard or squall. (Owner: "true storms style weather like the fo4 mod".)
136. As a rider, the game sounds real: recorded wind in layers that follow the gusts and which way I face, pellets on my helmet, trees creaking, snow crunching under the board and my boots, and all of it muffled inside a cave. I can turn the storm down on its own. (Owner: "really good sound effects".)
137. As a rider, I hear rock while I ride: ten tracks come with the game and play offline too, and I can switch to streamed stations (garage, metal, beats, techno, ambient). J skips, K changes station, M mutes, the track and its maker are named on screen, and it can be turned down or off.
138. As a rider, the halfpipe is perfectly groomed and extra long: smooth walls the same from end to end, a crisp blue lip, and I ride it wall to wall, lean with the wall, and drop back in on the same side after an air.
139. As a rider, jumps are built like real ones: a curved take-off with a crisp lip, a flat deck, and a steep landing that is long enough to come down on, bigger where the hill is steep enough to carry me over.
140. As a rider, rails and boxes look like the real things: bent steel on uprights with feet, tubes with bolted flanges, boxes with printed tops and steel edges, and long enough to do something on.
141. As a rider, I only crash into a tree, a boulder or anything else solid when I hit it with real speed. Slower than that I slide round it and ride on, and I am never knocked down over and over by the same one.
142. As a rider, a paused game is completely still: my view, the snow and the clouds all stop, and carry on from there.
143. As a rider, water sits in the mountain: streams and lakes lie in their beds with no edge hanging in the air and no ground poking through, near or far, and fallen trunks rest on the ground.
144. As a rider, open lakes have real waves: they run before the wind, small on a calm day and steep with white tops in a gale, die away and lap at the shore, mirror the sky, and lift me up and down as I skim or swim. Quick streams have standing waves. (Owner: "wave shader".)
145. As a rider, the air looks real: the sky is blue overhead and pale at the horizon because sunlight scatters in it, sunsets go red, far ranges turn blue and then fade, and the haze glows towards a low sun. (Owner: "atmospheric scattering".)
146. As a rider, clouds have real depth: heaped tops, flat dark bellies and bright rims towards the sun, drifting with the wind, from a few puffs on a clear day to a solid lid in a storm. I can switch them back to flat ones. (Owner: "volumetric clouds".)
147. As a rider, speed blurs what rushes past me while my board stays sharp. I can set how much, or turn it off, and it is off if my device asks for reduced motion. (Owner: "motion blur would be awesome".)
148. As a player, the picture is colour graded like a film, warmer at a low sun and colder and duller in a storm, and I can pick the look: cinematic, natural, vivid, faded film or none. (Owner: "color grading".)
149. As a rider, park jumps have landings the size of real ones: long, wide and steep, so that however hard I hit the jump there is still slope under me. (Owner: "way way bigger landings like real snowboard jumps".)
150. As a rider, when I wipe out the board really tumbles: end over end, bouncing off its corners and throwing up snow, longer the faster I was, until I am back up on it. The crew go down the same way. (Owner: "the board needs to actually tumble".)
151. As a rider, the parks are full of hips: to the left, to the right, both ways off a ridge, over a gap, and two in a row. (Owner: "we need lots of cool hips".)
152. As a rider, jumps line me up with their landing as I leave the lip, instead of dropping me wherever the physics has it. Too slow and I still come up short. (Owner: "have the jumps kind of lock into the landings".)
153. As a rider, heading near enough for a rail or a box draws me on to it, so that I can think about the trick instead. Steering away wins, and I can turn the help down or off. (Owner: "lock into them when you are heading towards them".)
154. As a rider, storms have no lightning or thunder, and there is no thundersnow. (Owner: "remove the lightning and thunder", "that's silly".)
155. As a rider, the board sits in each kind of snow the way it should: down in powder with the nose up and snow over the deck, in broken plates in crust, lumpy in crud, wet in slush, in a shallow groove on a piste, and on top of ice on one steel edge. (Owner: "enhance how the board sits in different snow types".)
156. As a rider, skimming water throws real waves: a wall up each side of the board, a V running out behind it, foam and fine drops, more on the outside of a turn, and rings where I drop in. (Owner: "waves created by skimming water".)
157. As a rider, my boots and bindings look like modern ones: white low bindings a few millimetres thick with a proper highback, and black boots, broad at the toes and flat where the laces run, standing flat on the board. The crew's boots too. (Owner: "bindings still look awkward".)
158. As a rider, on a real mountain the ocean is always open water: never snow, never ice, never trees, whatever the settings. (Owner: "the ocean is always water ... those should be hard rules".)
159. As a rider, the real lakes are where they really are, open or frozen under snow, and no tree, rock, log or bush ever stands on one. (Owner: "lakes though sometimes snow covered never have trees on them".)
160. As a rider, parks and the halfpipe are nothing but snow and features: no tree, rock, log, bush, house or bit of debris stands in one, on any mountain. (Owner: "should never have rocks, locks and terres and debries in them".)
161. As a rider, I leave the halfpipe at its lip, still leaning with the wall, go up, level out and come down the wall nose first, instead of floating above the lip. (Owner: "feels like you floating above the lip as you take off".)
162. As a rider, I get out of the halfpipe by holding W and hitting the wall straight on, and pump back into it by holding S and hitting the wall at an angle. From the deck I can drop back in. (Owner: "a way to exit and pump back into it by pressing w and hitting it straight on or s and hitting into it at an angle".)
163. As a rider, I can ride the roofs of buildings: land on them, ride up on to them, and ride off them. (Owner: "The roof tops of buildings need to be ridable".)
164. As a rider, my board really cuts into the snow: a trench with walls, a floor, a shadow and snow heaped beside it, deep in powder and thin on a piste. (Owner: "the impression into the snow needs to be done with shadders and actually cut into the snow".)
165. As a developer, I play while Claude watches in Chrome: developer mode records what I pressed and what the game did, flags what looks wrong, and one key marks a bug with a picture. (Owner: "a developer mode ... use claude in chrome so i can play it and you watch for bugs".)
166. As a rider, I spin on to boxes and rails: 180, 270, 360 and more on, lock in at the end of the spin, and get the spin in the name and the score. (Owner: "spins onto boxes and rails".)
167. As a player, the map is the first thing there is, with no page to click through before it. (Owner: "just load the map".)
168. As a rider in the water, I let the board go and swim to the bank super fast, and have a board again when I am out. (Owner: "ditch the board ... should be super fast".)
169. As a rider, once in the air I can start a little spin and get a 180 round without having wound one up. (Owner: "create a little spin momentum and 180 pretty easily without inital rotation".)
170. As a rider, letting go of a grab resets the controls: Space + W is a nose grab, let go, and Space + S is a tail grab. The harder grab is the same direction twice running. (Owner: "if you release it it needs to reset the controls".)
171. As a rider, falling off a cliff into deep enough water is a splash and not a wipeout. (Owner: "you may as well just splash! if the water is deep enough".)
172. As a rider, the snow is cut by my board and bare rock is not: it keeps its shape. (Owner: "one issue is how it can warp wrocks as well".)
173. As a rider, crashing into a rock is a crash, but I can still ride over them: low ones go by under me, and I can come down on top of the big ones. (Owner: "crashing into rocks should be a crash but you can still ride over them".)
174. As a rider, on a tail press only the back half of the board packs the snow, and on a nose press the nose is slightly buried. (Owner: "leaning back tail press you don't compact snow only half way up the board nose press burries the nose slightly".)
175. As a rider standing flat, the nose is buried a tiny bit, with a bit of grade up to the middle of the board. (Owner: "the nose kind of burried jsut a tiny bit and a bit of grade up to the middle".)
176. As a rider braking sideways, the track follows the board perfectly and does not lead it. (Owner: "needs to perfectly track the baord better".)
177. As a rider, the tip of the nose goes in under the snow, which closes over it, slightly more than just touching it. (Owner: "nose of the board still needs to get slightly more burried in the snow".)
178. As a rider, my gloves are just hand length, with nothing round the wrists or forearms. (Owner: "make them jsut hand length").
179. As a player I can choose between two camera modes, with V or in the settings: one where flips and spins change the camera view, and one where they just change the board and I have a static view the whole time. (Owner: "two different modes one where flips and spins change the camera view but the other where they just change the board".)
180. As a rider, the jumps are big everywhere, the tutorial included: tables, step-downs, step-ups and gaps, each with a massive landing that every sensible speed comes down on. (Owner: "fix how tiny the jumps are make them like real step down jumps maybe a few step ups and tables but the landings should be massive".)
181. As a rider, there is a real street section: stair sets with handrails and hubbas, a double set with a kinked rail, brick wall rides, a loading dock and a roof to roof gap. (Owner: "real stair sets and real kink rails, real wall rides stair sets, real urban like gaps".)
182. As a rider, mountains have roads, and cliffs of a good 30 feet over them, put there on purpose to jump, each with a perfect large landing. (Owner: "good 30 ft clifs over roads pruposly make them funner and perfect large landings for all of them".)
183. As a rider, every ridge line has a cornice along one side of it. (Owner: "add cornice ever ridge line is going to have cornice one side".)
184. As a rider, mountains have steep, gnarly apexes: pointed summits with sharp ridges and hollow faces. (Owner: "moutains have steep cool narly apexs we need those as well".)
185. As a rider landing on a real mountain, the terrain follows its elevation: high up there are glaciers with smooth snow, blue ice, crevasses and rocky moraines; at the tree line the first trees appear with fallen logs, wooden pole jams to slide on and frozen creeks in open basins; below that, glades give open rides between clumps of trees. Up to two big jumps with long, wide landings wait below the start where the hill has room. Steep faces, couloirs, ridges and summits keep their rock. (`elevation.js`)
186. As a rider, going forward the track I leave is at most as wide as my board. (Owner: "make them at make the width of the board for realism".)
187. As a rider, W or S presses the nose or tail and the board stays pointed the way I ride. (Owner: "when pressing w or s for a press it slightly angles the board for some reason get rid of that".)
188. As a rider, the built-in resorts have their real roads, and a road gap only over the ones with enough vertical. (Owner: "download the real roads from OpenStreetMap"; "not every road needs to just with enough vertical".)
189. As a player I press 1 and a snow sled comes to me, to drive up and around the mountain, off jumps too. F gets me off.
190. As a player I press 2 for a helicopter I fly myself (3 flies me to the top), and F drops me out of it on my board, on the ground or in the air.
191. As a player with a very strong graphics card I can choose graphics levels with masses of high resolution trees and rock faces, while everyone else keeps the levels that run well for them.
192. As a player on a MacBook Air the game runs smoothly on High without my changing anything. (Owner: "the frame is brutal since recent updates on my m2 air".)
193. As a rider, a road gap is a massive cliff over a road, in powder and not groomed, with a small booter on its edge, and marked as it was. (Owner: "a road gap works by have a massive cliff over a road ... it's powder ... i like how it's marked and there should be a small booter".)

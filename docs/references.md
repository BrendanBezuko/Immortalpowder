# Look-and-feel references and asset candidates

Most models are generated in code (`src/models.js`). The ones that are not are listed next. Verify each license on the download page before adding files.

## Bundled in `public/models` (packed by `scripts/build-trees.mjs`)
- Stylized Nature MegaKit by Quaternius, CC0 (pines, dead, twisted and broadleaf trees, bush, grass): https://quaternius.com/packs/stylizednaturemegakit.html, https://opengameart.org/content/stylized-nature-megakit
- dead_tree_trunk and tree_stump_01 by Rob Tuytel, Poly Haven, CC0: https://polyhaven.com/a/dead_tree_trunk, https://polyhaven.com/a/tree_stump_01

## Bundled in `public/textures` (Poly Haven, CC0, resized to 512 px)
- weathered_brown_planks (`planks`): https://polyhaven.com/a/weathered_brown_planks
- stacked_stone_wall (`stone`): https://polyhaven.com/a/stacked_stone_wall
- fabric_leather_02 (`leather`, `leather_n`): https://polyhaven.com/a/fabric_leather_02
- caban, normal map only (`weave_n`): https://polyhaven.com/a/caban
- ash_veneer (`veneer`): https://polyhaven.com/a/ash_veneer

## Rider gear (`src/gear.js`)
- Boots, bindings, gloves and board graphics are original models built in code. Their general style follows current
  freestyle gear (speed-lace boots, ribbed-highback strap bindings); no maker's name, logo or graphic is copied.

## Trees (`src/trees.js`)
- Heights and trunk widths of the North American species: Silvics of North America, USDA Forest Service, https://research.fs.usda.gov/silvics (one page per species, e.g. https://research.fs.usda.gov/silvics/giant-sequoia). The others, which species stand where, and the tree line of each region are approximate and written by hand.

## Streams (`src/water.js`)
- Worked out from the elevation data (where water would collect), not taken from a map of rivers, so they can differ from the real ones.

## CC0 / open model packs (candidates for later swap-in)
- Quaternius, 150 lowpoly nature models (CC0): https://quaternius.itch.io/150-lowpoly-nature-models
- Quaternius, Textured LowPoly Trees (CC0, FBX/OBJ/Blend; convert to GLB): https://quaternius.itch.io/textured-lowpoly-trees
- Low Poly Pine Trees by happykeys (CC0): https://happykeys.itch.io/pine-trees
- OpenGameArt lowpoly nature pack: https://opengameart.org/content/lowpoly-nature-pack
- Kenney (CC0 game assets, check nature pack): https://kenney.nl/assets

## Rock references (Poly Haven, CC0)
- Boulder (cracked): https://polyhaven.com/a/rock_boulder_cracked
- Boulder (dry): https://polyhaven.com/a/rock_boulder_dry
- Rock face 01: https://polyhaven.com/a/rock_face_01
- Rock face 03: https://polyhaven.com/a/rock_face_03

## Data sources used by real-mountain mode
- Elevation (zoom 13 for the mountain, zoom 10 for the horizon): AWS Open Data Terrain Tiles (Terrarium PNG), https://registry.opendata.aws/terrain-tiles/
- Basemap: OpenTopoMap (CC-BY-SA), data (c) OpenStreetMap contributors, SRTM
- Real buildings and power lines round each resort (`builds`, `power` in the same files, by `scripts/fetch-buildings.mjs`): OpenStreetMap contributors, ODbL 1.0, through the public Overpass API. Footprints are kept as boxes; a place with none mapped gets made-up ones.
- Real roads and tracks round each resort (`roads` in the same files, by `scripts/fetch-roads.mjs`): OpenStreetMap contributors, ODbL 1.0, through the public Overpass API, downloaded 2027-01-01 with the owner's approval. Only the line, the kind and the name of each are kept; tunnels, driveways and parking aisles are left out. The gaps over them are ours.
- Real runs, lifts and terrain parks (`public/resorts/*.json`): OpenStreetMap contributors, ODbL 1.0, through the public Overpass API. Resorts' own printed trail maps are copyrighted artwork, so none are copied; the files here stay under ODbL
- Gap: no snow-covered spruce / alpine image reference was found by search; use your own photos or Poly Haven HDRIs for lighting checks.
- Resorts and park names (`src/places.js`): written by hand; locations approximate. Sunridge (three parks: Porcupine, Yellowhead, Big Park) https://www.skisunridge.com/terrain.aspx, https://en.wikipedia.org/wiki/Sunridge_Ski_Area; Rabbit Hill (three parks, one the Grom Park) https://www.rabbithill.com/explore-rabbit-hill/terrain-park/, https://en.wikipedia.org/wiki/Rabbit_Hill_Snow_Resort

## Terrain park layouts (section order and jump counts only; no plans, pictures or text copied)
- Breckenridge Freeway, four jumps and three rail options: https://www.freeskier.com/winter-dew-tour-breckenridge-course-preview
- Absolut Park, five kickers in a row, jib park, The Stash: https://www.blue-tomato.com/en-GB/blue-world/parks/absolut-park-flachauwinkl
- Laax, four Olympic size kickers, rails and quarter pipes, superpipe: https://www.myswitzerland.com/en-ie/experiences/snowpark-p60/
- Livigno 2026 slopestyle, three rail then three jump sections: https://www.fis-ski.com/snowboard-park-and-pipe/news/2025-26/milano-cortina-2026-olympic-winter-games-big-air-and-slopestyle-preview
- Park positions and names: OpenStreetMap contributors (ODbL), collected by scripts/index-parks.mjs

## Snow effects (free, CC0)
- `public/textures/snow_n.jpg`: normal map of snow_02, Poly Haven (polyhaven.com/a/snow_02), CC0. The close-up skin of the snow.
- `public/textures/drift_n.jpg`: normal map of snow_field_aerial, Poly Haven (polyhaven.com/a/snow_field_aerial), CC0. Drifts across the slope.
- `public/textures/puffs.png`: four "white puff" sprites from the Smoke Particle Assets pack by Kenney Vleugels (kenney.nl), CC0, from opengameart.org/content/smoke-particle-assets. The billows in powder clouds and spray.

## Rock faces (Poly Haven, CC0)
- `public/textures/rock_a.jpg`, `rock_b.jpg`, `rock_c.jpg` (1024 px, channels packed; see `src/rock.js`): tone, height and normals of rock_face_03 (polyhaven.com/a/rock_face_03) and cliff_side (polyhaven.com/a/cliff_side). The colour is set in the shader.

## Optional high-end models
- `public/models/ultra/*.glb`: spruce, fir, pine and larch in three grades of detail, made by `scripts/blender/spruce.py` (needles, bark and snow are painted by the script). Only loaded on the ultra and extreme graphics levels.

## Sounds (public domain and CC0), cut by `scripts/make-sounds.py` into `public/sounds/`
- `wind`, `gale`: Storm Arwen 2022, CC0: https://opengameart.org/content/storm-arwen-2022
- `carve`, `step1-6`: 42 snow and gravel footsteps, CC0: https://opengameart.org/content/42-snow-and-gravel-footsteps
- `fire`: fireplace sound loop, CC0: https://opengameart.org/content/fireplace-sound-loop
- `creak`: tree creaking, CC0: https://opengameart.org/content/tree-creaking
- `crowd`: crowd shouting, CC0: https://opengameart.org/sites/default/files/crowd_shouting_0.ogg
- Storm ideas only, nothing copied: True Storms for Fallout 4, https://www.nexusmods.com/fallout4/mods/4472

## Music
Built in (`public/music/`, re-encoded and evened out in loudness): "Rock Music Pack" by Ragnar Random, CC0: https://opengameart.org/content/rock-music
Streamed from the Internet Archive, unchanged, licences as given on each page:
- Pure Camomile Jam, CC0: https://archive.org/details/gt427PureCamomileJam-PureCamomileJam
- METVSE Project, CC BY 3.0: https://archive.org/details/metvse2
- Balthasar, CC BY 3.0: https://archive.org/details/OMR002
- Mylar Man, CC BY 3.0: https://archive.org/details/buckram017
- Chump Change feat. Deserved, CC BY 4.0: https://archive.org/details/yarn014
- Humdrm, CC BY 3.0: https://archive.org/details/onmp115
- raymundo mendoza, CC BY 3.0: https://archive.org/details/unfound53
- Risey, CC BY 3.0: https://archive.org/details/tou255
- BLUnderwood, CC BY 3.0: https://archive.org/details/BLUnderwood_Geo_Sync_Deluxe
- Softspace, CC BY 3.0: https://archive.org/details/mt012

Park sizes (real pipes and jumps, for scale only): https://en.wikipedia.org/wiki/Superpipe, https://fivethirtyeight.com/features/how-the-winter-x-games-designs-its-courses/

## Sky and waves (formulas only, no code or art copied)
- Air, dust and ozone coefficients: S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", 2020: https://sebh.github.io/publications/egsr2020.pdf
- E. Bruneton, "Precomputed Atmospheric Scattering: a New Implementation", 2017: https://ebruneton.github.io/precomputed_atmospheric_scattering/
- Gerstner waves in a shader: GPU Gems, chapter 1: https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models

## High resolution models made here
Spruce, cliff faces, boulders, sled and helicopter are modelled by the scripts in `scripts/blender` (Blender, no downloaded meshes or textures). `node scripts/photos/make.mjs` also turns the owner's own photos into models; the photos stay in `refs/`, which is never committed. Note the source and licence here of any photo that somebody else took before a model made from it is published.
The sled and the helicopter in `public/models/machines` come from `scripts/blender/machines.py`; their engine sounds are synthesised in `src/audio.js`.

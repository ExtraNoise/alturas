# Alturas (working title)

A tiny SimEarth-style planet simulator.

## Run it

Double-click `index.html`. No build step, no server. Edit any file, save, refresh.

The game lives in a fixed 1600 x 900 area centred in the browser window (sized for a future standalone release). If the page is taller than that, the game screen scrolls inside the area.

## Controls

- **Menu** (top left of the bottom panel): the Planet Menu, with age, core heat, mean temperature, ocean cover, life and seed, and a button back to the title screen.
- **Pause and speeds 1-4**: 1, 10, 100 or 1000 ticks per second. A tick is 100,000 years.
- **Space** pauses or resumes. **.** (period) steps one tick. **Esc** closes the open window.
- Drag the map sideways to spin the planet; hover a cell to inspect it.

## What it does so far

- Generates a height map that wraps east-west, drawn near-black -> gray -> near-white.
- Core heat decays over time and the planet cools.
- Temperature comes from an energy balance: Sol's brightness (it was ~70% as bright when the Earth was young), the 23.5 degree axial tilt, albedo, greenhouse gases, and heat carried toward the poles.
- Albedo is worked out cell by cell: bare land, open water, sea ice and snow reflect different amounts, all seen through clouds that gather where the air is humid (Overcast). Ice forms where a cell is colder than -12 C and melts only when it is warmer than -7 C, and ice reflects, so it chills the planet and makes more ice. Planets can freeze over into a snowball and stay frozen until pushed back out.
- A carbon cycle keeps the climate in check: volcanoes add CO2, rock weathering removes it faster when the planet is warm (and not at all without oceans), the ocean soaks up most of what is in the air, and life buries a little. Weathering also follows the rain: land under Breeze's wet belts and windward slopes weathers several times faster than dry interiors, so a planet with a big dry continent weathers a little less overall.
- Below ~100 C mean temperature, water condenses and the sea level rises. If the planet absorbs more than about 280 W/m2 of sunlight (Sol keeps brightening, or albedo is turned down) the oceans boil away, weathering stops, and CO2 builds up Venus-style.
- Volcanoes and meteors strike now and then by themselves (about one notable one per 50 million years). Each adds CO2 to the carbon cycle and throws a veil of sulfur haze or dust into the sky that cools the planet for a few ticks (a few degrees for a big eruption, up to about 18 C for a mass-extinction impact) and can kill life in the cold. The CO2 stays until the weathering thermostat pulls it back down, which takes millions of years for the big ones.
- Once oceans form, life can emerge in warm water and spread. Life is hardy: a cell in water that turns too hot or too cold survives each tick with a 45% chance (`LIFE_STRESS_SURVIVAL`), so a short impact winter thins life out instead of erasing it.
- Wind and rain (Breeze): prescribed wind belts by latitude (trade winds, westerlies, polar easterlies) carry moisture picked up from open water. It rains where the air is too humid, so you get a wet equator, dry subtropics, storm tracks near 50 degrees, wet windward slopes and dry rain shadows behind mountains. Land gives back part of its rain, so coasts feed damper interiors. At today's Sun an Earth-like planet averages about a metre a year. Temperature and albedo do not read the rain yet, but the carbon cycle uses it to decide where rock weathers (see Downpour in the roadmap).
- Views: Elevation (ice and snow show white), Temperature, Rainfall, Wind, Life. Hover the map to inspect a cell (it shows the rainfall there).
- Atmosphere window (button in the side panel, Esc closes): live sunlight, temperature, albedo, gas and carbon-cycle readouts (including "Rain share of land": 100% is a default planet, less means dry land is holding weathering back), a surface albedo slider, volcano and meteor buttons, and temperature, CO2, albedo-and-ice and aerosols-and-dust history graphs. The slider sets how reflective bare land is and moves ocean, sea ice and snow with it (darker or whiter together). The buttons set off a Large eruption, Supervolcano or Flood basalt, or a Small meteor, Large impact or Mass-extinction impact, and the planet answers at once, even while paused. A checkbox switches the natural ones off. Events show as amber (volcano) and violet (impact) ticks along the top of the graphs.

## Code map

- `js/formation.js`: what the planet's birth hands to the world (mass, radius, core heat, moons). A stand-in returning Earth-like values until the giant-impact sandbox exists.
- `js/planet-names.js`: names chosen at random when a new planet is created without a custom name. Add entries to the array to expand the choices.
- `js/atmosphere.js`: atmosphere physics (composition, greenhouse forcing, Sol's brightness, the latitude energy balance). No drawing code.
- `js/albedo.js`: what each cell reflects (land, water, sea ice, snow, under clouds), the player's surface albedo control, and the ice freeze/thaw rule with its hysteresis. `updateClimate` in `sim.js` repeats "solve temperatures, then see which cells freeze or thaw" until the ice agrees with the temperatures it makes (usually one pass).
- `js/carbon.js`: the carbon cycle (outgassing, weathering, ocean buffer, life burial). Solved implicitly each tick so 100,000-year steps stay stable.
- `js/pulse.js`: the one mechanism for anything that suddenly changes the sky. `Pulse.emit` takes CO2, aerosol haze and dust; natural volcanoes and meteors, the spawn buttons, and later wildfires and industry all go through it. The veil's cooling is added to the greenhouse forcing in `updateClimate` and in the carbon cycle. Event sizes and rates are the `VOLCANO_CLASSES` and `IMPACT_CLASSES` tables in `config.js`.
- `js/breeze.js`: wind and rainfall. The wind belts and the humidity and drying tables are at the top of the file; the rest is one update every `BREEZE_STRIDE` ticks that relaxes a moisture field to its steady state (upwind transport, evaporation, rain). It reads the climate and writes `world.breeze`, including a weathering weight per land cell (`updateWeathering`) that `carbon.js` reads through `world.breeze.weatherFactor`. Its numbers are the `BREEZE_*` entries in `config.js`; the weathering weights use `WEATHERING_RAIN_HALF`, `WEATHERING_DRY_FLOOR` and `WEATHERING_RAIN_NORM`.
- `tools/calibrate.js`: the calibration guard. Runs several seeds headless and compares the climate with `tools/baseline.json`; run it after every step (`node tools/calibrate.js`, or `--save` to take a new baseline on purpose).
- `js/modal.js`: reusable modal window. `js/atmosphere-ui.js` is the first one built on it; each future model system gets its own.

## GUI notes

- The game area is 1600 x 900. `#window` is clipped and each screen scrolls on its own, so modal windows (siblings of the screens) never move when the game screen is scrolled.
- Modals aim for about 16:9: the backdrop leaves a 1440 x 810 hole and `.modal` fills it. The title bar stays put and the body scrolls inside when it is taller. This is a guideline: small dialogs like the Planet Menu size to their content.
- The Atmosphere window is three columns (readouts, controls and gases, graphs). Its graph canvases are 580px wide to match their column, so their text is not scaled.

## Notes

- CO2 is the only gas that changes. Nitrogen and methane are fixed, and oxygen stays at zero until a methane and oxygen step exists (life buries carbon but does not release oxygen yet).
- Clouds (Overcast). Cloud cover comes from relative humidity (`world.breeze.cover`, 0 to 1, for display), so it follows the rain: thick over wet belts and windward coasts, thin over dry interiors and the subtropics. The albedo reads `world.breeze.cloud`, which follows cover *within each latitude row*, then is scaled (a few percent down, because a patchy deck reflects slightly more than an even one) so every row reflects exactly what it would under the even 0.23 deck. The climate is therefore unchanged and the calibration guard passes; the model has no cloud longwave effect, so letting cover move row albedos would cool the tropics by degrees. With no ocean the deck is uniform. With the default control an ice-free ocean planet reflects about 0.30, like Earth. Knobs: `CLOUD_*` in `config.js`.
- A snowball does not end by itself yet: the ocean soaks up nearly all new CO2 and sea ice does not seal it off. Turn the surface albedo control well back (below roughly 0.2) to thaw one. Natural escape needs sea ice to block air-sea exchange and a saturating ocean, a later refinement.
- The runaway greenhouse check uses the albedo the planet would have with its full ocean and no ice, so losing the oceans cannot flip the check back.
- Ice does not yet hold water back from the sea, so sea level does not drop in an ice age.
- Pulse is stretched in game time. Real haze lasts a year or two and dust a few months, which a 100,000 year tick cannot show, so the veil fades over a few ticks (`AEROSOL_LIFETIME`, `DUST_LIFETIME`, counted in ticks) and an event is best read as an episode of eruptions or fallout. The cooling is capped at `PULSE_MAX_COOLING` (a short veil never lets the oceans respond fully).
- Ice ignores the veil on purpose (`PULSE_ICE_RESPONSE`, 0 by default). Between about 1.2 and 2.2 billion years the young planet sits close to a snowball, and a veil of only about 2 to 15 W/m2 (depending on age and seed) would lock it frozen for good; even a 5% response ratchets the ice caps up and leaves them there. The air, sea and life feel the whole chill; the ice does not. Raise the setting toward 1 if you want impact winters to be able to freeze a planet over.
- Heat carried poleward (`HEAT_DIFFUSION`) is 0.45, lower than the textbook 0.65: the pole-to-equator gap at today's Sun is about 38 C instead of 28, and polar caps persist to the present day. The mean temperature is unchanged. Breeze will bring real wind-driven transport, so expect to retune this then.
- Hardy life only covers episodes of a few ticks (about ten at most with ~1,800 life cells). A snowball lasts far longer and still kills everything; surviving one needs refuges or cold-tolerant life (see the lifeform catalog idea). Stressed cells roll on their own seeded stream (`seed|stress`, one draw per cell per tick), so terrain and life spreading are unchanged and a seed and ticks still reproduce the same history.
- Breeze costs about 150 microseconds per tick on average (one update of about 1.5 ms every 10 ticks), a bit over a tenth of the tick budget. Cold epochs are drier because cold air holds less moisture (about 400 mm a year at 1.5 Gy against about 1,100 mm at today's Sun). Winds are fixed by latitude; deriving them from temperature gradients is parked.
- Natural events use their own seeded random stream and always draw the same number of values per tick, so a seed and a number of ticks still give the same history, switching natural events off never changes terrain or life, and the schedule does not depend on what the player does.
- Planned steps are tracked in the Alturas project on claude.ai (roadmap: Seam, Ember, Thermostat, Mirror, Pulse are done; next are Breeze, Downpour, Overcast, Zones, Fizz, Lineage, Breath, Float, Drift, Erode, Impact, Aftermath, Hearth, Smokestack).
- Downpour uses only the *distribution* of rain, never the amount: the carbon cycle's temperature law already says warmer means wetter, so adding absolute rainfall would count it twice and move the tuned thermostat. Each ice-free land cell's rain is compared with the land average and passed through a saturating curve, with a small floor so dry land still weathers (`WEATHERING_DRY_FLOOR`, because Breeze rains on only about a third of ice-free land in any one update). `WEATHERING_RAIN_NORM` is set so default planets average 1; the calibration guard passes against the pre-Downpour baseline. The factor varies by seed (about 0.9 to 1.1 of the default), which is the emergent part.

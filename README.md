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
- Albedo is worked out cell by cell: bare land, open water, sea ice and snow reflect different amounts, all seen through a fixed cloud deck. Ice forms where a cell is colder than -12 C and melts only when it is warmer than -7 C, and ice reflects, so it chills the planet and makes more ice. Planets can freeze over into a snowball and stay frozen until pushed back out.
- A carbon cycle keeps the climate in check: volcanoes add CO2, rock weathering removes it faster when the planet is warm (and not at all without oceans), the ocean soaks up most of what is in the air, and life buries a little.
- Below ~100 C mean temperature, water condenses and the sea level rises. If the planet absorbs more than about 280 W/m2 of sunlight (Sol keeps brightening, or albedo is turned down) the oceans boil away, weathering stops, and CO2 builds up Venus-style.
- Once oceans form, life can emerge in warm water and spread.
- Views: Elevation (ice and snow show white), Temperature, Life. Hover the map to inspect a cell.
- Atmosphere window (button in the side panel, Esc closes): live sunlight, temperature, albedo, gas and carbon-cycle readouts, a surface albedo slider, and temperature, CO2 and albedo-and-ice history graphs. The slider sets how reflective bare land is and moves ocean, sea ice and snow with it (darker or whiter together).

## Code map

- `js/formation.js`: what the planet's birth hands to the world (mass, radius, core heat, moons). A stand-in returning Earth-like values until the giant-impact sandbox exists.
- `js/planet-names.js`: names chosen at random when a new planet is created without a custom name. Add entries to the array to expand the choices.
- `js/atmosphere.js`: atmosphere physics (composition, greenhouse forcing, Sol's brightness, the latitude energy balance). No drawing code.
- `js/albedo.js`: what each cell reflects (land, water, sea ice, snow, under clouds), the player's surface albedo control, and the ice freeze/thaw rule with its hysteresis. `updateClimate` in `sim.js` repeats "solve temperatures, then see which cells freeze or thaw" until the ice agrees with the temperatures it makes (usually one pass).
- `js/carbon.js`: the carbon cycle (outgassing, weathering, ocean buffer, life burial). Solved implicitly each tick so 100,000-year steps stay stable.
- `js/modal.js`: reusable modal window. `js/atmosphere-ui.js` is the first one built on it; each future model system gets its own.

## GUI notes

- The game area is 1600 x 900. `#window` is clipped and each screen scrolls on its own, so modal windows (siblings of the screens) never move when the game screen is scrolled.
- Modals aim for about 16:9: the backdrop leaves a 1440 x 810 hole and `.modal` fills it. The title bar stays put and the body scrolls inside when it is taller. This is a guideline: small dialogs like the Planet Menu size to their content.
- The Atmosphere window is three columns (readouts, controls and gases, graphs). Its graph canvases are 580px wide to match their column, so their text is not scaled.

## Notes

- CO2 is the only gas that changes. Nitrogen and methane are fixed, and oxygen stays at zero until a methane and oxygen step exists (life buries carbon but does not release oxygen yet).
- Clouds are a constant (0.23) until the Breeze step. With the default control an ice-free ocean planet reflects about 0.30, like Earth.
- A snowball does not end by itself yet: the ocean soaks up nearly all new CO2 and sea ice does not seal it off. Turn the surface albedo control well back (below roughly 0.2) to thaw one. Natural escape needs sea ice to block air-sea exchange and a saturating ocean, a later refinement.
- The runaway greenhouse check uses the albedo the planet would have with its full ocean and no ice, so losing the oceans cannot flip the check back.
- Ice does not yet hold water back from the sea, so sea level does not drop in an ice age.
- Planned steps are tracked in the Alturas project on claude.ai (roadmap: Seam, Ember, Thermostat, Mirror, Pulse, Breeze, Zones, Fault, Impact, Smokestack).

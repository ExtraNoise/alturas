# Alturas (working title)

A tiny SimEarth-style planet simulator.

## Run it

Double-click `index.html`. No build step, no server. Edit any file, save, refresh.

## What it does so far

- Generates a height map that wraps east-west, drawn near-black -> gray -> near-white.
- Core heat decays over time and the planet cools.
- Temperature comes from an energy balance: Sol's brightness (it was ~70% as bright when the Earth was young), the 23.5 degree axial tilt, albedo, greenhouse gases, and heat carried toward the poles.
- A carbon cycle keeps the climate in check: volcanoes add CO2, rock weathering removes it faster when the planet is warm (and not at all without oceans), the ocean soaks up most of what is in the air, and life buries a little.
- Below ~100 C mean temperature, water condenses and the sea level rises. If the planet absorbs more than about 280 W/m2 of sunlight (Sol keeps brightening, or albedo is turned down) the oceans boil away, weathering stops, and CO2 builds up Venus-style.
- Once oceans form, life can emerge in warm water and spread.
- Views: Elevation, Temperature, Life. Hover the map to inspect a cell.
- Atmosphere window (button in the side panel, Esc closes): live sunlight, temperature, gas and carbon-cycle readouts, a global albedo slider, and temperature and CO2 history graphs.

## Code map

- `js/formation.js`: what the planet's birth hands to the world (mass, radius, core heat, moons). A stand-in returning Earth-like values until the giant-impact sandbox exists.
- `js/planet-names.js`: names chosen at random when a new planet is created without a custom name. Add entries to the array to expand the choices.
- `js/atmosphere.js`: atmosphere physics (composition, greenhouse forcing, Sol's brightness, the latitude energy balance). No drawing code.
- `js/carbon.js`: the carbon cycle (outgassing, weathering, ocean buffer, life burial). Solved implicitly each tick so 100,000-year steps stay stable.
- `js/modal.js`: reusable modal window. `js/atmosphere-ui.js` is the first one built on it; each future model system gets its own.

## Notes

- CO2 is the only gas that changes. Nitrogen and methane are fixed, and oxygen stays at zero until a methane and oxygen step exists (life buries carbon but does not release oxygen yet).
- Without ice-albedo feedback (the Mirror step) the poles are milder than they should be and a true snowball cannot happen yet.
- Planned steps are tracked in the Alturas project on claude.ai (roadmap: Seam, Ember, Thermostat, Mirror, Pulse, Breeze, Zones, Fault, Impact, Smokestack).

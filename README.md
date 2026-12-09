# Alturas (working title)

A tiny SimEarth-style planet simulator.

## Run it

Double-click `index.html`. No build step, no server. Edit any file, save, refresh.

## What it does so far

- Generates a height map that wraps east-west, drawn near-black -> gray -> near-white.
- Core heat decays over time and the planet cools.
- Temperature comes from an energy balance: Sol's brightness (it was ~70% as bright when the Earth was young), the 23.5 degree axial tilt, albedo, greenhouse gases, and heat carried toward the poles.
- Below ~100 C mean temperature, water condenses and the sea level rises.
- Once oceans form, life can emerge in warm water and spread.
- Views: Elevation, Temperature, Life. Hover the map to inspect a cell.
- Atmosphere window (button in the side panel, Esc closes): live sunlight, temperature and gas readouts, a global albedo slider, and a temperature history graph.

## Code map

- `js/formation.js`: what the planet's birth hands to the world (mass, radius, core heat, moons). A stand-in returning Earth-like values until the giant-impact sandbox exists.
- `js/atmosphere.js`: atmosphere physics (composition, greenhouse forcing, Sol's brightness, the latitude energy balance). No drawing code.
- `js/modal.js`: reusable modal window. `js/atmosphere-ui.js` is the first one built on it; each future model system gets its own.

## Notes

- Gas levels are fixed for now. Until a carbon cycle exists, the planet slowly warms as Sol brightens.
- Planned steps are tracked in the Alturas project on claude.ai (roadmap: Seam, Ember, Thermostat, Mirror, Pulse, Breeze, Zones, Fault, Impact, Smokestack).

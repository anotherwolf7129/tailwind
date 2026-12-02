# Tailwind

A bike route planner that picks the route with the least wind in your face, both on the way out and on the way back.

Set a start, a destination, when you leave and when you head back. Tailwind gets several bike routes each way, pulls the hourly wind forecast for points along them, and estimates how long each route takes at a steady effort given the wind on every stretch. The route out and the route back are chosen separately, since the best one out is often not the best one home.

**Live app:** https://anotherwolf7129.github.io/tailwind/

## How it works

1. **Routes.** Bike routes come from the FOSSGIS OSRM server on OpenStreetMap data. Besides the direct request, two extra requests through points to either side of the straight line coax out more alternatives. Near duplicates and long detours are dropped.
2. **Weather.** Hourly forecasts of wind speed, wind direction, gusts, temperature, feels-like temperature and chance of rain come from Open-Meteo for up to 20 points along the candidate routes. Wind is interpolated in time and space as u/v vectors, so a shift from 350° to 10° averages to north and not south.
3. **Riding model.** For every 150 m stretch the app takes the wind component along your heading and solves for the speed where your power covers rolling resistance plus air drag at your speed relative to the air. Time adds up stretch by stretch, and the wind is read at the moment you reach each stretch.
4. **Departure window.** The best route time is also computed for leaving up to two hours earlier or later.

Forecast wind is measured 10 m up. Near the ground it is weaker, so by default 60% of it is applied (adjustable in settings). Hills are not modelled yet.

## Run locally

It is a single static page. Serve the folder over HTTP rather than opening the file directly, because browsers restrict network access for local files:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

`src-core.js` holds the model functions on their own (also inlined in `index.html`). Run the model checks with `node tests/model.test.js`.

## Data sources

- Wind forecast: [Open-Meteo](https://open-meteo.com/)
- Bike routing: [FOSSGIS OSRM](https://routing.openstreetmap.de/)
- Place search: [Nominatim](https://nominatim.org/)
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, map tiles from the [OpenStreetMap tile server](https://operations.osmfoundation.org/policies/tiles/)

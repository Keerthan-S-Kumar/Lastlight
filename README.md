# Lastlight

Bengaluru-first, worldwide arrival-deadline planner. Open the app, choose two places and a travel mode, and set the deadline in destination time. The departure is shown in origin time. Bengaluru works from a bundled, date-bounded community GTFS timetable. Worldwide walking, cycling and driving query FOSSGIS / OSRM, and the custom itinerary accepts known durations for other modes. An interactive street map, miniature locator globe and Google Maps handoff share the selected endpoints.

## Run, test, deploy

Use Node.js 22 or newer. Run `npm start` to start the local studio, `npm test` for the test suite, and `npm run build` to produce `dist/`. Serve the contents of that folder from an HTTPS static host. No runtime API keys are required. Open the site over HTTP(S) instead of double-clicking its HTML.

## Coverage and data

- Bengaluru ships four Metro lines and 16 BMTC routes, with service calendars, date exceptions and modeled access walking. A backwards timetable search supports up to one transfer. The on-demand Reclaim City Metro notices feed is checked for freshness. Advisories do not automatically retime trains.
- Public timetables are available through TfL in London and transport.opendata.ch in Switzerland. An additional Boston planner combines MBTA predictions and timetables. Other cities can use street routing, an external transit directions handoff, or manually entered itineraries. Coverage varies by geography and data provider. Public endpoints may throttle or be unavailable.
- Leaflet, OpenStreetMap street tiles and Photon geocoding power the atlas. Natural Earth via World Atlas supplies globe outlines. No location permission is required. Place searches, tile coordinates and route endpoints go to their respective providers. Personal trip records stay on this device.
- See [Bengaluru data credits](world/bengaluru/sources.html) and [the downloadable ODbL derived timetable](world/bengaluru/timetable.json). Rebuild it with `python3 scripts/import_bengaluru.py bmrcl.zip bmtc.zip` from the two credited source datasets. Refresh before the stated 2027 expiry.
- Read [the Boston model notes](model/README.md) to reproduce its historical evaluation. The worldwide personal model learns from actual and expected durations logged by the rider. Six comparable same-mode observations activate a shrunk empirical delay estimate. The default allowance and personal estimates are distinguished in results.

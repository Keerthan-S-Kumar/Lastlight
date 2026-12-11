# Lastlight

Bengaluru-first, worldwide arrival-deadline planner. Open the app, choose two places and a travel mode, and set the deadline in destination time. The departure is shown in origin time. Bengaluru works from a bundled, date-bounded community GTFS timetable. Worldwide walking, cycling and car routes query FOSSGIS / OSRM. Motorcycles query the separate Valhalla motorcycle profile, and the custom itinerary accepts known durations for other modes. An interactive street map, miniature locator globe and Google Maps handoff share the selected endpoints.

## Run, test, deploy

Use Node.js 22 or newer. Run `npm start` to start the local studio, `npm test` for the test suite, and `npm run build` to produce `dist/`. Serve the contents of that folder from an HTTPS static host. No runtime API keys are required. Open the site over HTTP(S) instead of double-clicking its HTML.

## Coverage and data

- Bengaluru ships four Metro lines and 16 BMTC routes, with service calendars, date exceptions and modeled access walking. A backwards timetable search supports up to one transfer. The on-demand Reclaim City Metro notices feed is checked for freshness. Advisories do not automatically retime trains.
- Public timetables are available through TfL in London and transport.opendata.ch in Switzerland. An additional Boston planner combines MBTA predictions and timetables. Other cities can use street routing, an external transit directions handoff, or manually entered itineraries. Coverage varies by geography and data provider. Public endpoints may throttle or be unavailable.
- Leaflet, OpenStreetMap street tiles and Photon geocoding power the atlas. Natural Earth via World Atlas supplies globe outlines. No location permission is required. Place searches, tile coordinates and route endpoints go to their respective providers. Personal trip records stay on this device.
- See [Bengaluru data credits](world/bengaluru/sources.html) and [the downloadable ODbL derived timetable](world/bengaluru/timetable.json). Rebuild it with `python3 scripts/import_bengaluru.py bmrcl.zip bmtc.zip` from the two credited source datasets. Refresh before the stated 2027 expiry.
- Read [the Boston model notes](model/README.md) to reproduce its historical evaluation. The worldwide personal model learns from actual and expected durations logged by the rider. Six comparable same-mode observations activate a shrunk empirical delay estimate. The default allowance and personal estimates are distinguished in results.


## Map workspace and traffic

The fixed-height workspace has separate planner, departure, traffic, trip log and coverage views. Mobile users can expand the map or scroll the active sheet. A local theme preference and trip samples survive a refresh. The base map includes switchable Bengaluru Metro station connections derived from the credited timetable. These lines connect observed station coordinates and represent the network schematically.

Open Traffic to load the standalone Waze Live Map at the journey map’s current center. The site requests the embed only when opened. Traffic conditions and reports depend on local provider coverage. Waze operates its own map and does not supply Lastlight with a per-route traffic duration. A read-only feed supplies BMRCL notices via Reclaim City, with timestamps and expiry checks. Reviewed road restrictions in `world/conditions.mjs` include an original police source, a local validity window and an approximate location. The planner flags proximity along surface segments and access walks. Proximity does not establish that a closure blocks a specific trip. Add a known delay explicitly to reserve time. The comparison uses the same deadline, delay reserve and planning preference for both vehicle profiles.

## Future accounts and synced records

1. Add optional sign-in and a server-managed session. Keep guest planning available. Each trip record belongs to an account with ownership checked on every read, change and removal.
2. Offer an explicit, one-time import of on-device timing records. Preview the number and fields first. Use stable IDs and idempotent writes so retries and multiple devices cannot duplicate samples. Import durations and modes first. Saving exact endpoints should be an independent choice.
3. Add private synced trip history, export and deletion. Recompute learned allowances after corrections or deletions. Verify isolation with two accounts, offline retries, sign-out on shared devices, and complete deletion before enabling sync.


## Globe home and city handoff

The root and `#home` open the globe. Bengaluru is the only enabled city marker. Select it to open `#bengaluru`, choose a station or street point and send it to the existing planner as the origin or destination. Other routes, including `#journey` and `#traffic`, remain directly addressable. Standard browser history navigates between the views. User-owned Home and School markers belong to the future account and sync release.

The locally served globe texture combines NASA Earth Observatory's Blue Marble July 2004 daytime composite and Black Marble 2016 nighttime composite in a stylised palette. The lights are imagery, not live activity. Source images: [Blue Marble](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/july/world.200407.3x5400x2700.jpg), [Black Marble](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg).

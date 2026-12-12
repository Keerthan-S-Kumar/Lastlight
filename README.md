# Lastlight

Worldwide arrival-deadline planner. Open the app, choose two places and a travel mode, and set the deadline in destination time. The departure is shown in origin time. Bengaluru works from a bundled, date-bounded community GTFS timetable. Worldwide walking, cycling and car routes query FOSSGIS / OSRM. Motorcycles query the separate Valhalla motorcycle profile, and the custom itinerary accepts known durations for other modes. An interactive street map, miniature locator globe and Google Maps handoff share the selected endpoints.

## Run, test, deploy

Use Node.js 22 or newer. Run `npm start` to start the local studio, `npm test` for the test suite, and `npm run build` to produce `dist/`. Serve the contents of that folder from an HTTPS static host. No runtime API keys are required. Open the site over HTTP(S) instead of double-clicking its HTML.

## Coverage and data

- Bengaluru ships four Metro lines and 16 BMTC routes, with service calendars, date exceptions and modeled access walking. A backwards timetable search supports up to one transfer. The on-demand Reclaim City Metro notices feed is checked for freshness. Advisories do not automatically retime trains.
- International transit connects TfL in London, transport.opendata.ch in Switzerland, BVG via transport.rest in Berlin and Entur in Norway. An additional Boston planner combines MBTA predictions and timetables. Other cities can use street routing, an external transit directions handoff, or manually entered itineraries. Coverage varies by geography and data provider. Public endpoints may throttle or be unavailable.
- Leaflet, OpenStreetMap street tiles and Photon geocoding power the atlas. Natural Earth via World Atlas supplies globe outlines. No location permission is required. Place searches, tile coordinates and route endpoints go to their respective providers. Personal trip records stay on this device.
- See [Bengaluru data credits](world/bengaluru/sources.html) and [the downloadable ODbL derived timetable](world/bengaluru/timetable.json). Rebuild it with `python3 scripts/import_bengaluru.py bmrcl.zip bmtc.zip` from the two credited source datasets. Refresh before the stated 2027 expiry.
- Read [the Boston model notes](model/README.md) to reproduce its historical evaluation. The worldwide personal model learns from actual and expected durations logged by the rider. Six comparable same-mode observations activate a shrunk empirical delay estimate. The default allowance and personal estimates are distinguished in results.


## Map workspace and traffic

The fixed-height workspace has separate planner, departure, traffic, trip log and coverage views. Mobile users can expand the map or scroll the active sheet. A local theme preference and trip samples survive a refresh. The base map includes switchable regional station connections derived from the credited timetable. These lines connect observed station coordinates and represent the network schematically.

Open Traffic to load the standalone Waze Live Map at the journey map’s current center. The site requests the embed only when opened. Traffic conditions and reports depend on local provider coverage. Waze operates its own map and does not supply Lastlight with a per-route traffic duration. Read-only feeds supply Bengaluru, Chennai, Delhi, Hyderabad and Mumbai Metro notices via Reclaim City, with timestamps and expiry checks. Reviewed road restrictions in `world/conditions.mjs` include an original police source, a local validity window and an approximate location. The planner flags proximity along surface segments and access walks. Proximity does not establish that a closure blocks a specific trip. Add a known delay explicitly to reserve time. The comparison uses the same deadline, delay reserve and planning preference for both vehicle profiles.

## Future accounts and synced records

1. Add optional sign-in and a server-managed session. Keep guest planning available. Each trip record belongs to an account with ownership checked on every read, change and removal.
2. Offer an explicit, one-time import of on-device timing records. Preview the number and fields first. Use stable IDs and idempotent writes so retries and multiple devices cannot duplicate samples. Import durations and modes first. Saving exact endpoints should be an independent choice.
3. Add private synced trip history, export and deletion. Recompute learned allowances after corrections or deletions. Verify isolation with two accounts, offline retries, sign-out on shared devices, and complete deletion before enabling sync.


## Globe home and city handoff

Open the globe, choose a city, then open the street map or the planner. City links use a shard plus GeoNames ID, a legacy Indian ID or an airport code in the city query parameter and the #city fragment. Legacy #bengaluru links remain valid. Bengaluru is the default. The dark and light gold palettes respect reduced motion.

## Worldwide release · December 2026

The browser loads featured locations and airport codes, then requests name shards as needed. The GeoNames snapshot has 237,787 populated places plus 104 Antarctic stations, with 425,764 alternate name entries. Antarctica is map-only. Coordinates and local zones are representative points. Search individual addresses through Photon or place a marker. A three-letter code may identify a small airport, heliport or seaplane base. Automatic suggestions favor large nearby airports. Always check terminal entrances.

Rebuild the geographic files with Python 3 and the inputs named in scripts/import_world.py. Source data comes from [GeoNames](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), adapted into indexed JSON, and [OurAirports](https://ourairports.com/data/) under a public-domain dedication. Refresh in a clean checkout, inspect diffs, update snapshot count tests, run npm test and rebuild. Keep the globe and transit attributions.

Norway uses [Entur](https://developer.entur.org/pages-journeyplanner-journeyplanner/), with results filtered and formatted by Lastlight under [NLOD 2.0](https://data.norge.no/nlod/en/2.0). Berlin uses [BVG via transport.rest](https://v6.bvg.transport.rest/). External providers may throttle or reject a query. Validate provider terms, rate limits, CORS and attribution again before public launch. This private release does not provision paid production routing capacity.

Flight mode uses entered ticket times, annotated airport-local time zones and adjustable airport buffers. Any automatic ground transfers use typical car estimates. The geometric preview interpolates a great circle. It cannot check operating status, actual tracks, connections, border controls or airline rules. The sample ticket is illustrative. The offline card is a self-contained snapshot. It contains the selected locations, stays with the person who downloads it and cannot receive changes.

### Release checks

- Run all tests and build the static output. Serve the distribution locally and verify the JSON and module files load, including a lazy search and an alias.
- Check Bengaluru Metro, Norwegian and Berlin transit, a southern-hemisphere airport drive, an unsupported transit region, date-line flight and local export. Confirm the assistant never substitutes a live schedule for missing data.
- Keep exact coordinates and saved labels out of analytics. Local saved places and timing records can be removed in the app. External map, weather, address and routing services receive inputs needed for their respective requests.

## India data and coverage

The place index covers 7,330 localities in 36 states and territories. Names, administrative codes and coordinates are adapted from [GeoNames](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The index is a place picker. Street routing requires provider coverage.

Alongside Bengaluru, 17 regional metro snapshots supply 874 served stop entries. Source [India Metro via India_GTFS](https://github.com/reclaimchennai/India_GTFS), December 2026, © OpenStreetMap contributors. The derived schedule and station JSON files in world/india, excluding the separate GeoNames places.json, are offered under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Coverage lists individual downloadable files. Rebuild with python3 scripts/import_india.py /path/to/inputs using the file names in that script. Validate checksums, calendar boundaries, operator changes and station pairs before replacing snapshots. These feeds expire in December 2027. Approximate headways, walking links and one interchange are estimates. No live vehicle prediction is implied.

## Personal timing and privacy

The log stores active and completed trip timing locally, with no trip endpoints. Explicitly saved pins include coordinates and labels in browser storage. The comparison in the log replays a fixed Extra policy against earlier examples of similar duration and mode. It excludes whole transit and custom trips. It reports historical duration coverage and differences in margins, never a guarantee. The text parser is local and rule-based. A calendar export carries only time fields and a generic title. Location is requested on demand. Forecasts require a button press and send two rounded points to [Open-Meteo](https://open-meteo.com/). Review provider limits and terms before public or commercial use.

The locally served globe texture combines NASA Earth Observatory's Blue Marble July 2004 daytime composite and Black Marble 2016 nighttime composite in a stylised palette. The lights are imagery, not live activity. Source images: [Blue Marble](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/july/world.200407.3x5400x2700.jpg), [Black Marble](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg).

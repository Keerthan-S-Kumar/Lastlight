# Lastlight

Worldwide arrival-deadline planner. Open the app, choose two places and a travel mode, and set the deadline in destination time. The departure is shown in origin time. Bengaluru works from a bundled, date-bounded community GTFS timetable. Worldwide walking, cycling and car routes query FOSSGIS / OSRM. Motorcycles query the separate Valhalla motorcycle profile, and the custom itinerary accepts known durations for other modes. An interactive street map, miniature locator globe and Google Maps handoff share the selected endpoints.

## Run, test, deploy

Use Node.js 22.15 or newer. The project has no package dependencies. `npm run check:release` runs unit tests, builds both clients, validates the portable module graphs and data, and runs an in-memory check of the main planner with the map and navigation replaced by test doubles. Run `npm start` for the browser client on localhost. This local server serves only browser files.

- **Portable** — Open the generated `Lastlight.html` in a modern browser. No local server is required. The globe, place index, timetable snapshots, custom durations and ticket calculations are bundled. The file uses import maps and gzip decompression. Street tiles, external directions, traffic, weather and live transit still need connectivity and the provider must allow the request. Storage for a local file may vary between browsers. Export your log before moving it.
- **Static website** — Serve only the contents of `dist/client` on HTTPS. This provides the guest version. It keeps its own browser-local history per origin.
- **Hosted application** — The private Sites release also uses `dist/server/index.js` and the R2 binding declared in the hosting manifest. The browser reads capabilities from the same origin. The static client and portable release do not require provider credentials. Never serve the Worker source as client code.

## Coverage and data

- Bengaluru ships four Metro lines and 16 BMTC routes, with service calendars, date exceptions and modeled access walking. A backwards timetable search supports up to one transfer. The on-demand Reclaim City Metro notices feed is checked for freshness. Advisories do not automatically retime trains.
- International transit connects TfL in London, transport.opendata.ch in Switzerland, BVG via transport.rest in Berlin and Entur in Norway. An additional Boston planner combines MBTA predictions and timetables. Other cities can use street routing, an external transit directions handoff, or manually entered itineraries. Coverage varies by geography and data provider. Public endpoints may throttle or be unavailable.
- Leaflet, OpenStreetMap street tiles and Photon geocoding power the atlas. Natural Earth via World Atlas supplies globe outlines. No location permission is required. Place searches, tile coordinates and route endpoints go to their respective providers. Personal trip records stay on this device.
- See [Bengaluru data credits](world/bengaluru/sources.html) and [the downloadable ODbL derived timetable](world/bengaluru/timetable.json). Rebuild it with `python3 scripts/import_bengaluru.py bmrcl.zip bmtc.zip` from the two credited source datasets. Refresh before the stated 2027 expiry.
- Read [the Boston model notes](model/README.md) to reproduce its historical evaluation. The worldwide personal model learns from actual and expected durations logged by the rider. Six comparable same-mode observations activate a shrunk empirical delay estimate. The default allowance and personal estimates are distinguished in results.


## Map workspace and traffic

The fixed-height workspace has separate planner, departure, traffic, trip log and coverage views. Mobile users can expand the map or scroll the active sheet. A local theme preference and trip samples survive a refresh. The base map includes switchable regional station connections derived from the credited timetable. These lines connect observed station coordinates and represent the network schematically.

Open Traffic to load the standalone Waze Live Map at the journey map’s current center. The site requests the embed only when opened. Traffic conditions and reports depend on local provider coverage. Waze operates its own map and does not supply Lastlight with a per-route traffic duration. Read-only feeds supply Bengaluru, Chennai, Delhi, Hyderabad and Mumbai Metro notices via Reclaim City, with timestamps and expiry checks. Reviewed road restrictions in `world/conditions.mjs` include an original police source, a local validity window and an approximate location. The planner flags proximity along surface segments and access walks. Proximity does not establish that a closure blocks a specific trip. Add a known delay explicitly to reserve time. The comparison uses the same deadline, delay reserve and planning preference for both vehicle profiles.

## Backup, identity and service configuration

The Trip log can create a passphrase-encrypted JSON file or merge one after showing the number of new entries. Pin names and coordinates are opt-in. The file omits active trips. Imports keep local entries on conflicts and reject an over-capacity merge. The ordinary timing export remains readable JSON. Keep it private. The application does not recover forgotten passphrases.

On Sites the Worker relies on the authenticated user ID provided by the platform. Run it only behind that identity boundary. A standalone hosting provider would need a verified identity adapter. Each signed-in user may explicitly save, restore or delete one encrypted snapshot. Uploading a snapshot replaces the previous copy after confirmation and a version check. Local changes remain local until another save. Separate browser profiles are recommended on shared devices.

Optional hosted settings are server secrets. Set `HERE_API_KEY` for additional car traffic estimates and transit coverage. Set `AVIATIONSTACK_KEY` for the ticket status check. Empty configuration hides the corresponding actions. Provider requests are opt-in, validated and time-limited. The local throttle is per Worker isolate, so set provider-side quotas before wider use. Test both services with real credentials and check applicable terms, supported routes and operator attributions before release. Sample test responses establish the integration logic only. No continuous aircraft positioning is implemented.

## Globe home and city handoff

Open the globe, choose a city, then open the street map or the planner. City links use a shard plus GeoNames ID, a legacy Indian ID or an airport code in the city query parameter and the #city fragment. Legacy #bengaluru links remain valid. Bengaluru is the default. The dark and light gold palettes respect reduced motion.

## Worldwide release · December 2026

The browser loads featured locations and airport codes, then requests name shards as needed. The GeoNames snapshot has 237,787 populated places plus 104 Antarctic stations, with 425,764 alternate name entries. Antarctica is map-only. Coordinates and local zones are representative points. Search individual addresses through Photon or place a marker. A three-letter code may identify a small airport, heliport or seaplane base. Automatic suggestions favor large nearby airports. Always check terminal entrances.

Rebuild the geographic files with Python 3 and the inputs named in scripts/import_world.py. Source data comes from [GeoNames](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), adapted into indexed JSON, and [OurAirports](https://ourairports.com/data/) under a public-domain dedication. Refresh in a clean checkout, inspect diffs, update snapshot count tests, run npm test and rebuild. Keep the globe and transit attributions.

Norway uses [Entur](https://developer.entur.org/pages-journeyplanner-journeyplanner/), with results filtered and formatted by Lastlight under [NLOD 2.0](https://data.norge.no/nlod/en/2.0). Berlin uses [BVG via transport.rest](https://v6.bvg.transport.rest/). External providers may throttle or reject a query. Validate provider terms, rate limits, CORS and attribution again before public launch. This private release does not provision paid production routing capacity.

Flight mode uses entered ticket times, annotated airport-local time zones and adjustable airport buffers. Select separate airport transfers by walking, bicycle, car, motorcycle, supported transit or known duration. Transit uses a scheduled connection and checks the airport exit time. A single change at one intermediate airport supports a user-specified minimum connection, a delay slider and separate great-circle previews. Check border controls, terminals, airline cutoffs and through-ticket rules separately. The optional hosted status check matches a ticket within a 36-hour window and leaves the entered schedule unchanged. The sample ticket is illustrative. The offline card is a self-contained snapshot. It contains the selected locations, stays with the person who downloads it and cannot receive changes.

### Release checks

- Run all tests and build the static output. Serve the distribution locally and verify the JSON and module files load, including a lazy search and an alias.
- Check Bengaluru Metro, Norwegian and Berlin transit, a southern-hemisphere airport drive, an unsupported transit region, date-line flight and local export. Confirm the assistant never substitutes a live schedule for missing data.
- Keep exact coordinates and saved labels out of analytics. Local saved places and timing records can be removed in the app. External map, weather, address and routing services receive inputs needed for their respective requests.

## India data and coverage

The place index covers 7,330 localities in 36 states and territories. Names, administrative codes and coordinates are adapted from [GeoNames](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The index is a place picker. Street routing requires provider coverage.

Alongside Bengaluru, 17 regional metro snapshots supply 874 served stop entries. Source [India Metro via India_GTFS](https://github.com/reclaimchennai/India_GTFS), December 2026, © OpenStreetMap contributors. The derived schedule and station JSON files in world/india, excluding the separate GeoNames places.json, are offered under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Coverage lists individual downloadable files. Rebuild with python3 scripts/import_india.py /path/to/inputs using the file names in that script. Validate checksums, calendar boundaries, operator changes and station pairs before replacing snapshots. These feeds expire in December 2027. Approximate headways, walking links and one interchange are estimates. No live vehicle prediction is implied.

## Personal timing and privacy

The log stores active and completed trip timing locally, with no trip endpoints. Explicitly saved pins include coordinates and labels in browser storage. The comparison in the log replays a fixed Extra policy against earlier examples of similar duration and mode. It excludes whole transit and custom trips. It reports historical duration coverage and differences in margins, never a guarantee. The default text parser runs locally. If an on-device LanguageModel is already available, an optional assist button proposes a structured rewrite for review before the normal place and time checks. A calendar export carries only time fields and a generic title. Location is requested on demand. Forecasts require a button press and send two rounded points to [Open-Meteo](https://open-meteo.com/). Review provider limits and terms before public or commercial use.

The locally served globe texture combines NASA Earth Observatory's Blue Marble July 2004 daytime composite and Black Marble 2016 nighttime composite in a stylised palette. The lights are imagery, not live activity. Source images: [Blue Marble](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/july/world.200407.3x5400x2700.jpg), [Black Marble](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg).

## Planning across clocks

Use **Describe your trip** with an origin and destination, or start with “Reach” to reuse the selected starting point. A named weekday means its next future occurrence in the destination time zone. An explicit date uses YYYY-MM-DD. For example, “Reach Work by 9 am Monday by metro” uses a saved Work pin. “Paris, France to London, UK by 6 pm on 2027-03-21 by flight” fills the endpoints and the deadline. Supply the flight details from your ticket. An ambiguous place requires a selection before the planner updates. The request text stays in the browser. Searches load bundled name indexes, and ordinary map and routing requests still use their respective providers.

When a clock rolls back, select the UTC offset for the deadline, takeoff or landing. Changing the time or time zone clears that choice. A skipped local minute must be corrected. Overnight legs show dates. A sample ticket remains labelled until both sample times have been edited. Samples and tickets that miss the deadline have no departure alert, calendar or tracking controls.

Tracked trips store the departure and destination time zones alongside the deadline zone. They omit endpoint names and coordinates. Earlier records retain their saved deadline clock and appear under “Origin zone unknown” in the departure-hour breakdown. The arrival review filters by mode and separates on-time and late arrivals. Median early minutes include zero for exact arrivals. Median late minutes use only late trips. Median absolute duration error uses elapsed time versus the original baseline on walking, cycling, motorcycle and car trips. The separate allowance comparison uses earlier examples only. Neither measure forecasts a future trip's punctuality.


## Direct routes and reminders

In Public transit, expand **Use an operator timetable**. Choose an agency GTFS ZIP or select the text files together. Use a UTF-8 dataset with one agency time zone. The importer accepts up to 40 MB of selected expanded data and 420,000 rows per file. Choose a boarding and alighting stop, then set a deadline. It checks regular service days, date exceptions, midnight rollover and pickup restrictions. It supports direct fixed trips, excludes frequency templates and does not calculate an access walk. Changing the loaded file clears the previous timetable. The app reads the file in the tab. Map and external routing requests may send chosen points to map providers.

**Watch this departure** checks the clock in the open tab, with browser notifications if permitted. Supported standard transit journeys can recheck service changes or notices every two minutes. Leaving the tab asleep may delay alerts. Closing it or changing the plan stops the reminder. For a reminder outside the tab, use the calendar download.

A road estimate normally uses a same-mode personal margin. For comparable local journeys starting within 90 minutes on the same kind of day (weekday or weekend), the narrower estimate can replace the general estimate only when it reduces quantile loss by more than 5% over at least six earlier validation cases. Each case uses only observations available before its prediction. This is a model selection rule. Measuring real-world accuracy still requires independently recorded trips. External travel times are excluded from this learning pool. Entering a duration in Traffic or Timing replaces the standard road estimate. Keep any delay already in the entered duration out of the additional reserve.

## Downloadable releases

The `releases/` folder contains the packaged copies from the December release:

- [Lastlight.html](releases/Lastlight.html) is the portable browser version.
- [Lastlight-Release.zip](releases/Lastlight-Release.zip) contains the static release.
- [Lastlight-Worldwide.zip](releases/Lastlight-Worldwide.zip) contains the worldwide package.

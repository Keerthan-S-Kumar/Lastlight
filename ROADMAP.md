# Lastlight | Roadmap and restart guide

Worldwide release · 12 December 2026 · Node.js 22.15+

## Where we paused

The private site has a worldwide place index, 4,133 airport codes, flight simulation, offline trip cards, a departure sensitivity slider, international transit integrations, 18 Indian timetable regions including Bengaluru, five live Metro notice sources and two gold themes. A local parser fills requests such as “Mumbai to Pune by 6 pm tomorrow by car”. Saved places, trip start and arrival, corrections, export, calendar and chronological model comparison are implemented. See README for data credit and refresh instructions.

## Current release candidate

The local release now includes the portable build, direct GTFS imports, one-stop flight planning, independent airport transfers, traffic time overrides, browser reminders, optional on-device language assistance, and encrypted transfer of trip history. An authenticated Worker adds account backups and optional HERE and Aviationstack integrations. The private production site remains on its last confirmed release until deployment succeeds.

## Next validation

1. Reopen the existing Site source, check remote changes against the local working tree, run `npm run check:release`, package and publish with the existing owner-only access. Verify the browser layout on desktop and a phone. Test sign-in, account isolation and backup restoration using real hosted storage.
2. When licensed credentials are available, exercise live HERE traffic, international transit and a flight status query. Confirm actual provider coverage, freshness, request quotas and failures. Keep standard routing available. Motorcycle estimates continue to use their own routing profile.
3. Run a small opt-in Bengaluru pilot only after choosing an audience. A possible first sample is 30 completed journeys from five riders. Record mode, intended and actual departure, deadline and actual arrival. Avoid exact home or campus locations. Report late trips and early minutes, separated by mode and returning versus new riders. Compare the adaptive policy against held-out trips.

## Run and release

From the Lastlight project folder:

    npm run check:release
    npm start

Open http://localhost:4179/dist/index.html to test the built files. Smoke-test the globe on a phone, choose a Bengaluru station, set it as the destination, get a departure, open Traffic, then use Back. Also test the planner with an external feed unavailable. Before release, check the validity dates in world/bengaluru/sources.html and the expiry of curated notices in world/conditions.mjs.

**Existing private deployment.** Reuse the project in .openai/hosting.json. Build dist, publish a new private version to the same site, then repeat the smoke test at the production URL. Record the verified commit for recovery.

**Independent pilot deployment.** When ready to share with testers, put the source in a repository you control and connect it to Cloudflare Pages. Set the Lastlight directory as project root, main as the production branch, Node 22.15 or newer, npm test && npm run build as the build command and dist/client as output. Test a preview branch first. Confirm the intended access before sharing a production URL. A static pilot provides the guest experience. The optional server uses the private Sites identity boundary.

**Recovery.** If a release fails its smoke test, redeploy the previous verified commit and reproduce the failing journey on a preview branch. Check external-provider failures separately before reverting working app code.

[Current site](https://lastlight-transit-ks.chivalrouslark16.chatgpt.site/) · [Pages build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Pages preview branches](https://developers.cloudflare.com/pages/configuration/git-integration/)

## First session back

Open this file and README.md, check git status, and run the test suite. Start with a real commute. Verify the recorded times and review the sample count before considering pilot access. Leave the existing site private until Keerthan chooses a pilot audience. For placements, keep the design decision, benchmark and failure case from each release so the eventual résumé claims can be traced to real measurements.

## Reliability checks before the pilot

Quick planning now supports the worldwide index, explicit city choices, weekdays, calendar dates and a saved destination with the selected start. The trip log shows actual arrival outcomes by mode and origin time band. Evaluate these with real volunteered commutes before making accuracy claims. A local review counts trips on one browser and cannot measure unique riders. Keep pilot access private until the audience is chosen.

For the next release, test both occurrences of 01:30 in New York on 7 November 2027. Check the difference of one hour on the departure board. Verify a Tokyo to Honolulu ticket with an earlier local arrival date, a partially edited sample ticket, and a Bengaluru trip with the Mahatma Gandhi Road station selected from multiple matches. Check the trip review with late starts and trips spanning two time zones.

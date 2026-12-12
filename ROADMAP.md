# Lastlight | Roadmap and restart guide

Worldwide release · 12 December 2026 · Node.js 22+

## Where we paused

The private site has a worldwide place index, 4,133 airport codes, flight simulation, offline trip cards, a departure sensitivity slider, international transit integrations, 18 Indian timetable regions including Bengaluru, five live Metro notice sources and two gold themes. A local parser fills requests such as “Mumbai to Pune by 6 pm tomorrow by car”. Saved places, trip start and arrival, corrections, export, calendar and chronological model comparison are implemented. See README for data credit and refresh instructions.

The main product gap is measurable. Traffic is visible in Waze, while Lastlight calculates road departures from typical speeds and manually entered reserves. Bengaluru’s scheduled journeys, live Metro notices and Boston’s historical rail model each have different evidence. Keep their sources explicit.

## Next releases, in order

| Release | Build | Evidence for shipping |
|---|---|---|
| 2 · Bengaluru commuter pilot | Invite a small opt-in group once a pilot URL is available. Start with repeated weekday commutes, including a Metro interchange and a motorcycle commute. Collect feedback on the decision to leave. | Suggested first target: 30 completed journeys from at least five riders. Report sample sizes by mode and time of day, and list missing coverage. This is a discovery target, not an accuracy claim. |
| 3 · Reliable leave-by times | Validate the in-app chronological comparison on real opt-in trips. Split earlier and later trips chronologically. Evaluate median absolute arrival error, late-arrival rate and minutes early. Report new-rider and returning-rider results separately. | A more conservative model earns its place only if the extra early minutes buy a measurable improvement in punctuality. With sparse data, keep the existing estimate and show uncertainty. |
| 4 · Traffic-aware departures | Trial a licensed provider that supplies timestamped flow or traffic-aware route durations in Bengaluru. Verify car and motorcycle support independently. Put provider keys in a backend, cache responses and cap spending. Match time-bounded closures to road segments and travel direction. | Test fresh, delayed, missing and expired reports. Show how much the recommended departure changed and why. If only car data is available, label motorcycle timing separately. |
| 5 · Private places and accounts | Add optional sign-in, owner-scoped trip history, Home, School and Work pins, export and deletion. Ask before importing browser records. Keep guest planning available. | Two-account isolation checks pass. A retried sync creates one record. Removing a place removes its marker, and a guest can still plan a trip. |
| 6 · A useful journey agent | Extend the local parser to handle requests such as “Reach PES RR by 8:30 tomorrow.” Resolve ambiguous locations and dates, call routing and advisory tools, and explain the selected departure. Later, add opt-in reminders when a watched trip materially changes. | Evaluate against fixed examples covering ambiguity, midnight, a missing feed and an expired closure. Every quoted time comes from a tool result. The user can inspect or revise the plan before enabling a reminder. |

## During the Codex break

You can pause here. The checked-out source is enough to run the app locally. No Codex session is needed for the commands below. Live traffic, street tiles and external routing still need internet access. Browser records belong to the particular browser and site origin. A new hosting domain starts with a separate local history.

If you feel like testing on an ordinary commute, keep just the planned leave time, actual departure, actual arrival, mode and a brief explanation of any unusual delay. Exact home or school addresses are unnecessary for evaluating timing.

## Run and release

From the Lastlight project folder:

    npm test
    npm run build
    npm start

Open http://localhost:4179/dist/index.html to test the built files. Smoke-test the globe on a phone, choose a Bengaluru station, set it as the destination, get a departure, open Traffic, then use Back. Also test the planner with an external feed unavailable. Before release, check the validity dates in world/bengaluru/sources.html and the expiry of curated notices in world/conditions.mjs.

**Existing private deployment.** Reuse the project in .openai/hosting.json. Build dist, publish a new private version to the same site, then repeat the smoke test at the production URL. Record the verified commit for recovery.

**Independent pilot deployment.** When ready to share with testers, put the source in a repository you control and connect it to Cloudflare Pages. Set the Lastlight directory as project root, main as the production branch, Node 22 or newer, npm test && npm run build as the build command and dist as output. Test a preview branch first. Confirm the intended access before sharing a production URL. A static host suffices for the current app. Add a backend when accounts, secrets or scheduled journey checks need one.

**Recovery.** If a release fails its smoke test, redeploy the previous verified commit and reproduce the failing journey on a preview branch. Check external-provider failures separately before reverting working app code.

[Current site](https://lastlight-transit-ks.chivalrouslark16.chatgpt.site/) · [Pages build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Pages preview branches](https://developers.cloudflare.com/pages/configuration/git-integration/)

## First session back

Open this file and README.md, check git status, and run the test suite. Start with a real commute. Verify the recorded times and review the sample count before considering pilot access. Leave the existing site private until Keerthan chooses a pilot audience. For placements, keep the design decision, benchmark and failure case from each release so the eventual résumé claims can be traced to real measurements.

# Boston weekday rail model

The target is time aboard a train between two named stations in a particular direction. The eight supported corridors use MBTA Red, Orange and Blue Line observations from the [TransitMatters Data Dashboard](https://dashboard.transitmatters.org/). The [source manifest](source.json) lists every service date and platform pair. The [archived events](rides.csv.gz) contain the five fields needed to reproduce the fit. The pipeline removes duplicate events, invalid durations, weekends and mismatched service dates. Before 03:00 Boston time, the previous calendar day determines service-day membership.

A corridor has two candidate point predictors. One learns a time-of-day curve with 32 depth-two boosted trees fitted to absolute error. The other takes the median in two-hour departure buckets and falls back to the corridor median below 20 observations. Validation selects the lower-error candidate per corridor. An independent calibration day supplies upper quantiles of the signed residuals.

| Split | March 2026 service dates | Eligible rides |
| --- | --- | ---: |
| Fit | 2–6, 9 | 7,451 |
| Select point estimator | 10–12 | 4,587 |
| Calibrate upper estimates | 13 | 1,697 |
| Final holdout | 16–17 | 3,205 |

On the final holdout, the median prediction had a mean absolute error of 40.17 seconds against 40.14 seconds for the lookup baseline. The nominal 90th-percentile prediction achieved a pinball loss of 21.40 seconds against 23.32 seconds for the baseline. Lower values are better on both metrics. Its empirical coverage was 84.8% overall and 71.5% on Harvard to Park Street. The [model card](model-card.json) reports results by direction. This short sample covers completed rides and excludes missed transfers, cancellations, walking, waiting and full-journey arrival probability.

## Reproduction

From the repository root, install the [pinned Python dependencies](training-requirements.txt) in a virtual environment, then run `python scripts/train_reliability.py` to fit from the archived snapshot. Add `--download` to refresh those same dates first. The upstream archive can be revised. Run `node --test tests/model.test.mjs` to replay the complete holdout against the shipped JavaScript inference module.

Call `predictRide({route, direction, from, to, departure, scheduledMinutes})` with milliseconds since Unix epoch or an offset-explicit ISO timestamp. The response gives the ride duration estimates in minutes, source label and supporting count. Unsupported pairs, directions and weekends use a timetable with explicitly unvalidated default margins.

[Example historical observations](https://dashboard-api.labs.transitmatters.org/api/traveltimes/2026-03-02?from_stop=70067&to_stop=70075) · [MBTA developer data](https://www.mbta.com/developers)

## Worldwide personal delay estimates

The browser can estimate an extra allowance for an individual leg with `world/personal-model.mjs`. Its only training examples are baseline and actual durations a traveler confirms. The unit of comparison is relative overrun, (actual minus baseline) divided by baseline. Only trips with the same mode and baseline durations between half and twice the planned duration are eligible. Duplicate observations are discarded and the most recent 60 comparable trips are retained for inference.

Before six comparable trips, Typical adds zero, Extra adds the larger of two minutes and 15%, and Careful adds the larger of five minutes and 30%. With six or more trips, the selected empirical 50th, 75th or 90th percentile of overrun scales to the new baseline. Its weight is `n/(n+8)`; the remaining weight goes to the default margin. The result is rounded up to a whole nonnegative minute. This yields a personal planning allowance, with no validated population coverage or guarantee. Weather, cancellations, boarding time and correlated delays across legs are outside this estimator.

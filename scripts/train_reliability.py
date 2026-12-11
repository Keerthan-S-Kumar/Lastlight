"""Fit the Lastlight weekday ride-time model. See model/README.md for reproduction."""
import argparse
import csv
from collections import defaultdict
from datetime import datetime, timedelta
import gzip
import io
import json
import math
from pathlib import Path
from statistics import median
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "model"
Q = (0.5, 0.8, 0.9, 0.95)
ENDPOINT = "https://dashboard-api.labs.transitmatters.org/api/traveltimes/"
FIELDS = ["service_date", "corridor", "direction", "departure_local", "ride_seconds"]


def download(manifest, target):
    # Leave the existing snapshot untouched if any request or validation fails.
    rows = []
    for i, corridor in enumerate(manifest["corridors"]):
        query = urlencode({"from_stop": corridor[3], "to_stop": corridor[4]})
        for date in manifest["serviceDates"]:
            req = Request(ENDPOINT + date + "?" + query, headers={"User-Agent": "Lastlight-research/1.0"})
            with urlopen(req, timeout=40) as response:
                records = json.load(response)
            for record in records:
                if record["route_id"] != corridor[0]:
                    raise ValueError("Unexpected route in travel time response.")
                rows.append([date, i, record["direction"], record["dep_dt"], record["travel_time_sec"]])
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(FIELDS)
    writer.writerows(rows)
    target.write_bytes(gzip.compress(out.getvalue().encode(), mtime=0))


def local_hour(timestamp):
    dt = datetime.fromisoformat(timestamp)
    hour = dt.hour + dt.minute / 60 + dt.second / 3600
    return hour + 24 if hour < 3 else hour


def read_rows(snapshot, corridors):
    output = defaultdict(list)
    seen = set()
    with gzip.open(snapshot, "rt") as inp:
        for row in csv.DictReader(inp):
            date, index = row["service_date"], int(row["corridor"])
            direction = int(row["direction"])
            sec = float(row["ride_seconds"])
            dep = datetime.fromisoformat(row["departure_local"])
            if not (0 <= index < len(corridors) and direction in (0, 1)):
                raise ValueError("Unexpected corridor or direction")
            natural_key = (index, direction, row["departure_local"], sec)
            if natural_key in seen or not math.isfinite(sec) or sec <= 0:
                continue
            seen.add(natural_key)
            # The API returns local wall time and sometimes includes a post-midnight
            # tail. Hours before 03:00 belong to the previous rail service day.
            service_day = dep.date() - timedelta(days=dep.hour < 3)
            if service_day.weekday() >= 5 or service_day.isoformat() != date:
                continue
            output[index, direction].append((date, local_hour(row["departure_local"]), sec))
    return output


def quantile(values, q):
    # One-sided order statistic for the upper residual bounds.
    arr = sorted(values)
    return arr[min(len(arr) - 1, math.ceil((len(arr) + 1) * q) - 1)]


def summarize(rows):
    n = len(rows)
    def mae(index):
        return round(sum(abs(r[0] - r[index]) for r in rows) / n, 2)
    def coverage(k):
        return round(sum(y <= qs[k] for y, _, _, qs, _ in rows) / n, 4)
    def pinball(k, column):
        total = 0
        for row in rows:
            e = row[0] - row[column][k]
            total += max(Q[k]*e, (Q[k]-1)*e)
        return round(total/n, 2)
    return {"observations": n, "medianMAESeconds": mae(1),
            "timeOfDayBaselineMAESeconds": mae(2),
            "coverage": {str(int(q*100)): coverage(k) for k, q in enumerate(Q)},
            "p90PinballSeconds": pinball(2,3), "baselineP90PinballSeconds": pinball(2,4)}


def make_tree(tree, learning_rate):
    def node(i):
        if tree.children_left[i] == tree.children_right[i]:
            return float(tree.value[i, 0, 0]) * learning_rate
        return [float(tree.threshold[i]), node(tree.children_left[i]), node(tree.children_right[i])]
    return node(0)


def fit(snapshot, manifest):
    by_corridor = read_rows(snapshot, manifest["corridors"])
    date_sets = {k: set(manifest[k]) for k in ("fitDates", "validationDates", "calibrationDates", "testDates")}
    models, per_corridor, all_test = {}, {}, []
    for (index, direction), events in sorted(by_corridor.items()):
        route, origin, dest, *_ = manifest["corridors"][index]
        key = "|".join((route, str(direction), origin, dest))
        fit_rows, validation_rows, cal_rows, test_rows = [[r for r in events if r[0] in dates] for dates in date_sets.values()]
        if len(fit_rows) < 100 or len(cal_rows) < 40 or not test_rows:
            continue
        X = np.array([[r[1]] for r in fit_rows])
        y = np.array([r[2] for r in fit_rows])
        estimator = GradientBoostingRegressor(loss="absolute_error", n_estimators=32, learning_rate=.08,
            max_depth=2, min_samples_leaf=max(25, len(fit_rows)//35), random_state=517)
        estimator.fit(X, y)
        def centers(rows):
            return estimator.predict([[r[1]] for r in rows])
        # Select the point predictor on earlier validation dates. The test set
        # never chooses a candidate, hyperparameter, tail offset or threshold.
        baseline = defaultdict(list)
        for _, h, duration in fit_rows:
            baseline[int(h//2)].append(duration)
        def baseline_values(h):
            values = baseline.get(int(h//2), [])
            return values if len(values) >= 20 else list(y)
        def lookup(h):
            return float(median(baseline_values(h)))
        model_mae = np.mean([abs(r[2]-pred) for r,pred in zip(validation_rows,centers(validation_rows))])
        lookup_mae = np.mean([abs(r[2]-lookup(r[1])) for r in validation_rows])
        use_trees = model_mae < lookup_mae
        def selected_centers(rows):
            return centers(rows) if use_trees else [lookup(r[1]) for r in rows]
        cal_error = [r[2] - pred for r,pred in zip(cal_rows,selected_centers(cal_rows))]
        offsets = [0] + [max(0,round(float(quantile(cal_error, q)),7)) for q in Q[1:]]
        models[key] = {"pointModel":"boosted" if use_trees else "time-bucket",
            "intercept":float(estimator.init_.constant_[0,0]),
            "trees":[make_tree(tree[0].tree_,estimator.learning_rate) for tree in estimator.estimators_] if use_trees else [],
            "buckets":[lookup(h*2) for h in range(14)] if not use_trees else [],
            "adjustments":offsets,"samples":len(y),"calibrationSamples":len(cal_rows),"validationSamples":len(validation_rows)}
        review = []
        for r, pred in zip(test_rows, selected_centers(test_rows)):
            _, hour, actual = r
            bucket = baseline.get(int(hour//2), [])
            values = bucket if len(bucket) >= 20 else list(y)
            baseline_q = [float(median(values))]+[quantile(values, q) for q in Q[1:]]
            pred_q = [max(1, pred + extra) for extra in offsets]
            review.append((actual, pred_q[0], baseline_q[0], pred_q, baseline_q))
        per_corridor[key] = {**summarize(review),"selectedPointModel":models[key]["pointModel"]}
        all_test.extend(review)
    if not models or not all_test:
        raise ValueError("No eligible observations.")
    card = {"name": "Weekday rail running-time model", "method": "Validation-selected gradient-boosted median or time-bucket median with held-out upper residual quantiles",
      "source": "TransitMatters Data Dashboard · MBTA train travel-time observations", "sourceUrl":"https://dashboard.transitmatters.org/",
      "windowStart": manifest["serviceDates"][0], "windowEnd": manifest["serviceDates"][-1], "fitDates":manifest["fitDates"],
      "validationDates":manifest["validationDates"],"calibrationDates":manifest["calibrationDates"], "testDates":manifest["testDates"], "corridors":len(models),
      "trainingObservations":sum(m["samples"] for m in models.values()),
      "validationObservations":sum(m["validationSamples"] for m in models.values()),
      "calibrationObservations":sum(m["calibrationSamples"] for m in models.values()),
      "holdout":summarize(all_test), "perCorridor":per_corridor, "baseline":"Median within corridor and two-hour departure bucket",
      "limitations":"Weekday in-train duration on measured directions only. A two-day holdout does not establish future reliability or whole-trip on-time probability."}
    (MODEL/"model-card.json").write_text(json.dumps(card, indent=2, allow_nan=False) + "\n")
    (MODEL/"weights.mjs").write_text("// Generated by scripts/train_reliability.py from archived observations.\nexport const weights="+json.dumps(models, separators=(",", ":"))+";\n")
    print(json.dumps({k:card[k] for k in ("corridors","trainingObservations","validationObservations","calibrationObservations","holdout")}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="Refresh specified service dates through the public source API before fitting")
    args = parser.parse_args()
    manifest = json.loads((MODEL/"source.json").read_text())
    snapshot = MODEL/"rides.csv.gz"
    if args.download:
        download(manifest, snapshot)
    fit(snapshot, manifest)

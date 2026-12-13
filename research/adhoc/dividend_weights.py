"""Dividend weights against the published ratings (docs/briefs/dividend-weights.md).

Joins a published rankings.json (pipeline/export.py output) to the research store by
Transfermarkt id: fits the slope of log10(Transfermarkt value) on rating, measures how
the payout would be shared at several S (weight = 10^(rating / S)), and finds players
still rated who no longer play in covered leagues.

    python adhoc/dividend_weights.py path/to/rankings.json   # from research/, needs ingest.py
"""
import json, sqlite3, sys
sys.path.insert(0, ".")
import numpy as np, pandas as pd
import store

r = json.load(open(sys.argv[1])); as_of = r["asOf"]
d = pd.DataFrame(r["players"]); d["tm_id"] = d.id.str.rsplit("-", n=1).str[-1].astype(int)
con = sqlite3.connect(store.RAW_DIR / "openelo_research.sqlite3")
v = pd.read_sql(f"SELECT player_id, date, value_eur FROM valuation WHERE date <= '{as_of}'", con)
v = v.sort_values("date").groupby("player_id").tail(1)
p = pd.read_sql("SELECT player_id, date_of_birth FROM player", con)
last = pd.read_sql("SELECT a.player_id, max(g.date) AS last FROM appearance a JOIN game g USING(game_id) GROUP BY a.player_id", con)
for t in (v, p, last):
    d = d.merge(t.rename(columns={"player_id": "tm_id"}), on="tm_id", how="left")
d["tm"] = d.value_eur / 1e6; d["last"] = pd.to_datetime(d["last"])
d["age"] = (pd.Timestamp(as_of) - pd.to_datetime(d.date_of_birth, errors="coerce")).dt.days / 365.25
print(f"as of {as_of}: {len(d)} players, {d.tm.notna().mean():.0%} matched to a Transfermarkt value; "
      f"store runs to {pd.read_sql('SELECT max(date) m FROM game', con).m[0]}")

listed = d[(d.position != "Goalkeeper") & (d.league != "Other")]
f = listed[(listed.tm > 0) & listed.age.between(22, 30)]
slope = np.polyfit(f.rating, np.log10(f.tm), 1)[0]
b = f.assign(bin=(f.rating // 50) * 50); n = b.groupby("bin").size(); med = b.groupby("bin").tm.median()[n >= 15]
print(f"\nTransfermarkt slope, outfield 22-30 in listed leagues (n={len(f)}, corr {np.corrcoef(f.rating, np.log10(f.tm))[0, 1]:.2f}): "
      f"S = {1 / slope:.0f} (regression), {1 / np.polyfit(med.index, np.log10(med.values), 1)[0]:.0f} (medians of 50-point bins)")

w_all = lambda S: 10 ** ((d.rating - d.rating.max()) / S)
for cut in ["2024-07-01", "2025-07-01"]:
    stale = d["last"] < cut
    print(f"\nlast covered appearance before {cut}: {stale.sum()} players; share of the payout, one share each: "
          + ", ".join(f"S={S} {w_all(S)[stale].sum() / w_all(S).sum():.1%}" for S in (320, 400, 500)))
print(d[d["last"] < "2024-07-01"].nsmallest(10, "rank")[["rank", "name", "club", "rating", "last"]].to_string(index=False))

active = listed[listed["last"] >= "2025-07-01"].sort_values("rating", ascending=False)
m, top, k = active.rating.median(), active.rating.max(), len(active)
print(f"\nactive outfield, listed leagues (covered appearance since 2025-07-01): {k} players, median {m:.0f}")
tm = active.tm.fillna(0).clip(lower=0.05).values
for S in (320, 400, 500):
    w = 10 ** ((active.rating.values - top) / S)
    be = S * np.log10(w.mean()) + top
    be_tm = S * np.log10((w * tm).sum() / tm.sum()) + top
    print(f"S={S}: top 1% {w[:k // 100].sum() / w.sum():.1%}, top 10% {w[:k // 10].sum() / w.sum():.1%}, "
          f"breakeven {be:.0f} ({(active.rating < be).mean():.0%} below), held like Transfermarkt {be_tm:.0f} "
          f"({(active.rating < be_tm).mean():.0%} below); top / median {10 ** ((top - m) / S):.0f}x, "
          f"10th pct / median {10 ** ((active.rating.quantile(.1) - m) / S):.2f}x, "
          f"bias 50 pts {10 ** (50 / S) - 1:.0%}")
t = active.tm.fillna(0).sort_values(ascending=False)
print(f"Transfermarkt value, same players: top 1% {t.iloc[:k // 100].sum() / t.sum():.1%}, top 10% {t.iloc[:k // 10].sum() / t.sum():.1%}")
print(f"\nkeepers: median {d[d.position == 'Goalkeeper'].rating.median():.0f}, outfield {d[d.position != 'Goalkeeper'].rating.median():.0f} (all published)")

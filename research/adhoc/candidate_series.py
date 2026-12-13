"""Candidate rating series for the site export (pipeline/export.py --series).

    OPENELO_DB=postgresql://... python adhoc/candidate_series.py ../pipeline/candidate_series.pkl [--limit N]

Runs the player-rating candidate (candidate.py: candidate_team_constants, CANDIDATE_PLAYER, candidate_context) over the research
store and writes, for every player the ingestion database lists, the published rating after each match of his club (with the
parts the site shows) and every club's rating after each match. The research store is derived from scraped data: the
output is private input to the export, never published as such.
"""
import os, sys, pickle, time, warnings
sys.path.insert(0, ".")
import numpy as np, pandas as pd
try:
    import psycopg
except ImportError:   # only needed without --games
    psycopg = None
import candidate as c, player_v2 as v2, store, teamelo as te

out_path = sys.argv[1]
limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
t0 = time.time()
cache = store.RAW_DIR / "cache" / "context_candidate_series.pkl"
if cache.exists():
    ctx = pickle.loads(cache.read_bytes())
else:
    ctx = v2.Context(c.candidate_team_constants())
    try:
        cache.parent.mkdir(exist_ok=True); cache.write_bytes(pickle.dumps(ctx, protocol=5))
    except Exception as e:   # the faster Context holds namedtuples, which do not pickle: rebuild each run (about 2 minutes)
        cache.unlink(missing_ok=True); print('context not cached:', type(e).__name__)
print(f"context {time.time() - t0:.0f}s", flush=True)

if "--games" in sys.argv:   # a CSV (player_id, team_id, kickoff) exported from the ingestion database, for runs without Postgres
    games = pd.read_csv(sys.argv[sys.argv.index("--games") + 1], parse_dates=["kickoff"])
else:
    with psycopg.connect(os.environ["OPENELO_DB"]) as conn:
        games = pd.DataFrame(conn.execute("SELECT a.player_id, a.team_id, f.kickoff FROM appearances a JOIN fixtures f USING (fixture_id)").fetchall(), columns=["player_id", "team_id", "kickoff"])
    games["kickoff"] = pd.to_datetime(games.kickoff, utc=True)
games["kickoff"] = pd.to_datetime(games.kickoff, utc=True)
games["day"] = (games.kickoff.dt.tz_convert(None).dt.normalize() - store.EPOCH).dt.days
as_of_day = int(games.day.max()) + 1
wctx = c.candidate_context(ctx, as_of_day)
var = v2.Variant(**c.CANDIDATE_PLAYER)

PARTS = {}
_published = v2.Player.published
def published(self, day, context):
    total = _published(self, day, context)
    raw = self.rating()
    bonus, national, goals = self.bonus(day, context), self.national_points(day, context), self.output_points(context)
    PARTS[(self.player_id, day)] = {"raw": raw, "absence": total - bonus - national - goals - raw, "bonus": bonus,
                                    "national": national, "goals": goals, "window": list(self.output_window or [])}
    return total
v2.Player.published = published

by_player = {p: g for p, g in games.groupby("player_id")}
pids = sorted(by_player)[:limit]
by_team_days = {t: g.day.to_numpy() for t, g in wctx.team_matches.groupby("team_id")}

MAX_REFERENCES = int(os.environ.get("MAX_REFERENCES", 600_000))

def one(pid):
    g = by_player[pid]
    first = int(g.day.min()); team = int(g.team_id.mode().iat[0])
    days = sorted({int(d) + 1 for d in by_team_days.get(team, []) if d >= first} | {as_of_day})
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        s = v2.series(pid, var, wctx, days)
    s = s[s.rating.notna() & s.team_rating.notna()]
    reference = wctx.__dict__.get("_mref")
    if reference is not None and len(reference) > MAX_REFERENCES:   # each worker's cache of per-match references would otherwise grow without bound
        reference.clear()
    mine = {k: v for k, v in PARTS.items() if k[0] == pid}
    for k in mine: PARTS.pop(k)
    if mine:   # the export reads the parts of the last snapshot only; keeping every match's would take gigabytes
        last = max(k[1] for k in mine); mine = {k: v for k, v in mine.items() if k[1] == last}
    return pid, (s if len(s) else None), mine

series, parts = {}, {}
import multiprocessing as mp
import gc
wctx.listing_columns(-1, var.fill)                        # build the per-player tables once here, not once per worker
wctx.played_for(var.share_rule, var.sub_credit)
ctx = None   # wctx is a shallow copy and keeps what the series needs
gc.collect(); gc.freeze()   # so the garbage collector in the forked workers does not touch (and so copy) the shared model
with mp.get_context("fork").Pool(int(os.environ.get("WORKERS", 2)), maxtasksperchild=25) as pool:   # fresh workers every 500 players: their copies of shared pages start from zero again
    for i, (pid, s, p) in enumerate(pool.imap_unordered(one, [int(p) for p in pids], chunksize=20)):
        if s is not None: series[pid] = s; parts.update(p)
        if i % 500 == 0: print(f"{i}/{len(pids)} ({time.time() - t0:.0f}s)", flush=True)
tm = wctx.team_matches[["game_id", "team_id", "day", "rating", "swing"]]
pickle.dump({"as_of_day": as_of_day, "series": series, "parts": parts, "team_matches": tm}, open(out_path, "wb"), protocol=5)
print(f"wrote {len(series)} players ({time.time() - t0:.0f}s)")

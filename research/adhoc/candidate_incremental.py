"""Candidate player ratings, incremental: replay only the matches since the last run when the formula is unchanged.

    python adhoc/candidate_incremental.py STATE.pkl OUT.pkl [--games games.csv] [--as-of 2026-11-24] [--limit N] [--full]

STATE.pkl is read if it exists and written back. It holds, per player, the rating state after the last run and his series
so far, plus a fingerprint of the formula (the source of player_v2.py and teamelo.py, the team constants and the player
variant). When the fingerprint matches, each player is continued from his saved state: only matches from the saved
as-of day on are applied. When it differs, or with --full, everything is replayed and the state is rebuilt.
OUT.pkl is what pipeline/export.py --series reads: the same file a full run writes (adhoc/candidate_series.py).

The team model and the context are always rebuilt (about a minute); the saving is in the per-player replay, which is most of
a full run. Players come from --games (a CSV of player_id, team_id, kickoff) or the ingestion database (OPENELO_DB).
Known limits of resuming, in the order they matter:
  * the Champions League and league weights of matches already replayed stay as they were when they were replayed (the
    league ranking they use is taken at the run that replayed them); new matches use the ranking of the new run;
  * a correction to a match before the saved as-of day is not picked up: run with --full after backfills;
  * his rating is kept after every match of the clubs he belonged to (not only the club he played for most), so what is kept
    does not depend on later data.
Research data is derived from scraped data: the state and output stay private.
"""
import gc, hashlib, inspect, multiprocessing as mp, os, pickle, sys, time, warnings
sys.path.insert(0, ".")
import numpy as np, pandas as pd
try:
    import psycopg
except ImportError:   # only needed without --games
    psycopg = None
import candidate as c, player_v2 as v2, store, teamelo as te

arg = lambda name, default=None: sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default
state_path, out_path = sys.argv[1], sys.argv[2]
limit = int(arg("--limit")) if arg("--limit") else None
t0 = time.time()


def fingerprint() -> str:
    parts = [inspect.getsource(v2), inspect.getsource(te), repr(c.candidate_team_constants()), repr(sorted(c.CANDIDATE_PLAYER.items()))]
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()


ctx = v2.Context(c.candidate_team_constants())
print(f"context {time.time() - t0:.0f}s", flush=True)

if arg("--games"):
    games = pd.read_csv(arg("--games"), parse_dates=["kickoff"])
else:
    with psycopg.connect(os.environ["OPENELO_DB"]) as conn:
        games = pd.DataFrame(conn.execute("SELECT a.player_id, a.team_id, f.kickoff FROM appearances a JOIN fixtures f USING (fixture_id)").fetchall(),
                             columns=["player_id", "team_id", "kickoff"])
games["kickoff"] = pd.to_datetime(games.kickoff, utc=True)
games["day"] = (games.kickoff.dt.tz_convert(None).dt.normalize() - store.EPOCH).dt.days
if arg("--as-of"):   # a run as of an earlier date (tests): later matches are not applied
    cut = (pd.Timestamp(arg("--as-of")) - store.EPOCH).days
    games = games[games.day < cut]
as_of_day = int(games.day.max()) + 1
weights_day = int(ctx.team_matches.day.max()) + 1   # the league ranking for the match weights: the same whatever the as-of date
wctx = c.candidate_context(ctx, weights_day)
var = v2.Variant(**c.CANDIDATE_PLAYER)

fp = fingerprint()
saved, mode = {}, "full"
if os.path.exists(state_path) and "--full" not in sys.argv:
    old = pickle.loads(open(state_path, "rb").read())
    if old["fingerprint"] != fp:
        print("formula changed since the saved state: full replay", flush=True)
    elif old["as_of_day"] > as_of_day:
        print("saved state is newer than the data: full replay", flush=True)
    else:
        saved, mode = old["players"], "incremental"
        print(f"formula unchanged: continuing {len(saved)} players from day {old['as_of_day']}", flush=True)
since = old["as_of_day"] if mode == "incremental" else None
print(f"as of day {as_of_day} ({(store.EPOCH + pd.Timedelta(days=as_of_day - 1)).date()}), mode {mode}", flush=True)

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
MAX_REFERENCES = int(os.environ.get("MAX_REFERENCES", 600_000))


def one(pid):
    before = saved.get(pid)
    days = v2.snapshot_days_after(pid, var, wctx, since if before is not None else -1, as_of_day)
    out = {}
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        new = v2.series_rows(pid, var, wctx, days, resume=before and {"player": before["player"], "own_shares": before["own_shares"], "day": since},
                             state_out=out)
    new = [r for r in new if r[2] == r[2] and r[4] == r[4]]   # rated and with a club rating
    rows = new
    if before is not None:
        kept = before["rows"]
        if kept and kept[-1][0] == since:   # the as-of point of the last run stays only if it was also a match day
            club_days = wctx.team_days.get(kept[-1][3])
            if club_days is None or not (club_days == since - 1).any():
                kept = kept[:-1]
        rows = kept + new
    reference = wctx.__dict__.get("_mref")
    if reference is not None and len(reference) > MAX_REFERENCES:   # each worker's cache would otherwise grow without bound
        reference.clear()
    mine = {k: v for k, v in PARTS.items() if k[0] == pid}
    for k in mine: PARTS.pop(k)
    if mine:   # the export reads the parts of the last snapshot only
        last = max(k[1] for k in mine); mine = {k: v for k, v in mine.items() if k[1] == last}
    if out:
        out["rows"] = rows
    elif before is not None:   # no snapshot added (cannot happen: the as-of day is always one): keep what he had
        out = before
    return pid, rows, mine, out


wctx.listing_columns(-1, var.fill)                        # build the per-player tables once here, not once per worker
wctx.played_for(var.share_rule, var.sub_credit)
ctx = None
gc.collect(); gc.freeze()   # the forked workers share the model without copying it
series, parts, states = {}, {}, {}
with mp.get_context("fork").Pool(int(os.environ.get("WORKERS", 2)), maxtasksperchild=25) as pool:
    for i, (pid, rows, p, st) in enumerate(pool.imap_unordered(one, [int(p) for p in pids], chunksize=20)):
        if rows:
            series[pid] = pd.DataFrame(rows, columns=v2.SERIES_COLUMNS); parts.update(p)
        if st:
            states[pid] = st
        if i % 500 == 0: print(f"{i}/{len(pids)} ({time.time() - t0:.0f}s)", flush=True)

tm = wctx.team_matches[["game_id", "team_id", "day", "rating", "swing"]]
pickle.dump({"as_of_day": as_of_day, "series": series, "parts": parts, "team_matches": tm}, open(out_path, "wb"), protocol=5)
# players outside this run (--limit) keep their old state
states = {**{p: s for p, s in saved.items() if p not in states}, **states}
tmp = state_path + ".tmp"
pickle.dump({"fingerprint": fp, "as_of_day": as_of_day, "weights_day": weights_day, "players": states}, open(tmp, "wb"), protocol=5)
os.replace(tmp, state_path)
print(f"wrote {len(series)} players, {mode} ({time.time() - t0:.0f}s)")

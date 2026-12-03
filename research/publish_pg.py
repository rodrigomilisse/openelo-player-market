"""Publishes a rating snapshot into Postgres (schema `rating`) for rating-service to serve.

The same candidate as publish.py (CANDIDATE, TEAM_OVERRIDES), over the same research store,
written as tables instead of CSV files:

    rating.snapshot       one row per run: as-of date, formula, source, newest match
    rating.team_match     every club match: the team's rating before it and its swing
    rating.player_rating  each active player's rating, with its parts, after every match his
                          team played in the last --window-days, and at the as-of date.
                          Players with no squad listing in the last --active-days (365) but one within
                          --inactive-days (1095) are published at the as-of date only, active = false:
                          the site greys them out and they earn no dividend.

    DATABASE_URL=postgresql://... .venv/bin/python publish_pg.py
    DATABASE_URL=postgresql://... .venv/bin/python publish_pg.py --limit 200   # smoke test

The parts follow pipeline/export.py: club (his team's rating), selection (pecking order and
minutes bonus), goals, national, absence; they add up to the rating.

`source` is 'research' for a snapshot built from the research store: it is scraped data whose
licence is not settled (ADR-0017 open point 1), so the site must never treat it as real or
publishable. Only a snapshot built from licensed ingestion may say 'real'.

Ratings are floats, as in publish.py; the exact integer port is rating-service's job (ADR-0018).
Each run adds a snapshot; old snapshots are kept until --keep removes them.
"""

import argparse
import io
import os
import sys
import time
from multiprocessing import get_context

import pandas as pd

import player_v2 as v2
import publish
import store

FORMULA = "OpenElo beta 0.1 (research candidate)"
SCHEMA = """
CREATE SCHEMA IF NOT EXISTS rating;
CREATE TABLE IF NOT EXISTS rating.snapshot (
    snapshot_id   bigserial   PRIMARY KEY,
    as_of         date        NOT NULL,
    formula       text        NOT NULL,
    source        text        NOT NULL CHECK (source IN ('research', 'real')),
    data_schema   text        NOT NULL,
    newest_match  date        NOT NULL,
    generated_at  timestamptz NOT NULL DEFAULT now(),
    players       integer,
    complete      boolean     NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS rating.team_match (
    snapshot_id   bigint           NOT NULL REFERENCES rating.snapshot ON DELETE CASCADE,
    team_id       bigint           NOT NULL,
    game_id       bigint           NOT NULL,
    date          date             NOT NULL,
    rating        double precision NOT NULL,   -- before the match
    swing         double precision NOT NULL,   -- rating after = rating + swing
    PRIMARY KEY (snapshot_id, team_id, game_id)
);
CREATE INDEX IF NOT EXISTS team_match_date ON rating.team_match (snapshot_id, date);
CREATE TABLE IF NOT EXISTS rating.player_rating (
    snapshot_id   bigint           NOT NULL REFERENCES rating.snapshot ON DELETE CASCADE,
    player_id     bigint           NOT NULL,
    as_of         date             NOT NULL,   -- the rating counts every match before this day
    team_id       bigint           NOT NULL,
    rating        double precision NOT NULL,
    team_rating   double precision,
    club          double precision,
    selection     double precision,
    goals         double precision,
    national      double precision,
    absence       double precision,
    active        boolean          NOT NULL DEFAULT true,   -- false: no squad listing in the active window; earns nothing
    PRIMARY KEY (snapshot_id, player_id, as_of)
);
ALTER TABLE rating.player_rating ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS player_rating_as_of ON rating.player_rating (snapshot_id, as_of);
"""

# Player.published, with its parts kept (as pipeline/export.py does).
_PARTS: dict[tuple[int, int], tuple] = {}
_published = v2.Player.published


def _published_with_parts(self, day, context):
    total = _published(self, day, context)
    raw = self.rating()
    bonus, national, goals = self.bonus(day, context), self.national_points(day, context), self.output_points(context)
    _PARTS[(getattr(self, "player_id", None), day)] = (raw, bonus, national, goals, total - bonus - national - goals - raw)
    return total


v2.Player.published = _published_with_parts
_STATE = {}


def _rate(player_id: int) -> pd.DataFrame:
    """One player's ratings after each match his teams played in the window, with parts."""
    ctx, as_of, first = _STATE["ctx"], _STATE["as_of"], _STATE["first"]
    teams = _STATE["teams_of"].get(player_id, ())
    days = {as_of}
    for team in teams:
        schedule = ctx.by_team.get(team)
        if schedule is not None:
            days.update(int(d) + 1 for d in schedule.day if first <= d < as_of)
    _PARTS.clear()
    frame = v2.series(player_id, v2.Variant(**publish.CANDIDATE), ctx, sorted(days))
    if frame.empty:
        return frame
    parts = [_PARTS.get((player_id, int(d)), (None,) * 5) for d in frame.day]
    frame[["raw", "bonus", "national", "goals", "absence"]] = pd.DataFrame(parts, index=frame.index)
    return frame


def teams_in_window(ctx: v2.Context, first: int, as_of: int) -> dict[int, tuple]:
    rows = ctx.club_rows[(ctx.club_rows.day >= first) & (ctx.club_rows.day < as_of)]
    return {int(p): tuple(int(t) for t in g.team_id.unique()) for p, g in rows.groupby("player_id")}


def copy_rows(conn, table: str, columns: list[str], frame: pd.DataFrame) -> None:
    buffer = io.StringIO()
    frame[columns].to_csv(buffer, index=False, header=False, na_rep="\\N")
    buffer.seek(0)
    with conn.cursor().copy(f"COPY {table} ({', '.join(columns)}) FROM STDIN WITH (FORMAT csv, NULL '\\N')") as copy:
        copy.write(buffer.read())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--as-of", help="YYYY-MM-DD; default: the day after the newest club match in the store")
    parser.add_argument("--window-days", type=int, default=365, help="per-match history this far back (default 365)")
    parser.add_argument("--active-days", type=int, default=365,
                        help="a player is active if he was listed for a club in the last N days (default 365)")
    parser.add_argument("--inactive-days", type=int, default=1095,
                        help="also publish inactive players (active = false) listed within the last N days (default 1095; 0 = none)")
    parser.add_argument("--processes", type=int, default=4)
    parser.add_argument("--limit", type=int, help="only the first N players (smoke test)")
    parser.add_argument("--keep", type=int, default=3, help="keep this many complete snapshots, delete older ones")
    args = parser.parse_args()

    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set, e.g. postgresql://user:pass@host:5432/openelo")
    import psycopg

    newest = store.query("SELECT MAX(date) AS d FROM game WHERE national = 0").d.iloc[0]
    as_of_date = pd.Timestamp(args.as_of) if args.as_of else pd.Timestamp(newest) + pd.Timedelta(days=1)
    as_of = int((as_of_date - store.EPOCH).days)
    first = as_of - args.window_days
    print(f"store: newest club match {newest}; publishing as of {as_of_date.date()}, history from "
          f"{(store.EPOCH + pd.Timedelta(days=first)).date()}", flush=True)

    ctx = publish.load_context()
    publish.index_listings(ctx)
    players = publish.active_players(ctx, as_of, args.active_days)
    active_ids = set(players)
    inactive = []
    if args.inactive_days > args.active_days:
        inactive = [p for p in publish.active_players(ctx, as_of, args.inactive_days) if p not in active_ids]
    if args.limit:
        players = players[:args.limit]
        inactive = inactive[:args.limit]
    active_ids = set(players)
    players = players + inactive
    _STATE.update(ctx=ctx, as_of=as_of, first=first, teams_of=teams_in_window(ctx, first, as_of))
    print(f"{len(active_ids)} active players, {len(inactive)} inactive (no listing in {args.active_days} days)", flush=True)

    started = time.time()
    frames = []
    with get_context("fork").Pool(args.processes) as pool:
        for i, frame in enumerate(pool.imap_unordered(_rate, players, chunksize=25), 1):
            if not frame.empty:
                frames.append(frame)
            if i % 2000 == 0:
                print(f"  {i}/{len(players)} players, {time.time() - started:.0f}s", flush=True)
    result = pd.concat(frames, ignore_index=True)
    print(f"rated in {time.time() - started:.0f}s: {len(result)} rows", flush=True)

    result = result[result.rating.notna()].copy()
    result["as_of"] = (store.EPOCH + pd.to_timedelta(result.day, unit="D")).dt.strftime("%Y-%m-%d")
    result["active"] = result.player_id.isin(active_ids)
    result["club"] = result.team_rating
    result["selection"] = result.raw - result.team_rating + result.bonus
    teams = ctx.team_matches.copy()
    teams["date"] = (store.EPOCH + pd.to_timedelta(teams.day, unit="D")).dt.strftime("%Y-%m-%d")

    with psycopg.connect(url) as conn:
        conn.execute(SCHEMA)
        snapshot = conn.execute(
            "INSERT INTO rating.snapshot (as_of, formula, source, data_schema, newest_match) "
            "VALUES (%s, %s, 'research', 'research', %s) RETURNING snapshot_id",
            (str(as_of_date.date()), FORMULA, newest)).fetchone()[0]
        result["snapshot_id"] = snapshot
        teams["snapshot_id"] = snapshot
        copy_rows(conn, "rating.team_match", ["snapshot_id", "team_id", "game_id", "date", "rating", "swing"], teams)
        copy_rows(conn, "rating.player_rating", ["snapshot_id", "player_id", "as_of", "team_id", "rating", "team_rating",
                                                 "club", "selection", "goals", "national", "absence", "active"], result)
        current = int(((result.day == as_of) & result.active).sum())
        conn.execute("UPDATE rating.snapshot SET players = %s, complete = true WHERE snapshot_id = %s", (current, snapshot))
        conn.execute("""DELETE FROM rating.snapshot WHERE complete AND snapshot_id NOT IN (
                            SELECT snapshot_id FROM rating.snapshot WHERE complete ORDER BY snapshot_id DESC LIMIT %s)""",
                     (args.keep,))
        conn.commit()
        conn.execute("ANALYZE rating.player_rating")   # fresh statistics, or the read API's joins plan badly
        conn.execute("ANALYZE rating.team_match")
        conn.commit()
    print(f"snapshot {snapshot}: {current} active players as of {as_of_date.date()}, {len(result)} player rows, "
          f"{len(teams)} team-match rows")


if __name__ == "__main__":
    main()

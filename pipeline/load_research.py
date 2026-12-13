"""Load the research store (SQLite, Transfermarkt-derived) into the ingestion tables.

    python load_research.py [--from-season 2021]

The ingestion tables (schema.sql) are what rate.py and export.py read through store_pg. This fills them from
research/data/raw/openelo_research.sqlite3 instead of API-Football, so the same rating code runs on the research data.
Private use only: the store is derived from scraped data and must not be published (ADR-0017, open point 1).

Only the competitions store_pg knows by code are loaded (the ten domestic leagues and the three UEFA cups). League ids are
the API-Football ids of RESEARCH_CODE, so store_pg maps them back to the research codes. Differences from the research
store: second legs are not linked, there are no shoot-out rows, and assists are 0 (the research store has none).
"""
import argparse
import sqlite3
import sys
from pathlib import Path

import pandas as pd

import db
import store_pg

RESEARCH_DB = Path(__file__).resolve().parent.parent / "research" / "data" / "raw" / "openelo_research.sqlite3"

LEAGUE_NAME = {"GB1": ("Premier League", "England"), "ES1": ("LaLiga", "Spain"), "IT1": ("Serie A", "Italy"),
               "L1": ("Bundesliga", "Germany"), "FR1": ("Ligue 1", "France"), "PO1": ("Liga Portugal", "Portugal"),
               "NL1": ("Eredivisie", "Netherlands"), "BE1": ("Pro League", "Belgium"), "TR1": ("Super Lig", "Turkey"),
               "SC1": ("Scottish Premiership", "Scotland"), "CL": ("Champions League", "Europe"),
               "EL": ("Europa League", "Europe"), "UCOL": ("Conference League", "Europe")}
CODE_TO_ID = {code: league_id for league_id, code in store_pg.RESEARCH_CODE.items()}
ROUND = {"league": "Regular Season", "continental_group": "Group Stage", "continental_knockout": "Round of 16",
         "continental_final": "Final"}
POS = {"Goalkeeper": "G", "Defender": "D", "Midfield": "M", "Attack": "F"}


def copy(conn, table: str, columns: list[str], frame: pd.DataFrame) -> None:
    with conn.cursor() as cur, cur.copy(f"COPY {table} ({', '.join(columns)}) FROM STDIN") as c:
        for row in frame[columns].itertuples(index=False):
            c.write_row(row)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--from-season", type=int, default=2021, help="first season to load (2021 = 2021/22)")
    args = parser.parse_args()
    if not RESEARCH_DB.exists():
        sys.exit(f"{RESEARCH_DB} is missing (restore it from the private data bucket).")
    src = sqlite3.connect(f"file:{RESEARCH_DB}?mode=ro", uri=True)
    q = lambda sql, p=(): pd.read_sql(sql, src, params=p)  # noqa: E731

    codes = tuple(CODE_TO_ID)
    games = q(f"""SELECT game_id, competition_id, season, date, home_team_id, away_team_id, home_goals, away_goals, stage
                  FROM game WHERE competition_id IN ({','.join('?' * len(codes))}) AND season >= ?
                  AND home_goals IS NOT NULL AND away_goals IS NOT NULL""", codes + (args.from_season,))
    games = games[games.stage.isin(ROUND)].copy()
    games["league_id"] = games.competition_id.map(CODE_TO_ID)
    games["round"] = games.stage.map(ROUND) + games.stage.map(lambda s: " - 1" if s in ("league", "continental_group") else "")
    games["kickoff"] = pd.to_datetime(games.date) + pd.Timedelta(hours=12)
    games["status"] = "FT"
    print(f"{len(games):,} games in {games.competition_id.nunique()} competitions, seasons {games.season.min()}-{games.season.max()}")

    team_ids = sorted(set(games.home_team_id) | set(games.away_team_id))
    all_teams = q("SELECT team_id, name FROM team")
    teams = all_teams[all_teams.team_id.isin(team_ids)]
    games = games[games.home_team_id.isin(teams.team_id) & games.away_team_id.isin(teams.team_id)]

    ids = tuple(int(g) for g in games.game_id)
    squad = q("SELECT game_id, player_id, team_id, starter, position FROM lineup")
    squad = squad[squad.game_id.isin(ids)]
    played = q("SELECT game_id, player_id, team_id, minutes, goals FROM appearance")
    played = played[played.game_id.isin(ids)]
    squad = squad.merge(played, on=["game_id", "player_id", "team_id"], how="outer")
    squad["starter"] = squad.starter.fillna(0).astype(int)
    squad["minutes"] = squad.minutes.fillna(0).astype(int)
    squad["goals"] = squad.goals.fillna(0).astype(int)
    pos = q("SELECT player_id, position AS p FROM player").set_index("player_id").p.map(POS).fillna("")
    squad["position"] = squad.position.map(POS).fillna(squad.player_id.map(pos)).fillna("")
    squad = squad[squad.team_id.isin(team_ids)]
    squad["assists"] = 0
    squad["started"] = squad.starter.astype(bool)
    known = q("SELECT player_id, name FROM player")
    players = known[known.player_id.isin(squad.player_id.unique())]
    dropped = int((~squad.player_id.isin(players.player_id)).sum())
    squad = squad[squad.player_id.isin(players.player_id)]      # squad rows of players the store has no record of
    if dropped:
        print(f"dropped {dropped:,} squad rows of players missing from the player table")
    print(f"{len(squad):,} squad rows, {len(players):,} players, {len(teams):,} teams")

    leagues = pd.DataFrame([(CODE_TO_ID[c], n, k) for c, (n, k) in LEAGUE_NAME.items()], columns=["league_id", "name", "country"])
    games = games.rename(columns={"game_id": "fixture_id", "home_goals": "home_goals", "away_goals": "away_goals"})
    games["home_team_id"] = games.home_team_id.astype(int)
    games["away_team_id"] = games.away_team_id.astype(int)
    games["extra_time"] = False
    squad = squad[squad.game_id.isin(games.fixture_id)]
    squad = squad.sort_values(["minutes", "starter"], ascending=False).drop_duplicates(["game_id", "player_id"])
    squad = squad.rename(columns={"game_id": "fixture_id"})

    with db.connect() as conn:
        db.create_schema(conn)
        conn.execute("TRUNCATE appearances, players, shootouts, fixture_results, fixtures, teams, leagues")
        copy(conn, "leagues", ["league_id", "name", "country"], leagues)
        copy(conn, "teams", ["team_id", "name"], teams)
        copy(conn, "fixtures", ["fixture_id", "league_id", "season", "round", "kickoff", "home_team_id", "away_team_id", "status"], games)
        copy(conn, "fixture_results", ["fixture_id", "home_goals", "away_goals", "extra_time"], games)
        copy(conn, "players", ["player_id", "name"], players)
        copy(conn, "appearances", ["fixture_id", "team_id", "player_id", "position", "started", "minutes", "goals", "assists"], squad)
        conn.commit()
    print("loaded")


if __name__ == "__main__":
    main()

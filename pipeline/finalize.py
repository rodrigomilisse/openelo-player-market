"""Post-process an OpenElo export directory so the published numbers are consistent and presentable.

    python finalize.py <export-dir> [--out <dir>] [--people <research.sqlite3>]

Works on the JSON documents only (no database, no models, standard library only), so it can be run on a fresh export
(export.py calls it) and on an export that already exists, without a multi-hour re-run. Without --out the files are
rewritten in place. Run it once per raw export: it refuses an export that meta.json says is already finalized.

What it does (docs/plans/demo-fixes/):
  01  the week's story and risers/fallers come from players who really played (not a first start after a long bench spell);
      matchday is estimated from club fixtures when the exporter left it at 1
  02  clubs.json and each player's club get "base", the club rating as the formula counts it (anchor + weight x distance);
      the club part's text explains the 70% rule; meta.json records clubWeight and clubAnchor
  03  the goals text states real goal counts over the same window, not importance-weighted sums
  06  with --people, age and nation are filled from the research store (age only, never the birth date)
  07  Champions League / Europa League / Conference League are not leagues: those clubs and players are "Other"
  08  players with no match in the last 240 days (or a regular starter with an absurd selection term) are flagged "active": false, left out of the rankings, the squads and the
      week lists; ranks are recomputed among active players; "season" means since 1 July of the current season
"""
import argparse
import json
import re
import sqlite3
import statistics
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

CLUB_WEIGHT = 0.7      # research/candidate.py CANDIDATE_PLAYER["team_weight"]
CLUB_ANCHOR = 1600.0   # research/player_v2.py Variant.team_anchor
ACTIVE_DAYS = 240      # last match at a covered club within this many days (a season break is about 90); longer means he left the data or stopped
YEAR_DAYS = 365
WINDOW = 50            # CANDIDATE_PLAYER["window"]: listed matches the goals term looks at
CUPS = {"Champions League", "Europa League", "Conference League"}
OTHER = {"id": "other", "name": "Other"}
BIG_FIVE = {"Premier League", "LaLiga", "Serie A", "Bundesliga", "Ligue 1"}
STORY_RANK = 3000      # the story prefers a player in the top 3,000 (any eligible riser if none qualifies)
STORY_CAP = 100        # a one-match jump above this is not presented as "this week's climb"
UNRELIABLE_SELECTION = -450
WEEKLY_ACTIVE_MATCHES = 2   # matches with minutes in the last 30 days needed to appear in risers/fallers


def read(path: Path):
    return json.loads(path.read_text())


def write(path: Path, doc) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False))


def day(text: str) -> date:
    return date.fromisoformat(text[:10])


def base_of(rating: float) -> int:
    return round(CLUB_ANCHOR + CLUB_WEIGHT * (rating - CLUB_ANCHOR))


def season_start(as_of: date) -> date:
    return date(as_of.year if as_of.month >= 7 else as_of.year - 1, 7, 1)


def estimate_matchday(club_docs: list[dict], as_of: date) -> int | None:
    """Rounds played so far, from the clubs' own match lists (the exporter's round numbers are unreliable).

    Clubs with no European football play (almost) only the league, so the lower quartile of the matches clubs of a
    big-five league have played since 1 July is close to the number of rounds. Median over the leagues; None if unknown."""
    start = season_start(as_of)
    leagues = defaultdict(list)
    for c in club_docs:
        if c["league"]["name"] in BIG_FIVE:
            leagues[c["league"]["name"]].append(sum(1 for m in c["matches"] if start <= day(m["date"]) <= as_of))
    counts = [sorted(v)[len(v) // 4] for v in leagues.values() if len(v) >= 10]
    return round(statistics.median(counts)) if counts else None


def goals_text(doc: dict, old: str) -> str:
    matches = [m for m in doc["matches"] if m["listed"]][-WINDOW:]
    goals = sum(m["goals"] for m in matches)
    assists = sum(m["assists"] for m in matches)
    minutes = sum(m["minutes"] for m in matches)
    hidden = re.search(r"and ([\d.]+) assists", old)
    hidden = bool(hidden) and float(hidden.group(1)) > 0 and not any(m["assists"] for m in doc["matches"])
    out = f"{goals} goals" + (f" and {assists} assists" if assists else ", plus assists (not shown in the match list)," if hidden else "")
    out += f" in his last {len(matches)} matches in the squad"
    if minutes:
        out += f" ({90 * goals / minutes:.2f} goals per 90)"
    return (out.replace(",,", ",") + ". Goals against stronger opponents and in bigger matches count more, "
            "and 5 scoreless matches are added so a few lucky minutes can't carry it.")


def run(src: Path, dst: Path | None = None, people: Path | None = None) -> dict:
    dst = dst or src
    meta = read(src / "meta.json")
    if "finalizedAt" in meta:
        raise SystemExit(f"{src} is already finalized ({meta['finalizedAt']}): run finalize.py on a raw export.")
    as_of = day(meta["asOf"])
    rankings = read(src / "rankings.json")
    rows = {p["id"]: p for p in rankings["players"]}
    born = {}
    if people:
        con = sqlite3.connect(f"file:{people}?mode=ro", uri=True)
        born = {int(i): (b, c) for i, b, c in con.execute("SELECT player_id, date_of_birth, citizenship FROM player")}

    def person(player_id: str):
        b, c = born.get(int(player_id.rsplit("-", 1)[1]), (None, None))
        age = None
        if b:
            born_on = day(b)
            age = as_of.year - born_on.year - ((as_of.month, as_of.day) < (born_on.month, born_on.day))
        return age if age is not None and 14 <= age <= 50 else None, (c or None)

    # ---- clubs first (small): relabel cups, add base ------------------------------------------------------------------
    clubs = read(src / "clubs.json")
    relabel = {}
    club_docs = {}
    for c in clubs:
        doc = read(src / "clubs" / f"{c['id']}.json")
        if doc["league"]["name"] in CUPS:
            relabel[c["id"]] = dict(OTHER)
        club_docs[c["id"]] = doc
    matchday_now = estimate_matchday(list(club_docs.values()), as_of)

    # ---- pass 1: one summary per player -------------------------------------------------------------------------------
    start = season_start(as_of)
    summary = {}
    for pid, row in rows.items():
        d = read(src / "players" / f"{pid}.json")
        matches, hist = d["matches"], d["history"]
        last = day(matches[-1]["date"]) if matches else None
        played = [m for m in matches if m["minutes"] > 0]
        year_ago = as_of - timedelta(days=YEAR_DAYS)
        before = [h for h in hist if day(h["date"]) < start]
        baseline = before[-1]["rating"] if before else (hist[0]["rating"] - (matches[0]["change"] if matches else 0))
        recent = [m for m in matches[-30:] if m["minutes"] > 0]
        selection = next((x["value"] for x in d["parts"] if x["key"] == "selection"), 0)
        # a regular starter whose selection term is hugely negative is a model outlier (seen for a few goalkeepers): do not rank him
        unreliable = len(recent) >= 12 and sum(m["minutes"] for m in recent) / len(recent) >= 60 and selection <= UNRELIABLE_SELECTION
        active = bool(last and last >= as_of - timedelta(days=ACTIVE_DAYS) and d["parts"]) and not unreliable
        summary[pid] = {
            "status": "active" if active else "unreliable" if unreliable else "inactive",
            "rating": d["rating"], "position": d["position"], "club": d["club"]["id"], "active": active,
            "apps": sum(1 for m in played if day(m["date"]) >= year_ago), "minutes": sum(m["minutes"] for m in played if day(m["date"]) >= year_ago),
            "recent": sum(1 for m in played if day(m["date"]) >= as_of - timedelta(days=30)),
            "season": d["rating"] - baseline if active else 0, "week": row["week"], "last": last.isoformat() if last else None,
        }
    live = sorted((p for p, s in summary.items() if s["active"]), key=lambda p: (-summary[p]["rating"], rows[p]["rank"]))
    world = {p: i + 1 for i, p in enumerate(live)}
    by_position, by_club = defaultdict(list), defaultdict(list)
    for p in live:
        by_position[summary[p]["position"]].append(p)
        by_club[summary[p]["club"]].append(p)

    # ---- week.json: story and movers from players who really played ---------------------------------------------------
    def eligible(p):
        s = summary[p]
        return s["active"] and s["recent"] >= WEEKLY_ACTIVE_MATCHES and (world[p] <= 1000 or (s["apps"] >= 10 and s["minutes"] >= 450))

    def mover(p):
        r = rows[p]
        return {"id": p, "name": r["name"], "club": r["club"], "clubId": r["clubId"], "rating": r["rating"], "change": summary[p]["week"]}

    pool = [p for p in live if eligible(p)]
    movers = sorted(pool, key=lambda p: -summary[p]["week"])
    week = read(src / "week.json")
    week["risers"], week["fallers"] = [mover(p) for p in movers[:5]], [mover(p) for p in movers[::-1][:5]]
    week["top"] = [mover(p) for p in live[:10]]
    if not week.get("matchday") or week["matchday"] < 2:
        week["matchday"] = matchday_now
    candidates = [p for p in movers if 0 < summary[p]["week"] <= STORY_CAP]
    star = next((p for p in candidates if world[p] <= STORY_RANK), candidates[0] if candidates else None)   # a name people know first
    if star:
        r = rows[star]
        week["story"] = {"playerId": star, "title": f"{r['name']} climbs +{summary[star]['week']} this week",
                         "text": f"He is now rated {r['rating']}, #{world[star]} of {len(live)}."}
    elif live:
        r = rows[live[0]]
        week["story"] = {"playerId": live[0], "title": f"{r['name']} is the top-rated player", "text": f"Rated {r['rating']}, playing for {r['club']}."}
    week["clubs"] = [dict(c, note=relabel.get(c["id"], {"name": c["note"]})["name"]) for c in week.get("clubs", [])]

    # ---- pass 2: rewrite every player document ------------------------------------------------------------------------
    club_rating = {c["id"]: c["rating"] for c in clubs}
    for pid, row in rows.items():
        d = read(src / "players" / f"{pid}.json")
        s = summary[pid]
        age, nation = person(pid) if born else (d.get("age"), d.get("nation"))
        d["age"], d["nation"] = age, nation
        d["active"], d["status"] = s["active"], s["status"]
        d["change"]["season"] = s["season"]
        if d["club"]["id"] in relabel:
            d["club"]["league"] = dict(OTHER)
        d["club"]["base"] = base_of(club_rating.get(d["club"]["id"], d["club"]["rating"]))
        if s["active"]:
            d["rank"] = {"world": world[pid], "worldOf": len(live), "position": by_position[s["position"]].index(pid) + 1,
                         "positionOf": len(by_position[s["position"]]), "club": by_club[s["club"]].index(pid) + 1, "clubOf": len(by_club[s["club"]])}
            i = world[pid] - 1
            d["neighbours"] = [{"rank": j + 1, "id": live[j], "name": rows[live[j]]["name"], "club": rows[live[j]]["club"], "rating": rows[live[j]]["rating"]}
                               for j in range(max(0, i - 3), min(len(live), i + 4))]
        for part in d["parts"]:
            if part["key"] == "club":
                part["explain"] = (f"{d['club']['name']} is rated {club_rating.get(d['club']['id'], d['club']['rating']):,}. A player starts from "
                                   f"{round(CLUB_WEIGHT * 100)}% of the distance between his club and the average club ({round(CLUB_ANCHOR):,}): {part['value']:,}.")
            elif part["key"] == "goals":
                part["explain"] = goals_text(d, part["explain"])
        write(dst / "players" / f"{pid}.json", d)
        row["age"], row["nation"], row["season"] = age, nation, s["season"]
        row["active"] = s["active"]
        if row["clubId"] in relabel:
            row["league"], row["leagueId"] = OTHER["name"], OTHER["id"]
        if s["active"]:
            row["rank"] = world[pid]

    # ---- clubs, leagues, search, rankings, meta -----------------------------------------------------------------------
    for c in clubs:
        c["base"] = base_of(c["rating"])
        if c["id"] in relabel:
            c["league"] = dict(OTHER)
        doc = club_docs[c["id"]]
        doc["base"] = c["base"]
        if c["id"] in relabel:
            doc["league"] = dict(OTHER)
        doc["squad"] = [dict(x, age=person(x["id"])[0] if born else x.get("age")) for x in doc["squad"] if summary.get(x["id"], {}).get("active")]
        write(dst / "clubs" / f"{c['id']}.json", doc)
    leagues = read(src / "leagues.json")
    leagues["leagues"] = [lg for lg in leagues["leagues"] if lg["name"] not in CUPS]
    search = [dict(x, detail=OTHER["name"]) if x["kind"] == "club" and x["id"] in relabel else x for x in read(src / "search.json")]
    hidden = len(rows) - len(live)
    rankings["players"] = sorted((rows[p] for p in live), key=lambda r: r["rank"])
    meta.update({"clubWeight": CLUB_WEIGHT, "clubAnchor": CLUB_ANCHOR, "activePlayers": len(live), "inactiveHidden": hidden,
                 "finalizedAt": datetime.now().astimezone().isoformat(timespec="seconds")})
    for name, doc in (("rankings.json", rankings), ("week.json", week), ("clubs.json", clubs), ("leagues.json", leagues),
                      ("search.json", search), ("meta.json", meta)):
        write(dst / name, doc)
    return {"active": len(live), "inactive": hidden, "matchday": week["matchday"], "story": week["story"]["title"],
            "cupClubs": len(relabel), "people": bool(born)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("export_dir", type=Path)
    parser.add_argument("--out", type=Path, help="write the result here instead of rewriting in place")
    parser.add_argument("--people", type=Path, help="research store (openelo_research.sqlite3) for age and nationality")
    args = parser.parse_args()
    print(run(args.export_dir, args.out, args.people))


if __name__ == "__main__":
    main()

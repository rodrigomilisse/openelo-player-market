"""Player model, second design (owner review of 2026-11-12), with each idea a switch.

    published = level + resultsOffset + selectionStanding − absenceDiscount

Ideas, tested one at a time and in combinations (`Variant`):

- split:     the rating is a level (tracks the team; converges after a transfer)
             plus a results offset that only separating evidence moves and that
             never reverts on its own.
- weighted:  the results offset carries an uncertainty; each separating event is
             weighted by it (a Kalman step on the team's surprise), and a transfer
             inflates it so the new club's evidence counts more. Needs `split`.
- absence:   no-show while still at the club is a bounded, recoverable discount
             (injury, suspension); unused on the bench is no absence; only a player
             listed by no covered club for 300 days decays to the replacement level.
- direct:    no personal level at all: the rating is the team's rating after its
             last match plus the minutes bonus (and national points).
- selection: the minutes bonus measured over the player's own last 38 team
             matches (any club), so a new club's evidence replaces the old one
             gradually and nothing before he arrived counts against him.

The baseline is the current candidate: one state per player pulled to the team
level by minutes, a 365-day team-window bonus, and the 120-day decay rule.
Every variant uses minutes filled from line-ups where the dataset lacks them.
Constants here are set by hand for the comparison, not fitted.
"""

import math
from collections import deque
from dataclasses import dataclass

import numpy as np
import pandas as pd

import store
import teamelo as te

LEVEL_RATE = 0.05
DEBUTANT_OFFSET = 50.0
BONUS_SCALE = 200.0
REPLACEMENT = 1250.0
GRACE_DAYS = 120
DECAY_DAYS = 365
RETIRED_AFTER_DAYS = 300
DISCOUNT_CAP = 120.0
DISCOUNT_DAYS = 120.0
WINDOW_MATCHES = 38
OFFSET_PRIOR_VARIANCE = 100.0 ** 2
OFFSET_NOISE_PER_DAY = 1.0
TRANSFER_INFLATION = 50.0 ** 2
PLAYERS_ON_PITCH = 11.0


@dataclass(frozen=True)
class Variant:
    split: bool = False
    weighted: bool = False
    absence: bool = False
    selection: bool = False
    fill: bool = True
    window: int = WINDOW_MATCHES
    squad_window: bool = False
    squad_top: int = 0
    direct: bool = False
    national: str = "none"
    national_scale: float = 50.0
    nt_matches: int = 0
    nt_credit: float = 0.0
    nt_days: int = 0
    nt_relative: float = 0.0
    share_rule: str = "minutes"
    sub_credit: float = 0.25
    gk_reference: bool = False
    output: str = "none"
    output_scale: float = 100.0
    output_prior: float = 5.0
    goal_scale: float = 100.0
    assist_scale: float = 100.0
    big_game: bool = False
    absence_mode: str = "capped"      # capped (the old bounded discount) | linear | log: uncapped, grows with every missed club match
    absence_scale: float = 2.0        # linear: points per missed match; log: points × ln(1 + missed / absence_tau)
    absence_tau: float = 10.0
    absence_recovery: float = 3.0     # missed matches forgiven per match played (× his share)
    absence_window: int = 150         # window mode: club matches counted
    absence_half_life: float = 100.0  # decay mode: matches until a miss counts half
    absence_bench: float = 0.0        # weight of a match he was listed for but did not play
    minutes_half_life: float = 0.0    # >0: share is a recency-weighted average over all club matches (missed = 0), halving every N matches
    minutes_strength: bool = False    # credit each match at the strength of the club where it was earned
    strength_d: float = 400.0         # the credit doubles every strength_d points of that club's rating
    strength_r0: float = 2000.0
    strength_relative: bool = False
    nt_skip_injured: bool = False
    weighted_reference: bool = False
    per_match_reference: bool = False
    nt_window_injury: bool = False   # in an international window, matches after one he played and then left the squad count as injury  # reference = the top players' share in that same match (missed matches drop out of both sides)  # squad reference weighted by the same match weights as the player's share     # a national match he missed while out of every club squad (±14 days) is left out, not counted as 0   # factor against his current club's rating instead of strength_r0
    goal_scaling: str = ""            # tokens joined by +: club (his club's rating), opp (the opposition's), comp (competition weight)
    goal_d: float = 400.0
    goal_r0: float = 2000.0
    goal_comp_power: float = 1.0      # competition factor for the goal term: importance ** power
    importance_power: float = 1.0     # competition weight in the minutes window: importance ** power
    output_per_team_match: int = 0   # >0: goal term over his club's last N matches, missed ones as zeros
    match_importance: bool = False  # weight minutes and goal-term matches by the team model's stage weight
    team_weight: float = 1.0       # club rating counts as anchor + weight × (club − anchor)
    team_anchor: float = 1600.0
    onpitch_scale: float = 0.0     # on-pitch goal difference relative to the team's, per 90
    onpitch_prior: float = 10.0
    bonus_scale: float = BONUS_SCALE

    def name(self) -> str:
        parts = [p for p in ("split", "weighted", "absence", "selection") if getattr(self, p)]
        if self.selection:
            parts.append(f"window {self.window} {'squad' if self.squad_window else 'team'} matches")
        if self.squad_top:
            parts.append(f"mean of top {self.squad_top}")
        if self.direct:
            parts.append("team rating direct")
        if self.national != "none":
            parts.append(f"national {self.national}")
        return " + ".join(parts) or ("baseline" if self.fill else "baseline, no fill")


class Context:
    """Everything a player's computation reads: team matches with the team's rating,
    swing and surprise, each player's listings (start, bench, minutes), and each
    team's squad mean share over the trailing 365 days."""

    def __init__(self, team_constants: te.TeamConstants):
        self.stage_weights = dict(team_constants.stage_weights)
        matches = te.load_matches()
        predictions, _ = te.run(matches, team_constants)
        appearances = store.appearances()
        lengths = {g: (120 if m > 100 else 90) for g, m in appearances.groupby("game_id").minutes.max().items()}
        rows = []
        for p in predictions:
            m = p.match
            expected = te.expected_score(p.rating_difference)
            surprise = te.score_of(m.goal_difference) - expected
            spread = expected * (1 - expected)
            for team, rating, swing, sign, own, opp in ((m.home, p.home_rating, p.home_swing, 1, expected, p.away_rating),
                                                        (m.away, p.away_rating, p.away_swing, -1, 1 - expected, p.home_rating)):
                rows.append((m.game_id, team, m.day, rating, swing, sign * surprise, spread, lengths.get(m.game_id, 90), own,
                             sign * m.goal_difference, team_constants.stage_weights.get(m.stage, 1.0), opp))
        self.team_matches = pd.DataFrame(rows, columns=["game_id", "team_id", "day", "rating", "swing", "surprise",
                                                        "spread", "length", "expected", "team_gd", "importance", "opp_rating"]).sort_values(["day", "game_id"])
        self.by_team = {t: g.reset_index(drop=True) for t, g in self.team_matches.groupby("team_id")}
        # the same schedules as plain arrays and row tuples, so series() slices them without pandas
        self.team_days = {t: g.day.to_numpy() for t, g in self.by_team.items()}
        self.team_level = {t: (g.rating + g.swing).to_numpy() for t, g in self.by_team.items()}
        self.team_rows = {t: list(g.itertuples()) for t, g in self.by_team.items()}
        self.length = dict(zip(self.team_matches.game_id, self.team_matches.length))
        self.day = dict(zip(self.team_matches.game_id, self.team_matches.day))
        lineups = store.lineups()
        self.appearances = appearances
        self.lineups = lineups
        played = appearances[appearances.minutes > 0].copy()
        played["day"] = played.game_id.map(self.day)
        played = played.dropna(subset=["day"])
        played["share"] = np.minimum(played.minutes, played.game_id.map(self.length)) / played.game_id.map(self.length)
        self.played_by_team = {t: g[["day", "player_id", "share"]].sort_values("day") for t, g in played.groupby("team_id")}
        rows = appearances[["game_id", "player_id", "team_id", "minutes"]].merge(
            lineups[["game_id", "player_id", "team_id", "starter"]], on=["game_id", "player_id", "team_id"], how="outer")
        rows["day"] = rows.game_id.map(self.day)
        rows = rows.dropna(subset=["day"])
        rows["length"] = rows.game_id.map(self.length)
        rows["minutes"] = rows.minutes.fillna(0.0)
        rows["starter"] = rows.starter.fillna(-1)
        self.club_rows = rows
        self._played = {("minutes", 0.0): self.played_by_team}
        players = store.players()
        self.keepers = set(players[players.position == "Goalkeeper"].player_id)
        try:
            self.onpitch = store.query("SELECT game_id, player_id, minutes_on, goals_for, goals_against FROM onpitch")
        except Exception:
            self.onpitch = pd.DataFrame(columns=["game_id", "player_id", "minutes_on", "goals_for", "goals_against"])
        self.team_gd = {(g, t): d for g, t, d in zip(self.team_matches.game_id, self.team_matches.team_id, self.team_matches.team_gd)}
        self.position = dict(zip(players.player_id, players.position))
        # goal involvements per 90 by position (all club matches), for the position-scaled output test
        apps = appearances[appearances.game_id.isin(self.day.keys())]
        per_pos = apps.assign(position=apps.player_id.map(self.position)).groupby("position")[["goals", "assists", "minutes"]].sum()
        self.ga_rate = ((per_pos.goals + per_pos.assists) / (per_pos.minutes / 90)).to_dict()
        self.ga_rate_all = float((apps.goals.sum() + apps.assists.sum()) / (apps.minutes.sum() / 90))
        self.squad_mean = {}
        self._listing_cache = {}
        self._listing_frames = {}
        self._listing_columns = {}
        self.nation_days = {}
        self.national_call_ups = self.call_ups(appearances, lineups)

    def played_for(self, rule: str, credit: float) -> dict:
        """Per team, (day, player, share) of every club match played, with the share
        by `rule`: minutes; `starter` (a start is the full match, a substitute his
        minutes); `starter_fixed` (a start is the full match, a substitute `credit`);
        `appearance` (any start or substitute appearance is the full match)."""
        key = ("minutes", 0.0) if rule == "minutes" else (rule, credit)
        if key not in self._played:
            r = self.club_rows
            minutes_share = np.minimum(r.minutes, r.length) / r.length
            sub = minutes_share if rule == "starter" else np.where(r.minutes > 0, credit, 0.0)
            share = np.where(r.starter == 1, 1.0, np.where(r.starter == -1, minutes_share, sub))
            if rule == "appearance":
                share = np.where((r.starter == 1) | (r.minutes > 0), 1.0, 0.0)
            rows = r.assign(share=share)
            rows = rows[rows.share > 0]
            self._played[key] = {t: g[["day", "player_id", "share"]].sort_values("day") for t, g in rows.groupby("team_id")}
        return self._played[key]

    def squad_means(self, team: int, top: int = 0, rule: str = "minutes", credit: float = 0.0):
        """(days, mean share of the squad over the 365 days before each match day):
        the minutes shares summed over the window, ÷ (matches × players). With
        `top`, only the `top` players with the most minutes in the window count
        (16 = a starting eleven and five substitutes), so the mean no longer
        depends on how many fringe players the dataset lists."""
        group = self.played_for(rule, credit).get(team)
        if group is None:
            return np.array([]), np.array([])
        days = np.sort(group.day.unique())
        per_day = {d: list(zip(g.player_id, g.share)) for d, g in group.groupby("day")}
        sums, counts, start, result = {}, {}, 0, []
        for i, d in enumerate(days):
            while days[start] < d - 365:
                for p, share in per_day[days[start]]:
                    sums[p] -= share
                    counts[p] -= 1
                    if counts[p] == 0:
                        del sums[p], counts[p]
                start += 1
            matches = i - start
            if matches and sums:
                values = sorted(sums.values(), reverse=True)
                if top:
                    values = values[:top]
                result.append(sum(values) / (matches * len(values)))
            else:
                result.append(np.nan)
            for p, share in per_day[d]:
                sums[p] = sums.get(p, 0.0) + share
                counts[p] = counts.get(p, 0) + 1
        return days, np.array(result)

    def call_ups(self, appearances: pd.DataFrame, lineups: pd.DataFrame) -> dict:
        """Per player: (day, minutes share, mean club rating of the line-up, the
        national team's Elo) for every national-team match he was listed for."""
        games = store.national_games()
        extra_games, extra_lineups, extra_minutes = store.national_extra()
        games = pd.concat([games, extra_games[extra_games.in_store == 0]], ignore_index=True)
        elo = national_elo(games)
        club_rows = appearances[appearances.game_id.isin(self.day.keys()) & (appearances.minutes > 0)].copy()
        club_rows["day"] = club_rows.game_id.map(self.day)
        club_rows = club_rows.sort_values("day")
        club_of = {p: (g.day.to_numpy(), g.team_id.to_numpy()) for p, g in club_rows.groupby("player_id")}
        listed = pd.concat([lineups[lineups.game_id.isin(games.game_id)], extra_lineups]) \
            .drop_duplicates(["game_id", "player_id"])
        played = pd.concat([appearances[appearances.game_id.isin(games.game_id)], extra_minutes]) \
            .drop_duplicates(["game_id", "player_id"])
        minutes = played.set_index(["game_id", "player_id"]).minutes
        lengths = played.groupby("game_id").minutes.max()
        known_lengths = dict(zip(extra_games.game_id, extra_games.length))
        listed_by_game = {g: s for g, s in listed.groupby("game_id")}
        result = {}
        for game in games.itertuples():
            squad = listed_by_game.get(game.game_id)
            if squad is None:
                continue
            length = known_lengths.get(game.game_id) or (120 if lengths.get(game.game_id, 90) > 100 else 90)
            for team, members in squad.groupby("team_id"):
                own = [self.club_rating(club_of, p, game.day) for p in members.player_id]
                known = [c for c in own if c is not None]
                stacked = float(np.mean(known)) if known else 1500.0
                total, count = sum(known), len(known)
                self.nation_days.setdefault(int(team), []).append(int(game.day))
                for player, started, level in zip(members.player_id, members.starter, own):
                    # as for clubs: a starter the dataset lists without minutes played the match
                    played = float(minutes.get((game.game_id, player), length if started == 1 else 0.0))
                    share = min(played, length) / length
                    # the squad's average without him: sum once per match, take his own level out
                    rest = (total - level) / (count - 1) if level is not None and count > 1 else \
                        (total / count if count and level is None else 1500.0)
                    result.setdefault(int(player), []).append(
                        (int(game.day), share, stacked, elo[(game.game_id, team)], rest, int(team), level, int(started == 1)))
        self.nation_days = {t: np.array(sorted(set(d))) for t, d in self.nation_days.items()}
        # national Elo restated on the spread of the club-rating average, so either can drive strength
        rows = [c for calls in result.values() for c in calls]
        club_mean, club_sd = np.mean([c[4] for c in rows]), np.std([c[4] for c in rows])
        elo_mean, elo_sd = np.mean([c[3] for c in rows]), np.std([c[3] for c in rows])
        for player, calls in result.items():
            result[player] = [c + (club_mean + (c[3] - elo_mean) / elo_sd * club_sd,) for c in calls]
        return result

    def club_rating(self, club_of: dict, player: int, day: int):
        timeline = club_of.get(player)
        if timeline is None:
            return None
        days, teams = timeline
        i = np.searchsorted(days, day) - 1
        if i < 0 or day - days[i] > 365:
            return None
        schedule = self.by_team.get(int(teams[i]))
        before = schedule[schedule.day < day]
        return float(before.rating.iloc[-1] + before.swing.iloc[-1]) if len(before) else None

    def match_reference_at(self, team: int, day: int, top: int, rule: str, credit: float) -> float:
        """The share of the club's `top` most-used players (365 days before) in the match on `day`."""
        cache = self.__dict__.setdefault("_mref", {})
        key = (team, day, top, rule, credit)
        if key in cache:
            return cache[key]
        group = self.played_for(rule, credit).get(team)
        if group is None:
            cache[key] = 0.4; return 0.4
        g = group[(group.day >= day - 365) & (group.day < day)]
        best = g.groupby("player_id").share.sum().nlargest(top or 10 ** 6).index
        if len(best) == 0:
            cache[key] = 0.4; return 0.4
        today = group[(group.day == day) & group.player_id.isin(best)]
        value = float(today.share.sum()) / len(best)
        cache[key] = value
        return value

    def weighted_squad_mean_at(self, team: int, day: int, top: int, rule: str, credit: float, big_game: bool, power: float) -> float:
        """The squad reference with each match weighted like the player's share: importance ** power,
        × 2 (1 − expected) with big_game. The `top` players by share over the 365 days before `day`."""
        cache = self.__dict__.setdefault("_wref", {})
        key = (team, day, top, rule, credit, big_game, power)
        if key in cache:
            return cache[key]
        group = self.played_for(rule, credit).get(team)
        sched = self.by_team.get(team)
        if group is None or sched is None:
            cache[key] = 0.4; return 0.4
        m = sched[(sched.day >= day - 365) & (sched.day < day)]
        if m.empty:
            cache[key] = 0.4; return 0.4
        w = m.importance.to_numpy() ** power if "importance" in m else np.ones(len(m))
        if big_game:
            w = w * 2.0 * (1.0 - m.expected.to_numpy())
        wd = dict(zip(m.day, w))
        g = group[(group.day >= day - 365) & (group.day < day)]
        best = g.groupby("player_id").share.sum().nlargest(top or 10 ** 6).index
        g = g[g.player_id.isin(best)]
        num = float((g.share * g.day.map(wd).fillna(0)).sum())
        value = num / (len(best) * float(sum(wd.values()))) if len(best) else 0.4
        cache[key] = value
        return value

    def squad_mean_at(self, team: int, day: int, top: int = 0, rule: str = "minutes", credit: float = 0.0) -> float:
        key = (team, top, rule, credit if rule == "starter_fixed" else 0.0)
        if key not in self.squad_mean:
            self.squad_mean[key] = self.squad_means(team, top, rule, key[3])
        days, values = self.squad_mean[key]
        i = np.searchsorted(days, day, side="right") - 1
        return float(values[i]) if i >= 0 and not np.isnan(values[i]) else 0.4

    def listings(self, player: int, fill: bool) -> pd.DataFrame:
        """Every club match the player was listed for: minutes (filled for starters
        without minutes when `fill`), and whether he started or sat on the bench.
        Built once for all players (one vectorised pass) and looked up per player."""
        frames = self._listing_frames.get(fill)
        if frames is None:
            rows = self._listing_rows(fill)
            frames = self._listing_frames[fill] = {p: g for p, g in rows.groupby("player_id", sort=False)}
        return frames.get(player, self._listing_rows(fill).iloc[:0])

    LISTING_COLUMNS = ("game_id", "team_id", "minutes", "goals", "assists", "starter", "length",
                       "minutes_on", "goals_for", "goals_against", "team_gd", "day")

    def listing_columns(self, player: int, fill: bool):
        """The same rows as `listings`, as plain lists in LISTING_COLUMNS order (None if he has none)."""
        if fill not in self._listing_columns:
            rows = self._listing_rows(fill)
            ids = rows.player_id.to_numpy()
            edges = np.flatnonzero(ids[1:] != ids[:-1]) + 1
            starts, ends = np.concatenate(([0], edges)), np.concatenate((edges, [len(ids)]))
            columns = [rows[name].tolist() for name in self.LISTING_COLUMNS]
            self._listing_columns[fill] = {
                int(ids[a]): tuple(c[a:b] for c in columns) for a, b in zip(starts.tolist(), ends.tolist())} if len(ids) else {}
        return self._listing_columns[fill].get(player)

    def _listing_rows(self, fill: bool) -> pd.DataFrame:
        if fill in self._listing_cache:
            return self._listing_cache[fill]
        apps = self.appearances[["game_id", "player_id", "team_id", "minutes", "goals", "assists"]]
        lins = self.lineups[["game_id", "player_id", "team_id", "starter"]]
        rows = apps.merge(lins, on=["game_id", "player_id", "team_id"], how="outer")
        rows["day"] = rows.game_id.map(self.day)
        rows = rows.dropna(subset=["day"])
        rows["length"] = rows.game_id.map(self.length)
        missing = rows.minutes.isna()
        rows.loc[missing & (rows.starter == 1), "minutes"] = rows.length if fill else np.nan
        if not fill:
            rows = rows.dropna(subset=["minutes"])
        rows["minutes"] = rows.minutes.fillna(0)
        rows["goals"] = rows.goals.fillna(0)
        rows["assists"] = rows.assists.fillna(0)
        rows["starter"] = rows.starter.fillna(-1)  # no line-up: unknown, minutes decide
        on = self.onpitch[["game_id", "player_id", "minutes_on", "goals_for", "goals_against"]]
        rows = rows.merge(on, on=["game_id", "player_id"], how="left")
        rows["team_gd"] = [self.team_gd.get((g, t), 0) for g, t in zip(rows.game_id, rows.team_id)]
        self._listing_cache[fill] = rows.sort_values(["player_id", "day", "game_id"], kind="stable")
        return self._listing_cache[fill]


# K by kind of international (World Football Elo style), set by hand.
INTERNATIONAL_K = {"FIFA World Cup": 60.0, "UEFA Euro": 50.0, "Copa América": 50.0,
                   "African Cup of Nations": 50.0, "AFC Asian Cup": 50.0, "Gold Cup": 50.0,
                   "Friendly": 20.0}


def international_k(tournament: str) -> float:
    if tournament in INTERNATIONAL_K:
        return INTERNATIONAL_K[tournament]
    if "qualification" in tournament or "Nations League" in tournament:
        return 40.0
    return 30.0


def national_elo(games: pd.DataFrame) -> dict:
    """National-team strength before each listed match: (game id, team id) -> Elo.
    From every international since 1872 when national.py has been run (K by
    tournament, the margin multiplier, home advantage 100); otherwise a plain
    Elo from the store's tournament results only (K 40), which is compressed.
    Only a strength measure for the national-team points, never fed into
    player ratings."""
    results = store.international_results()
    if results.empty:
        return tournament_elo(games)
    ratings, history = {}, {}
    for r in results.itertuples():
        home, away = ratings.get(r.home, 1500.0), ratings.get(r.away, 1500.0)
        advantage = 0.0 if r.neutral else 100.0
        difference = r.home_goals - r.away_goals
        expected = te.expected_score(home + advantage - away)
        step = international_k(r.tournament) * te.goal_difference_multiplier(difference) * \
            (te.score_of(difference) - expected)
        ratings[r.home], ratings[r.away] = home + step, away - step
        for team, value in ((r.home, home + step), (r.away, away - step)):
            days, values = history.setdefault(team, ([], []))
            days.append(r.day)
            values.append(value)
    names = store.national_team_names()

    def before(team_id: int, day: int) -> float:
        days, values = history.get(names.get(team_id), ([], []))
        i = np.searchsorted(days, day, side="left") - 1
        return float(values[i]) if i >= 0 else 1500.0

    result = {}
    for game in games.itertuples():
        for team in (game.home_team_id, game.away_team_id):
            result[(game.game_id, team)] = before(team, game.day)
    return result


def tournament_elo(games: pd.DataFrame) -> dict:
    """The earlier national-team Elo, from tournament results only (K 40, the
    margin multiplier, host advantage 100)."""
    ratings, before = {}, {}
    for game in games.sort_values(["day", "game_id"]).itertuples():
        home = ratings.get(game.home_team_id, 1500.0)
        away = ratings.get(game.away_team_id, 1500.0)
        before[(game.game_id, game.home_team_id)] = home
        before[(game.game_id, game.away_team_id)] = away
        advantage = 0.0 if game.neutral else 100.0
        expected = te.expected_score(home + advantage - away)
        step = 40.0 * te.goal_difference_multiplier(game.goal_difference) * (te.score_of(game.goal_difference) - expected)
        ratings[game.home_team_id] = home + step
        ratings[game.away_team_id] = away - step
    return before


def stints(listings: pd.DataFrame) -> list[tuple[int, int, int]]:
    """(team, first day, last day) for each consecutive run at one club."""
    return stints_of(listings.team_id.tolist(), listings.day.tolist())


def stints_of(teams: list, days: list) -> list[tuple[int, int, int]]:
    runs = []
    for team_id, day in zip(teams, days):
        if runs and runs[-1][0] == team_id:
            runs[-1][2] = int(day)
        else:
            runs.append([int(team_id), int(day), int(day)])
    return [tuple(r) for r in runs]


class Player:

    def __init__(self, variant: Variant):
        self.v = variant
        self.level = None
        self.offset = 0.0
        self.offset_variance = OFFSET_PRIOR_VARIANCE
        self.discount = 0.0
        self.missed = 0.0
        self.window = deque(maxlen=variant.window)
        self.output_window = deque(maxlen=variant.window)
        self.q_window = deque(maxlen=variant.window)
        self.f_window = deque(maxlen=variant.window)
        self.r_window = deque(maxlen=variant.window)
        self.g_factors = deque(maxlen=max(variant.output_per_team_match, 1))
        self.weights = deque(maxlen=variant.window)
        self.onpitch_window = deque(maxlen=variant.window)
        self.team = None
        self.last_played = None
        self.last_listed = None
        self.club_days = []
        self.last_offset_day = None

    def rating(self) -> float:
        return self.level + self.offset

    def share_of(self, minutes_share: float, started, played: bool) -> float:
        """The share a match counts for, by the variant's rule (see Context.played_for);
        `started` None means the line-up is unknown and minutes decide."""
        if self.v.share_rule == "appearance":
            return 1.0 if (started or played) else 0.0
        if self.v.share_rule == "minutes" or started is None:
            return minutes_share
        if started:
            return 1.0
        return minutes_share if self.v.share_rule == "starter" else (self.v.sub_credit if played else 0.0)

    def match(self, row, listed: bool, minutes: float, started=None, goals: float = 0.0, assists: float = 0.0,
              onpitch=None, ref=None) -> None:
        if listed and self.v.onpitch_scale and onpitch is not None:
            self.onpitch_window.append(onpitch)
        if self.v.output != "none" and self.v.output_per_team_match:
            if not hasattr(self, "team_window"):
                self.team_window = deque(maxlen=self.v.output_per_team_match)
            f = 1.0
            if self.v.goal_scaling:
                kinds = self.v.goal_scaling.split("+")
                if "club" in kinds:
                    f *= 2.0 ** ((row.rating - self.v.goal_r0) / self.v.goal_d)
                if "opp" in kinds:
                    f *= 2.0 ** ((row.opp_rating - self.v.goal_r0) / self.v.goal_d)
                if "comp" in kinds:
                    f *= getattr(row, "importance", 1.0) ** self.v.goal_comp_power
            self.g_factors.append(f)
            self.team_window.append((goals * f, assists * f) if listed else (0.0, 0.0))
        if listed and self.v.output != "none":
            importance = getattr(row, "importance", 1.0) if self.v.match_importance else 1.0
            gf = 1.0                                  # per-90 mode: goals and assists scaled by where they were scored
            if self.v.goal_scaling and not self.v.output_per_team_match:
                kinds = self.v.goal_scaling.split("+")
                if "club" in kinds:
                    gf *= 2.0 ** ((row.rating - self.v.goal_r0) / self.v.goal_d)
                if "opp" in kinds:
                    gf *= 2.0 ** ((row.opp_rating - self.v.goal_r0) / self.v.goal_d)
                if "comp" in kinds:
                    gf *= getattr(row, "importance", 1.0) ** self.v.goal_comp_power
            self.output_window.append((minutes * importance, goals * importance * gf, assists * importance * gf))
        share = self.share_of(min(minutes, row.length) / row.length, started, minutes > 0)
        if self.level is None:
            self.level = row.rating - DEBUTANT_OFFSET
        if self.team is not None and self.team != row.team_id:
            self.transfer()
        self.team = row.team_id
        if not self.v.absence:
            self.apply_decay(row.day)
        if self.v.direct:
            self.level = self.v.team_anchor + self.v.team_weight * (row.rating + row.swing - self.v.team_anchor)
        elif self.v.split:
            usual = np.mean(self.window) if self.window else share
            self.level += row.swing + LEVEL_RATE * share * (row.rating - self.level)
            if self.v.weighted:
                self.weighted_evidence(row, share - usual)
            else:
                self.offset += (share - usual) * row.swing
        else:
            self.level += share * row.swing + share * LEVEL_RATE * (row.rating - self.level)
        if self.v.absence and self.v.absence_mode in ("window", "decay"):
            flag = 0.0 if share > 0 else (1.0 if not listed else self.v.absence_bench)
            if self.v.absence_mode == "window":
                if not hasattr(self, "miss_window"):
                    self.miss_window = deque(maxlen=self.v.absence_window)
                self.miss_window.append(flag)
            else:
                self.missed = self.missed * 0.5 ** (1.0 / self.v.absence_half_life) + flag
        elif self.v.absence and self.v.absence_mode != "capped":
            if share > 0:
                self.missed = max(0.0, self.missed - self.v.absence_recovery * share)
            elif not listed:
                self.missed += 1.0
            else:
                self.missed += self.v.absence_bench
        elif self.v.absence:
            self.absence_step(row, listed, share)
        if listed or not self.v.squad_window:
            self.window.append(share)
            if self.v.minutes_strength and ref is not None:
                factor = 2.0 ** ((row.rating - self.v.strength_r0) / self.v.strength_d)
                self.f_window.append(factor)
                self.q_window.append((share - ref) * factor)
            # big-game trust: a match counts more the harder the opponent (2 × his team's chance of not winning)
            weight = 2.0 * (1.0 - row.expected) if self.v.big_game else 1.0
            if self.v.match_importance:
                weight *= getattr(row, "importance", 1.0) ** self.v.importance_power
            self.weights.append(weight)
            if self.v.minutes_strength and ref is not None:
                self.r_window.append((share - ref, row.rating, weight))
        if share > 0:
            self.last_played = row.day
        if listed:
            self.last_listed = row.day
            self.club_days.append(row.day)

    def weighted_evidence(self, row, deviation: float) -> None:
        """A Kalman step on the team's surprise: his deviation from his usual share
        changed the team's strength by deviation × offset ÷ 11."""
        if self.last_offset_day is not None:
            self.offset_variance += OFFSET_NOISE_PER_DAY * (row.day - self.last_offset_day)
        self.last_offset_day = row.day
        if abs(deviation) < 1e-9 or row.spread <= 0:
            return
        slope = te.LOGISTIC_SLOPE
        exposure = deviation / PLAYERS_ON_PITCH
        residual_elo = row.surprise / (slope * row.spread)
        noise = 1.0 / (slope * slope * row.spread)
        gain = self.offset_variance * exposure / (exposure * exposure * self.offset_variance + noise)
        self.offset += gain * (residual_elo - exposure * self.offset)
        self.offset_variance *= 1 - gain * exposure

    def transfer(self) -> None:
        if self.v.weighted:
            self.offset_variance += TRANSFER_INFLATION
        if self.v.selection:
            pass

    def uncapped_discount(self) -> float:
        if self.v.absence_mode == "window":
            return self.v.absence_scale * sum(getattr(self, "miss_window", ()))
        if self.v.absence_mode in ("linear", "decay"):
            return self.v.absence_scale * self.missed
        return self.v.absence_scale * math.log1p(self.missed / self.v.absence_tau)

    def absence_step(self, row, listed: bool, share: float) -> None:
        if share > 0:
            self.discount *= 0.5 ** share
        elif not listed:
            gap = DISCOUNT_CAP - self.discount
            self.discount += gap * (1 - math.exp(-7.0 / DISCOUNT_DAYS))

    def apply_decay(self, day: int) -> None:
        if self.last_played is None:
            return
        idle = day - self.last_played - GRACE_DAYS
        if idle > 0:
            kept = max(0, DECAY_DAYS - idle) / DECAY_DAYS
            self.level = REPLACEMENT + (self.rating() - REPLACEMENT) * kept - self.offset
            self.last_played = day - GRACE_DAYS

    def published(self, day: int, context: Context) -> float:
        rating = self.rating()
        if self.v.absence and self.v.absence_mode != "capped":
            rating = max(REPLACEMENT, rating - self.uncapped_discount())
        elif self.v.absence:
            listed = self.last_listed if self.last_listed is not None else day
            if day - listed > RETIRED_AFTER_DAYS:
                over = day - listed - RETIRED_AFTER_DAYS
                rating = REPLACEMENT + (rating - REPLACEMENT) * max(0, DECAY_DAYS - over) / DECAY_DAYS
            rating -= self.discount
        else:
            if self.last_played is not None:
                idle = day - self.last_played - GRACE_DAYS
                if idle > 0:
                    rating = REPLACEMENT + (rating - REPLACEMENT) * max(0, DECAY_DAYS - idle) / DECAY_DAYS
        return rating + self.bonus(day, context) + self.national_points(day, context) + self.output_points(context) \
            + self.onpitch_points()

    def onpitch_points(self) -> float:
        """His team's goal difference while he was on the pitch, minus his minutes' share
        of the team's goal difference in those matches, per 90, shrunk with
        `onpitch_prior` matches of no difference, × `onpitch_scale`."""
        if not self.v.onpitch_scale or not self.onpitch_window:
            return 0.0
        minutes = sum(m for m, _ in self.onpitch_window)
        difference = sum(d for _, d in self.onpitch_window)
        return self.v.onpitch_scale * difference / (minutes / 90 + self.v.onpitch_prior)

    def output_points(self, context: "Context") -> float:
        """Goal involvement over the same window of listed matches: goals (or goals +
        assists) per 90, with `output_prior` scoreless matches added so a few minutes
        cannot carry a high rate, × `output_scale`. `ga_position` divides by his
        position's average rate (analysis only: position is not meant for the rating)."""
        if self.v.output == "none" or not self.output_window:
            return 0.0
        if self.v.output_per_team_match and self.v.output == "weighted" and getattr(self, "team_window", None):
            goals = sum(g for g, _ in self.team_window)
            assists = sum(a for _, a in self.team_window)
            return (self.v.goal_scale * goals + self.v.assist_scale * assists) / (len(self.team_window) + self.v.output_prior)
        minutes = sum(m for m, _, _ in self.output_window)
        per_90 = minutes / 90 + self.v.output_prior
        if self.v.output == "weighted":
            # goals and assists with their own scales (provisional: 100 each)
            goals = sum(g for _, g, _ in self.output_window)
            assists = sum(a for _, _, a in self.output_window)
            return (self.v.goal_scale * goals + self.v.assist_scale * assists) / per_90
        involvements = sum(g + (a if self.v.output != "goals" else 0) for _, g, a in self.output_window)
        rate = involvements / per_90
        if self.v.output == "ga_position":
            position_rate = context.ga_rate.get(context.position.get(getattr(self, "player_id", None)), 0.0)
            if getattr(self, "keeper", False) or position_rate <= 0:
                return 0.0
            rate = rate / position_rate * context.ga_rate_all
        return self.v.output_scale * rate

    def national_points(self, day: int, context: "Context") -> float:
        """Points for being a regular in a national team, never for its results:
        his minutes share over his last 10 national-team call-ups in the past two
        years, times how strong the team he plays in is (`national`):
        flat (no strength), clubs (mean club rating of the line-up, a measure of
        how stacked the squad is), or elo (the national team's own Elo)."""
        if self.v.national == "none":
            return 0.0
        if self.v.nt_matches:
            return self.national_share_points(day, context)
        recent = [c for c in getattr(self, "call_ups", []) if day - 730 <= c[0] < day][-10:]
        if not recent:
            return 0.0
        share = float(np.mean([c[1] for c in recent]))
        if self.v.national == "flat":
            strength = 1.0
        else:
            column = 2 if self.v.national == "clubs" else 3
            level = float(np.mean([c[column] for c in recent]))
            strength = max(0.0, level - 1600.0) / 200.0
        return self.v.national_scale * share * strength

    def national_share_points(self, day: int, context: "Context") -> float:
        """Points only ever added, so a player who is not selected falls behind those
        who are: over his nation's last `nt_matches` covered matches, each match is
        worth his minutes share (at least `nt_credit` if he was in the squad, 0 if he
        was not) times the team's strength, and the sum is divided by the number of
        matches. Strength: the squad's average club rating without him (`clubs`), the
        national Elo on the same spread (`elo`), or 1 (`flat`); plus, with
        `nt_relative`, how far his own club sits below that average (never negative)."""
        calls = [c for c in getattr(self, "call_ups", []) if c[0] < day]
        if not calls:
            return 0.0
        nation = calls[-1][5]
        days = context.nation_days.get(nation, np.array([]))
        earliest = day - self.v.nt_days if self.v.nt_days else -10 ** 9
        window = days[(days < day) & (days >= earliest)][-self.v.nt_matches:]
        if len(window) == 0:
            return 0.0
        mine = {c[0]: c for c in calls if c[5] == nation and c[0] >= window[0]}
        total = 0.0
        counted = len(window)
        cd = set(self.club_days) if self.v.nt_skip_injured else None
        sched = context.by_team.get(self.team) if cd is not None else None
        sdays = sched.day.to_numpy() if sched is not None else np.array([])
        window_injured = set()
        if self.v.nt_window_injury:
            # an international window = his nation's matches with no club match of his club in between
            sd = context.by_team.get(self.team)
            cdays = sd.day.to_numpy() if sd is not None else np.array([])
            groups, cur = [], []
            for d in window:
                if cur and ((cdays > cur[-1]) & (cdays < d)).any():
                    groups.append(cur); cur = []
                cur.append(int(d))
            if cur: groups.append(cur)
            for g in groups:
                played = False
                for d in g:
                    if d in mine:
                        played = True
                    elif played:
                        window_injured.add(d)      # was in the camp, then out of the squad: injured
        for d in window:
            if d in window_injured:
                counted -= 1
                continue
            if cd is not None and len(sdays):
                # out of his club's squad for the club matches just before and just after: injured then,
                # so this international counts for neither selection nor non-selection
                i = np.searchsorted(sdays, d)
                before = sdays[i - 1] if i > 0 and d - sdays[i - 1] <= 21 else None
                after = sdays[i] if i < len(sdays) and sdays[i] < day and sdays[i] - d <= 21 else None   # not across a summer break
                if (before is None or before not in cd) and (after is None or after not in cd) and (before is not None or after is not None):
                    counted -= 1
                    continue
            c = mine.get(int(d))
            if c is None:
                continue
            value = max(self.share_of(c[1], c[7] == 1, c[1] > 0), self.v.nt_credit)
            if self.v.national == "flat":
                strength = 1.0
            else:
                level = c[4] if self.v.national == "clubs" else c[8]
                strength = max(0.0, level - 1600.0) / 200.0
            if self.v.nt_relative and c[6] is not None:
                # how far his club sits below the clubs of the team-mates he is picked with
                strength += self.v.nt_relative * max(0.0, c[4] - c[6]) / 200.0
            total += value * strength
        return self.v.national_scale * total / max(counted, 1)

    def bonus(self, day: int, context: Context) -> float:
        if self.team is None:
            return 0.0
        if self.v.minutes_strength and self.v.strength_relative:
            if not self.r_window:
                return 0.0
            sched = context.by_team[self.team]; before = sched[sched.day < day]
            now = float(before.rating.iloc[-1] + before.swing.iloc[-1]) if len(before) else None
            if now is None:
                return 0.0
            w = np.array([x[2] for x in self.r_window])
            q = np.array([x[0] * 2.0 ** ((x[1] - now) / self.v.strength_d) for x in self.r_window])
            return self.v.bonus_scale * float(q @ w / w.sum())
        if self.v.minutes_strength:
            return self.v.bonus_scale * float(np.mean(self.q_window)) if self.q_window else 0.0
        squad = context.squad_mean_at(self.team, day, self.v.squad_top, self.v.share_rule, self.v.sub_credit)
        if self.v.gk_reference and getattr(self, "keeper", False):
            squad = 1.0  # a keeper is measured against playing every match: the first choice gets 0
        if self.v.selection and (self.v.big_game or self.v.match_importance) and self.window:
            share = float(np.dot(self.window, self.weights) / sum(self.weights))
        elif self.v.selection and self.v.minutes_half_life > 0 and self.window:
            arr = np.fromiter(self.window, float)
            w = 0.5 ** ((len(arr) - 1 - np.arange(len(arr))) / self.v.minutes_half_life)
            share = float(arr @ w / w.sum())
        elif self.v.selection:
            share = np.mean(self.window) if self.window else squad
        else:
            share = self.team_window_share(day, context)
        return self.v.bonus_scale * (share - squad)

    def team_window_share(self, day: int, context: Context) -> float:
        return self._team_share.get(day, 0.0) if hasattr(self, "_team_share") else 0.0


SERIES_COLUMNS = ["day", "player_id", "rating", "team_id", "team_rating"]


def series(player_id: int, variant: Variant, context: Context, snapshot_days: list[int]) -> pd.DataFrame:
    """The player's published rating at each snapshot day, with his team's rating."""
    return pd.DataFrame(series_rows(player_id, variant, context, snapshot_days), columns=SERIES_COLUMNS)


def _timeline(player_id: int, variant: Variant, context: Context):
    """(listed, events) for a player: what he did in each of his club's matches, and every match of his clubs while he
    belonged to them (a match he missed counts), in order; None if he has no listings."""
    cols = context.listing_columns(player_id, variant.fill)
    if cols is None:
        return None
    game_ids, team_ids, all_minutes, all_goals, all_assists, starters, lengths, minutes_on, goals_for, goals_against, \
        team_gds, days_listed = cols
    listed = {}
    for game_id, team_id, minutes, goals, assists, starter, length, m_on, g_for, g_against, team_gd in zip(
            game_ids, team_ids, all_minutes, all_goals, all_assists, starters, lengths,
            minutes_on, goals_for, goals_against, team_gds):
        on = None
        if m_on == m_on and length:      # not NaN: he was on the pitch
            on = (float(m_on), (g_for - g_against) - m_on / length * team_gd)
        elif minutes == minutes:
            on = (0.0, 0.0)
        listed[(int(game_id), int(team_id))] = (float(minutes), starter, float(goals), float(assists), on)
    runs = stints_of(team_ids, days_listed)
    events = []
    for team, first, last in runs:
        days = context.team_days.get(team)
        if days is None:
            continue
        end = last
        if variant.absence_mode != "capped" and (team, first, last) == runs[-1]:
            end = int(days.max())      # matches he missed since his last appearance still count
        lo, hi = np.searchsorted(days, first, side="left"), np.searchsorted(days, end, side="right")
        events.extend(context.team_rows[team][lo:hi])
    if not events:
        return None
    events.sort(key=lambda e: (e.day, e.game_id))      # stable, so a game seen twice keeps its first row
    seen, unique = set(), []
    for e in events:
        if e.game_id not in seen:
            seen.add(e.game_id)
            unique.append(e)
    events = unique
    return listed, events


def series_rows(player_id: int, variant: Variant, context: Context, snapshot_days: list[int],
                resume: dict | None = None, state_out: dict | None = None) -> list[tuple]:
    """`series` as a list of (day, player_id, rating, team_id, team_rating) tuples.

    `resume` ({"player": Player, "own_shares": deque, "day": d}, as left in `state_out` by an earlier call) continues
    a player whose matches before day `d` were already replayed: only matches from `d` on are applied, and
    `snapshot_days` must all be after `d`. `state_out` receives the same dict for the player's state after the
    last snapshot."""
    timeline = _timeline(player_id, variant, context)
    if timeline is None:
        return []
    listed, events = timeline
    if resume is not None:
        state, own_shares = resume["player"], resume["own_shares"]
        position = sum(1 for e in events if e.day < resume["day"])
    else:
        state, own_shares, position = Player(variant), deque(), 0
    state.call_ups = context.national_call_ups.get(int(player_id), [])
    state.keeper = int(player_id) in context.keepers
    state.player_id = int(player_id)
    rows = []
    for snapshot in snapshot_days:
        while position < len(events) and events[position].day < snapshot:
            row = events[position]
            position += 1
            key = (int(row.game_id), int(row.team_id))
            is_listed = key in listed
            minutes, started, goals, assists, onp = listed.get(key, (0.0, 0, 0.0, 0.0, None))
            ref = None
            if variant.minutes_strength:
                ref = 1.0 if (variant.gk_reference and state.keeper) else \
                    (context.match_reference_at(int(row.team_id), int(row.day), variant.squad_top, variant.share_rule, variant.sub_credit)
                     if variant.per_match_reference else
                     context.weighted_squad_mean_at(int(row.team_id), int(row.day), variant.squad_top, variant.share_rule, variant.sub_credit,
                                                    variant.big_game, variant.importance_power)
                     if variant.weighted_reference else
                     context.squad_mean_at(int(row.team_id), int(row.day), variant.squad_top, variant.share_rule, variant.sub_credit))
            state.match(row, is_listed, minutes, None if started not in (0, 1) else bool(started), goals, assists, onp, ref)
            own_shares.append((row.day, min(minutes, row.length) / row.length, row.team_id))
        if state.level is None:
            continue
        while own_shares and own_shares[0][0] < snapshot - 365:
            own_shares.popleft()
        team_rows = [s for d, s, t in own_shares if t == state.team]
        days = context.team_days[state.team]
        before = int(np.searchsorted(days, snapshot, side="left"))
        team_count = before - int(np.searchsorted(days, snapshot - 365, side="left"))
        state._team_share = {snapshot: (sum(team_rows) / team_count) if team_count else 0.0}
        team_rating = float(context.team_level[state.team][before - 1]) if before else np.nan
        rows.append((snapshot, player_id, state.published(snapshot, context), state.team, team_rating))
    if state_out is not None and rows:
        state.call_ups = None      # the context holds them; they are set again on resume
        state_out.update(player=state, own_shares=own_shares, day=snapshot_days[-1])
    return rows


def snapshot_days_after(player_id: int, variant: Variant, context: Context, since: int, until: int) -> list[int]:
    """The days after which his rating is kept: the day after each match of his clubs from `since` on (matches while he
    belonged to them), and `until`. Depends only on his own timeline, so a run can stop at `since` and continue later."""
    timeline = _timeline(player_id, variant, context)
    days = {int(e.day) + 1 for e in timeline[1]} if timeline else set()
    return sorted({d for d in days if since < d <= until} | {until})

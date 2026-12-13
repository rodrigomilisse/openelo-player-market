package com.openelo.rating.web;

import java.sql.Date;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import com.openelo.rating.catalog.Catalog;
import com.openelo.rating.catalog.Catalog.Club;
import com.openelo.rating.catalog.Catalog.Parts;
import com.openelo.rating.catalog.Catalog.Player;
import com.openelo.rating.catalog.CatalogLoader;
import com.openelo.rating.catalog.Slugs;
import com.openelo.rating.web.Views.*;

// Builds the read-API documents from the in-memory catalog, plus per-page queries for a player's
// or a club's match history.
@Service
public class Pages {

	static final int MOVERS_FROM_TOP = 2000, STORY_CAP = 100, STORY_RANK = 3000;


	private final JdbcClient jdbc;

	public Pages(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public static long round(double value) {
		return Math.round(value);
	}

	static String iso(LocalDate day) {
		return day.toString();
	}

	public Meta meta(Catalog c) {
		var s = c.snapshot();
		return new Meta(iso(s.asOf()), s.formula(), s.source(), false, iso(s.newestMatch()),
				s.generatedAt() == null ? null : s.generatedAt().toString(), s.id(), c.activeCount(), c.clubs().size(),
				c.players().size() - c.activeCount());
	}

	LeagueRef leagueRef(Club club) {
		return new LeagueRef(club.league().id(), club.league().name());
	}

	ClubRef clubRef(Catalog c, long teamId) {
		Club club = c.clubsById().get(teamId);
		if (club == null) {
			return new ClubRef(Slugs.id(c.teamNames().getOrDefault(teamId, ""), teamId),
					c.teamNames().getOrDefault(teamId, ""), 0, 0, new LeagueRef(Catalog.OTHER.id(), Catalog.OTHER.name()));
		}
		return new ClubRef(club.id(), club.name(), round(club.rating()), base(club.rating()), leagueRef(club));
	}

	// How much of a club's distance from 1600 a player counts. 1 for the published snapshot (the club part is the club's
	// rating); set OPENELO_CLUB_WEIGHT=0.7 once a snapshot from the candidate formula is published.
	static final double CLUB_ANCHOR = 1600,
			CLUB_WEIGHT = Double.parseDouble(System.getenv().getOrDefault("OPENELO_CLUB_WEIGHT", "1"));

	static long base(double rating) {
		return round(CLUB_ANCHOR + CLUB_WEIGHT * (rating - CLUB_ANCHOR));
	}

	// The parts as published: whole points that add up to the rating (selection takes the rounding).
	public static List<Part> parts(Parts p, long total, String clubName) {
		long club = round(p.club()), goals = round(p.goals()), national = round(p.national()), absence = round(p.absence());
		long selection = total - club - goals - national - absence;
		String label = clubName == null || clubName.isBlank() ? "His club" : clubName;
		return List.of(
				new Part("club", club, label,
						"His club's rating after its last match" + (CLUB_WEIGHT < 1 ? ", counted at " + Math.round(CLUB_WEIGHT * 100) + "% of its distance from 1600" : "") + ". Every player starts from his team: OpenElo rates teams from results, then adjusts for each player."),
				new Part("selection", selection,
						selection >= 40 ? "Regular starter" : selection > -40 ? "In and out of the side" : "Mostly on the bench",
						"How often he is picked and starts, against what " + label + "'s 16 most-used players get on average."),
				new Part("goals", goals, "Goals and assists",
						"Goals and assists in his recent squads, per 90 minutes, with 5 scoreless matches added so a few lucky minutes can't carry it."),
				new Part("national", national, national != 0 ? "National-team call-ups" : "No national call-ups",
						"Being selected by a strong national team adds points; not being picked never takes any away."),
				new Part("absence", absence, absence <= -1 ? "Recent absence" : "No recent absence",
						absence <= -1 ? "Matches missed recently cost a little, recovered as he plays again."
								: "He has not missed matches recently."));
	}

	RankingRow rankingRow(Catalog c, Player p) {
		ClubRef club = clubRef(c, p.teamId());
		return new RankingRow(p.worldRank(), p.id(), p.name(), club.name(), club.id(), club.league().name(),
				club.league().id(), p.position(), p.age(), p.nation(), round(p.rating()), round(p.week()),
				round(p.season()), p.active());
	}

	public Rankings rankings(Catalog c, String league, String club, String position, boolean inactive, int offset,
			int limit) {
		List<RankingRow> rows = new ArrayList<>();
		int total = 0;
		for (Player p : c.players()) {
			if (!p.active() && !inactive) {
				continue;
			}
			RankingRow row = rankingRow(c, p);
			if ((league != null && !league.equals(row.leagueId())) || (club != null && !club.equals(row.clubId()))
					|| (position != null && !position.equalsIgnoreCase(row.position()))) {
				continue;
			}
			if (total >= offset && rows.size() < limit) {
				rows.add(row);
			}
			total++;
		}
		return new Rankings(iso(c.snapshot().asOf()), total, rows);
	}

	public Optional<PlayerPage> player(Catalog c, long numericId) {
		Player p = c.playersById().get(numericId);
		if (p == null) {
			return Optional.empty();
		}
		String data = CatalogLoader.schema(c.snapshot());
		LocalDate asOf = c.snapshot().asOf();
		record Point(LocalDate asOf, long team, double rating, Double clubRating, Long gameId, LocalDate date, Long home, Long away,
				Integer homeGoals, Integer awayGoals, Integer minutes, Integer goals, Integer assists, Integer starter,
				boolean listed) {
		}
		List<Point> points = jdbc.sql("""
				SELECT pr.as_of, pr.team_id, pr.rating, pr.team_rating, tm.game_id, g.date, g.home_team_id, g.away_team_id,
				       g.home_goals, g.away_goals, a.minutes, a.goals, a.assists, l.starter,
				       (a.player_id IS NOT NULL OR l.player_id IS NOT NULL)
				FROM rating.player_rating pr
				LEFT JOIN LATERAL (
				  SELECT game_id FROM rating.team_match tm
				  WHERE tm.snapshot_id = pr.snapshot_id AND tm.team_id = pr.team_id AND tm.date = pr.as_of - 1
				  ORDER BY game_id DESC LIMIT 1) tm ON true
				LEFT JOIN %1$s.game g ON g.game_id = tm.game_id
				LEFT JOIN %1$s.appearance a ON a.game_id = g.game_id AND a.player_id = pr.player_id
				LEFT JOIN %1$s.lineup l ON l.game_id = g.game_id AND l.player_id = pr.player_id
				WHERE pr.snapshot_id = :s AND pr.player_id = :p
				ORDER BY pr.as_of""".formatted(data)).param("s", c.snapshot().id()).param("p", numericId)
				.query((rs, i) -> new Point(rs.getObject(1, LocalDate.class), rs.getLong(2), rs.getDouble(3),
						(Double) rs.getObject(4), (Long) rs.getObject(5), rs.getObject(6, LocalDate.class),
						(Long) rs.getObject(7), (Long) rs.getObject(8), intOrNull(rs.getObject(9)),
						intOrNull(rs.getObject(10)), intOrNull(rs.getObject(11)), intOrNull(rs.getObject(12)),
						intOrNull(rs.getObject(13)), intOrNull(rs.getObject(14)), rs.getBoolean(15)))
				.list();

		List<HistoryPoint> history = new ArrayList<>();
		List<PlayerMatch> matches = new ArrayList<>();
		Long previous = null;
		for (Point pt : points) {
			long rating = round(pt.rating);
			Long clubRating = pt.clubRating == null ? null : round(pt.clubRating);
			if (pt.gameId != null && pt.date != null) {
				boolean home = pt.home != null && pt.home == pt.team;
				long opponent = home ? pt.away : pt.home;
				String opponentName = c.teamNames().getOrDefault(opponent, "?");
				matches.add(new PlayerMatch(iso(pt.date), opponentName, Slugs.id(opponentName, opponent), home,
						home ? pt.homeGoals : pt.awayGoals, home ? pt.awayGoals : pt.homeGoals, pt.listed,
						pt.starter != null && pt.starter == 1, pt.minutes == null ? 0 : pt.minutes,
						pt.goals == null ? 0 : pt.goals, pt.assists == null ? 0 : pt.assists,
						previous == null ? 0 : rating - previous, rating, clubRating));
				history.add(new HistoryPoint(iso(pt.date), rating, clubRating));
			}
			previous = rating;
		}
		long total = round(p.rating());
		ClubRef club = clubRef(c, p.teamId());
		List<Player> squad = c.squads().getOrDefault(p.teamId(), List.of());
		Rank rank = new Rank(p.worldRank(), c.activeCount(), p.positionRank(),
				c.playersPerPosition().getOrDefault(p.position(), 0), p.clubRank(), squad.size());
		List<Neighbour> neighbours = new ArrayList<>();
		int at = p.worldRank() - 1;
		// An inactive player has no rank, so no neighbours.
		int from = p.active() ? Math.max(0, at - 3) : 0;
		int to = p.active() ? Math.min(c.activeCount() - 1, at + 3) : -1;
		for (int i = from; i <= to; i++) {
			Player n = c.players().get(i);
			neighbours.add(new Neighbour(i + 1, n.id(), n.name(), clubRef(c, n.teamId()).name(), round(n.rating())));
		}
		String[] words = p.name().trim().split("\\s+");
		return Optional.of(new PlayerPage(p.id(), p.name(), words[words.length - 1], p.position(), p.age(), p.nation(),
				club, total, iso(asOf), c.snapshot().formula(), rank,
				new Change(round(p.lastMatch()), round(p.season())), parts(p.parts(), total, club.name()), history, matches,
				List.of(), neighbours, List.of(), p.active()));
	}

	private static Integer intOrNull(Object value) {
		return value == null ? null : ((Number) value).intValue();
	}

	public Optional<ClubPage> club(Catalog c, long numericId) {
		Club club = c.clubsById().get(numericId);
		if (club == null) {
			return Optional.empty();
		}
		String data = CatalogLoader.schema(c.snapshot());
		LocalDate asOf = c.snapshot().asOf();
		LocalDate from = asOf.minusDays(365);
		List<ClubHistoryPoint> history = new ArrayList<>();
		List<ClubMatch> matches = new ArrayList<>();
		jdbc.sql("""
				SELECT tm.date, tm.rating, tm.swing, g.home_team_id, g.away_team_id, g.home_goals, g.away_goals
				FROM rating.team_match tm JOIN %s.game g ON g.game_id = tm.game_id
				WHERE tm.snapshot_id = :s AND tm.team_id = :t AND tm.date >= :from AND tm.date < :asOf
				ORDER BY tm.date, tm.game_id""".formatted(data)).param("s", c.snapshot().id()).param("t", numericId)
				.param("from", Date.valueOf(from)).param("asOf", Date.valueOf(asOf)).query(rs -> {
					LocalDate date = rs.getObject(1, LocalDate.class);
					long after = round(rs.getDouble(2) + rs.getDouble(3));
					boolean home = rs.getLong(4) == numericId;
					long opponent = home ? rs.getLong(5) : rs.getLong(4);
					String name = c.teamNames().getOrDefault(opponent, "?");
					int hg = rs.getInt(6), ag = rs.getInt(7);
					history.add(new ClubHistoryPoint(iso(date), after));
					matches.add(new ClubMatch(iso(date), name, Slugs.id(name, opponent), home, home ? hg : ag,
							home ? ag : hg, round(rs.getDouble(3)), after));
				});
		Map<Long, Integer> starts = new HashMap<>();
		jdbc.sql("""
				SELECT l.player_id, count(*) FROM %1$s.lineup l JOIN %1$s.game g ON g.game_id = l.game_id
				WHERE l.team_id = :t AND l.starter = 1 AND g.date >= :season AND g.date < :asOf
				GROUP BY l.player_id""".formatted(data)).param("t", numericId)
				.param("season", Date.valueOf(c.seasonStart())).param("asOf", Date.valueOf(asOf))
				.query(rs -> {
					starts.put(rs.getLong(1), rs.getInt(2));
				});
		long clubRating = round(club.rating());
		List<SquadRow> squad = new ArrayList<>();
		for (Player p : c.squads().getOrDefault(numericId, List.of())) {
			long total = round(p.rating());
			squad.add(new SquadRow(p.id(), p.name(), p.position(), p.age(), total, total - clubRating,
					parts(p.parts(), total, club.name()), starts.getOrDefault(p.numericId(), 0), round(p.lastMatch())));
		}
		List<Club> sameLeague = c.clubsByLeague().getOrDefault(club.league().competitionId(), List.of(club));
		ClubRank rank = new ClubRank(club.worldRank(), c.clubs().size(), club.leagueRank(), sameLeague.size(),
				club.table(), club.points());
		return Optional.of(new ClubPage(club.id(), club.name(), clubRating, leagueRef(club), iso(asOf), rank,
				new Change(round(club.lastMatch()), round(club.season())), history, matches, squad));
	}

	public List<ClubRow> clubs(Catalog c, String league) {
		List<ClubRow> rows = new ArrayList<>();
		for (Club club : c.clubs()) {
			if (league == null || league.equals(club.league().id())) {
				rows.add(new ClubRow(club.id(), club.name(), round(club.rating()), leagueRef(club), club.worldRank(),
						round(club.week()), club.points()));
			}
		}
		return rows;
	}

	public Leagues leagues(Catalog c) {
		List<LeagueRow> rows = new ArrayList<>();
		for (var league : c.leagues()) {
			List<Club> members = c.clubsByLeague().getOrDefault(league.competitionId(), List.of());
			if (members.isEmpty()) {
				continue;
			}
			double mean = members.stream().mapToDouble(Club::rating).average().orElse(0);
			rows.add(new LeagueRow(league.id(), league.name(), league.country(), round(mean),
					members.stream().map(m -> new LeagueClub(m.id(), m.name(), round(m.rating()), round(m.week()),
							m.table(), m.points(), m.goalDifference())).toList()));
		}
		rows.sort(Comparator.comparingLong(LeagueRow::rating).reversed());
		return new Leagues(iso(c.snapshot().asOf()), rows);
	}

	public Week week(Catalog c) {
		// Movers come from the top of the ranking: a week's biggest jump anywhere is usually a
		// fringe player's first matches, not news.
		List<Player> byWeek = new ArrayList<>(c.players().subList(0, Math.min(MOVERS_FROM_TOP, c.players().size())));
		byWeek.sort(Comparator.comparingDouble(Player::week).reversed());
		List<Mover> risers = byWeek.stream().limit(5).map(p -> mover(c, p)).toList();
		List<Mover> fallers = byWeek.reversed().stream().limit(5).map(p -> mover(c, p)).toList();
		List<Mover> top = c.players().stream().limit(10).map(p -> mover(c, p)).toList();
		List<Club> clubsMoved = new ArrayList<>(c.clubs());
		clubsMoved.sort(Comparator.comparingDouble((Club k) -> Math.abs(k.week())).reversed());
		List<ClubMover> clubs = clubsMoved.stream().limit(5)
				.map(k -> new ClubMover(k.id(), k.name(), k.league().name(), round(k.rating()), round(k.week()))).toList();
		Story story = null;
		// The home story is a believable climb: up, not more than +100, and a player in the top 3,000.
		Player star = byWeek.stream().filter(x -> x.week() > 0.5 && round(x.week()) <= STORY_CAP && x.worldRank() <= STORY_RANK)
				.findFirst().orElse(null);
		if (star != null) {
			story = new Story(star.id(), star.name() + " climbs +" + round(star.week()) + " this week",
					"He is now rated " + round(star.rating()) + ", #" + star.worldRank() + " of " + c.activeCount() + ".");
		} else if (!c.players().isEmpty()) {
			Player first = c.players().get(0);
			story = new Story(first.id(), first.name() + " is the top-rated player", "Rated " + round(first.rating())
					+ ", playing for " + clubRef(c, first.teamId()).name() + ".");
		}
		return new Week(iso(c.snapshot().asOf()), matchday(c), risers, fallers, top, clubs, story);
	}

	private Mover mover(Catalog c, Player p) {
		ClubRef club = clubRef(c, p.teamId());
		return new Mover(p.id(), p.name(), club.name(), club.id(), round(p.rating()), round(p.week()));
	}

	// Matches played so far this season, as most clubs have them: the lower quartile of games played in each
	// league (a postponed game or two does not move it), then the median across leagues. The dataset's own
	// round numbers are not usable (every round was loaded as 1). Null before the season has two rounds.
	private Integer matchday(Catalog c) {
		if (c.leagues().isEmpty()) {
			return null;
		}
		String data = CatalogLoader.schema(c.snapshot());
		Map<String, Map<Long, Integer>> played = new HashMap<>();
		jdbc.sql("SELECT g.competition_id, g.home_team_id, g.away_team_id FROM " + data + ".game g JOIN " + data
				+ ".competition k ON k.competition_id = g.competition_id WHERE k.type = 'domestic_league' AND g.national = 0"
				+ " AND g.date >= :from AND g.date < :asOf").param("from", Date.valueOf(c.seasonStart()))
				.param("asOf", Date.valueOf(c.snapshot().asOf())).query(rs -> {
					Map<Long, Integer> m = played.computeIfAbsent(rs.getString(1), k -> new HashMap<>());
					m.merge(rs.getLong(2), 1, Integer::sum);
					m.merge(rs.getLong(3), 1, Integer::sum);
				});
		List<Integer> perLeague = new ArrayList<>();
		for (Map<Long, Integer> m : played.values()) {
			if (m.size() >= 3) {
				List<Integer> v = new ArrayList<>(m.values());
				v.sort(null);
				perLeague.add(v.get(v.size() / 4));
			}
		}
		if (perLeague.isEmpty()) {
			return null;
		}
		perLeague.sort(null);
		int day = perLeague.get(perLeague.size() / 2);
		return day >= 2 ? day : null;
	}

	public List<SearchHit> search(Catalog c, String query, int limit) {
		String q = Slugs.slug(query);
		if (q.isEmpty()) {
			return List.of();
		}
		List<SearchHit> clubs = new ArrayList<>();
		for (Club k : c.clubs()) {
			if (clubs.size() >= 4) {
				break;
			}
			if (k.id().contains(q)) {
				clubs.add(new SearchHit("club", k.id(), k.name(), k.league().name(), round(k.rating())));
			}
		}
		List<SearchHit> hits = new ArrayList<>(clubs);
		for (Player p : c.players()) {
			if (hits.size() >= limit) {
				break;
			}
			if (p.id().contains(q)) {
				hits.add(new SearchHit("player", p.id(), p.name(), clubRef(c, p.teamId()).name(), round(p.rating())));
			}
		}
		return hits.size() > limit ? hits.subList(0, limit) : hits;
	}
}

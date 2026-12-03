package com.openelo.rating.catalog;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.openelo.rating.catalog.Catalog.Club;
import com.openelo.rating.catalog.Catalog.League;
import com.openelo.rating.catalog.Catalog.Parts;
import com.openelo.rating.catalog.Catalog.Player;
import com.openelo.rating.catalog.Catalog.Snapshot;

// Loads the newest complete rating snapshot into memory and swaps it in whole. Checks for a newer
// one on a schedule; a failed load keeps serving the previous catalog.
@Component
public class CatalogLoader {

	private static final Logger log = LoggerFactory.getLogger(CatalogLoader.class);

	// Snapshots name the schema their match data lives in; only these may be put into SQL.
	static final Set<String> DATA_SCHEMAS = Set.of("research", "ingestion");

	static final int ACTIVE_CLUB_DAYS = 365;

	private final JdbcClient jdbc;

	private final AtomicReference<Catalog> current = new AtomicReference<>();

	public CatalogLoader(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public Optional<Catalog> current() {
		Catalog catalog = current.get();
		if (catalog == null) {
			refresh();
			catalog = current.get();
		}
		return Optional.ofNullable(catalog);
	}

	@Scheduled(fixedDelayString = "${openelo.catalog.refresh-ms}", initialDelay = 0)
	public synchronized void refresh() {
		try {
			Optional<Snapshot> newest = newestSnapshot();
			Catalog loaded = current.get();
			if (newest.isEmpty() || (loaded != null && loaded.snapshot().id() == newest.get().id())) {
				return;
			}
			long started = System.currentTimeMillis();
			Catalog catalog = load(newest.get());
			current.set(catalog);
			log.info("catalog: snapshot {} as of {}, {} players, {} clubs, loaded in {} ms", catalog.snapshot().id(),
					catalog.snapshot().asOf(), catalog.players().size(), catalog.clubs().size(),
					System.currentTimeMillis() - started);
		} catch (RuntimeException e) {
			log.warn("catalog: could not load the newest snapshot, keeping the previous one: {}", e.getMessage());
		}
	}

	Optional<Snapshot> newestSnapshot() {
		return jdbc.sql("""
				SELECT snapshot_id, as_of, formula, source, data_schema, newest_match, generated_at
				FROM rating.snapshot WHERE complete ORDER BY snapshot_id DESC LIMIT 1""")
				.query((rs, i) -> new Snapshot(rs.getLong(1), rs.getObject(2, LocalDate.class), rs.getString(3),
						rs.getString(4), rs.getString(5), rs.getObject(6, LocalDate.class),
						rs.getObject(7, OffsetDateTime.class)))
				.optional();
	}

	public static LocalDate seasonStart(LocalDate asOf) {
		int year = asOf.getMonthValue() >= 7 ? asOf.getYear() : asOf.getYear() - 1;
		return LocalDate.of(year, 7, 1);
	}

	public static String position(String researchPosition) {
		if (researchPosition == null) {
			return "Midfielder";
		}
		return switch (researchPosition) {
			case "Goalkeeper" -> "Goalkeeper";
			case "Defender" -> "Defender";
			case "Attack" -> "Forward";
			default -> "Midfielder";
		};
	}

	public static String schema(Snapshot snapshot) {
		if (!DATA_SCHEMAS.contains(snapshot.dataSchema())) {
			throw new IllegalStateException("snapshot " + snapshot.id() + " names an unknown data schema");
		}
		return snapshot.dataSchema();
	}

	Catalog load(Snapshot snapshot) {
		String data = schema(snapshot);
		LocalDate asOf = snapshot.asOf();
		LocalDate season = seasonStart(asOf);
		Map<String, Object> p = Map.of("s", snapshot.id(), "asOf", Date.valueOf(asOf), "weekAgo",
				Date.valueOf(asOf.minusDays(7)), "season", Date.valueOf(season), "active",
				Date.valueOf(asOf.minusDays(ACTIVE_CLUB_DAYS)));

		Map<Long, String> teamNames = new HashMap<>();
		Map<Long, String> teamLeague = new HashMap<>();
		jdbc.sql("SELECT team_id, name, domestic_competition_id FROM " + data + ".team").query(rs -> {
			teamNames.put(rs.getLong(1), rs.getString(2));
			if (rs.getString(3) != null) {
				teamLeague.put(rs.getLong(1), rs.getString(3));
			}
		});
		Map<String, League> leagues = new LinkedHashMap<>();
		jdbc.sql("SELECT competition_id, name, country FROM " + data
				+ ".competition WHERE type = 'domestic_league' ORDER BY competition_id").query(rs -> {
					String name = Slugs.title(rs.getString(2));
					String id = Slugs.slug(name) + "-" + Slugs.slug(rs.getString(1));
					leagues.put(rs.getString(1), new League(rs.getString(1), id, name,
							rs.getString(3) == null ? "" : rs.getString(3)));
				});

		List<Club> clubs = loadClubs(data, p, teamNames, teamLeague, leagues);
		Map<Long, Club> clubsById = new HashMap<>();
		clubs.forEach(c -> clubsById.put(c.numericId(), c));
		Map<String, List<Club>> clubsByLeague = new LinkedHashMap<>();
		for (Club c : clubs) {
			clubsByLeague.computeIfAbsent(c.league().competitionId(), k -> new ArrayList<>()).add(c);
		}

		List<Player> players = loadPlayers(data, p, asOf);
		Map<Long, Player> playersById = new HashMap<>();
		Map<String, Integer> perPosition = new HashMap<>();
		Map<Long, List<Player>> squads = new HashMap<>();
		for (Player pl : players) {
			playersById.put(pl.numericId(), pl);
			if (pl.active()) {
				perPosition.merge(pl.position(), 1, Integer::sum);
				squads.computeIfAbsent(pl.teamId(), k -> new ArrayList<>()).add(pl);
			}
		}
		List<League> usedLeagues = leagues.values().stream().filter(l -> clubsByLeague.containsKey(l.competitionId()))
				.toList();
		return new Catalog(snapshot, season, players, playersById, clubs, clubsById, usedLeagues, teamNames,
				perPosition, squads, clubsByLeague);
	}

	private List<Club> loadClubs(String data, Map<String, Object> p, Map<Long, String> teamNames,
			Map<Long, String> teamLeague, Map<String, League> leagues) {
		record Row(long id, double rating, double week, double season, double lastMatch) {
		}
		List<Row> rows = jdbc.sql("""
				WITH done AS (
				  SELECT team_id, game_id, date, rating, swing, rating + swing AS after
				  FROM rating.team_match WHERE snapshot_id = :s AND date < :asOf),
				now AS (SELECT DISTINCT ON (team_id) team_id, after, swing, date FROM done
				        ORDER BY team_id, date DESC, game_id DESC),
				wk AS (SELECT DISTINCT ON (team_id) team_id, after FROM done WHERE date < :weekAgo
				       ORDER BY team_id, date DESC, game_id DESC),
				sn AS (SELECT DISTINCT ON (team_id) team_id, rating FROM done WHERE date >= :season
				       ORDER BY team_id, date, game_id)
				SELECT n.team_id, n.after, n.after - coalesce(w.after, n.after), n.after - coalesce(s.rating, n.after), n.swing
				FROM now n JOIN %s.team t ON t.team_id = n.team_id AND t.kind = 'club'
				LEFT JOIN wk w ON w.team_id = n.team_id LEFT JOIN sn s ON s.team_id = n.team_id
				WHERE n.date >= :active
				ORDER BY n.after DESC, n.team_id""".formatted(data)).params(p)
				.query((rs, i) -> new Row(rs.getLong(1), rs.getDouble(2), rs.getDouble(3), rs.getDouble(4), rs.getDouble(5)))
				.list();

		// league tables of the current season: points and goal difference in league matches
		// A club belongs to the league it plays in this season (promoted and relegated clubs move);
		// before its first league match of the season, to its home league in the dataset.
		Map<Long, int[]> table = new HashMap<>();
		Map<Long, Map<String, Integer>> playedIn = new HashMap<>();
		jdbc.sql("""
				SELECT g.competition_id, g.home_team_id, g.away_team_id, g.home_goals, g.away_goals
				FROM %s.game g JOIN %s.competition c ON c.competition_id = g.competition_id
				WHERE c.type = 'domestic_league' AND g.national = 0 AND g.date >= :season AND g.date < :asOf"""
				.formatted(data, data)).params(p).query(rs -> {
					String competition = rs.getString(1);
					long home = rs.getLong(2), away = rs.getLong(3);
					int hg = rs.getInt(4), ag = rs.getInt(5);
					score(table.computeIfAbsent(home, k -> new int[2]), hg, ag);
					score(table.computeIfAbsent(away, k -> new int[2]), ag, hg);
					playedIn.computeIfAbsent(home, k -> new HashMap<>()).merge(competition, 1, Integer::sum);
					playedIn.computeIfAbsent(away, k -> new HashMap<>()).merge(competition, 1, Integer::sum);
				});
		// Once a league's season has started, a club that has not played in it has left it
		// (relegated to a division the data does not cover).
		Set<String> started = new java.util.HashSet<>();
		playedIn.values().forEach(counts -> started.addAll(counts.keySet()));
		Map<Long, String> leagueOf = new HashMap<>();
		teamLeague.forEach((team, league) -> {
			if (!started.contains(league)) {
				leagueOf.put(team, league);
			}
		});
		playedIn.forEach((team, counts) -> leagueOf.put(team,
				counts.entrySet().stream().max(Map.Entry.comparingByValue()).orElseThrow().getKey()));

		Map<String, List<Row>> byLeague = new HashMap<>();
		for (Row r : rows) {
			byLeague.computeIfAbsent(leagueOf.getOrDefault(r.id, ""), k -> new ArrayList<>()).add(r);
		}
		Map<Long, int[]> leagueRanks = new HashMap<>(); // [rank by rating, rank in the table]
		for (List<Row> members : byLeague.values()) {
			for (int i = 0; i < members.size(); i++) {
				leagueRanks.put(members.get(i).id, new int[] { i + 1, 0 });
			}
			List<Row> standings = new ArrayList<>(members);
			standings.sort(Comparator.<Row>comparingInt(r -> -table.getOrDefault(r.id, new int[2])[0])
					.thenComparingInt(r -> -table.getOrDefault(r.id, new int[2])[1]));
			for (int i = 0; i < standings.size(); i++) {
				leagueRanks.get(standings.get(i).id)[1] = i + 1;
			}
		}
		List<Club> clubs = new ArrayList<>(rows.size());
		for (int i = 0; i < rows.size(); i++) {
			Row r = rows.get(i);
			String name = teamNames.getOrDefault(r.id, Long.toString(r.id));
			League league = leagues.getOrDefault(leagueOf.getOrDefault(r.id, ""), Catalog.OTHER);
			int[] t = table.getOrDefault(r.id, new int[2]);
			int[] ranks = leagueRanks.get(r.id);
			clubs.add(new Club(r.id, Slugs.id(name, r.id), name, league, r.rating, r.week, r.season, r.lastMatch, t[0],
					t[1], i + 1, ranks[0], ranks[1]));
		}
		return clubs;
	}

	private static void score(int[] row, int goalsFor, int goalsAgainst) {
		row[0] += goalsFor > goalsAgainst ? 3 : goalsFor == goalsAgainst ? 1 : 0;
		row[1] += goalsFor - goalsAgainst;
	}

	private List<Player> loadPlayers(String data, Map<String, Object> p, LocalDate asOf) {
		record Row(long id, String name, String position, Integer age, String nation, long team, double rating,
				Parts parts, double week, double season, double lastMatch, boolean active) {
		}
		List<Row> rows = jdbc.sql("""
				WITH pts AS (
				  SELECT player_id, as_of, rating, lag(rating) OVER (PARTITION BY player_id ORDER BY as_of) AS prev
				  FROM rating.player_rating WHERE snapshot_id = :s AND as_of <= :asOf),
				changes AS (
				  SELECT player_id,
				         (array_agg(rating ORDER BY as_of DESC) FILTER (WHERE as_of <= :weekAgo))[1] AS week_ago,
				         (array_agg(coalesce(prev, rating) ORDER BY as_of) FILTER (WHERE as_of > :season))[1] AS season_start,
				         (array_agg(prev ORDER BY as_of DESC))[1] AS before_last
				  FROM pts GROUP BY player_id)
				SELECT r.player_id, pl.name, pl.position, pl.date_of_birth, pl.citizenship, r.team_id, r.rating,
				       r.club, r.selection, r.goals, r.national, r.absence,
				       r.rating - coalesce(c.week_ago, c.season_start, r.rating), r.rating - coalesce(c.season_start, r.rating),
				       r.rating - coalesce(c.before_last, r.rating), r.active
				FROM rating.player_rating r
				JOIN %s.player pl ON pl.player_id = r.player_id
				LEFT JOIN changes c ON c.player_id = r.player_id
				WHERE r.snapshot_id = :s AND r.as_of = :asOf
				ORDER BY r.rating DESC, r.player_id""".formatted(data)).params(p)
				.query((rs, i) -> new Row(rs.getLong(1), rs.getString(2), position(rs.getString(3)),
						age(rs.getString(4), asOf), rs.getString(5), rs.getLong(6), rs.getDouble(7), parts(rs), rs.getDouble(13),
						rs.getDouble(14), rs.getDouble(15), rs.getBoolean(16)))
				.list();
		Map<String, Integer> positionRank = new HashMap<>();
		Map<Long, Integer> clubRank = new HashMap<>();
		List<Player> players = new ArrayList<>(rows.size());
		// Active players first, ranked by rating; inactive ones after them with no rank (0).
		List<Row> ordered = new ArrayList<>(rows.stream().filter(r -> r.active).toList());
		int active = ordered.size();
		ordered.addAll(rows.stream().filter(r -> !r.active).toList());
		for (int i = 0; i < ordered.size(); i++) {
			Row r = ordered.get(i);
			String name = r.name == null ? Long.toString(r.id) : r.name;
			boolean isActive = i < active;
			players.add(new Player(r.id, Slugs.id(name, r.id), name, r.position, r.age, r.nation, r.team, r.rating,
					r.parts, r.week, r.season, r.lastMatch, isActive ? i + 1 : 0,
					isActive ? positionRank.merge(r.position, 1, Integer::sum) : 0,
					isActive ? clubRank.merge(r.team, 1, Integer::sum) : 0, isActive));
		}
		return players;
	}

	private static Parts parts(ResultSet rs) throws SQLException {
		return new Parts(rs.getDouble(8), rs.getDouble(9), rs.getDouble(10), rs.getDouble(11), rs.getDouble(12));
	}

	static Integer age(String dateOfBirth, LocalDate asOf) {
		if (dateOfBirth == null || dateOfBirth.length() < 10) {
			return null;
		}
		try {
			return Period.between(LocalDate.parse(dateOfBirth.substring(0, 10)), asOf).getYears();
		} catch (RuntimeException e) {
			return null;
		}
	}
}

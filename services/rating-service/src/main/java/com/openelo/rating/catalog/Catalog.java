package com.openelo.rating.catalog;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

// One published snapshot, held in memory: every active player and club with ratings, ranks and
// recent changes. Built by CatalogLoader; immutable once built, replaced whole when a newer
// snapshot is published, so a request never sees half of one snapshot and half of another.
public record Catalog(Snapshot snapshot, LocalDate seasonStart, List<Player> players, Map<Long, Player> playersById,
		List<Club> clubs, Map<Long, Club> clubsById, List<League> leagues, Map<Long, String> teamNames,
		Map<String, Integer> playersPerPosition, Map<Long, List<Player>> squads, Map<String, List<Club>> clubsByLeague) {

	public record Snapshot(long id, LocalDate asOf, String formula, String source, String dataSchema,
			LocalDate newestMatch, OffsetDateTime generatedAt) {
	}

	public record League(String competitionId, String id, String name, String country) {
	}

	public record Parts(double club, double selection, double goals, double national, double absence) {
	}

	public record Player(long numericId, String id, String name, String position, Integer age, String nation,
			long teamId, double rating, Parts parts, double week, double season, double lastMatch,
			int worldRank, int positionRank, int clubRank, boolean active) {
	}

	// Players with no squad listing in the last 365 days are published but inactive: they have no rank,
	// are not in squads and earn no dividend. players() lists the active ones (ranked) first.
	public int activeCount() {
		return playersPerPosition.values().stream().mapToInt(Integer::intValue).sum();
	}

	public record Club(long numericId, String id, String name, League league, double rating, double week, double season,
			double lastMatch, int points, int goalDifference, int worldRank, int leagueRank, int table) {
	}

	public static final League OTHER = new League("", "other", "Other", "");
}

package com.openelo.rating.web;

import java.util.List;

// Response shapes: the site's data contract (frontend/web/site/README.md, "Data contract").
// Ratings are whole points; dates are ISO strings.
public final class Views {

	private Views() {
	}

	public record Meta(String asOf, String formula, String source, boolean mock, String newestMatch, String generatedAt,
			long snapshot, int players, int clubs, int inactive) {
	}

	public record LeagueRef(String id, String name) {
	}

	// base: the club as the formula counts it for a player (1600 plus 70% of the gap to 1600), the number his page uses
	public record ClubRef(String id, String name, long rating, long base, LeagueRef league) {
	}

	public record Part(String key, long value, String label, String explain) {
	}

	public record Rank(int world, int worldOf, int position, int positionOf, int club, int clubOf) {
	}

	public record Change(long lastMatch, long season) {
	}

	public record HistoryPoint(String date, long rating, Long clubRating) {
	}

	public record PlayerMatch(String date, String opponent, String opponentId, boolean home, int goalsFor,
			int goalsAgainst, boolean listed, boolean started, int minutes, int goals, int assists, long change,
			long rating, Long clubRating) {
	}

	public record Neighbour(int rank, String id, String name, String club, long rating) {
	}

	public record PlayerPage(String id, String name, String shortName, String position, Integer age, String nation,
			ClubRef club, long rating, String asOf, String formula, Rank rank, Change change, List<Part> parts,
			List<HistoryPoint> history, List<PlayerMatch> matches, List<Object> moments, List<Neighbour> neighbours,
			List<String> rumours, boolean active) {
	}

	public record RankingRow(int rank, String id, String name, String club, String clubId, String league,
			String leagueId, String position, Integer age, String nation, long rating, long week, long season,
			boolean active) {
	}

	public record Rankings(String asOf, int total, List<RankingRow> players) {
	}

	public record ClubRank(int world, int worldOf, int league, int leagueOf, int table, int points) {
	}

	public record ClubHistoryPoint(String date, long rating) {
	}

	public record ClubMatch(String date, String opponent, String opponentId, boolean home, int goalsFor,
			int goalsAgainst, long change, long rating) {
	}

	public record SquadRow(String id, String name, String position, Integer age, long rating, long gap,
			List<Part> parts, int starts, long lastMatch) {
	}

	public record ClubPage(String id, String name, long rating, LeagueRef league, String asOf, ClubRank rank,
			Change change, List<ClubHistoryPoint> history, List<ClubMatch> matches, List<SquadRow> squad) {
	}

	public record ClubRow(String id, String name, long rating, LeagueRef league, int rank, long week, int points) {
	}

	public record LeagueClub(String id, String name, long rating, long week, int table, int points, int gd) {
	}

	public record LeagueRow(String id, String name, String country, long rating, List<LeagueClub> clubs) {
	}

	public record Leagues(String asOf, List<LeagueRow> leagues) {
	}

	public record Mover(String id, String name, String club, String clubId, long rating, long change) {
	}

	public record ClubMover(String id, String name, String note, long rating, long change) {
	}

	public record Story(String playerId, String title, String text) {
	}

	public record Week(String asOf, Integer matchday, List<Mover> risers, List<Mover> fallers, List<Mover> top,
			List<ClubMover> clubs, Story story) {
	}

	public record SearchHit(String kind, String id, String name, String detail, long rating) {
	}
}

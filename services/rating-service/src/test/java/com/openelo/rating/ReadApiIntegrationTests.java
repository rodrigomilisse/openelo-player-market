package com.openelo.rating;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

// End to end over a real Postgres: loads fixture.sql (it drops and recreates schemas research and
// rating), starts the service on it and checks every endpoint against hand-computed values.
// Needs a throwaway database: RATING_TEST_DATABASE_URL=jdbc:postgresql://localhost:5432/rating_test
@EnabledIfEnvironmentVariable(named = "RATING_TEST_DATABASE_URL", matches = ".+")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ReadApiIntegrationTests {

	private static final String URL = System.getenv("RATING_TEST_DATABASE_URL");

	private static final String USER = System.getenv().getOrDefault("RATING_TEST_DATABASE_USER", "market");

	private static final String PASSWORD = System.getenv().getOrDefault("RATING_TEST_DATABASE_PASSWORD", "market");

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final HttpClient http = HttpClient.newHttpClient();

	@LocalServerPort
	int port;

	@DynamicPropertySource
	static void database(DynamicPropertyRegistry registry) {
		registry.add("spring.datasource.url", () -> URL);
		registry.add("spring.datasource.username", () -> USER);
		registry.add("spring.datasource.password", () -> PASSWORD);
	}

	@BeforeAll
	static void loadFixture() throws SQLException, IOException {
		String sql = new String(ReadApiIntegrationTests.class.getResourceAsStream("/fixture.sql").readAllBytes(),
				StandardCharsets.UTF_8);
		try (Connection conn = DriverManager.getConnection(URL, USER, PASSWORD); Statement st = conn.createStatement()) {
			st.execute(sql);
		}
	}

	private HttpResponse<String> get(String path) throws Exception {
		return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(),
				HttpResponse.BodyHandlers.ofString());
	}

	private JsonNode json(String path) throws Exception {
		HttpResponse<String> response = get(path);
		assertEquals(200, response.statusCode(), path + ": " + response.body());
		return JSON.readTree(response.body());
	}

	@Test
	void metaSaysResearchNeverReal() throws Exception {
		JsonNode meta = json("/meta");
		assertEquals("2026-11-20", meta.get("asOf").asString());
		assertEquals("research", meta.get("source").asString());
		assertEquals(3, meta.get("players").asInt());
		assertEquals(3, meta.get("clubs").asInt());
	}

	@Test
	void rankingsAreOrderedWithChanges() throws Exception {
		JsonNode r = json("/players");
		assertEquals(3, r.get("total").asInt());
		JsonNode first = r.get("players").get(0);
		assertEquals("bukayo-saka-10", first.get("id").asString());
		assertEquals(2004, first.get("rating").asLong());
		assertEquals("arsenal-fc-1", first.get("clubId").asString());
		assertEquals("premier-league-gb1", first.get("leagueId").asString());
		assertEquals("Forward", first.get("position").asString());
		assertEquals(25, first.get("age").asInt());
		assertEquals(4, first.get("season").asLong());
		JsonNode palmer = r.get("players").get(2);
		assertEquals("cole-palmer-20", palmer.get("id").asString());
		assertEquals(25, palmer.get("week").asLong());
		assertEquals(1, json("/players?club=chelsea-fc-2").get("total").asInt());
		assertEquals(2, json("/players?position=forward").get("total").asInt());
		assertEquals(1, json("/players?limit=1&offset=1").get("players").size());
	}

	@Test
	void inactivePlayersAreHiddenUnlessAskedForAndHaveNoRank() throws Exception {
		// "Old Legend" is rated 2100 (above everyone) but has no listing in the active window.
		assertEquals(1, json("/meta").get("inactive").asInt());
		JsonNode all = json("/players?inactive=true");
		assertEquals(4, all.get("total").asInt());
		JsonNode legend = all.get("players").get(3);                       // inactive players come after the ranked ones
		assertEquals("old-legend-40", legend.get("id").asString());
		assertEquals(false, legend.get("active").asBoolean());
		assertEquals(0, legend.get("rank").asInt());
		JsonNode first = json("/players").get("players").get(0);
		assertEquals("bukayo-saka-10", first.get("id").asString());       // his rating does not top the default list
		assertEquals(true, first.get("active").asBoolean());
		assertEquals(1, first.get("rank").asInt());
		JsonNode page = json("/players/old-legend-40");
		assertEquals(false, page.get("active").asBoolean());
		assertEquals(0, page.get("rank").get("world").asInt());
		assertEquals(0, page.get("neighbours").size());
		// he is not in his club's squad either
		for (JsonNode member : json("/clubs/liverpool-fc-3").get("squad")) {
			assertNotEquals("old-legend-40", member.get("id").asString());
		}
	}

	@Test
	void playerPageHasPartsHistoryAndMatches() throws Exception {
		JsonNode p = json("/players/bukayo-saka-10");
		assertEquals(2004, p.get("rating").asLong());
		long sum = 0;
		for (JsonNode part : p.get("parts")) {
			sum += part.get("value").asLong();
		}
		assertEquals(2004, sum, "parts add up to the rating");
		assertEquals(52, p.get("parts").get(1).get("value").asLong(), "selection takes the rounding");
		assertEquals(1, p.get("rank").get("world").asInt());
		assertEquals(1, p.get("rank").get("club").asInt());
		JsonNode matches = p.get("matches");
		assertEquals(2, matches.size());
		JsonNode chelsea = matches.get(0);
		assertEquals("2026-11-01", chelsea.get("date").asString());
		assertEquals("Chelsea FC", chelsea.get("opponent").asString());
		assertTrue(chelsea.get("home").asBoolean());
		assertEquals(2, chelsea.get("goalsFor").asInt());
		assertEquals(1, chelsea.get("goalsAgainst").asInt());
		assertTrue(chelsea.get("started").asBoolean());
		assertEquals(1, chelsea.get("goals").asInt());
		JsonNode liverpool = matches.get(1);
		assertEquals(false, liverpool.get("home").asBoolean());
		assertEquals(75, liverpool.get("minutes").asInt());
		assertEquals(1, liverpool.get("assists").asInt());
		assertEquals(4, liverpool.get("change").asLong());
		assertEquals(2, p.get("history").size());
		assertEquals("arsenal-fc-1", p.get("club").get("id").asString());
		assertEquals(1915, p.get("club").get("rating").asLong());
		assertEquals(1915, p.get("club").get("base").asLong());
	}

	@Test
	void anyNameWorksWithTheRightNumber() throws Exception {
		assertEquals("bukayo-saka-10", json("/players/whatever-10").get("id").asString());
		assertEquals(404, get("/players/nobody-999").statusCode());
		assertEquals(404, get("/players/no-number").statusCode());
	}

	@Test
	void clubPageHasTableSquadAndMatches() throws Exception {
		JsonNode c = json("/clubs/arsenal-fc-1");
		assertEquals(1915, c.get("rating").asLong());
		assertEquals(2, c.get("rank").get("world").asInt());
		assertEquals(1, c.get("rank").get("table").asInt());
		assertEquals(4, c.get("rank").get("points").asInt());
		assertEquals(2, c.get("matches").size());
		assertEquals(12, c.get("matches").get(0).get("change").asLong());
		assertEquals("bukayo-saka-10", c.get("squad").get(0).get("id").asString());
		assertEquals(89, c.get("squad").get(0).get("gap").asLong());
		assertEquals(2, c.get("squad").get(0).get("starts").asInt());
	}

	@Test
	void clubsLeaguesWeekAndSearch() throws Exception {
		JsonNode clubs = json("/clubs");
		assertEquals("liverpool-fc-3", clubs.get(0).get("id").asString());
		assertEquals(15, clubs.get(2).get("week").asLong());
		JsonNode leagues = json("/leagues").get("leagues");
		assertEquals(1, leagues.size());
		assertEquals("Premier League", leagues.get(0).get("name").asString());
		assertEquals(1910, leagues.get(0).get("rating").asLong());
		JsonNode week = json("/week");
		assertEquals("cole-palmer-20", week.get("risers").get(0).get("id").asString());
		assertEquals("mohamed-salah-30", week.get("fallers").get(0).get("id").asString());
		// matchday counts games played this season (each of the three clubs has played two), not the dataset's round labels
		assertEquals(2, week.get("matchday").asInt());
		assertTrue(week.get("story").get("title").asString().contains("climbs +"));
		JsonNode hits = json("/search?q=sak");
		assertEquals(1, hits.size());
		assertEquals("player", hits.get(0).get("kind").asString());
		assertEquals("club", json("/search?q=liverpool").get(0).get("kind").asString());
	}

	@Test
	void corsAllowsTheSiteToRead() throws Exception {
		HttpResponse<String> response = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/meta"))
				.header("Origin", "http://localhost:8000").build(), HttpResponse.BodyHandlers.ofString());
		assertEquals("http://localhost:8000", response.headers().firstValue("Access-Control-Allow-Origin").orElse(""));
	}
}

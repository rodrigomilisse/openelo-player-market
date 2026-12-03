package com.openelo.rating.catalog;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.openelo.rating.catalog.Catalog.Parts;
import com.openelo.rating.catalog.Catalog.Snapshot;
import com.openelo.rating.web.Pages;
import com.openelo.rating.web.Views.Part;

class CatalogRulesTests {

	@Test
	void slugsAreAsciiAndKeepTheNumber() {
		assertEquals("ivan-perisic-42", Slugs.id("Ivan Perišić", 42));
		assertEquals("1-fc-koln-3", Slugs.id("1.FC Köln", 3));
		assertEquals("7", Slugs.id("", 7));
		assertEquals(42L, Slugs.numericId("ivan-perisic-42").getAsLong());
		assertEquals(42L, Slugs.numericId("42").getAsLong());
		assertTrue(Slugs.numericId("ivan-perisic").isEmpty());
		assertTrue(Slugs.numericId(null).isEmpty());
		assertEquals("Premier League", Slugs.title("premier-league"));
	}

	@Test
	void seasonStartsInJuly() {
		assertEquals(LocalDate.of(2026, 7, 1), CatalogLoader.seasonStart(LocalDate.of(2026, 11, 25)));
		assertEquals(LocalDate.of(2025, 7, 1), CatalogLoader.seasonStart(LocalDate.of(2026, 3, 1)));
		assertEquals(LocalDate.of(2026, 7, 1), CatalogLoader.seasonStart(LocalDate.of(2026, 7, 1)));
	}

	@Test
	void positionsMapToTheSitesFour() {
		assertEquals("Forward", CatalogLoader.position("Attack"));
		assertEquals("Midfielder", CatalogLoader.position("Midfield"));
		assertEquals("Midfielder", CatalogLoader.position("Missing"));
		assertEquals("Midfielder", CatalogLoader.position(null));
		assertEquals("Goalkeeper", CatalogLoader.position("Goalkeeper"));
	}

	@Test
	void ageFromBirthDate() {
		assertEquals(25, CatalogLoader.age("2001-09-05", LocalDate.of(2026, 11, 25)));
		assertEquals(24, CatalogLoader.age("2001-11-26 00:00:00", LocalDate.of(2026, 11, 25)));
		assertNull(CatalogLoader.age(null, LocalDate.of(2026, 11, 25)));
		assertNull(CatalogLoader.age("unknown", LocalDate.of(2026, 11, 25)));
	}

	@Test
	void partsAlwaysAddUpToTheRating() {
		List<Part> parts = Pages.parts(new Parts(1915.4, 51.6, 29.4, 10.3, -2.6), 2004, "Arsenal FC");
		assertEquals(2004, parts.stream().mapToLong(Part::value).sum());
		assertEquals(List.of("club", "selection", "goals", "national", "absence"),
				parts.stream().map(Part::key).toList());
		assertEquals("Recent absence", parts.get(4).label());
	}

	@Test
	void onlyKnownDataSchemasReachSql() {
		Snapshot bad = new Snapshot(1, LocalDate.now(), "f", "research", "public; DROP TABLE x", LocalDate.now(), null);
		assertThrows(IllegalStateException.class, () -> CatalogLoader.schema(bad));
		Snapshot good = new Snapshot(1, LocalDate.now(), "f", "research", "research", LocalDate.now(), null);
		assertEquals("research", CatalogLoader.schema(good));
	}
}

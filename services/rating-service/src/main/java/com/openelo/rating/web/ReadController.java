package com.openelo.rating.web;

import java.util.List;
import java.util.concurrent.TimeUnit;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.openelo.rating.catalog.Catalog;
import com.openelo.rating.catalog.CatalogLoader;
import com.openelo.rating.catalog.Slugs;
import com.openelo.rating.web.Views.*;

// The public read API: everything the site shows about ratings. No auth, GET only. Ids are the
// public slug ids ("<name>-<number>"); only the trailing number is used to find the record.
@RestController
class ReadController {

	// Ratings change once a day; a few minutes of caching in browsers and at the edge is safe.
	private static final CacheControl CACHE = CacheControl.maxAge(5, TimeUnit.MINUTES).cachePublic();

	private static final int MAX_LIMIT = 50_000;

	private final CatalogLoader catalogs;

	private final Pages pages;

	ReadController(CatalogLoader catalogs, Pages pages) {
		this.catalogs = catalogs;
		this.pages = pages;
	}

	private Catalog catalog() {
		return catalogs.current().orElseThrow(() -> new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
				"No rating snapshot has been published yet"));
	}

	private static <T> ResponseEntity<T> ok(T body) {
		return ResponseEntity.ok().cacheControl(CACHE).body(body);
	}

	private static long numericId(String id) {
		return Slugs.numericId(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
	}

	@GetMapping("/meta")
	ResponseEntity<Meta> meta() {
		return ok(pages.meta(catalog()));
	}

	@GetMapping("/players")
	ResponseEntity<Rankings> players(@RequestParam(required = false) String league,
			@RequestParam(required = false) String club, @RequestParam(required = false) String position,
			@RequestParam(defaultValue = "false") boolean inactive, @RequestParam(defaultValue = "0") int offset, @RequestParam(defaultValue = "" + MAX_LIMIT) int limit) {
		if (offset < 0 || limit < 1 || limit > MAX_LIMIT) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "offset >= 0, 1 <= limit <= " + MAX_LIMIT);
		}
		return ok(pages.rankings(catalog(), league, club, position, inactive, offset, limit));
	}

	@GetMapping("/players/{id}")
	ResponseEntity<PlayerPage> player(@PathVariable String id) {
		return ok(pages.player(catalog(), numericId(id))
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such player")));
	}

	@GetMapping("/clubs")
	ResponseEntity<List<ClubRow>> clubs(@RequestParam(required = false) String league) {
		return ok(pages.clubs(catalog(), league));
	}

	@GetMapping("/clubs/{id}")
	ResponseEntity<ClubPage> club(@PathVariable String id) {
		return ok(pages.club(catalog(), numericId(id))
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such club")));
	}

	@GetMapping("/leagues")
	ResponseEntity<Leagues> leagues() {
		return ok(pages.leagues(catalog()));
	}

	@GetMapping("/week")
	ResponseEntity<Week> week() {
		return ok(pages.week(catalog()));
	}

	@GetMapping("/search")
	ResponseEntity<List<SearchHit>> search(@RequestParam("q") String query,
			@RequestParam(defaultValue = "8") int limit) {
		if (limit < 1 || limit > 50) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "1 <= limit <= 50");
		}
		return ok(pages.search(catalog(), query, limit));
	}
}

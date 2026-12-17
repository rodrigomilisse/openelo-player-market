package com.openelo.market.projection;

import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.openelo.market.pricing.MarketValue;
import com.openelo.market.pricing.Quoter;
import com.openelo.market.projection.MarketReads.*;

// The market's read endpoints for the site (ADR-0021 A1.4, A1.6, A1.7). Amounts are ledger units
// (GET market/config says how many make a credit). Per-user endpoints take the user id in the path
// until authentication exists; ADR-0022 replaces it with the signed-in user (GET me/...).
@RestController
class MarketReadController {

	private static final Set<String> ORDER_STATUSES = Set.of("open", "filled", "cancelled", "all");

	private final MarketReads reads;

	private final Quoter quoter;

	private final Clock clock;

	private final MarketValue marketValue;

	MarketReadController(MarketReads reads, Quoter quoter, Clock clock, MarketValue marketValue) {
		this.marketValue = marketValue;
		this.reads = reads;
		this.quoter = quoter;
		this.clock = clock;
	}

	private UUID share(UUID shareId) {
		if (!reads.shareExists(shareId)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such share");
		}
		return shareId;
	}

	private UUID user(UUID userId) {
		if (!reads.userExists(userId)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such user");
		}
		return userId;
	}

	private static void positive(long amount, String name) {
		if (amount < 1) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, name + " must be at least 1");
		}
	}

	@GetMapping("market/config")
	Map<String, Object> config() {
		return Map.of("creditUnit", Quoter.CREDIT_UNIT, "tick", quoter.getTick(), "firstMintPrice", reads.firstMintPrice(),
				"valuePerUnit", marketValue.valuePerUnit(), "totalValue", marketValue.totalValue(),
				"floorValue", marketValue.value(MarketValue.FLOOR_PRICE));
	}

	@GetMapping("market/shares")
	List<ShareRow> shares(@RequestParam(required = false) List<String> playerId) {
		return reads.shares(playerId);
	}

	@GetMapping("market/players/{playerId}/share")
	Map<String, UUID> shareOfPlayer(@PathVariable String playerId) {
		return Map.of("shareId", reads.shareOfPlayer(playerId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Player not listed")));
	}

	@GetMapping("market/shares/{shareId}/book")
	Book book(@PathVariable UUID shareId, @RequestParam(defaultValue = "10") int depth) {
		if (depth < 1 || depth > 100) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "1 <= depth <= 100");
		}
		return reads.book(share(shareId), depth);
	}

	@GetMapping("market/shares/{shareId}/prices")
	List<PricePoint> prices(@PathVariable UUID shareId, @RequestParam(defaultValue = "30") int days,
			@RequestParam(defaultValue = "500") int limit) {
		if (days < 1 || days > 3650 || limit < 1 || limit > 5000) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "1 <= days <= 3650, 1 <= limit <= 5000");
		}
		return reads.prices(share(shareId), clock.instant().minus(Duration.ofDays(days)), limit);
	}

	// ADR-0016 decision 8: the side and the amount are query parameters.
	@GetMapping("curve/shares/{shareId}/quote")
	Object quote(@PathVariable UUID shareId, @RequestParam String side, @RequestParam long amount) {
		positive(amount, "amount");
		try {
			return switch (side.toUpperCase()) {
				case "BUY", "MINT" -> reads.quoteMint(share(shareId), amount);
				case "SELL", "REDEEM" -> throw new ResponseStatusException(HttpStatus.GONE,
						"Shares cannot be redeemed. Sell to another trader's bid (see the book).");
				default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "side is BUY");
			};
		} catch (IllegalArgumentException e) {
			throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT, e.getMessage());
		}
	}

	// Single pool per share today; reads the active pool once rollover (ADR-0015) exists.
	@GetMapping("curve/shares/{shareId}/supply")
	Map<String, Long> supply(@PathVariable UUID shareId) {
		return Map.of("supply", reads.supply(share(shareId)));
	}

	@GetMapping("users/{userId}/orders")
	List<OrderRow> orders(@PathVariable UUID userId, @RequestParam(defaultValue = "open") String status,
			@RequestParam(defaultValue = "100") int limit) {
		if (!ORDER_STATUSES.contains(status) || limit < 1 || limit > 1000) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "status open|filled|cancelled|all, 1 <= limit <= 1000");
		}
		return reads.orders(user(userId), status, limit);
	}

	@GetMapping("users/{userId}/activity")
	List<ActivityRow> activity(@PathVariable UUID userId) {
		return reads.activity(user(userId)).reversed();
	}

	@GetMapping("users/{userId}/positions")
	List<Position> positions(@PathVariable UUID userId) {
		return reads.positions(user(userId));
	}

	@GetMapping("users/{userId}/watchlist")
	List<String> watchlist(@PathVariable UUID userId) {
		return reads.watchlist(user(userId));
	}

	@PutMapping("users/{userId}/watchlist/{playerId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void watch(@PathVariable UUID userId, @PathVariable String playerId) {
		if (playerId.isBlank() || playerId.length() > 200) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "playerId is 1 to 200 characters");
		}
		reads.watch(user(userId), playerId, clock.instant());
	}

	@DeleteMapping("users/{userId}/watchlist/{playerId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void unwatch(@PathVariable UUID userId, @PathVariable String playerId) {
		reads.unwatch(user(userId), playerId);
	}
}

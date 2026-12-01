package com.openelo.market.trading.curve;

import com.openelo.market.pricing.ShareService;
import com.openelo.market.user.IUser;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;

@RestController
@RequestMapping("curve")
public class CurveVenueController {

	CurveVenue curveVenue;

	ShareService shareService;

	CurveVenueController(CurveVenue curveVenue, ShareService shareService) {
		this.curveVenue = curveVenue;
		this.shareService = shareService;
	}

	record CurveRequest(Id<IUser> userId, long shareAmount, Id<IAsset> playerShare) {
	}

	record ShareResponse(Id<IAsset> shareId) {
	}

	record ListRequest(String playerId) {
	}

	// With a playerId the share is that player's, listed once (ADR-0021 A1.1); without one, a bare
	// share as before (tests and the dev script).
	@PostMapping("shares")
	@ResponseStatus(HttpStatus.CREATED)
	public ShareResponse list(@RequestBody(required = false) ListRequest request) {
		if (request != null && request.playerId() != null && !request.playerId().isBlank()) {
			return new ShareResponse(shareService.listShare(request.playerId().trim()));
		}
		return new ShareResponse(shareService.listShare());
	}

	@PostMapping("mint")
	@ResponseStatus(HttpStatus.CREATED)
	public void mint(@RequestBody CurveRequest request) {
		// TODO validate args
		curveVenue.mint(request.userId, request.shareAmount, request.playerShare);
	}

	@PostMapping("redeem")
	@ResponseStatus(HttpStatus.CREATED)
	public void redeem(@RequestBody CurveRequest request) {
		// TODO validate args
		curveVenue.redeem(request.userId, request.shareAmount, request.playerShare);
	}


}

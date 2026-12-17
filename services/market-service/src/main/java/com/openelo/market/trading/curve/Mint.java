package com.openelo.market.trading.curve;

import com.openelo.market.common.IAsset;
import com.openelo.market.common.Id;
import com.openelo.market.ledger.IAccount;
import com.openelo.market.ledger.Posting;
import com.openelo.market.pricing.Quote;
import com.openelo.market.pricing.ShareService;
import java.util.ArrayList;
import java.util.UUID;

import com.openelo.market.trading.ATransaction;
import com.openelo.market.trading.Platform;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "mints")
public class Mint extends ATransaction<Mint> {

	// ADR-0023: the player and the base credits paid, so the money in each player can be summed
	private UUID shareId;

	private long baseCredits;

	protected Mint() {

	}

	public Mint(ShareService shareService, Platform platform, Id<IAccount> userAccount, long shareAmount, Id<IAsset> playerShare,
			Quote quote) {

		this.postings = new ArrayList<>(4);
		this.shareId = playerShare.value();
		this.baseCredits = quote.backing();

		// The share's own account issues the shares (its share balance is minus the supply). The credits
		// all go to the dividend pool: with no redemption (ADR-0021) nothing would ever pay them out of the
		// share's account, so keeping the base price there took it out of the market for good (ADR-0023).
		Id<IAccount> shareAccount = shareService.getPoolAccountId(playerShare);
		Posting backingToPool = new Posting(userAccount, platform.getPoolAccountId(), quote.backing(),
				platform.getCreditsId());
		Posting revenueToPool = new Posting(userAccount, platform.getPoolAccountId(), quote.revenue(),
				platform.getCreditsId());
		Posting sharesToUser = new Posting(shareAccount, userAccount, shareAmount, playerShare);

		this.postings.add(backingToPool);
		this.postings.add(revenueToPool);
		this.postings.add(sharesToUser);
	}
}

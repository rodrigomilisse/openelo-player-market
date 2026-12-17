import { href } from '../lib/router';
export function About() {
  return (
    <div className="page narrow">
      <div className="head"><div><h1>How it works</h1><p className="sub">OpenElo rates teams from their results, then every player from his team’s rating and what he adds himself. It uses nothing but match results and minutes played, and anyone can recompute it.</p></div></div>
      <div className="prose">
        <h2>From results to a player’s number</h2>
        <p><strong>Rate the teams.</strong> After every match both teams’ ratings move by how surprising the result was: beating a stronger side earns more than beating a weaker one, and a bigger margin counts a little more. Clubs from different leagues meet in European competitions, which puts every league on one scale.</p>
        <p><strong>Start each player from his club.</strong> A player’s rating begins with his club’s current rating. Move to a stronger club and that part rises the moment he plays for it.</p>
        <p><strong>Add how often he plays.</strong> Over his last 50 matchday squads, compared with his club’s 16 most-used players: each share point is worth 4 rating points.</p>
        <p><strong>Add goals and assists.</strong> 100 points per goal or assist per 90 minutes, over the same squads, counted as if he had played 5 more matches without scoring.</p>
        <p><strong>Add national-team selection.</strong> Being picked by a strong national team adds points. Not being picked changes nothing.</p>
        <p><strong>Subtract recent absence.</strong> Each match missed while at the club costs a little, up to a cap, and it comes back as he plays again.</p>
        <h2>Check it yourself</h2>
        <p>The formula, its constants and the code are public. Every published rating carries the version of the formula that produced it, and a version is never changed after it is published. OpenElo never uses scouts’ opinions, fan votes, transfer fees, market values, betting odds or trading on this site.</p>
        <h2>The market</h2>
        <p>Fans hold shares in players. Every day one pool pays the whole market, split by each player’s rating, never by his price, so payouts can’t inflate themselves. Prices are set by fans trading and by a public curve that always sells new shares. Shares have no end date and are never bought back: you sell to fans who are bidding. Nobody, including us, picks a price. <strong>A share’s price is not a claim on any real transfer fee.</strong> The market isn’t open yet; this preview runs on play credits. <a className="link" href={href.portfolio}>Try it in your portfolio</a>.</p>
        <h2>Questions</h2>
        <details className="q"><summary>Why is a squad player rated far below his team-mates?</summary><p>Because he rarely starts. The selection part compares how often he plays with his club’s regulars.</p></details>
        <details className="q"><summary>Why did my player drop when he was injured?</summary><p>Missed matches cost a little each, and his club may have lost without him. Both recover as he plays again.</p></details>
        <details className="q"><summary>Two players always play together. How are they told apart?</summary><p>Only by what separates them: one missing a match, a different role for their country, a transfer. If nothing ever separates them, their ratings move together.</p></details>
        <details className="q"><summary>Is a rating a valuation?</summary><p>No. It measures how a player’s teams do and how much he plays, scores and gets picked. It is not a transfer fee or a market value.</p></details>
        <h2>About OpenElo</h2>
        <p>Player ratings today are opinions: scouts, votes, fantasy points, transfer fees. They can’t be checked and they disagree. OpenElo takes the idea that already works for teams and chess players and applies it to footballers using only what is public: who won, who played, for how long.</p>
        <h2 id="terms" style={{ scrollMarginTop: 80 }}>Terms and privacy (draft)</h2>
        <p>This is a preview: the ratings come from a research data set, not published ratings, and credits are play money with no value. Nothing here is an offer of a financial product. Your practice account is kept on the test market, and an email and password are stored only if you create an account. Full terms and a privacy notice will be published before the market opens.</p>
      </div>
    </div>
  );
}

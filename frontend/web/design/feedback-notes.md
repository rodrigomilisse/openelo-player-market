# Design feedback notes

Running list of feedback from the owner. These are notes only: nothing here has been
implemented yet. Add items as they come in; implement only when asked.

## Player page: "His season against his club's" chart (Kane example)

### 1. Club-transfer jump is cut off and unlabelled

Seen on Kane, Tottenham to Bayern Munich (2023).

- **Problem:** at the transfer the club line (silver) jumps, but the jump looks cut off.
  Also only the new club is named ("Joined Bayern Munich"), and the old club is not.
- **Wanted:** the club line should rise in a **sharp, near-vertical line** at the transfer
  date, but stay **one continuous line**. No gap, no break between the old and new segment.
- **Labels:** name **both** clubs at the top of the chart, one on each side of the transfer
  marker: **Tottenham** (left) and **Bayern Munich** (right).
- **Scope:** applies to any player who changes club inside the chart window, not only Kane.

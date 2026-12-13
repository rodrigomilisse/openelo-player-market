# 11. The live site's code is not on GitHub

**Priority**: before or right after the demo. **Effort**: about 1 h. **Where**: git, this worktree (`openelo-candidate`, branch `claude/candidate-formula`).

## What was found

- `git branch -a`: `claude/candidate-formula` exists locally only; `remotes/origin/` has no such branch. The live data (`OpenElo beta 0.2`, 16,579 players) comes from this branch.
- 19 modified tracked files (14 site pages and `site.js`, `pipeline/export.py`, `research/candidate.py`, `research/player_v2.py`) and 6 untracked paths:
  `pipeline/candidate_series.pkl` (**104 MB**), `pipeline/candidate_series_nov.pkl` (**142 MB**), `pipeline/load_research.py`, `research/adhoc/candidate_incremental.py`,
  `research/adhoc/candidate_series.py`, and `research/data/raw` (a symlink to `/home/rodri/documents/PERSONAL/openelo-tm-recent/research/data/raw`).
- The pickles are over GitHub's 100 MB per-file limit, so a plain `git add -A && git push` would be rejected, and they are derived from scraped data in a **public** repo.
- The site build also depends on the live site files being in sync with what was uploaded (the `site.js` fix and the dark-only change are in the uncommitted diff).
- The main checkout (`OpenELO - Player Market`, branch `claude/one-app-navigation`) holds different uncommitted work (see 12) and a diverging `export.py`, `publish_dir.py`, `infra/aws/`.

## Plan

1. **Backup first** (5 min): `tar` or copy the worktree's modified source files to a folder outside the repo, and copy the two `.pkl` files into the private S3 bucket `openelo-research-data-06adf1` (data bucket in the memory notes).
2. **Ignore the data**: add to `.gitignore` before staging:
   ```
   pipeline/*.pkl
   research/data/raw        # no trailing slash: the folder rule 'research/data/raw/' does not match a symlink
   research/data/*.sqlite3  # check first: research/data/openelo_market.sqlite3 is already tracked (262 KB); decide whether it should be
   ```
3. **Review the diff**, then commit in logical pieces (frontend dark-only + `site.js` fix; export changes; candidate formula; loader + adhoc scripts). Run
   `node --test frontend/web/build/guard.test.mjs` before committing under `frontend/web/` (project rule, about 45 s).
4. **Push the branch**: `git push -u origin claude/candidate-formula` (the owner or `/ship` does this; do not run it from an agent without being asked).
5. **Reconcile the two export.py versions** (this worktree and the main checkout's `pipeline/export.py` + `publish_dir.py`, which adds `--db`/`recompute_week`) into one before the fixes in 01-10 land.
   `git diff claude/candidate-formula claude/one-app-navigation -- pipeline/` shows the gap.
6. Write down in `docs/deploy-site.md` how the live site was built (bucket `openelo-player-market-site-v2-b5a937`, distribution `E37ISCN8OAV633`, the sync command), because today it exists only in shell history.

## Verify
`git ls-remote origin claude/candidate-formula` returns a commit; a fresh clone contains `export.py`, `load_research.py`, `site.js`; `git ls-files | xargs ls -l` shows no file over 5 MB.

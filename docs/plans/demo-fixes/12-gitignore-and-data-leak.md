# 12. The main checkout's `.gitignore` is deleted

**Priority**: before or right after the demo. **Effort**: 30 minutes. **Where**: `/home/rodri/documents/PERSONAL/OpenELO - Player Market` (branch `claude/one-app-navigation`).

## What was found

- `git status` there: ` D .gitignore`, plus untracked `.github/`, `docs/schema/`, `puppeteer-config.json`, `infra/aws/`, `pipeline/load_research.py`, `pipeline/publish_dir.py`.
- The committed `.gitignore` (HEAD) ignores exactly the risky things: `research/data/raw/` ("downloaded/scraped raw data and everything derived from it, public repo"),
  `frontend/web/site/data/`, `.publish-approved`, `.env`, `target/`, the FotMob captures, **and** `.github/`, `docs/schema/`, `puppeteer-config.json`.
- Without the file, `git add -A` would stage `.github/`, 12 MB-class `docs/schema` HTML/JS (SchemaSpy output) and `puppeteer-config.json`. The repo `rodrigomilisse/openelo-player-market` is **PUBLIC** (`gh repo view`).
- In `openelo-candidate`, `research/data/raw` is a symlink; the ignore rule `research/data/raw/` has a trailing slash and only matches directories, so `git status` shows `?? research/data/raw`.
  Committing it would add only the link (a text file with the path `/home/rodri/documents/PERSONAL/openelo-tm-recent/...`), which leaks a local path but not the data.
- Why was it deleted? Probably an editor or an agent pass; check `git reflog` and `git diff HEAD -- .gitignore` (expected: whole file removed).

## Plan

1. In the main checkout: `git checkout -- .gitignore` (restores HEAD's file). Confirm `git status` no longer lists `.github/`, `docs/schema/`, `puppeteer-config.json`.
2. Harden the file (both worktrees, same commit):
   ```
   research/data/raw        # also matches a symlink
   research/data/*.sqlite3
   pipeline/*.pkl
   infra/aws/.env
   *.pem
   ```
3. Add a **pre-commit guard** (`.githooks/pre-commit`, `git config core.hooksPath .githooks`): reject staged files larger than 5 MB, paths under `research/data/`, `frontend/web/site/data/`, `*.pkl`, `*.sqlite3`, `.env*`.
4. Optional CI check on pull requests (same rules) so an agent session cannot bypass it locally.
5. Make `infra/aws/` tracked deliberately (it has no secrets: `.env.example` only). Review `provision-ec2.sh` and `ec2-bootstrap.sh` for hard-coded account ids, key names or IPs before the first commit.
6. Check history once: `git log --all --diff-filter=A --name-only | grep -E 'research/data|\.pkl|\.sqlite'` should list nothing beyond `openelo_market.sqlite3`. (`docs/briefs/history-rewrite.md` shows the repo history was already rewritten once for the same reason.)

## Verify
`git status --ignored` shows the data folders as ignored; `git add -A -n | head` (dry run) lists only source files.

-- A tiny world for the read API tests: one league, three clubs, three matches, three players.
-- Same tables and column names as the loader's research schema and publish_pg.py's rating schema
-- (only the columns rating-service reads).
DROP SCHEMA IF EXISTS research CASCADE;
DROP SCHEMA IF EXISTS rating CASCADE;
CREATE SCHEMA research;
CREATE SCHEMA rating;

CREATE TABLE research.competition (competition_id text PRIMARY KEY, name text, type text, sub_type text, country text);
CREATE TABLE research.team (team_id bigint PRIMARY KEY, name text, kind text NOT NULL, domestic_competition_id text);
CREATE TABLE research.player (player_id bigint PRIMARY KEY, name text, position text, sub_position text,
                              date_of_birth text, citizenship text);
CREATE TABLE research.game (game_id bigint PRIMARY KEY, competition_id text NOT NULL, season bigint NOT NULL, round text,
                            date date NOT NULL, home_team_id bigint NOT NULL, away_team_id bigint NOT NULL,
                            home_goals bigint NOT NULL, away_goals bigint NOT NULL, national bigint NOT NULL);
CREATE TABLE research.appearance (game_id bigint, player_id bigint, team_id bigint, minutes bigint, goals bigint,
                                  yellow bigint, red bigint, assists bigint, PRIMARY KEY (game_id, player_id));
CREATE TABLE research.lineup (game_id bigint, player_id bigint, team_id bigint, starter bigint, position text,
                              PRIMARY KEY (game_id, player_id));

CREATE TABLE rating.snapshot (snapshot_id bigserial PRIMARY KEY, as_of date NOT NULL, formula text NOT NULL,
                              source text NOT NULL, data_schema text NOT NULL, newest_match date NOT NULL,
                              generated_at timestamptz NOT NULL DEFAULT now(), players integer,
                              complete boolean NOT NULL DEFAULT false);
CREATE TABLE rating.team_match (snapshot_id bigint, team_id bigint, game_id bigint, date date, rating double precision,
                                swing double precision, PRIMARY KEY (snapshot_id, team_id, game_id));
CREATE TABLE rating.player_rating (snapshot_id bigint, player_id bigint, as_of date, team_id bigint,
                                   rating double precision, team_rating double precision, club double precision,
                                   selection double precision, goals double precision, national double precision,
                                   absence double precision, active boolean NOT NULL DEFAULT true,
                                   PRIMARY KEY (snapshot_id, player_id, as_of));

INSERT INTO research.competition VALUES ('GB1', 'premier-league', 'domestic_league', 'first_tier', 'England');
INSERT INTO research.team VALUES (1, 'Arsenal FC', 'club', 'GB1'), (2, 'Chelsea FC', 'club', 'GB1'),
                                 (3, 'Liverpool FC', 'club', 'GB1'), (4, 'England', 'national', NULL);
INSERT INTO research.player VALUES (10, 'Bukayo Saka', 'Attack', 'Right Winger', '2001-09-05', 'England'),
                                   (20, 'Cole Palmer', 'Midfield', 'Attacking Midfield', '2002-05-06', 'England'),
                                   (30, 'Mohamed Salah', 'Attack', 'Right Winger', '1992-06-15', 'Egypt'),
                                   (40, 'Old Legend', 'Midfield', 'Central Midfield', '1985-03-01', 'Brazil');
INSERT INTO research.game VALUES
  (100, 'GB1', 2026, '10. Matchday', '2026-11-01', 1, 2, 2, 1, 0),
  (101, 'GB1', 2026, '11. Matchday', '2026-11-08', 3, 1, 0, 0, 0),
  (102, 'GB1', 2026, '12. Matchday', '2026-11-15', 2, 3, 3, 1, 0);
INSERT INTO research.appearance VALUES (100, 10, 1, 90, 1, 0, 0, 0), (101, 10, 1, 75, 0, 0, 0, 1),
                                       (100, 20, 2, 90, 1, 0, 0, 0), (102, 20, 2, 90, 2, 0, 0, 0),
                                       (101, 30, 3, 90, 0, 0, 0, 0), (102, 30, 3, 90, 1, 0, 0, 0);
INSERT INTO research.lineup VALUES (100, 10, 1, 1, NULL), (101, 10, 1, 1, NULL), (100, 20, 2, 1, NULL),
                                   (102, 20, 2, 1, NULL), (101, 30, 3, 1, NULL), (102, 30, 3, 1, NULL);

INSERT INTO rating.snapshot (snapshot_id, as_of, formula, source, data_schema, newest_match, players, complete)
VALUES (1, '2026-11-20', 'OpenElo beta 0.1 (research candidate)', 'research', 'research', '2026-11-15', 3, true);
INSERT INTO rating.team_match VALUES
  (1, 1, 100, '2026-11-01', 1900, 12), (1, 2, 100, '2026-11-01', 1880, -12),
  (1, 3, 101, '2026-11-08', 1950, -3), (1, 1, 101, '2026-11-08', 1912, 3),
  (1, 2, 102, '2026-11-15', 1868, 15), (1, 3, 102, '2026-11-15', 1947, -15);
INSERT INTO rating.player_rating VALUES
  (1, 10, '2026-11-02', 1, 2000, 1912, 1912, 50, 30, 10, -2),
  (1, 10, '2026-11-09', 1, 2004, 1915, 1915, 52, 29, 10, -2),
  (1, 10, '2026-11-20', 1, 2004.4, 1915, 1915.2, 51.6, 29.4, 10.3, -2.1),
  (1, 20, '2026-11-02', 2, 1950, 1868, 1868, 40, 30, 12, 0),
  (1, 20, '2026-11-16', 2, 1975, 1883, 1883, 45, 35, 12, 0),
  (1, 20, '2026-11-20', 2, 1975, 1883, 1883, 45, 35, 12, 0),
  (1, 30, '2026-11-09', 3, 1990, 1947, 1947, 20, 20, 3, 0),
  (1, 30, '2026-11-16', 3, 1980, 1932, 1932, 25, 20, 3, 0),
  (1, 30, '2026-11-20', 3, 1980, 1932, 1932, 25, 20, 3, 0);
INSERT INTO rating.player_rating VALUES (1, 40, '2026-11-20', 3, 2100, 1932, 1932, 150, 10, 5, 3, false);

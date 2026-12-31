-- Step 2 of 2. Stops everyone except scorekeepers from changing data.
-- Run this only once the new site is live and a scorekeeper can sign in:
-- the old site can't add results after this.

DROP POLICY IF EXISTS "Allow public insert on players" ON players;
DROP POLICY IF EXISTS "Allow public insert on games" ON games;
DROP POLICY IF EXISTS "Allow public insert on matches" ON matches;
DROP POLICY IF EXISTS "Allow public insert on match_results" ON match_results;
DROP POLICY IF EXISTS "Allow public insert on badges" ON badges;
DROP POLICY IF EXISTS "Allow public update on players" ON players;
DROP POLICY IF EXISTS "Allow public update on games" ON games;
DROP POLICY IF EXISTS "Allow public update on matches" ON matches;
DROP POLICY IF EXISTS "Allow public update on match_results" ON match_results;

-- A second lock: visitors who aren't signed in lose write access outright.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon;

-- Clears two Supabase security warnings. The views now follow the caller's own
-- permissions, and the trigger function can't be redirected to another schema.
ALTER VIEW match_details SET (security_invoker = true);
ALTER VIEW player_stats SET (security_invoker = true);
ALTER VIEW game_stats SET (security_invoker = true);
ALTER FUNCTION update_updated_at_column() SET search_path = '';

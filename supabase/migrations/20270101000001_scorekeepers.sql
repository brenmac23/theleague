-- Step 1 of 2. Adds the scorekeeper list, their permissions, and save_match().
-- Safe to run while the old site is live: it takes nothing away.

-- People who may change league data. Rows are added from the Supabase dashboard
-- only: there is deliberately no insert, update or delete policy.
CREATE TABLE scorekeepers (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
ALTER TABLE scorekeepers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON scorekeepers FROM anon, authenticated;
GRANT SELECT ON scorekeepers TO authenticated;
CREATE POLICY "Users can see their own scorekeeper row" ON scorekeepers
    FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Checks the caller against the list, using only what the policy above lets them see.
CREATE FUNCTION is_scorekeeper() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
    SELECT EXISTS (SELECT 1 FROM public.scorekeepers WHERE user_id = (SELECT auth.uid()));
$$;
REVOKE EXECUTE ON FUNCTION is_scorekeeper() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_scorekeeper() TO authenticated;

CREATE POLICY "Scorekeepers can insert players" ON players FOR INSERT TO authenticated WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can update players" ON players FOR UPDATE TO authenticated USING ((SELECT is_scorekeeper())) WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can insert games" ON games FOR INSERT TO authenticated WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can update games" ON games FOR UPDATE TO authenticated USING ((SELECT is_scorekeeper())) WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can insert matches" ON matches FOR INSERT TO authenticated WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can update matches" ON matches FOR UPDATE TO authenticated USING ((SELECT is_scorekeeper())) WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can delete matches" ON matches FOR DELETE TO authenticated USING ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can insert match_results" ON match_results FOR INSERT TO authenticated WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can update match_results" ON match_results FOR UPDATE TO authenticated USING ((SELECT is_scorekeeper())) WITH CHECK ((SELECT is_scorekeeper()));
CREATE POLICY "Scorekeepers can delete match_results" ON match_results FOR DELETE TO authenticated USING ((SELECT is_scorekeeper()));

-- Creates or updates a match and all its results together, or not at all.
-- The site picks the id, so repeating a save updates the match instead of adding
-- a second one.
CREATE FUNCTION save_match(p_id UUID, p_game_id UUID, p_date_played DATE, p_results JSONB) RETURNS UUID
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
    IF NOT public.is_scorekeeper() THEN
        RAISE EXCEPTION 'Only scorekeepers can save results.' USING ERRCODE = '42501';
    END IF;
    IF jsonb_array_length(p_results) < 2 THEN
        RAISE EXCEPTION 'A result needs at least two players.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.matches (id, game_id, date_played)
    VALUES (p_id, p_game_id, p_date_played)
    ON CONFLICT (id) DO UPDATE SET game_id = EXCLUDED.game_id, date_played = EXCLUDED.date_played;

    DELETE FROM public.match_results WHERE match_id = p_id;
    INSERT INTO public.match_results (match_id, player_id, placement)
    SELECT p_id, r.player_id, r.placement
    FROM jsonb_to_recordset(p_results) AS r(player_id UUID, placement INTEGER);

    RETURN p_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION save_match(UUID, UUID, DATE, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_match(UUID, UUID, DATE, JSONB) TO authenticated;

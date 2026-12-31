import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export async function fetchPlayers() {
  return unwrap(await supabase.from('players').select('*').order('name'));
}

export async function fetchGames() {
  return unwrap(await supabase.from('games').select('*').order('name'));
}

/** All matches, newest first (match_number orders games on the same day), with their game and each player's result. */
export async function fetchMatches() {
  return unwrap(await supabase
    .from('matches')
    .select('*, games (*), match_results (*, players (*))')
    .order('date_played', { ascending: false })
    .order('match_number', { ascending: false }));
}

export async function createGame(game) {
  return unwrap(await supabase.from('games').insert(game).select().single());
}

/**
 * Create or update a match and its results in one database transaction.
 * The caller picks the id, so sending the same save twice can't add it twice.
 */
export async function saveMatch({ id, gameId, datePlayed, results }) {
  return unwrap(await supabase.rpc('save_match', {
    p_id: id,
    p_game_id: gameId,
    p_date_played: datePlayed,
    p_results: results.map(r => ({ player_id: r.playerId, placement: r.placement }))
  }));
}

export async function deleteMatch(id) {
  // The database silently skips rows you may not delete, so check one went.
  const deleted = unwrap(await supabase.from('matches').delete().eq('id', id).select('id'));
  if (deleted.length === 0) throw new Error('That result could not be deleted. It may already be gone.');
}

export async function signIn(email, password) {
  return unwrap(await supabase.auth.signInWithPassword({ email, password }));
}

export async function signOut() {
  // Local scope: signing out here leaves other people on a shared login alone.
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

/** Whether this signed-in user is on the list of people who can change data. */
export async function isScorekeeper(userId) {
  const rows = unwrap(await supabase.from('scorekeepers').select('user_id').eq('user_id', userId));
  return rows.length > 0;
}
